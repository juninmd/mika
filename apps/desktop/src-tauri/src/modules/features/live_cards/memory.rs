//! The memory of the computer is running out: how much is in use, by whom, and a way out.

use serde_json::{json, Value};

use super::draw::{Button, Rows};
use super::Translate;
use crate::modules::widgets::own::{OwnCard, Press, Stays};

pub(super) fn card(alert: &Value, t: Translate) -> OwnCard {
    let tone = if alert["level"] == "critical" { "danger" } else { "warn" };
    let programs: Vec<Value> = alert["top"].as_array().into_iter().flatten().map(|one| json!({ "label": one["name"], "value": one["memory"] })).collect();
    let mut rows = Rows::titled(&t("widgets.memory.title")).row("used", json!({ "component": "Gauge", "label": t("widgets.memory.used"), "value": alert["usedPercent"], "unit": "%", "tone": tone }));
    if !programs.is_empty() {
        rows = rows.row("programs", json!({ "component": "Details", "items": programs }));
    }
    let mut buttons = vec![Button::new("later", t("widgets.memory.later"))];
    let mut presses = vec![("later", Press::Close)];
    if let Some(name) = alert["closable"].as_str() {
        buttons.insert(0, Button::new("close", t("widgets.memory.close").replace("{{app}}", name)));
        presses.push(("close", Press::Run { tool: "desktop", args: json!({ "action": "close", "target": name }) }));
    }
    OwnCard { id: "memory".into(), components: rows.buttons(&buttons).done(), data: json!({}), stays: Stays::UntilClosed, presses }
}
