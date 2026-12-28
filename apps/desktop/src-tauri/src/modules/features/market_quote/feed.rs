//! The chart endpoint of Yahoo Finance: one symbol, daily closes of the last month. It needs no key,
//! but it is not a documented API either: a body that does not read as expected is an error with a
//! name, and the model goes back to searching the web.

use chrono::DateTime;
use serde::Deserialize;

use crate::config::store::ConfigStore;
use crate::modules::browser::{self, BrowserError};

const BASE: &str = "https://query1.finance.yahoo.com";
const MAX_SYMBOL: usize = 20;
const MAX_NAME: usize = 60;
const MAX_SUGGESTIONS: usize = 5;

#[derive(Debug, Clone, PartialEq)]
pub(super) struct Close {
    /// ISO date in the time zone of the exchange.
    pub(super) day: String,
    pub(super) price: f64,
}

#[derive(Debug, Clone, PartialEq)]
pub(super) struct Quote {
    pub(super) symbol: String,
    pub(super) name: String,
    pub(super) price: f64,
    /// ISO 4217; `None` for an index, which is in points whatever the currency of its stocks.
    pub(super) currency: Option<String>,
    pub(super) decimals: u8,
    pub(super) is_share: bool,
    pub(super) change_percent: Option<f64>,
    /// Unix seconds of the price: hours old when the market is closed.
    pub(super) at: i64,
    pub(super) history: Vec<Close>,
}

#[derive(Debug, PartialEq)]
pub(super) enum FeedError {
    /// No such symbol; what the source found under that name, as `symbol: name`.
    Unknown(Vec<String>),
    /// A currency without the other one it is measured in.
    LoneCurrency(String),
    Offline(String),
    Unavailable(String),
}

#[derive(Deserialize)]
struct ChartBody {
    chart: Chart,
}

#[derive(Deserialize)]
struct Chart {
    result: Option<Vec<Series>>,
}

#[derive(Deserialize)]
struct Series {
    meta: Meta,
    #[serde(default)]
    timestamp: Vec<i64>,
    indicators: Indicators,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Meta {
    symbol: String,
    currency: Option<String>,
    instrument_type: Option<String>,
    long_name: Option<String>,
    short_name: Option<String>,
    /// Absent, like the time, for a symbol that is listed and never traded.
    regular_market_price: Option<f64>,
    regular_market_time: Option<i64>,
    regular_market_change_percent: Option<f64>,
    price_hint: Option<u8>,
    #[serde(default)]
    gmtoffset: i64,
}

#[derive(Deserialize)]
struct Indicators {
    #[serde(default)]
    quote: Vec<Closes>,
}

#[derive(Deserialize)]
struct Closes {
    /// `null` on a day without trades.
    #[serde(default)]
    close: Vec<Option<f64>>,
}

#[derive(Deserialize)]
struct SearchBody {
    #[serde(default)]
    quotes: Vec<Found>,
}

#[derive(Deserialize)]
struct Found {
    symbol: String,
    shortname: Option<String>,
}

/// What to ask the source for, in order. Models know what a pair is but not how this source spells it:
/// `USD/BRL`, `USD-BRL` and `USD=BRL` are `USDBRL=X`, and with a cryptocurrency `BTC-BRL`.
pub(super) fn spellings(asked: &str) -> Vec<String> {
    let asked = asked.trim().to_uppercase();
    let mut spellings = Vec::new();
    let valid = |c: char| c.is_ascii_alphanumeric() || "^.=-".contains(c);
    if (1..=MAX_SYMBOL).contains(&asked.len()) && asked.chars().all(valid) {
        spellings.push(asked.clone());
    }
    let codes: String = asked.chars().filter(|c| !"/-= ".contains(*c)).collect();
    if codes.len() == 6 && codes.chars().all(|c| c.is_ascii_uppercase()) {
        let (base, quote) = codes.split_at(3);
        spellings.extend([format!("{base}{quote}=X"), format!("{base}-{quote}")]);
    }
    let mut seen = std::collections::HashSet::new();
    spellings.retain(|spelling| seen.insert(spelling.clone()));
    spellings
}

fn is_currency(code: &str) -> bool {
    code.len() == 3 && code.chars().all(|c| c.is_ascii_uppercase())
}

pub(super) async fn quote(store: &ConfigStore, asked: &str) -> Result<Quote, FeedError> {
    let code = asked.trim().to_uppercase();
    if is_currency(&code) {
        if let Some(quote) = lone_code(store, &code).await? {
            return Ok(quote);
        }
    }
    for symbol in spellings(asked) {
        if let Some(quote) = chart(store, &symbol).await? {
            return Ok(quote);
        }
    }
    let found = search(store, asked).await?;
    if let Some(symbol) = called_exactly(&found, asked) {
        if let Some(quote) = chart(store, symbol).await? {
            return Ok(quote);
        }
    }
    Err(FeedError::Unknown(found.iter().map(Found::line).collect()))
}

/// `USD` and `BTC` alone are funds here, one of chip makers: their price under the word "dollar" or
/// "bitcoin" would be a lie. `AMD` is a currency too (the dram), but a share is what people mean by it.
async fn lone_code(store: &ConfigStore, code: &str) -> Result<Option<Quote>, FeedError> {
    if let Some(quote) = chart(store, code).await?.filter(|quote| quote.is_share) {
        return Ok(Some(quote));
    }
    if chart(store, &format!("{code}=X")).await?.is_some() {
        return Err(FeedError::LoneCurrency(code.to_string()));
    }
    chart(store, &format!("{code}-USD")).await
}

/// `None` when there is no such symbol, or no price for it.
async fn chart(store: &ConfigStore, symbol: &str) -> Result<Option<Quote>, FeedError> {
    let url = format!("{BASE}/v8/finance/chart/{}?range=1mo&interval=1d", browser::encode_uri_component(symbol));
    match browser::fetch_bytes(store, &url).await {
        Ok(body) => parse(&body),
        Err(BrowserError::BadStatus(404)) => Ok(None),
        Err(error) => Err(failed(error)),
    }
}

async fn search(store: &ConfigStore, asked: &str) -> Result<Vec<Found>, FeedError> {
    let words: String = asked.trim().chars().take(MAX_NAME).collect();
    let url = format!("{BASE}/v1/finance/search?q={}&quotesCount={MAX_SUGGESTIONS}&newsCount=0", browser::encode_uri_component(&words));
    Ok(parse_search(&browser::fetch_bytes(store, &url).await.map_err(failed)?))
}

/// "Ibovespa" is the name of one thing. "Petrobras" is part of the name of several: the model chooses.
fn called_exactly<'a>(found: &'a [Found], asked: &str) -> Option<&'a str> {
    let asked = asked.trim();
    found.iter().filter(|_| !asked.is_empty()).find(|item| item.name().eq_ignore_ascii_case(asked)).map(|item| item.symbol.as_str())
}

fn failed(error: BrowserError) -> FeedError {
    match error {
        BrowserError::Offline(message) => FeedError::Offline(message),
        BrowserError::BadStatus(status) => FeedError::Unavailable(format!("the quote source answered HTTP {status}")),
        _ => FeedError::Unavailable("the quote source did not answer".into()),
    }
}

pub(super) fn parse(body: &[u8]) -> Result<Option<Quote>, FeedError> {
    let unreadable = |why: &str| FeedError::Unavailable(format!("the quote source changed its answer: {why}"));
    let body: ChartBody = serde_json::from_slice(body).map_err(|error| unreadable(&error.to_string()))?;
    let series = body.chart.result.into_iter().flatten().next().ok_or_else(|| unreadable("no result"))?;
    let meta = series.meta;
    let (Some(price), Some(at)) = (meta.regular_market_price, meta.regular_market_time) else { return Ok(None) };
    let (currency, per_unit) = main_unit(meta.currency.as_deref().unwrap_or_default());
    let price = price / per_unit;
    let mut history = history(&series.timestamp, series.indicators.quote.first(), meta.gmtoffset);
    history.iter_mut().for_each(|close| close.price /= per_unit);
    let is_index = meta.instrument_type.as_deref() == Some("INDEX");
    Ok(Some(Quote {
        name: plain(&meta.long_name.or(meta.short_name).unwrap_or_else(|| meta.symbol.clone())),
        symbol: meta.symbol,
        price,
        currency: (!is_index && is_currency(currency)).then(|| currency.to_string()),
        is_share: meta.instrument_type.as_deref() == Some("EQUITY"),
        decimals: digits(price).max(meta.price_hint.unwrap_or(2).min(6)),
        change_percent: meta.regular_market_change_percent.filter(|change| change.is_finite()),
        at,
        history,
    }))
}

/// London, Johannesburg and Tel Aviv quote shares in hundredths: 561.7 there is 5.617 pounds.
fn main_unit(currency: &str) -> (&str, f64) {
    match currency {
        "GBp" | "GBX" => ("GBP", 100.0),
        "ZAc" => ("ZAR", 100.0),
        "ILA" => ("ILS", 100.0),
        other => (other, 1.0),
    }
}

/// Decimals that leave three digits to read: the hint of the source writes some coins as 0.00000.
fn digits(price: f64) -> u8 {
    if price > 0.0 && price < 1.0 {
        (-price.log10()).ceil().min(15.0) as u8 + 2
    } else {
        0
    }
}

/// A day without a close is left out: as zero it would draw a crash that never happened.
fn history(days: &[i64], closes: Option<&Closes>, gmtoffset: i64) -> Vec<Close> {
    let closes = closes.map(|closes| closes.close.as_slice()).unwrap_or_default();
    days.iter()
        .zip(closes)
        .filter_map(|(at, price)| {
            let day = DateTime::from_timestamp(at + gmtoffset, 0)?.format("%Y-%m-%d").to_string();
            Some(Close { day, price: price.filter(|price| price.is_finite())? })
        })
        .collect()
}

fn parse_search(body: &[u8]) -> Vec<Found> {
    let mut found = serde_json::from_slice::<SearchBody>(body).map(|body| body.quotes).unwrap_or_default();
    found.truncate(MAX_SUGGESTIONS);
    found
}

impl Found {
    fn name(&self) -> String {
        plain(self.shortname.as_deref().unwrap_or_default())
    }

    fn line(&self) -> String {
        format!("{}: {}", plain(&self.symbol), self.name())
    }
}

/// A name written by someone else, for one line of a card and of the model's context.
fn plain(name: &str) -> String {
    name.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(MAX_NAME).collect()
}

#[cfg(test)]
#[path = "feed_tests.rs"]
mod tests;
