//! "Onde acho a espada?": what the wikis of the game say, the map with the place marked, pictures and the
//! numbers of the item. Stays until closed: who asked is playing, and looks at it more than once.

use serde_json::{json, Value};

use super::draw::{plain, Button, Rows};
use super::Translate;
use crate::modules::widgets::own::{OwnCard, Stays};

pub(super) fn card(data: &Value, t: Translate) -> Option<OwnCard> {
    let (game, query) = (data["game"].as_str()?, data["query"].as_str().unwrap_or_default());
    let title = data["topic"].as_str().filter(|topic| !topic.is_empty()).unwrap_or(if query.is_empty() { game } else { query });
    let parts = [("answer", answer(data)), ("map", map(data, t)), ("pictures", pictures(data).filter(|_| more_than_shown(data))), ("details", details(data, query))];
    let mut tabs: Vec<(String, Rows)> = parts.into_iter().filter_map(|(name, rows)| Some((t(&format!("widgets.game.{name}")), rows?))).collect();
    let rows = Rows::titled(title);
    let rows = if title == game { rows } else { rows.caption("game", &plain(game)) };
    let rows = match tabs.len() {
        0 => return None,
        1 => rows.group("only", tabs.remove(0).1),
        _ => rows.tabs("tabs", tabs),
    };
    let rows = sources(rows, data).buttons(&buttons(data, game, query, t));
    Some(OwnCard { id: "game".into(), components: rows.done(), data: json!({}), stays: Stays::UntilClosed, presses: Vec::new() })
}

fn listed<'a>(data: &'a Value, name: &str) -> Option<&'a Vec<Value>> {
    data[name].as_array().filter(|list| !list.is_empty())
}

fn written<'a>(data: &'a Value, name: &str) -> Option<&'a str> {
    data[name].as_str().filter(|text| !text.is_empty())
}

fn answer(data: &Value) -> Option<Rows> {
    let text = plain(written(data, "answer")?);
    // What it looks like comes with the words: behind a tab, nobody knew there was a picture.
    let shown = listed(data, "pictures").map(|all| json!({ "component": "Gallery", "images": [all[0]] }));
    let mut rows = shown.into_iter().fold(Rows::default(), |rows, first| rows.row("shown", first)).text("answer", &text);
    if let Some(steps) = listed(data, "steps") {
        rows = rows.row("steps", json!({ "component": "Walkthrough", "steps": steps }));
    }
    let sides: Vec<_> = [("weak", "weakTo"), ("resists", "resists")].into_iter().filter_map(|(side, name)| Some((side, listed(data, name)?))).collect();
    if !sides.is_empty() {
        let mut matchup = json!({ "component": "Matchup" });
        sides.into_iter().for_each(|(side, traits)| matchup[side] = json!(traits));
        rows = rows.row("matchup", matchup);
    }
    if let Some(tips) = listed(data, "tips") {
        let tips: Vec<String> = tips.iter().filter_map(Value::as_str).map(|tip| format!("• {}", plain(tip))).collect();
        rows = rows.text("tips", &tips.join("\n"));
    }
    if let Some(spoiler) = written(data, "spoiler") {
        rows = rows.row("spoiler", json!({ "component": "Spoiler", "text": spoiler }));
    }
    Some(rows)
}

fn map(data: &Value, t: Translate) -> Option<Rows> {
    let map = data["map"].as_object()?;
    let title = map["title"].as_str()?;
    let rows = Rows::default().row("map", json!({ "component": "GameMap", "image": map["image"], "title": title, "markers": map["markers"] }));
    // The page names these places; that the thing itself is there, only the page can say.
    let note = if map["placesOfThePage"] == true { t("widgets.game.placesNamed") } else { plain(title) };
    Some(rows.caption("map_note", &note))
}

/// The first is beside the answer already.
fn more_than_shown(data: &Value) -> bool {
    written(data, "answer").is_none() || data["pictures"].as_array().is_some_and(|all| all.len() > 1)
}

fn pictures(data: &Value) -> Option<Rows> {
    Some(Rows::default().row("pictures", json!({ "component": "Gallery", "images": listed(data, "pictures")? })))
}

fn details(data: &Value, query: &str) -> Option<Rows> {
    let mut item = json!({ "component": "ItemCard", "name": query, "facts": listed(data, "facts")? });
    if let Some(address) = data["pictures"][0]["url"].as_str() {
        item["image"] = json!(address);
    }
    Some(Rows::default().row("details", item))
}

fn sources(rows: Rows, data: &Value) -> Rows {
    let pages = data["sources"].as_array().into_iter().flatten().filter_map(super::search::source);
    pages.enumerate().fold(rows, |rows, (index, page)| rows.row(&format!("source{index}"), page))
}

/// Both are answers to Mika, who knows how to go on: the place on a map gives a nudge away, so it is asked for.
fn buttons(data: &Value, game: &str, query: &str, t: Translate) -> Vec<Button> {
    let asks = |name, label: &str, context| Button { name, label: t(label), context };
    let more = data["moreHelp"].as_str().map(|level| asks("more_help", "widgets.game.moreHelp", json!({ "action": "ask", "game": game, "topic": data["topic"], "query": query, "helpLevel": level })));
    let on_map = (data["mapHidden"] == true).then(|| asks("on_map", "widgets.game.onMap", json!({ "action": "map", "game": game, "query": query })));
    more.into_iter().chain(on_map).collect()
}
