//! "Quanto falta no jogo?": achievements, hours played and the button that opens it.

use serde_json::{json, Value};

use super::draw::{plain, Button, Rows};
use super::Translate;
use crate::modules::widgets::own::{OwnCard, Press, Stays};

const SECONDS_ON_SCREEN: u64 = 60;
const LATEST: usize = 3;

pub(super) fn card(data: &Value, t: Translate) -> Option<OwnCard> {
    let (unlocked, total) = (data["unlocked"].as_u64()?, data["total"].as_u64()?);
    let name = data["gameName"].as_str()?;
    let mut rows = Rows::titled(name);
    if total > 0 {
        rows = rows.row("done", json!({ "component": "Progress", "label": t("widgets.steam.achievements"), "value": unlocked, "max": total }));
        let missing = t("widgets.steam.missing").replace("{{count}}", &(total - unlocked).to_string());
        rows = rows.caption("missing", &missing);
    }
    let latest: Vec<Value> = data["recentlyUnlocked"].as_array().into_iter().flatten().take(LATEST).map(|one| json!({ "title": one["name"], "detail": one["description"], "state": "done" })).collect();
    if !latest.is_empty() {
        rows = rows.row("latest", json!({ "component": "Timeline", "items": latest }));
    }
    if let Some(played) = data["playtime"].as_str().filter(|played| !played.is_empty()) {
        rows = rows.text("played", &t("widgets.steam.played").replace("{{time}}", &plain(played)));
    }
    let app_id = data["appId"].as_i64().filter(|_| data["installed"] == true);
    let open = app_id.map(|id| ("open", Press::Run { tool: "steam", args: json!({ "action": "library", "mode": "open", "query": id.to_string() }) }));
    if open.is_some() {
        rows = rows.buttons(&[Button::new("open", t("widgets.steam.open"))]);
    }
    Some(OwnCard { id: "steam".into(), components: rows.done(), data: json!({}), stays: Stays::For(SECONDS_ON_SCREEN), presses: open.into_iter().collect() })
}
