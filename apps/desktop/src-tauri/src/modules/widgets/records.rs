//! The lists inside our own components (rows, points, steps). The schema of the renderer takes any JSON
//! there, so a wrong shape would be an empty card and no error: it is refused here, by name.

use serde_json::Value;

const MAX_ITEMS: usize = 60;

pub(super) fn check(component: &Value, data: &Value) -> Result<(), String> {
    let has = |fields: &'static [&'static str]| move |item: &Value| fields.iter().find(|field| item[**field].is_null()).map(|field| format!("`{field}`"));
    let list = |property: &str, problem: &dyn Fn(&Value) -> Option<String>| check_list(component, property, data, problem);
    match component["component"].as_str().unwrap_or_default() {
        "Details" => list("items", &has(&["label", "value"])),
        "Timeline" => list("items", &has(&["title"])),
        "Chart" => list("points", &|point| if point["value"].is_number() { has(&["label"])(point) } else { Some("a number in `value`".into()) }),
        "Table" => {
            list("columns", &|column| (!column.is_string()).then(|| "to be a text".into()))?;
            list("rows", &|row| (!row.is_array()).then(|| "to be a list of cells".into()))
        }
        "Countdown" => check_until(&component["until"]),
        _ => Ok(()),
    }
}

/// Only what is written out or bound to the root of `data`; a path relative to a list item is not known yet.
fn check_list(component: &Value, property: &str, data: &Value, problem: &dyn Fn(&Value) -> Option<String>) -> Result<(), String> {
    let written = &component[property];
    let value = match written["@path"].as_str() {
        Some(path) if path.starts_with('/') => data.pointer(path).ok_or_else(|| format!("`{property}` points to {path}, which is not in `data`"))?,
        _ if written.is_object() => return Ok(()),
        _ => written,
    };
    let items = value.as_array().filter(|items| !items.is_empty()).ok_or_else(|| format!("`{property}` must be a non-empty list"))?;
    if items.len() > MAX_ITEMS {
        return Err(format!("{} in `{property}`, the limit is {MAX_ITEMS}", items.len()));
    }
    match items.iter().find_map(problem) {
        Some(missing) => Err(format!("each of `{property}` needs {missing}")),
        None => Ok(()),
    }
}

fn check_until(until: &Value) -> Result<(), String> {
    let Some(text) = until.as_str() else { return Ok(()) };
    let local = ["%Y-%m-%dT%H:%M:%S", "%Y-%m-%dT%H:%M"].iter().any(|format| chrono::NaiveDateTime::parse_from_str(text, format).is_ok());
    if local || chrono::DateTime::parse_from_rfc3339(text).is_ok() {
        return Ok(());
    }
    Err("`until` must be a date and time such as 2026-12-31T23:59:00".into())
}
