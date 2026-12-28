//! The lists inside our own components (rows, points, steps). The schema of the renderer takes any JSON
//! there, so a wrong shape would be an empty card and no error: it is refused here, by name.

use serde_json::Value;

const MAX_ITEMS: usize = 60;
/// More do not fit in the width of a card with their numbers.
const MAX_HEAT_COLUMNS: usize = 7;
/// Each has a drawing and a name in the renderer (`SKY` in `widget-icons.ts`).
const CONDITIONS: &[&str] = &["sun", "partly", "cloud", "rain", "storm", "snow", "fog", "wind", "night"];

pub(super) fn check(component: &Value, data: &Value) -> Result<(), String> {
    let has = |fields: &'static [&'static str]| move |item: &Value| fields.iter().find(|field| item[**field].is_null()).map(|field| format!("`{field}`"));
    let list = |property: &str, problem: &dyn Fn(&Value) -> Option<String>| check_list(component, property, data, problem);
    match component["component"].as_str().unwrap_or_default() {
        "Details" => list("items", &has(&["label", "value"])),
        "Timeline" => list("items", &has(&["title"])),
        "Chart" => list("points", &|point| if point["value"].is_number() { has(&["label"])(point) } else { Some("a number in `value`".into()) }),
        "Table" => {
            list("columns", &not_text)?;
            list("rows", &|row| (!row.is_array()).then(|| "to be a list of cells".into()))
        }
        "Countdown" => check_until(&component["until"]),
        "Ranking" => list("items", &has(&["title"])),
        "Flashcards" => list("cards", &has(&["front", "back"])),
        "FileTree" => list("paths", &not_text),
        "ProsCons" => list("pros", &not_text).and_then(|()| list("cons", &not_text)),
        "Checklist" if component["value"]["@path"].is_string() => list("items", &not_text).and_then(|()| check_unique(&component["items"], "items")),
        "Checklist" => Err("`value` must be a binding such as {\"@path\":\"/done\"}: what is ticked is kept there".into()),
        "Donut" => list("points", &|point| if point["value"].as_f64().is_some_and(|value| value > 0.0) { has(&["label"])(point) } else { Some("a number above zero in `value`".into()) }),
        "Heatmap" => check_heatmap(component, &list),
        "Calendar" => check_calendar(component, &list),
        "Weather" => check_weather(component, &list),
        "Shortcuts" => list("items", &|item| if item["keys"].is_array() { has(&["label"])(item) } else { Some("`keys`, a list such as [\"Ctrl\",\"S\"]".into()) }),
        "Palette" => list("colors", &|color| (!color["hex"].as_str().is_some_and(is_hex)).then(|| "`hex` such as \"#1E90FF\"".into())),
        "Timer" => check_seconds(&component["seconds"]),
        "Quiz" => list("options", &not_text).and_then(|()| check_unique(&component["options"], "options")).and_then(|()| check_answer(component)),
        "Gallery" => list("images", &has(&["url"])),
        "GameMap" => list("markers", &|marker| if ["x", "y"].iter().all(|axis| marker[*axis].as_f64().is_some_and(|at| (0.0..=100.0).contains(&at))) { has(&["title"])(marker) } else { Some("`x` and `y`, from 0 to 100, in percent of the picture from its top left".into()) }),
        "ItemCard" if !component["facts"].is_null() => list("facts", &has(&["label", "value"])),
        "Walkthrough" => list("steps", &|step| (!step.is_string() && step["text"].is_null()).then(|| "to be a text or have `text`".into())),
        "Matchup" => check_matchup(component, &list),
        _ => Ok(()),
    }
}

type CheckList<'a> = dyn Fn(&str, &dyn Fn(&Value) -> Option<String>) -> Result<(), String> + 'a;

fn not_text(item: &Value) -> Option<String> {
    (!item.is_string()).then(|| "to be a text".into())
}

/// The text is what tells one from the other, on the screen and in what was picked.
fn check_unique(items: &Value, property: &str) -> Result<(), String> {
    let mut seen = std::collections::HashSet::new();
    match items.as_array().into_iter().flatten().filter_map(Value::as_str).find(|item| !seen.insert(*item)) {
        Some(twice) => Err(format!("\"{twice}\" is twice in `{property}`")),
        None => Ok(()),
    }
}

fn check_heatmap(component: &Value, list: &CheckList) -> Result<(), String> {
    list("columns", &not_text)?;
    let columns = component["columns"].as_array().map(Vec::len);
    if columns.is_some_and(|columns| columns > MAX_HEAT_COLUMNS) {
        return Err(format!("`columns` has a limit of {MAX_HEAT_COLUMNS}"));
    }
    let fits = |values: &Vec<Value>| columns.is_none_or(|columns| columns == values.len()) && values.iter().all(|value| value.is_number() || value.is_null());
    list("rows", &|row| match row["values"].as_array() {
        Some(values) if fits(values) && !row["label"].is_null() => None,
        _ => Some("`label` and `values`, one number for each column".into()),
    })
}

fn check_calendar(component: &Value, list: &CheckList) -> Result<(), String> {
    if component["month"].as_str().is_some_and(|month| chrono::NaiveDate::parse_from_str(&format!("{month}-01"), "%Y-%m-%d").is_err()) {
        return Err("`month` must be a year and a month such as 2026-12".into());
    }
    if component["marks"].is_null() {
        return Ok(());
    }
    list("marks", &|mark| {
        let day = mark["day"].as_u64().is_some_and(|day| (1..=31).contains(&day));
        (!day || mark["label"].is_null()).then(|| "`day`, a number from 1 to 31, and `label`".into())
    })
}

fn check_matchup(component: &Value, list: &CheckList) -> Result<(), String> {
    let sides: Vec<&str> = ["weak", "resists"].into_iter().filter(|side| !component[*side].is_null()).collect();
    if sides.is_empty() {
        return Err("needs `weak` or `resists`, a list of texts".into());
    }
    sides.into_iter().try_for_each(|side| list(side, &not_text).and_then(|()| check_unique(&component[side], side)))
}

fn check_weather(component: &Value, list: &CheckList) -> Result<(), String> {
    let unknown = |condition: &Value| condition.as_str().is_some_and(|name| !CONDITIONS.contains(&name));
    let options = CONDITIONS.join(", ");
    if unknown(&component["condition"]) {
        return Err(format!("`condition` must be one of {options}"));
    }
    if component["days"].is_null() {
        return Ok(());
    }
    list("days", &|day| {
        let numbers = day["max"].is_number() && day["min"].is_number();
        let wrong = !numbers || day["label"].is_null() || day["condition"].is_null() || unknown(&day["condition"]);
        wrong.then(|| format!("`label`, `max` and `min` as numbers, and `condition`, one of {options}"))
    })
}

fn is_hex(color: &str) -> bool {
    color.strip_prefix('#').is_some_and(|digits| digits.len() == 6 && digits.chars().all(|c| c.is_ascii_hexdigit()))
}

fn check_seconds(seconds: &Value) -> Result<(), String> {
    match seconds.as_f64() {
        Some(seconds) if !(1.0..=86_400.0).contains(&seconds) => Err("`seconds` goes from 1 to 86400".into()),
        None if !seconds.is_object() => Err("`seconds` must be a number".into()),
        _ => Ok(()),
    }
}

fn check_answer(component: &Value) -> Result<(), String> {
    let (Some(options), Some(answer)) = (component["options"].as_array(), component["answer"].as_str()) else { return Ok(()) };
    match options.iter().any(|option| option == answer) {
        true => Ok(()),
        false => Err("`answer` must be the text of one of `options`".into()),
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
