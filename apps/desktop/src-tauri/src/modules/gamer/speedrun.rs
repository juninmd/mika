//! `game_knowledge` action=records: the best times of a game on speedrun.com (CC BY-NC 4.0, so the site is always
//! named). Only the name of the game leaves the computer.

use serde_json::{json, Value};

use super::closest_name::closest;
use super::guide::without_one;
use super::web_facts::{fail, get};
use crate::config::store::ConfigStore;
use crate::modules::browser::{clean_text, encode_uri_component, label_untrusted_content};

const SITE: &str = "speedrun.com";
const API: &str = "https://www.speedrun.com/api/v1";
const PAGES: &str = "https://www.speedrun.com/";
const MAX_NAME: usize = 100;
const SHOWN: usize = 6;

pub(super) async fn answer(store: &ConfigStore, game: &str) -> Value {
    match records(store, game).await {
        Ok(data) => json!({ "success": true, "data": data }),
        Err(problem) => problem,
    }
}

async fn records(store: &ConfigStore, asked: &str) -> Result<Value, Value> {
    let asked: String = asked.chars().take(MAX_NAME).collect();
    let found = get(store, SITE, &format!("{API}/games?name={}&max=20", encode_uri_component(without_one(&asked)))).await?;
    let games = found["data"].as_array().into_iter().flatten().filter_map(|one| Some((one, one["names"]["international"].as_str()?))).collect();
    let (game, name, is_the_asked) = closest(games, &asked).ok_or_else(|| fail("not_found", format!("speedrun.com has no game called \"{asked}\"")))?;
    let id = game["id"].as_str().unwrap_or_default();
    let list = get(store, SITE, &format!("{API}/games/{}/records?top=1&scope=full-game&miscellaneous=no&max=20&embed=category,players", encode_uri_component(id))).await?;
    let records: Vec<Value> = list["data"].as_array().into_iter().flatten().filter_map(record).take(SHOWN).collect();
    if records.is_empty() {
        return Err(fail("not_found", format!("no one has a time in {name} on speedrun.com yet")));
    }
    let mut data = json!({ "name": name, "records": records, "page": game["weblink"].as_str().filter(|page| page.starts_with(PAGES)).unwrap_or(PAGES), "source": SITE, "origin": label_untrusted_content(SITE, "the names were written by who plays") });
    if !is_the_asked {
        data["warning"] = json!(format!("there is no game with exactly the name asked: this is \"{name}\". Say which one it is."));
    }
    Ok(data)
}

fn record(board: &Value) -> Option<Value> {
    let run = &board["runs"].as_array()?.first()?["run"];
    let players: Vec<String> = board["players"]["data"].as_array()?.iter().filter_map(|one| one["names"]["international"].as_str().or(one["name"].as_str())).map(clean_text).collect();
    let page = [&run["weblink"], &board["weblink"]].into_iter().filter_map(Value::as_str).find(|page| page.starts_with(PAGES))?;
    Some(json!({
        "category": clean_text(board["category"]["data"]["name"].as_str()?),
        "time": clock(run["times"]["primary_t"].as_f64().filter(|time| *time > 0.0)?),
        "by": players.join(", "),
        "date": run["date"],
        "page": page,
    }))
}

/// "1:37:16.372", and "24:44" where no one counts thousandths.
fn clock(seconds: f64) -> String {
    let thousandths = (seconds * 1000.0).round() as u64;
    let (whole, rest) = (thousandths / 1000, thousandths % 1000);
    let (hours, minutes, seconds) = (whole / 3600, whole / 60 % 60, whole % 60);
    let time = if hours > 0 { format!("{hours}:{minutes:02}:{seconds:02}") } else { format!("{minutes}:{seconds:02}") };
    if rest > 0 { format!("{time}.{rest:03}") } else { time }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_time_reads_as_on_a_clock() {
        assert_eq!([5836.372, 1484.0, 9.05].map(clock), ["1:37:16.372", "24:44", "0:09.050"]);
    }

    #[test]
    fn a_category_without_a_run_is_left_out_and_a_guest_has_a_name_too() {
        let board = |runs: Value| json!({ "runs": runs, "weblink": "https://www.speedrun.com/x", "category": { "data": { "name": "Any%" } }, "players": { "data": [{ "names": { "international": "ana" } }, { "rel": "guest", "name": "Bia" }] } });
        assert!(record(&board(json!([]))).is_none());
        let run = json!([{ "run": { "times": { "primary_t": 61 }, "date": "2026-10-18", "weblink": "javascript:alert(1)" } }]);
        assert_eq!(record(&board(run)).unwrap(), json!({ "category": "Any%", "time": "1:01", "by": "ana, Bia", "date": "2026-10-18", "page": "https://www.speedrun.com/x" }));
    }
}
