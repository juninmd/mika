//! "Vai chover amanhã?": the sky of the day that was asked, the chance of rain by the hour and the days after.

use serde_json::{json, Value};

use super::draw::Rows;
use super::Translate;
use crate::modules::widgets::own::{OwnCard, Stays};

const SECONDS_ON_SCREEN: u64 = 60;
const DAYS_SHOWN: usize = 5;

pub(super) fn card(data: &Value, t: Translate) -> Option<OwnCard> {
    let mut rows = summary(Rows::default(), data, t);
    let hours: Vec<Value> = data["hours"].as_array()?.iter().map(|hour| json!({ "label": hour["time"], "value": hour["rainChance"] })).collect();
    // A dry day is said in one line; a chart of zeros is noise.
    if hours.iter().any(|hour| hour["value"].as_f64() > Some(0.0)) {
        rows = rows.row("hours", json!({ "component": "Chart", "kind": "line", "unit": "%", "label": t("widgets.weather.byHour"), "points": hours }));
    }
    let components = rows.caption("source", &t("widgets.weather.source").replace("{{source}}", data["source"].as_str()?)).done();
    Some(OwnCard { id: "weather".into(), components, data: json!({}), stays: Stays::For(SECONDS_ON_SCREEN), presses: Vec::new() })
}

/// The sky, the days after and the chance of rain. Also the first part of the card of the morning.
pub(super) fn summary(rows: Rows, data: &Value, t: Translate) -> Rows {
    let days = data["days"].as_array().map(Vec::as_slice).unwrap_or_default();
    let asked = days.iter().find(|day| day["date"] == data["date"]).unwrap_or(&Value::Null);
    let next: Vec<Value> = days.iter().take(DAYS_SHOWN).map(|day| json!({ "label": day["date"], "condition": day["condition"], "max": day["max"], "min": day["min"] })).collect();
    let is_today = data["asked"] == 0;
    let (condition, temperature) = if is_today { (&data["now"]["condition"], &data["now"]["temperature"]) } else { (&asked["condition"], &asked["max"]) };
    let rows = rows.row("sky", json!({ "component": "Weather", "place": data["place"], "condition": condition, "temperature": temperature, "hint": data["region"], "days": next }));
    let Some(chance) = asked["rainChance"].as_f64() else { return rows };
    let key = match data["asked"].as_u64() {
        Some(0) => "widgets.weather.rainToday",
        Some(1) => "widgets.weather.rainTomorrow",
        _ => "widgets.weather.rainThatDay",
    };
    rows.text("rain", &t(key).replace("{{chance}}", &format!("{chance:.0}")))
}
