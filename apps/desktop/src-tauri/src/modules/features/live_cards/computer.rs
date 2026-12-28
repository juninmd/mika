//! "Meu PC tá pesado?": what is in use right now. And what Mika does by herself, on the clock.

use chrono::{Local, TimeZone};
use serde_json::{json, Value};

use super::draw::Rows;
use super::Translate;
use crate::modules::widgets::own::{OwnCard, Stays};

const SECONDS_ON_SCREEN: u64 = 45;
const ROUTINES_SHOWN: usize = 8;
/// From here on the owner feels it.
const HIGH: f64 = 85.0;

pub(super) fn health(data: &Value, t: Translate) -> Option<OwnCard> {
    let machine = &data["machine"];
    let (used, total) = (machine["memoryUsedMB"].as_f64()?, machine["memoryTotalMB"].as_f64().filter(|total| *total > 0.0)?);
    let gauge = |key: &str, percent: f64| json!({ "component": "Gauge", "label": t(key), "value": percent.round(), "unit": "%", "tone": if percent >= HIGH { "warn" } else { "ok" } });
    let gigabytes = |megabytes: f64| format!("{:.1}", megabytes / 1024.0);
    let mut facts = vec![json!({ "label": t("widgets.pc.memory"), "value": format!("{} / {} GB", gigabytes(used), gigabytes(total)) })];
    if let Some(up) = machine["uptimeSeconds"].as_u64() {
        facts.push(json!({ "label": t("widgets.pc.uptime"), "value": lasting(up) }));
    }
    let rows = Rows::titled(&t("widgets.pc.title"))
        .beside("gauges", vec![gauge("widgets.pc.memory", 100.0 * used / total), gauge("widgets.pc.cpu", machine["cpuUsagePercent"].as_f64()?)])
        .row("facts", json!({ "component": "Details", "items": facts }));
    Some(OwnCard { id: "pc".into(), components: rows.done(), data: json!({}), stays: Stays::For(SECONDS_ON_SCREEN), presses: Vec::new() })
}

fn lasting(seconds: u64) -> String {
    let (days, hours, minutes) = (seconds / 86_400, seconds % 86_400 / 3600, seconds % 3600 / 60);
    if days > 0 { format!("{days}d {hours}h") } else { format!("{hours}h {minutes}min") }
}

pub(super) fn routines(data: &Value, t: Translate) -> Option<OwnCard> {
    let routines = data["routines"].as_array().filter(|list| !list.is_empty())?;
    let rows = routines.iter().take(ROUTINES_SHOWN).enumerate().fold(Rows::titled(&t("widgets.routines.title")), |rows, (index, one)| {
        let next = one["nextRunAt"].as_i64().filter(|_| one["enabled"] == true).and_then(|at| Local.timestamp_millis_opt(at).earliest());
        // One for a single time is turned off after it runs: it is over, not waiting.
        let stopped = if one["kind"] == "once" && one["nextRunAt"].is_null() { "widgets.routines.done" } else { "widgets.routines.paused" };
        let detail = next.map_or_else(|| json!(t(stopped)), |at| json!({ "@call": "formatDate", "args": { "value": at.to_rfc3339(), "format": "d MMM, HH:mm" } }));
        rows.row(&format!("routine{index}"), json!({ "component": "ListItem", "title": one["name"], "subtitle": one["prompt"], "detail": detail, "icon": "bell" }))
    });
    Some(OwnCard { id: "routines".into(), components: rows.done(), data: json!({}), stays: Stays::For(SECONDS_ON_SCREEN), presses: Vec::new() })
}
