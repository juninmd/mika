//! Two calls to Open-Meteo: where the place is and what the sky does there.

use serde::Deserialize;
use serde_json::{json, Value};

use crate::config::store::ConfigStore;
use crate::modules::browser::{self, BrowserError};

const GEOCODING: &str = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST: &str = "https://api.open-meteo.com/v1/forecast";
const CANDIDATES: usize = 20;
const MAX_NAME: usize = 80;
pub(super) const DAYS: usize = 7;

#[derive(Debug, PartialEq)]
pub(super) enum FeedError {
    UnknownPlace,
    Offline(String),
    Unavailable(String),
}

#[derive(Debug, Clone, Deserialize)]
pub(super) struct Place {
    pub(super) name: String,
    latitude: f64,
    longitude: f64,
    #[serde(default)]
    pub(super) admin1: String,
    #[serde(default)]
    pub(super) country: String,
    #[serde(default)]
    country_code: String,
}

#[derive(Deserialize)]
struct Found {
    #[serde(default)]
    results: Vec<Place>,
}

#[derive(Debug, Deserialize)]
pub(super) struct Forecast {
    pub(super) current: Current,
    pub(super) hourly: Hourly,
    pub(super) daily: Daily,
}

#[derive(Debug, Deserialize)]
pub(super) struct Current {
    /// Clock of the place, without an offset: `2026-12-28T14:00`.
    pub(super) time: String,
    pub(super) temperature_2m: f64,
    pub(super) apparent_temperature: f64,
    pub(super) weather_code: u16,
    pub(super) is_day: u8,
}

/// Columns: position `n` of each is the same hour. A model may leave a value out.
#[derive(Debug, Deserialize)]
pub(super) struct Hourly {
    pub(super) time: Vec<String>,
    pub(super) temperature_2m: Vec<Option<f64>>,
    pub(super) precipitation_probability: Vec<Option<f64>>,
}

#[derive(Debug, Deserialize)]
pub(super) struct Daily {
    pub(super) time: Vec<String>,
    pub(super) weather_code: Vec<Option<u16>>,
    pub(super) temperature_2m_max: Vec<Option<f64>>,
    pub(super) temperature_2m_min: Vec<Option<f64>>,
    pub(super) precipitation_probability_max: Vec<Option<f64>>,
}

/// The names of the `Weather` component, for the codes of the World Meteorological Organization.
pub(super) fn condition(code: u16, is_day: bool) -> &'static str {
    match code {
        0 | 1 if is_day => "sun",
        0 | 1 => "night",
        2 => "partly",
        45 | 48 => "fog",
        51..=67 | 80..=82 => "rain",
        71..=77 | 85 | 86 => "snow",
        95..=99 => "storm",
        _ => "cloud",
    }
}

/// "Paris, Texas" is not in France: what comes after the comma chooses between places of the same name. The
/// source only takes it written exactly as it does, so the choice is made here. `false`: none is there.
pub(super) fn choose(places: Vec<Place>, wanted: &[&str]) -> Option<(Place, bool)> {
    let fits = |place: &Place| {
        let known = [&place.admin1, &place.country, &place.country_code].map(|name| simple(name));
        wanted.iter().filter(|word| known.contains(&simple(super::states::name(word)))).count()
    };
    // Of equals the first stays: the source sends the likeliest first.
    let place = places.into_iter().rev().max_by_key(fits)?;
    let found = wanted.is_empty() || fits(&place) > 0;
    Some((place, found))
}

pub(super) fn simple(text: &str) -> String {
    crate::modules::memory::text::strip_diacritics(text.trim()).to_lowercase()
}

pub(super) async fn find(store: &ConfigStore, asked: &str, language: &str) -> Result<(Place, bool), FeedError> {
    let asked: String = asked.chars().take(MAX_NAME).collect();
    let mut parts = asked.split(',').map(str::trim).filter(|part| !part.is_empty());
    let name = parts.next().ok_or(FeedError::UnknownPlace)?;
    let wanted: Vec<&str> = parts.collect();
    let url = format!("{GEOCODING}?name={}&count={CANDIDATES}&language={language}", browser::encode_uri_component(name));
    let found: Found = read(&browser::fetch_bytes(store, &url).await.map_err(failed)?)?;
    choose(found.results, &wanted).ok_or(FeedError::UnknownPlace)
}

pub(super) async fn forecast(store: &ConfigStore, place: &Place) -> Result<Forecast, FeedError> {
    let url = format!(
        "{FORECAST}?latitude={}&longitude={}&timezone=auto&forecast_days={DAYS}\
         &current=temperature_2m,apparent_temperature,weather_code,is_day\
         &hourly=temperature_2m,precipitation_probability\
         &daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
        place.latitude, place.longitude
    );
    read(&browser::fetch_bytes(store, &url).await.map_err(failed)?)
}

fn read<T: serde::de::DeserializeOwned>(body: &[u8]) -> Result<T, FeedError> {
    serde_json::from_slice(body).map_err(|error| FeedError::Unavailable(format!("the weather source changed its answer: {error}")))
}

fn failed(error: BrowserError) -> FeedError {
    match error {
        BrowserError::Offline(message) => FeedError::Offline(message),
        BrowserError::BadStatus(status) => FeedError::Unavailable(format!("the weather source answered HTTP {status}")),
        _ => FeedError::Unavailable("the weather source did not answer".into()),
    }
}

impl Forecast {
    pub(super) fn now(&self) -> Value {
        let now = &self.current;
        json!({ "temperature": now.temperature_2m, "feelsLike": now.apparent_temperature, "condition": condition(now.weather_code, now.is_day == 1) })
    }

    /// From today on. A day the model could not fill is left out.
    pub(super) fn days(&self) -> Vec<Value> {
        let daily = &self.daily;
        (0..daily.time.len())
            .filter_map(|n| {
                let at = |column: &[Option<f64>]| column.get(n).copied().flatten();
                let code = daily.weather_code.get(n).copied().flatten()?;
                Some(json!({
                    "date": daily.time[n],
                    "condition": condition(code, true),
                    "max": at(&daily.temperature_2m_max)?,
                    "min": at(&daily.temperature_2m_min)?,
                    "rainChance": at(&daily.precipitation_probability_max),
                }))
            })
            .collect()
    }

    /// Hours from `from` on, in the clock of the place.
    pub(super) fn hours(&self, from: &str, count: usize) -> Vec<Value> {
        let hourly = &self.hourly;
        let at = |column: &[Option<f64>], n: usize| column.get(n).copied().flatten();
        (0..hourly.time.len())
            .filter(|n| hourly.time[*n].as_str() >= from)
            .take(count)
            .filter_map(|n| {
                let (_, clock) = hourly.time[n].split_once('T')?;
                Some(json!({ "time": clock, "temperature": at(&hourly.temperature_2m, n)?, "rainChance": at(&hourly.precipitation_probability, n)? }))
            })
            .collect()
    }
}
