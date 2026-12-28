//! What the owner plays: the games of the Steam library, each one a click away from opening, and the hours.

use base64::Engine as _;
use serde_json::{json, Value};

use super::draw::Rows;
use super::Translate;
use crate::modules::widgets::own::{OwnCard, Press, Stays};
use crate::modules::widgets::pictures;

const SECONDS_ON_SCREEN: u64 = 90;
/// The buttons of a card have fixed names: one for each game shown.
const OPEN: [&str; 6] = ["open0", "open1", "open2", "open3", "open4", "open5"];
const GAMES_RANKED: usize = 5;

pub(super) fn library(args: &Value, data: &Value, t: Translate) -> Option<OwnCard> {
    let games = data["games"].as_array().filter(|games| !games.is_empty())?;
    let title = if args["mode"] == "recent" { "widgets.play.recent" } else { "widgets.play.library" };
    let mut rows = Rows::titled(&t(title));
    let mut presses = Vec::new();
    for (index, (name, game)) in OPEN.into_iter().zip(games).enumerate() {
        let played = game["playtime"].as_str().or_else(|| game["playtime2weeks"].as_str()).unwrap_or_default();
        let mut row = json!({ "component": "ListItem", "title": game["name"], "subtitle": played, "icon": "play" });
        if let Some(art) = game["art"].as_str().and_then(kept) {
            row["image"] = json!(art);
        }
        if let Some(app_id) = game["appId"].as_str().filter(|_| game["installed"] == true) {
            row["action"] = json!({ "event": { "name": name, "userMessage": t("widgets.steam.open"), "context": {} } });
            presses.push((name, Press::Run { tool: "steam", args: json!({ "action": "library", "mode": "open", "query": app_id }) }));
        }
        rows = rows.row(&format!("game{index}"), row);
    }
    if !presses.is_empty() {
        rows = rows.caption("hint", &t("widgets.play.clickToOpen"));
    }
    Some(OwnCard { id: "library".into(), components: rows.done(), data: json!({}), stays: Stays::For(SECONDS_ON_SCREEN), presses })
}

/// The art of the disk is bigger than a card may be: it goes by the name of a kept picture.
fn kept(art: &str) -> Option<String> {
    let (_, encoded) = art.split_once(";base64,")?;
    let bytes = base64::engine::general_purpose::STANDARD.decode(encoded).ok()?;
    pictures::keep(&bytes).ok()
}

/// The hours of the week, and of today. Not where someone else is looking, as the day.
pub(super) fn hours(data: &Value, t: Translate) -> Option<OwnCard> {
    let (today, week) = (&data["today"], &data["last7Days"]);
    let games = ranked(&week["byGame"]).filter(|_| data["passengerMode"] != true)?;
    let stat = |key: &str, one: &Value| json!({ "component": "Stat", "weight": 1, "label": t(key), "value": one["totalDuration"] });
    let rows = Rows::titled(&t("widgets.play.hours"))
        .beside("totals", vec![stat("widgets.play.today", today), stat("widgets.play.week", week)])
        .row("games", games);
    Some(passing("hours", rows))
}

/// "O que fizemos hoje?". Not where someone else is looking: the passenger mode keeps the day to itself.
pub(super) fn day(data: &Value, t: Translate) -> Option<OwnCard> {
    let games = ranked(&data["byGame"]).filter(|_| data["passengerMode"] != true)?;
    let stat = |key: &str, value: &Value| json!({ "component": "Stat", "weight": 1, "label": t(key), "value": value });
    let mut rows = Rows::titled(&t("widgets.play.day"))
        .beside("totals", vec![stat("widgets.play.today", &data["totalDuration"]), stat("widgets.play.streak", &data["currentStreakDays"])])
        .row("games", games);
    let won: Vec<Value> = data["achievements"].as_array().into_iter().flatten().take(GAMES_RANKED).map(|one| json!({ "title": one["description"], "detail": one["game"], "state": "done" })).collect();
    if !won.is_empty() {
        rows = rows.row("won", json!({ "component": "Timeline", "items": won }));
    }
    Some(passing("hours", rows))
}

fn ranked(by_game: &Value) -> Option<Value> {
    let games: Vec<Value> = by_game.as_array()?.iter().take(GAMES_RANKED).map(|one| json!({ "title": one["game"], "value": one["duration"] })).collect();
    (!games.is_empty()).then(|| json!({ "component": "Ranking", "items": games }))
}

fn passing(id: &str, rows: Rows) -> OwnCard {
    OwnCard { id: id.into(), components: rows.done(), data: json!({}), stays: Stays::For(SECONDS_ON_SCREEN), presses: Vec::new() }
}
