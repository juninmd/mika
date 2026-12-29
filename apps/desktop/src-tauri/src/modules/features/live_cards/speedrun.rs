//! "Qual o recorde de Celeste?": the best time of each category, a click away from the run.

use serde_json::{json, Value};

use super::draw::Rows;
use super::search::source;
use super::Translate;
use crate::modules::widgets::own::{OwnCard, Stays};

const SECONDS_ON_SCREEN: u64 = 120;

pub(super) fn card(data: &Value, t: Translate) -> Option<OwnCard> {
    let records: Vec<Value> = data["records"].as_array()?.iter().filter_map(row).collect();
    if records.is_empty() {
        return None;
    }
    let title = t("widgets.records.title").replace("{{name}}", data["name"].as_str()?);
    let mut rows = Rows::titled(&title);
    for (index, record) in records.into_iter().enumerate() {
        rows = rows.row(&format!("record{index}"), record);
    }
    rows = rows.row("page", source(&json!({ "url": data["page"], "title": t("widgets.source").replace("{{source}}", data["source"].as_str()?) }))?);
    Some(OwnCard { id: "records".into(), components: rows.done(), data: json!({}), stays: Stays::For(SECONDS_ON_SCREEN), presses: Vec::new() })
}

fn row(record: &Value) -> Option<Value> {
    let mut row = source(&json!({ "url": record["page"], "title": record["category"] }))?;
    row["subtitle"] = record["by"].clone();
    row["detail"] = record["time"].clone();
    row["icon"] = json!("star");
    Some(row)
}
