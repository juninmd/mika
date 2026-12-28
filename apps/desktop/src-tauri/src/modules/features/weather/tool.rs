//! Tool `weather`.

use std::sync::Arc;

use async_trait::async_trait;
use serde_json::{json, Value};

use super::feed::{self, FeedError, Forecast, Place};
use crate::config::store::ConfigStore;
use crate::modules::browser;
use crate::modules::tools::{registry, ToolDefinition, ToolHandler};

const DESCRIPTION: &str = concat!(
    "Weather and rain forecast: now, by the hour and for the next days. Use it for every question about rain, temperature or the weather, instead of a web search. ",
    "`place` is a city, \"City, State\" or \"City, Country\"; leave it out for where the user lives. `day`: 0 today, 1 tomorrow, up to 6. ",
    "A card with the whole forecast shows up on the desktop by itself: answer in one or two sentences, rounding the numbers. Temperatures are in Celsius, `rainChance` in percent."
);
const HOURS_AHEAD: usize = 12;
/// Of a day that is not today, the hours people are up.
const FIRST_HOUR: &str = "07:00";
const HOURS_OF_A_DAY: usize = 17;

struct Weather(Arc<ConfigStore>);

fn fail(code: &str, message: impl Into<String>) -> Value {
    json!({ "success": false, "error": message.into(), "errorCode": code })
}

impl Weather {
    fn text(&self, path: &str) -> String {
        self.0.get(path).and_then(|value| value.as_str().map(|text| text.trim().to_string())).unwrap_or_default()
    }

    /// The city alone, as the model often sends it: the state of the settings tells it from its namesakes.
    fn is_home(&self, place: &str) -> bool {
        let city = self.text("user.city");
        !city.is_empty() && feed::simple(place) == feed::simple(&city)
    }

    /// Where the owner lives, from Settings, You: only what they wrote there leaves the computer.
    fn home(&self) -> Option<String> {
        let city = self.text("user.city");
        let parts = [city.as_str(), &self.text("user.state"), &self.text("user.country")].map(str::to_string);
        (!city.is_empty()).then(|| parts.into_iter().filter(|part| !part.is_empty()).collect::<Vec<_>>().join(", "))
    }
}

#[async_trait]
impl ToolHandler for Weather {
    async fn call(&self, args: Value) -> Result<Value, String> {
        if !browser::web_enabled(&self.0) {
            return Ok(fail("not_configured", "web access is off in Settings, Browser: the user has to turn it on"));
        }
        let day = args["day"].as_u64().unwrap_or(0) as usize;
        if day >= feed::DAYS {
            return Ok(fail("invalid_args", format!("the forecast goes from day 0 to {}", feed::DAYS - 1)));
        }
        let asked = args["place"].as_str().map(str::trim).filter(|place| !place.is_empty()).map(str::to_string);
        let Some(asked) = asked.filter(|place| !self.is_home(place)).or_else(|| self.home()) else {
            return Ok(fail("invalid_args", "no city is saved in Settings: ask the user which one and send it in `place`"));
        };
        let language = crate::config::locale::app_locale(&self.0);
        let language = language.split('-').next().unwrap_or("en");
        Ok(match look(&self.0, &asked, language).await {
            Ok((place, found, forecast)) => {
                let mut data = answer(&place, &forecast, day);
                if !found {
                    data["warning"] = json!(format!("nothing called \"{asked}\" was found there: this is another place with the name. Say which one it is."));
                }
                json!({ "success": true, "data": data })
            }
            Err(FeedError::UnknownPlace) => fail("not_found", format!("no place called \"{asked}\"")),
            Err(FeedError::Offline(message)) => fail("not_configured", message),
            Err(FeedError::Unavailable(message)) => fail("unavailable", message),
        })
    }
}

async fn look(store: &ConfigStore, asked: &str, language: &str) -> Result<(Place, bool, Forecast), FeedError> {
    let (place, found) = feed::find(store, asked, language).await?;
    let forecast = feed::forecast(store, &place).await?;
    Ok((place, found, forecast))
}

fn answer(place: &Place, forecast: &Forecast, day: usize) -> Value {
    let date = forecast.daily.time.get(day).cloned().unwrap_or_default();
    let hours = match day {
        // The hour that is running: `14:45` is still the one of `14:00`.
        0 => forecast.hours(&format!("{}00", &forecast.current.time.get(..14).unwrap_or_default()), HOURS_AHEAD),
        _ => forecast.hours(&format!("{date}T{FIRST_HOUR}"), HOURS_OF_A_DAY),
    };
    let region = [place.admin1.as_str(), place.country.as_str()].into_iter().filter(|part| !part.is_empty()).collect::<Vec<_>>().join(", ");
    json!({
        "place": place.name,
        "region": region,
        "now": forecast.now(),
        "asked": day,
        "date": date,
        "hours": hours,
        "days": forecast.days(),
        "source": "Open-Meteo",
    })
}

fn definition() -> ToolDefinition {
    ToolDefinition {
        name: "weather".into(),
        description: Some(DESCRIPTION.into()),
        input_schema: json!({
            "type": "object",
            "properties": {
                "place": { "type": "string" },
                "day": { "type": "integer", "minimum": 0, "maximum": feed::DAYS - 1 },
            },
        }),
        plugin_id: "core".into(),
        requires_window: false,
    }
}

pub(crate) fn register(store: Arc<ConfigStore>) {
    registry().register(definition(), Arc::new(Weather(store)));
}

#[cfg(test)]
mod tests {
    use super::*;

    fn place(name: &str, admin1: &str, country: &str) -> Place {
        serde_json::from_value(json!({ "name": name, "latitude": 1.0, "longitude": 1.0, "admin1": admin1, "country": country })).unwrap()
    }

    fn forecast() -> Forecast {
        let days = ["2026-12-28", "2026-12-29"];
        let time: Vec<String> = days.iter().flat_map(|day| (0..24).map(move |hour| format!("{day}T{hour:02}:00"))).collect();
        serde_json::from_value(json!({
            "current": { "time": "2026-12-28T14:45", "temperature_2m": 27.4, "apparent_temperature": 29.0, "weather_code": 0, "is_day": 0 },
            "hourly": { "temperature_2m": time.iter().map(|_| 25.0).collect::<Vec<_>>(), "precipitation_probability": (0..time.len()).collect::<Vec<_>>(), "time": time },
            "daily": { "time": days, "weather_code": [95, null], "temperature_2m_max": [31.0, 28.0], "temperature_2m_min": [20.0, 19.0], "precipitation_probability_max": [80, null] },
        }))
        .unwrap()
    }

    #[test]
    fn a_name_two_places_share_goes_to_the_one_that_was_said() {
        let paris = || vec![place("Paris", "Île-de-France", "França"), place("Paris", "Texas", "Estados Unidos")];
        let chosen = |wanted: &[&str]| feed::choose(paris(), wanted).map(|(place, found)| (place.admin1, found)).unwrap();
        assert_eq!(chosen(&["texas"]), ("Texas".into(), true));
        assert_eq!(chosen(&["Ile-de-France"]), ("Île-de-France".into(), true), "accents are often left out");
        assert_eq!(chosen(&[]), ("Île-de-France".into(), true), "the first is the likeliest");
        assert_eq!(chosen(&["Marte"]), ("Île-de-France".into(), false), "she has to say it is another one");
    }

    /// The field of the settings suggests "SP", and the source only knows "São Paulo".
    #[test]
    fn a_state_by_its_code_is_the_state() {
        let bom_jesus = vec![place("Bom Jesus", "Piauí", "Brasil"), place("Bom Jesus", "Rio Grande do Sul", "Brasil")];
        assert_eq!(feed::choose(bom_jesus, &["RS", "Brasil"]).unwrap().0.admin1, "Rio Grande do Sul");
    }

    #[test]
    fn today_starts_at_the_hour_that_is_running_and_tomorrow_in_the_morning() {
        let today = answer(&place("X", "", "Brasil"), &forecast(), 0);
        assert_eq!(today["hours"][0], json!({ "time": "14:00", "temperature": 25.0, "rainChance": 14.0 }));
        assert_eq!(today["hours"].as_array().unwrap().len(), HOURS_AHEAD);
        assert_eq!((today["region"].as_str(), today["now"]["condition"].as_str()), (Some("Brasil"), Some("night")));
        let tomorrow = answer(&place("X", "", ""), &forecast(), 1);
        assert_eq!((tomorrow["date"].as_str(), tomorrow["hours"][0]["rainChance"].as_f64()), (Some("2026-12-29"), Some(31.0)));
        assert_eq!(tomorrow["days"].as_array().unwrap().len(), 1, "a day without a forecast is not a sunny day");
    }

    #[test]
    fn the_first_words_say_when_to_load_it() {
        assert_eq!(definition().name, "weather");
        let start: String = DESCRIPTION.chars().take(90).collect();
        assert!(start.contains("Weather") && start.contains("rain") && start.contains("forecast"), "{start}");
    }
}
