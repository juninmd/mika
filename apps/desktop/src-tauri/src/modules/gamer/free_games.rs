//! `game_knowledge` action=free: the PC games being given away right now, as GamerPower lists them. Nothing about
//! the owner goes in the request.

use chrono::{DateTime, Days, Local, NaiveDateTime, TimeZone};
use serde_json::{json, Value};

use super::web_facts::{fail, get};
use crate::config::store::ConfigStore;
use crate::modules::browser::{clean_text, label_untrusted_content};

const SITE: &str = "GamerPower";
const LIST: &str = "https://www.gamerpower.com/api/giveaways?type=game&platform=pc";
const PAGES: &str = "https://www.gamerpower.com/";
const SHOWN: usize = 6;
/// Where most people already have an account, and a game stays in the library.
const STORES: [&str; 5] = ["Epic Games Store", "Steam", "GOG", "Ubisoft", "Battle.net"];

pub(super) async fn answer(store: &ConfigStore) -> Value {
    let list = match get(store, SITE, LIST).await {
        Ok(list) => list,
        Err(problem) => return problem,
    };
    let games = to_get(&list, Local::now());
    if games.is_empty() {
        return fail("not_found", "no PC game is being given away now");
    }
    json!({ "success": true, "data": {
        "games": games,
        "total": list.as_array().map(Vec::len),
        "page": PAGES,
        "source": SITE,
        "origin": label_untrusted_content("gamerpower", "the names were written by others"),
    } })
}

/// The known stores first, then the ones that cost more.
fn to_get(list: &Value, now: DateTime<Local>) -> Vec<Value> {
    let mut games: Vec<(bool, f64, Value)> = list.as_array().into_iter().flatten().filter_map(|one| game(one, now)).collect();
    games.sort_by(|a, b| b.0.cmp(&a.0).then(b.1.total_cmp(&a.1)));
    games.into_iter().take(SHOWN).map(|(_, _, game)| game).collect()
}

fn game(one: &Value, now: DateTime<Local>) -> Option<(bool, f64, Value)> {
    let title = clean_text(one["title"].as_str()?);
    // "Alien: Isolation (Epic Games) Giveaway"
    let (name, place) = title.rsplit_once(" (").map_or((title.trim_end_matches(" Giveaway"), None), |(name, rest)| (name, rest.split(')').next()));
    let page = one["gamerpower_url"].as_str().filter(|page| page.starts_with(PAGES))?;
    let platforms = one["platforms"].as_str().unwrap_or_default();
    let known = STORES.into_iter().find(|store| platforms.contains(store));
    let until = one["end_date"].as_str().and_then(|end| NaiveDateTime::parse_from_str(end, "%Y-%m-%d %H:%M:%S").ok()).and_then(|end| Local.from_local_datetime(&end).earliest());
    // The list does not say of which time zone the hour is.
    if one["status"] != "Active" || until.is_some_and(|until| until.checked_add_days(Days::new(1)).is_some_and(|over| over < now)) {
        return None;
    }
    let worth = one["worth"].as_str().filter(|worth| worth.starts_with('$'));
    let price = worth.and_then(|worth| worth[1..].parse().ok()).unwrap_or_default();
    let game = json!({ "name": name, "store": known.or(place), "usualPrice": worth.map(|worth| format!("US{worth}")), "lastDay": until.map(|until| until.to_rfc3339()), "page": page });
    Some((known.is_some(), price, game))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn giveaway(title: &str, worth: &str, platforms: &str, end: &str) -> Value {
        json!({ "title": title, "worth": worth, "platforms": platforms, "end_date": end, "status": "Active", "gamerpower_url": "https://www.gamerpower.com/x" })
    }

    #[test]
    fn a_known_store_comes_before_a_higher_price_and_what_ended_is_out() {
        let now = Local.with_ymd_and_hms(2026, 12, 28, 12, 0, 0).unwrap();
        let mut elsewhere = giveaway("Falso (Steam) Giveaway", "$99.99", "PC, Steam", "N/A");
        elsewhere["gamerpower_url"] = json!("https://outro.example/x");
        let list = json!([
            giveaway("Best Plumber (IndieGala) Giveaway", "$29.99", "PC, DRM-Free", "N/A"),
            giveaway("Bunnyhop (Epic Games) Giveaway", "$4.99", "PC, Epic Games Store", "2026-12-31 23:59:00"),
            giveaway("Dwarven Realms (Steam) Key Giveaway", "$9.99", "PC, Steam", "N/A"),
            giveaway("Acabou (Steam) Giveaway", "$59.99", "PC, Steam", "2026-12-20 23:59:00"),
            elsewhere,
            giveaway("Nunca (IndieGala) Giveaway", "$0.10", "PC", "+262142-12-31 00:00:00"),
        ]);
        let games = to_get(&list, now);
        assert_eq!(games.iter().map(|game| game["name"].as_str().unwrap()).collect::<Vec<_>>(), ["Dwarven Realms", "Bunnyhop", "Best Plumber", "Nunca"]);
        assert_eq!((games[1]["store"].as_str(), games[2]["store"].as_str()), (Some("Epic Games Store"), Some("IndieGala")));
        assert!(games[1]["lastDay"].as_str().unwrap().starts_with("2026-12-31") && games[0]["lastDay"].is_null());
    }
}
