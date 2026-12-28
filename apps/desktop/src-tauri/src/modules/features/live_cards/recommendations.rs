//! "Indica um anime": what she suggests, to answer with one click.

use serde_json::{json, Value};

use super::draw::{Button, Rows};
use super::Translate;
use crate::modules::widgets::own::{OwnCard, Stays};

const MAX_SHOWN: usize = 5;

pub(super) fn card(data: &Value, t: Translate) -> Option<OwnCard> {
    let suggestions: Vec<&Value> = data["recommendations"].as_array()?.iter().filter(|one| one["title"].is_string()).take(MAX_SHOWN).collect();
    let titles: Vec<&str> = suggestions.iter().filter_map(|one| one["title"].as_str()).collect();
    if titles.is_empty() {
        return None;
    }
    let mut rows = Rows::titled(&t("widgets.suggestions.title"));
    for (index, one) in suggestions.iter().enumerate() {
        let mut item = json!({ "component": "ListItem", "title": one["title"], "subtitle": one["reason"].as_str().unwrap_or_default() });
        if let Some(rating) = one["rating"].as_f64() {
            item["detail"] = json!(format!("{rating}/10"));
        }
        rows = rows.row(&format!("suggestion{index}"), item);
    }
    let context = json!({ "type": data["type"], "titles": titles });
    let button = |name, key: &str| Button { name, label: t(key), context: context.clone() };
    let components = rows.buttons(&[button("others", "widgets.suggestions.others"), button("seen", "widgets.suggestions.seen")]).done();
    Some(OwnCard { id: "suggestions".into(), components, data: json!({}), stays: Stays::UntilClosed, presses: Vec::new() })
}
