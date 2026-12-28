//! "Pesquisa sobre X": where she read it, each source a click away.

use serde_json::{json, Value};

use super::draw::Rows;
use super::Translate;
use crate::modules::widgets::own::{OwnCard, Stays};

const MAX_SOURCES: usize = 5;
const MAX_TITLE_CHARS: usize = 90;
const SECONDS_ON_SCREEN: u64 = 90;

pub(super) fn card(data: &Value, t: Translate) -> Option<OwnCard> {
    let sources: Vec<Value> = data["results"].as_array()?.iter().filter_map(source).take(MAX_SOURCES).collect();
    if sources.is_empty() {
        return None;
    }
    let mut rows = Rows::titled(data["query"].as_str().unwrap_or_default());
    for (index, source) in sources.into_iter().enumerate() {
        rows = rows.row(&format!("source{index}"), source);
    }
    let components = rows.caption("note", &t("widgets.search.note")).done();
    Some(OwnCard { id: "search".into(), components, data: json!({}), stays: Stays::For(SECONDS_ON_SCREEN), presses: Vec::new() })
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
