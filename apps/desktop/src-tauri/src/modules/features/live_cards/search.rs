//! "Pesquisa sobre X": where she read it, each source a click away.

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;

use serde_json::{json, Value};

use super::draw::Rows;
use super::Translate;
use crate::config::store::ConfigStore;
use crate::modules::widgets::own::{self, OwnCard, Stays};
use crate::modules::widgets::pictures;

pub(super) const ID: &str = "search";
const MAX_SOURCES: usize = 5;
const PICTURES_OF_A_SEARCH: usize = 3;
const PAGES_OF_PICTURES: usize = 3;
const MAX_TITLE_CHARS: usize = 90;
const SECONDS_ON_SCREEN: u64 = 90;

pub(super) fn card(data: &Value, t: Translate) -> Option<OwnCard> {
    let sources: Vec<Value> = data["results"].as_array()?.iter().filter_map(with_what_it_says).take(MAX_SOURCES).collect();
    if sources.is_empty() {
        return None;
    }
    let mut rows = Rows::titled(data["query"].as_str().unwrap_or_default());
    if let Some(pictures) = data["pictures"].as_array().filter(|list| !list.is_empty()) {
        rows = rows.row("pictures", json!({ "component": "Gallery", "images": pictures }));
    }
    for (index, source) in sources.into_iter().enumerate() {
        rows = rows.row(&format!("source{index}"), source);
    }
    let components = rows.caption("note", &t("widgets.search.note")).done();
    Some(OwnCard { id: ID.into(), components, data: json!({}), stays: Stays::For(SECONDS_ON_SCREEN), presses: Vec::new() })
}

/// "Me dá uma imagem do G-Man": the pictures, and the pages they came from. Stays: it was asked for to be looked at.
pub(super) fn pictures(data: &Value, t: Translate) -> Option<OwnCard> {
    let found = data["pictures"].as_array().filter(|list| !list.is_empty())?;
    let caption = |one: &Value| crate::modules::browser::without_untrusted_label(one["caption"].as_str().unwrap_or_default()).to_string();
    let images: Vec<Value> = found.iter().map(|one| json!({ "url": one["url"], "caption": caption(one) })).collect();
    let mut rows = Rows::titled(data["query"].as_str().unwrap_or_default()).row("pictures", json!({ "component": "Gallery", "images": images }));
    let pages = found.iter().filter_map(|one| source(&json!({ "title": one["caption"], "url": one["page"] })));
    for (index, page) in pages.take(PAGES_OF_PICTURES).enumerate() {
        rows = rows.row(&format!("source{index}"), page);
    }
    let components = rows.caption("note", &t("widgets.search.note")).done();
    Some(OwnCard { id: "pictures".into(), components, data: json!({}), stays: Stays::UntilClosed, presses: Vec::new() })
}

/// A few pictures of what was searched, on its card if it is still up. They come after the results: she does not
/// wait for them to speak.
pub(super) fn illustrate(store: Arc<ConfigStore>, data: Value) {
    static LAST: AtomicU64 = AtomicU64::new(0);
    let turn = LAST.fetch_add(1, Ordering::Relaxed) + 1;
    tauri::async_runtime::spawn(async move {
        let mut data = data;
        let found = pictures::of(&store, data["query"].as_str().unwrap_or_default(), "", PICTURES_OF_A_SEARCH).await.unwrap_or_default();
        if found.is_empty() || LAST.load(Ordering::Relaxed) != turn {
            return;
        }
        data["pictures"] = found.into_iter().map(|one| json!({ "url": one.address, "caption": one.title })).collect();
        let locale = crate::config::locale::app_locale(&store);
        let drawn = card(&data, &|key| crate::modules::settings::t(key, &locale)).map_or(Ok(()), own::refresh);
        if let Err(error) = drawn {
            log::warn!("live_cards: the pictures of a search were not drawn: {error}");
        }
    });
}

fn with_what_it_says(result: &Value) -> Option<Value> {
    let mut row = source(result)?;
    let says = crate::modules::browser::without_untrusted_label(result["snippet"].as_str().unwrap_or_default());
    if !says.is_empty() {
        row["subtitle"] = json!(format!("{} · {says}", row["subtitle"].as_str().unwrap_or_default()));
    }
    Some(row)
}

pub(super) fn source(result: &Value) -> Option<Value> {
    let address = result["url"].as_str()?;
    let url = url::Url::parse(address).ok().filter(|url| matches!(url.scheme(), "http" | "https"))?;
    let host = url.host_str()?.trim_start_matches("www.").to_string();
    let title = crate::modules::browser::without_untrusted_label(result["title"].as_str().unwrap_or_default());
    let title: String = if title.is_empty() { host.clone() } else { title.chars().take(MAX_TITLE_CHARS).collect() };
    let open = json!({ "functionCall": { "@call": "openUrl", "args": { "url": address } } });
    Some(json!({ "component": "ListItem", "title": title, "subtitle": host, "icon": "globe", "action": open }))
}
