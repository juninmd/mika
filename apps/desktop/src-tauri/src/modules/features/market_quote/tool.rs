//! Tool `market_quote`: fetches, shows the card and hands the figures to the model.

use std::sync::Arc;

use async_trait::async_trait;
use chrono::{DateTime, Local};
use futures::future::join_all;
use serde_json::{json, Value};

use super::card;
use super::feed::{self, FeedError, Quote};
use super::watch::{self, Watch};
use crate::config::store::ConfigStore;
use crate::modules::browser;
use crate::modules::tools::{registry, ToolDefinition, ToolHandler};

const DESCRIPTION: &str = concat!(
    "Live quotes: dollar, euro and exchange rates, Ibovespa and indices, stocks, crypto. ",
    "Use it for every question about a price or rate of the market, instead of a web search. It also puts a card on the desktop with the value, the change and the last month, so just say the figure and how it moved, in one or two sentences. ",
    "`symbols` are Yahoo Finance symbols, up to 4: a currency pair is USDBRL=X (dollar in reais), EURBRL=X; an index ^BVSP (Ibovespa), ^GSPC (S&P 500), ^IXIC (Nasdaq); a stock PETR4.SA (Brazil), AAPL (US); crypto always as a pair, BTC-USD, BTC-BRL: alone, LTC is a company. ",
    "An unknown symbol or a company name comes back with suggestions: call again with the right one. `title` is a short name for the card in the user's language, such as \"Dólar hoje\". ",
    "`amount` converts from the first currency to the second: 100 reais in dollars is BRLUSD=X with amount 100, and the answer comes in `converted`. ",
    "`follow`: \"start\" when the user asks to keep an eye on a quote: a card stays up with fresh numbers, and passing `above` or `below` (only if they gave a limit) warns them (one symbol per call); \"stop\" ends it; \"list\" tells which ones. ",
    "`asOf` is when the price is from: if the market is closed, say it is the last close. If it fails, search the web."
);
const MAX_SYMBOLS: usize = 4;
const MAX_TITLE: usize = 60;
const SURFACE_ID: &str = "quote";
/// Long enough to look at the chart; reading it holds the card.
const SECONDS_ON_SCREEN: u64 = 45;

struct MarketQuote(Arc<ConfigStore>);

fn fail(code: &str, message: impl Into<String>) -> Value {
    json!({ "success": false, "error": message.into(), "errorCode": code })
}

#[async_trait]
impl ToolHandler for MarketQuote {
    async fn call(&self, args: Value) -> Result<Value, String> {
        let symbols: Vec<&str> = args["symbols"].as_array().into_iter().flatten().filter_map(Value::as_str).collect();
        // Before the switch: with the web turned off is when one wants to stop them.
        if args["follow"] == "stop" {
            return Ok(self.stop(&symbols));
        }
        if !browser::web_enabled(&self.0) {
            return Ok(fail("not_configured", "web access is off in Settings, Browser: the user has to turn it on"));
        }
        if args["follow"] == "list" {
            return Ok(self.followed().await);
        }
        if symbols.is_empty() || symbols.len() > MAX_SYMBOLS {
            return Ok(fail("invalid_args", format!("`symbols` needs 1 to {MAX_SYMBOLS} symbols")));
        }
        let answers = join_all(symbols.iter().map(|symbol| feed::quote(&self.0, symbol))).await;
        let (quotes, problems) = sort(&symbols, answers);
        if quotes.is_empty() {
            return Ok(problems.into_iter().next().unwrap_or_else(|| fail("unavailable", "no quote")));
        }
        let title: String = args["title"].as_str().unwrap_or_default().trim().chars().take(MAX_TITLE).collect();
        if args["follow"] == "start" {
            return Ok(self.follow(quotes, problems, &title, &args));
        }
        let converted = args["amount"].as_f64().and_then(|amount| converted(&quotes, amount));
        // A conversion has its own card, drawn from this answer.
        let shown = converted.is_none() && self.show(&quotes, &title).await;
        let quotes: Vec<Value> = quotes.iter().map(figures).collect();
        Ok(json!({ "success": true, "data": { "quotes": quotes, "converted": converted, "problems": problems, "cardOnDesktop": shown, "source": "Yahoo Finance" } }))
    }
}

impl MarketQuote {
    fn follow(&self, quotes: Vec<Quote>, problems: Vec<Value>, title: &str, args: &Value) -> Value {
        let Some(watches) = watch::watches() else { return fail("unavailable", "quotes cannot be followed yet") };
        let (above, below) = (args["above"].as_f64(), args["below"].as_f64());
        // Six reais for the dollar is nothing for a bitcoin; a title names one quote too.
        if quotes.len() > 1 && (above.is_some() || below.is_some()) {
            return fail("invalid_args", "`above` and `below` go with one symbol: call once for each");
        }
        let title = if quotes.len() == 1 { title } else { "" };
        let list = quotes.iter().map(|quote| Watch { symbol: quote.symbol.clone(), title: title.into(), above, below }).collect();
        if let Err(error) = watches.follow(list) {
            return fail("invalid_args", error);
        }
        let following: Vec<Value> = quotes.iter().map(figures).collect();
        watch::tell(&self.0, quotes, true);
        json!({ "success": true, "data": { "following": following, "problems": problems, "note": "The card stays on the desktop and its numbers change every five minutes." } })
    }

    fn stop(&self, symbols: &[&str]) -> Value {
        match watch::watches().map(|watches| watches.stop(symbols)) {
            Some(Ok(stopped)) if stopped.is_empty() => fail("not_found", "that quote is not followed: use follow=list for the ones that are"),
            Some(Ok(stopped)) => {
                watch::redraw(&self.0);
                json!({ "success": true, "data": { "stopped": stopped } })
            }
            Some(Err(error)) => fail("internal", error),
            None => fail("unavailable", "quotes cannot be followed yet"),
        }
    }

    async fn followed(&self) -> Value {
        let watches = watch::watches().map(watch::Watches::all).unwrap_or_default();
        let answers = join_all(watches.iter().map(|watch| feed::quote(&self.0, &watch.symbol))).await;
        let quotes: Vec<Value> = watches
            .iter()
            .zip(answers)
            .filter_map(|(watch, quote)| {
                let mut quote = figures(&quote.ok()?);
                quote["limits"] = watch::limits(watch);
                Some(quote)
            })
            .collect();
        json!({ "success": true, "data": { "quotes": quotes } })
    }

    /// Through the registry, like any other card: this module does not know the widgets one. With the
    /// cards turned off in Settings it is refused, and the answer is only spoken.
    async fn show(&self, quotes: &[Quote], title: &str) -> bool {
        let locale = crate::config::locale::app_locale(&self.0);
        let components = card::components(quotes, title, &|key| crate::modules::settings::t(key, &locale));
        let args = json!({ "action": "show", "surfaceId": SURFACE_ID, "components": components, "seconds": SECONDS_ON_SCREEN });
        match registry().execute("widget", args).await {
            Ok(result) => result["success"] == json!(true),
            Err(error) => {
                log::warn!("market_quote: no card: {error}");
                false
            }
        }
    }
}

/// `amount` of the first currency of the pair in the second one.
fn converted(quotes: &[Quote], amount: f64) -> Option<Value> {
    let [quote] = quotes else { return None };
    let to = quote.currency.as_deref()?;
    let pair = quote.symbol.trim_end_matches("=X").replace('-', "");
    let from = pair.strip_suffix(to).filter(|from| !from.is_empty())?;
    let result = amount * quote.price;
    result.is_finite().then(|| json!({ "amount": amount, "from": from, "to": to, "result": result, "rate": quote.price, "rateDecimals": quote.decimals }))
}

fn sort(symbols: &[&str], answers: Vec<Result<Quote, FeedError>>) -> (Vec<Quote>, Vec<Value>) {
    let mut quotes = Vec::new();
    let mut problems = Vec::new();
    for (symbol, answer) in symbols.iter().zip(answers) {
        match answer {
            Ok(quote) => quotes.push(quote),
            Err(FeedError::Unknown(suggestions)) => {
                let mut problem = fail("not_found", format!("no symbol \"{symbol}\""));
                problem["suggestions"] = json!(suggestions);
                problems.push(problem);
            }
            Err(FeedError::LoneCurrency(code)) => {
                let pair = if code == "BRL" { "USDBRL=X\" (dollar in reais)".into() } else { format!("{code}BRL=X\" ({code} in reais)") };
                problems.push(fail("invalid_args", format!("{code} is a currency: a rate needs two, such as \"{pair}")));
            }
            Err(FeedError::Offline(message)) => problems.push(fail("not_configured", message)),
            Err(FeedError::Unavailable(message)) => problems.push(fail("unavailable", message)),
        }
    }
    (quotes, problems)
}

fn figures(quote: &Quote) -> Value {
    let as_of = DateTime::from_timestamp(quote.at, 0).map(|at| at.with_timezone(&Local).format("%Y-%m-%d %H:%M").to_string());
    json!({
        "symbol": quote.symbol,
        "name": quote.name,
        "isCompanyShare": quote.is_share,
        "price": quote.price,
        "unit": quote.currency.as_deref().unwrap_or("points"),
        "changePercent": quote.change_percent,
        "asOf": as_of,
    })
}

fn definition() -> ToolDefinition {
    ToolDefinition {
        name: "market_quote".into(),
        description: Some(DESCRIPTION.into()),
        input_schema: json!({
            "type": "object",
            "properties": {
                "symbols": {
                    "type": "array", "items": { "type": "string" }, "minItems": 1, "maxItems": MAX_SYMBOLS,
                    "description": "Yahoo Finance symbols: [\"USDBRL=X\"] dollar in reais, [\"^BVSP\"] Ibovespa, [\"PETR4.SA\"], [\"BTC-USD\"]",
                },
                "title": { "type": "string" },
                "amount": { "type": "number" },
                "follow": { "type": "string", "enum": ["start", "stop", "list"] },
                "above": { "type": "number", "description": "follow=start: warn when the price reaches this or more" },
                "below": { "type": "number", "description": "follow=start: warn when the price reaches this or less" },
            },
        }),
        plugin_id: "core".into(),
        requires_window: false,
    }
}

pub(crate) fn register(store: Arc<ConfigStore>) {
    watch::spawn(Arc::clone(&store));
    registry().register(definition(), Arc::new(MarketQuote(store)));
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The model only sees the first 90 characters until it loads the tool.
    #[test]
    fn the_first_words_say_when_to_load_it() {
        assert_eq!(definition().name, "market_quote");
        let start: String = DESCRIPTION.chars().take(90).collect();
        for word in ["dollar", "exchange rates", "Ibovespa", "stocks", "crypto"] {
            assert!(start.contains(word), "{word}: {start}");
        }
    }

    /// One wrong symbol of three must not cost the owner the other two, nor pass in silence.
    #[test]
    fn a_wrong_symbol_does_not_take_the_others_with_it() {
        let body = json!({ "chart": { "result": [{
            "meta": { "symbol": "USDBRL=X", "regularMarketPrice": 5.0, "regularMarketTime": 0 }, "indicators": {}
        }] } });
        let quote = feed::parse(body.to_string().as_bytes()).unwrap().unwrap();
        let (quotes, problems) = sort(&["USDBRL=X", "Petrobras"], vec![Ok(quote), Err(FeedError::Unknown(vec!["PETR4.SA: PETROBRAS PN".into()]))]);
        assert_eq!(quotes.len(), 1);
        assert_eq!(problems[0]["suggestions"], json!(["PETR4.SA: PETROBRAS PN"]));
    }

    #[test]
    fn an_amount_is_converted_from_the_first_currency_of_the_pair_to_the_second() {
        let quote = |symbol: &str, currency: &str| Quote { symbol: symbol.into(), name: String::new(), price: 5.0, currency: Some(currency.into()), decimals: 2, is_share: false, change_percent: None, at: 0, history: Vec::new() };
        let answer = converted(&[quote("USDBRL=X", "BRL")], 349.0).unwrap();
        assert_eq!((answer["from"].as_str(), answer["to"].as_str(), answer["result"].as_f64()), (Some("USD"), Some("BRL"), Some(1745.0)));
        assert_eq!(converted(&[quote("BTC-USD", "USD")], 2.0).unwrap()["from"], "BTC");
        assert_eq!(converted(&[quote("PETR4.SA", "BRL")], 2.0), None, "a share is not a currency");
    }

    #[test]
    fn a_lone_currency_is_answered_with_a_pair_that_exists() {
        for (code, pair) in [("EUR", "\"EURBRL=X\""), ("BRL", "\"USDBRL=X\"")] {
            let (_, problems) = sort(&[code], vec![Err(FeedError::LoneCurrency(code.into()))]);
            assert!(problems[0]["error"].as_str().unwrap().contains(pair), "{problems:?}");
        }
    }
}
