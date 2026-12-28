//! "Quanto tá o jogo?": the price of the store with its discount, pictures and the page. And what is new in it.

use serde_json::{json, Value};

use super::draw::{plain, Button, Rows};
use super::Translate;
use crate::modules::browser::without_untrusted_label;
use crate::modules::widgets::own::{OwnCard, Stays};

const SECONDS_ON_SCREEN: u64 = 120;

pub(super) fn card(data: &Value, t: Translate) -> Option<OwnCard> {
    let name = data["name"].as_str()?;
    let mut rows = Rows::titled(name);
    if let Some(pictures) = data["pictures"].as_array().filter(|list| !list.is_empty()) {
        rows = rows.row("pictures", json!({ "component": "Gallery", "images": pictures }));
    }
    rows = rows.row("price", price(data, t));
    let about = without_untrusted_label(data["about"].as_str().unwrap_or_default());
    if !about.is_empty() {
        rows = rows.text("about", &plain(about));
    }
    let facts: Vec<Value> = [("genres", &data["genres"]), ("released", &data["released"])]
        .into_iter()
        .filter_map(|(key, value)| Some(json!({ "label": t(&format!("widgets.store.{key}")), "value": value.as_str().filter(|text| !text.is_empty())? })))
        .chain(data["playingNow"].as_u64().map(|count| json!({ "label": t("widgets.store.playing"), "value": { "@call": "formatNumber", "args": { "value": count, "decimals": 0 } } })))
        .chain(data["metacritic"].as_u64().map(|score| json!({ "label": "Metacritic", "value": score })))
        .collect();
    if !facts.is_empty() {
        rows = rows.row("facts", json!({ "component": "Details", "items": facts }));
    }
    let context = json!({ "action": "news", "appId": data["appId"], "query": name });
    let news = Button { name: "news", label: t("widgets.store.askNews"), context };
    Some(finished("store", with_page(rows, data, t).buttons(&[news])))
}

pub(super) fn news(data: &Value, t: Translate) -> Option<OwnCard> {
    let items: Vec<Value> = data["news"].as_array()?.iter().filter_map(headline).collect();
    if items.is_empty() {
        return None;
    }
    let rows = Rows::titled(&t("widgets.store.news").replace("{{name}}", data["name"].as_str()?));
    let rows = items.into_iter().enumerate().fold(rows, |rows, (index, item)| rows.row(&format!("news{index}"), item));
    Some(finished("news", with_page(rows, data, t)))
}

fn finished(id: &str, rows: Rows) -> OwnCard {
    OwnCard { id: id.into(), components: rows.done(), data: json!({}), stays: Stays::For(SECONDS_ON_SCREEN), presses: Vec::new() }
}

fn price(data: &Value, t: Translate) -> Value {
    let said = |key: &str| json!({ "component": "Price", "value": t(key) });
    match data["price"].as_str() {
        Some(price) => {
            let mut component = json!({ "component": "Price", "value": price });
            if let (Some(was), Some(off)) = (data["was"].as_str(), data["discountPercent"].as_u64()) {
                component["was"] = json!(was);
                component["hint"] = json!(t("widgets.store.off").replace("{{percent}}", &off.to_string()));
            }
            component
        }
        None if data["free"] == true => said("widgets.store.free"),
        None if data["comingSoon"] == true => said("widgets.store.soon"),
        None => said("widgets.store.noPrice"),
    }
}

fn headline(item: &Value) -> Option<Value> {
    let mut row = super::search::source(item)?;
    row["subtitle"] = item["from"].clone();
    row["detail"] = json!({ "@call": "formatDate", "args": { "value": item["date"], "format": "d MMM" } });
    row["icon"] = json!("info");
    Some(row)
}

fn with_page(rows: Rows, data: &Value, t: Translate) -> Rows {
    match super::search::source(&json!({ "url": data["page"], "title": t("widgets.store.page") })) {
        Some(page) => rows.row("page", page),
        None => rows,
    }
}
