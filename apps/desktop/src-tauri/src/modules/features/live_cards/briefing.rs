//! "Bom dia": the day in one card.

use serde_json::{json, Value};

use super::draw::Rows;
use super::{weather, Translate};
use crate::modules::widgets::own::{OwnCard, Stays};

const SECONDS_ON_SCREEN: u64 = 180;
const QUOTES_SHOWN: usize = 2;

pub(super) fn card(data: &Value, t: Translate) -> Option<OwnCard> {
    let now = data["time"].as_str()?;
    let hour: u32 = now.split(':').next()?.parse().ok()?;
    let greeting = match hour {
        5..12 => "widgets.day.morning",
        12..18 => "widgets.day.afternoon",
        _ => "widgets.day.evening",
    };
    let mut rows = Rows::titled(&t(greeting));
    // Without a forecast the card is still worth it: no city in the settings, or no internet.
    if data["weather"].is_object() {
        rows = weather::summary(rows, &data["weather"], t);
    }
    let agenda = data["agenda"].as_array().filter(|agenda| !agenda.is_empty());
    rows = match agenda {
        Some(agenda) => rows.row("agenda", json!({ "component": "Timeline", "items": agenda.iter().map(|one| event(one, now)).collect::<Vec<_>>() })),
        None => rows.caption("agenda", &t("widgets.day.free")),
    };
    let quotes: Vec<&Value> = data["quotes"].as_array().into_iter().flatten().take(QUOTES_SHOWN).collect();
    if !quotes.is_empty() {
        rows = rows.beside("quotes", quotes.into_iter().map(quote).collect());
    }
    Some(OwnCard { id: "day".into(), components: rows.done(), data: json!({}), stays: Stays::For(SECONDS_ON_SCREEN), presses: Vec::new() })
}

/// `HH:MM` sorts as text. What has no time lasts the whole day.
fn event(event: &Value, now: &str) -> Value {
    let past = event["time"].as_str().is_some_and(|time| !time.is_empty() && time < now);
    json!({ "title": event["title"], "time": event["time"], "state": if past { "done" } else { "todo" } })
}

fn quote(quote: &Value) -> Value {
    let change = quote["changePercent"].as_f64();
    let unit = quote["unit"].as_str().unwrap_or_default();
    let mut args = json!({ "value": quote["price"], "decimals": 2 });
    let call = if unit == "points" { "formatNumber" } else { "formatCurrency" };
    if unit != "points" {
        args["currency"] = json!(unit);
    }
    let mut stat = json!({ "component": "Stat", "label": quote["name"], "value": { "@call": call, "args": args }, "weight": 1 });
    if let Some(change) = change {
        let sign = if change < 0.0 { "-" } else { "+" };
        stat["hint"] = json!({ "@call": "formatString", "args": { "value": format!("{sign}${{formatNumber(value:{:.2}, decimals:2)}}%", change.abs()) } });
        stat["tone"] = json!(if change < 0.0 { "danger" } else { "ok" });
    }
    stat
}
