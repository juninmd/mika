//! What the model wrote, checked before it reaches the window: a surface the renderer would refuse is
//! answered to the model by name, so it can fix it in the same turn instead of telling the owner about
//! a card that never appeared. Types of each property are the renderer's job (`@a2ui/web_core`).

use std::collections::{HashMap, HashSet};

use serde_json::{json, Map, Value};

use super::records;

pub(super) const MAX_COMPONENTS: usize = 60;
const MAX_BYTES: usize = 32 * 1024;
/// Component name and the properties it requires: the basic catalog, then our own. `ActionStep` is not
/// here on purpose: only what really ran may say so (`activity.rs`).
const COMPONENTS: &[(&str, &[&str])] = &[
    ("Text", &["text"]),
    ("Image", &["url"]),
    ("Icon", &["name"]),
    ("Video", &["url"]),
    ("AudioPlayer", &["url"]),
    ("Row", &["children"]),
    ("Column", &["children"]),
    ("List", &["children"]),
    ("Card", &["child"]),
    ("Tabs", &["tabs"]),
    ("Modal", &["trigger", "content"]),
    ("Divider", &[]),
    ("Button", &["child", "action"]),
    ("TextField", &["label", "value"]),
    ("CheckBox", &["label", "value"]),
    ("ChoicePicker", &["options", "value"]),
    ("Slider", &["value", "max"]),
    ("DateTimeInput", &["value"]),
    ("Badge", &["text"]),
    ("Callout", &["text"]),
    ("ListItem", &["title"]),
    ("Details", &["items"]),
    ("Table", &["columns", "rows"]),
    ("CodeBlock", &["code"]),
    ("Stat", &["label", "value"]),
    ("Progress", &["label", "value"]),
    ("Rating", &["value"]),
    ("Timeline", &["items"]),
    ("Countdown", &["until"]),
    ("Elapsed", &["since"]),
    ("Chart", &["points"]),
    ("Checklist", &["items", "value"]),
    ("Ranking", &["items"]),
    ("ProsCons", &["pros", "cons"]),
    ("FileTree", &["paths"]),
    ("Diff", &["code"]),
    ("Donut", &["points"]),
    ("Gauge", &["label", "value"]),
    ("Heatmap", &["columns", "rows"]),
    ("Calendar", &["month"]),
    ("Weather", &["place", "temperature", "condition"]),
    ("Trip", &["from", "to"]),
    ("Scoreboard", &["home", "away", "homeScore", "awayScore"]),
    ("Price", &["value"]),
    ("Shortcuts", &["items"]),
    ("Palette", &["colors"]),
    ("Timer", &["seconds"]),
    ("Quiz", &["question", "options", "answer"]),
    ("Flashcards", &["cards"]),
    ("Gallery", &["images"]),
    ("GameMap", &["image", "markers"]),
    ("ItemCard", &["name"]),
    ("Spoiler", &["text"]),
    ("Walkthrough", &["steps"]),
    ("Matchup", &[]),
];

/// Small models send the list as a text with JSON in it. One that does not read is left for [`check`] to name.
pub(super) fn written_as_text(components: &Value) -> Value {
    components.as_str().and_then(|text| serde_json::from_str(text).ok()).unwrap_or_else(|| components.clone())
}

/// The components of an update to a card that [`check`] accepts, written the same way it writes them.
pub(super) fn modernized(components: &Value) -> Vec<Value> {
    components.as_array().into_iter().flatten().map(|component| kept_ticks(modern_bindings(component))).collect()
}

/// The components ready to publish, or what is wrong with them.
pub(super) fn check(components: &Value, data: &Value) -> Result<Value, String> {
    if components.to_string().len() + data.to_string().len() > MAX_BYTES {
        return Err(format!("the card is too big (limit {MAX_BYTES} bytes); show less"));
    }
    if !(data.is_object() || data.is_null()) {
        return Err("`data` must be an object".into());
    }
    if components.is_string() {
        return Err("`components` came as a text that is not valid JSON: send the list itself, not a text".into());
    }
    let list = components.as_array().filter(|list| !list.is_empty()).ok_or("`components` must be a non-empty flat list")?;
    if list.len() > MAX_COMPONENTS {
        return Err(format!("{} components, the limit is {MAX_COMPONENTS}; use a template with `data` for lists", list.len()));
    }
    let list = modernized(components);
    let mut children = HashMap::new();
    for component in &list {
        let id = check_one(component)?;
        records::check(component, data).map_err(|reason| format!("\"{id}\": {reason}"))?;
        if children.insert(id, references(component)).is_some() {
            return Err(format!("id \"{id}\" is used twice"));
        }
    }
    check_tree(&children)?;
    Ok(Value::Array(list))
}

fn check_one(component: &Value) -> Result<&str, String> {
    let id = component["id"].as_str().filter(|id| valid_id(id)).ok_or("every component needs an `id` of letters, digits and _")?;
    let name = component["component"].as_str().unwrap_or_default();
    let Some((_, required)) = COMPONENTS.iter().find(|(known, _)| *known == name) else {
        let known: Vec<&str> = COMPONENTS.iter().map(|(name, _)| *name).collect();
        return Err(format!("\"{id}\": unknown component \"{name}\"; use one of {}", known.join(", ")));
    };
    match required.iter().find(|property| component[**property].is_null()) {
        Some(missing) => Err(format!("\"{id}\": {name} needs `{missing}`")),
        None => Ok(id),
    }
}

fn valid_id(id: &str) -> bool {
    let mut chars = id.chars();
    chars.next().is_some_and(|c| c.is_ascii_alphabetic() || c == '_') && chars.all(|c| c.is_ascii_alphanumeric() || c == '_')
}

fn references(component: &Value) -> Vec<String> {
    let mut ids: Vec<&Value> = ["child", "trigger", "content"].iter().map(|key| &component[*key]).collect();
    match &component["children"] {
        Value::Array(children) => ids.extend(children),
        template => ids.push(&template["componentId"]),
    }
    ids.extend(component["tabs"].as_array().into_iter().flatten().map(|tab| &tab["child"]));
    ids.into_iter().filter_map(|id| id.as_str().map(str::to_string)).collect()
}

fn check_tree(children: &HashMap<&str, Vec<String>>) -> Result<(), String> {
    if !children.contains_key("root") {
        return Err("one component must have the id \"root\"".into());
    }
    for (id, ids) in children {
        if let Some(missing) = ids.iter().find(|child| !children.contains_key(child.as_str())) {
            return Err(format!("\"{id}\" points to \"{missing}\", which does not exist"));
        }
    }
    let mut done = HashSet::new();
    let mut open = HashSet::new();
    match loops("root", children, &mut open, &mut done) {
        Some(id) => Err(format!("\"{id}\" contains itself")),
        None => Ok(()),
    }
}

/// Depth is bounded by [`MAX_COMPONENTS`].
fn loops(id: &str, children: &HashMap<&str, Vec<String>>, open: &mut HashSet<String>, done: &mut HashSet<String>) -> Option<String> {
    if done.contains(id) {
        return None;
    }
    if !open.insert(id.to_string()) {
        return Some(id.to_string());
    }
    let found = children.get(id).into_iter().flatten().find_map(|child| loops(child, children, open, done));
    open.remove(id);
    done.insert(id.to_string());
    found
}

/// What is ticked needs a place in the data; a model that names none gets one, by the id of the list.
fn kept_ticks(mut component: Value) -> Value {
    if component["component"] == "Checklist" && component["value"].is_null() {
        component["value"] = json!({ "@path": format!("/{}", component["id"].as_str().unwrap_or_default()) });
    }
    component
}

/// Models trained on A2UI 0.9 write `{"path": …}` and `{"call": …}`; 1.0 spells both with an `@`.
fn modern_bindings(value: &Value) -> Value {
    match value {
        Value::Array(items) => items.iter().map(modern_bindings).collect(),
        Value::Object(fields) => {
            let renamed = match fields.len() {
                1 if fields.get("path").is_some_and(Value::is_string) => Some(("path", "@path")),
                _ if fields.get("call").is_some_and(Value::is_string) && !fields.contains_key("component") => Some(("call", "@call")),
                _ => None,
            };
            let fields = fields.iter().map(|(key, value)| match renamed {
                Some((old, new)) if key == old => (new.to_string(), modern_bindings(value)),
                _ => (key.clone(), modern_bindings(value)),
            });
            Value::Object(fields.collect::<Map<_, _>>())
        }
        other => other.clone(),
    }
}

#[cfg(test)]
#[path = "compose_tests.rs"]
mod tests;
