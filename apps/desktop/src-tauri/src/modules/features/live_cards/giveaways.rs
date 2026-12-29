//! "Que jogo tá de graça?": each one a click away from where to get it, and the last day.

use serde_json::{json, Value};

use super::draw::Rows;
use super::search::source;
use super::Translate;
use crate::modules::widgets::own::{OwnCard, Stays};

const SECONDS_ON_SCREEN: u64 = 120;

pub(super) fn card(data: &Value, t: Translate) -> Option<OwnCard> {
    let games: Vec<Value> = data["games"].as_array()?.iter().filter_map(row).collect();
    if games.is_empty() {
        return None;
    }
    let has_a_day = games.iter().any(|game| !game["detail"].is_null());
    let mut rows = Rows::titled(&t("widgets.freeGames.title"));
    for (index, game) in games.into_iter().enumerate() {
        rows = rows.row(&format!("game{index}"), game);
    }
    if has_a_day {
        rows = rows.caption("days", &t("widgets.freeGames.lastDay"));
    }
    rows = rows.row("all", source(&json!({ "url": data["page"], "title": t("widgets.source").replace("{{source}}", data["source"].as_str()?) }))?);
    Some(OwnCard { id: "free-games".into(), components: rows.done(), data: json!({}), stays: Stays::For(SECONDS_ON_SCREEN), presses: Vec::new() })
}

fn row(game: &Value) -> Option<Value> {
    let mut row = source(&json!({ "url": game["page"], "title": game["name"] }))?;
    let about: Vec<&str> = [&game["store"], &game["usualPrice"]].into_iter().filter_map(Value::as_str).collect();
    row["subtitle"] = json!(about.join(" · "));
    row["icon"] = json!("play");
    if game["lastDay"].is_string() {
        row["detail"] = json!({ "@call": "formatDate", "args": { "value": game["lastDay"], "format": "d MMM" } });
    }
    Some(row)
}
