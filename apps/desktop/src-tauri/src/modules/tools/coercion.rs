//! Repairs the argument shapes models get wrong before `validation::validate_args` judges them: a refused
//! call costs a whole round, and a small model often repeats the same mistake in it.
//!
//! Only what the schema allows in one way: an object or list sent as text, a number or boolean between
//! quotes, one item where a list is expected, `null` for an optional field, an option in another case.
//! The rest stays as it came, so the validator refuses it with a message the model can act on. That
//! includes a field the schema does not know: dropping a misspelled `delay` would run the action now.

use serde_json::{json, Map, Value};

use super::validation::{declares_object, matches_json_type};

/// A schema can refer to itself.
const MAX_DEPTH: usize = 6;

pub(super) fn coerce_args(schema: &Value, args: Value) -> Value {
    if !declares_object(schema) {
        return args;
    }
    let args = match args {
        Value::Null => json!({}),
        Value::String(text) if text.trim().is_empty() => json!({}),
        other => other,
    };
    // A schema can list fields without saying it is an object.
    match to_type(&json!({ "type": "object" }), args) {
        Value::Object(fields) => Value::Object(repair_fields(schema, schema, fields, 0)),
        other => other,
    }
}

fn repair(schema: &Value, root: &Value, value: Value, depth: usize) -> Value {
    let Some(schema) = resolve(schema, root).filter(|_| depth < MAX_DEPTH) else { return value };
    match to_option(schema, to_type(schema, value)) {
        Value::Array(items) => {
            let of = schema.get("items").unwrap_or(&Value::Null);
            Value::Array(items.into_iter().map(|item| repair(of, root, item, depth + 1)).collect())
        }
        one if schema["type"] == "array" && !one.is_null() => as_the_only_item(schema, root, one, depth),
        Value::Object(fields) => Value::Object(repair_fields(schema, root, fields, depth)),
        other => other,
    }
}

/// One item where a list is expected, when it is what the list holds.
fn as_the_only_item(list: &Value, root: &Value, one: Value, depth: usize) -> Value {
    let Some(of) = list.get("items").and_then(|items| resolve(items, root)) else { return one };
    if one.as_str().is_some_and(looks_like_a_list) {
        return one;
    }
    let item = repair(of, root, one.clone(), depth + 1);
    let fits = of["type"].as_str().is_some_and(|expected| matches_json_type(expected, &item));
    let is_an_option = of["enum"].as_array().is_none_or(|options| options.contains(&item));
    if fits && is_an_option { json!([item]) } else { one }
}

/// "rpg, fps" or "['rpg', 'fps']": as one item it would be stored, and reported as done.
fn looks_like_a_list(text: &str) -> bool {
    text.trim_start().starts_with(['[', '{']) || text.contains([',', ';', '\n'])
}

fn repair_fields(schema: &Value, root: &Value, fields: Map<String, Value>, depth: usize) -> Map<String, Value> {
    let required = |name: &str| schema["required"].as_array().is_some_and(|names| names.iter().any(|required| required == name));
    let extra = schema.get("additionalProperties").filter(|extra| extra.is_object());
    let mut repaired = Map::new();
    for (name, value) in fields {
        let known = schema["properties"].get(&name);
        if value.is_null() && !required(&name) && known.is_some_and(refuses_null) {
            continue;
        }
        let value = match known.or(extra) {
            Some(inner) => repair(inner, root, value, depth + 1),
            None => value,
        };
        repaired.insert(name, value);
    }
    repaired
}

/// Only a plain type says so for certain.
fn refuses_null(schema: &Value) -> bool {
    schema["type"].as_str().is_some_and(|kind| kind != "null") && ["enum", "const", "anyOf", "oneOf", "allOf", "nullable"].iter().all(|key| schema.get(key).is_none())
}

/// The schema a value is judged by: behind a reference, or the only kind there is besides `null`.
fn resolve<'a>(schema: &'a Value, root: &'a Value) -> Option<&'a Value> {
    if let Some(reference) = schema["$ref"].as_str() {
        return root.pointer(reference.strip_prefix('#')?);
    }
    let Some(kinds) = ["anyOf", "oneOf"].iter().find_map(|key| schema[*key].as_array()).filter(|_| schema.get("type").is_none()) else {
        return Some(schema);
    };
    let mut kinds = kinds.iter().filter(|kind| kind["type"] != "null");
    match (kinds.next(), kinds.next()) {
        (Some(only), None) if only.get("$ref").is_some() => root.pointer(only["$ref"].as_str()?.strip_prefix('#')?),
        (Some(only), None) => Some(only),
        _ => None,
    }
}

fn to_type(schema: &Value, value: Value) -> Value {
    let kinds: Vec<&str> = match &schema["type"] {
        Value::String(kind) => vec![kind],
        Value::Array(kinds) => kinds.iter().filter_map(Value::as_str).collect(),
        _ => return value,
    };
    let mut wanted = kinds.iter().filter(|kind| **kind != "null");
    if kinds.iter().any(|kind| matches_json_type(kind, &value)) {
        return value;
    }
    match (wanted.next(), wanted.next()) {
        (Some(only), None) => convert(only, &value).unwrap_or(value),
        _ => value,
    }
}

fn convert(expected: &str, value: &Value) -> Option<Value> {
    match (expected, value) {
        ("string", Value::Number(_) | Value::Bool(_)) => Some(json!(value.to_string())),
        ("integer", Value::String(text)) => text.trim().parse::<i64>().ok().map(|n| json!(n)),
        ("number", Value::String(text)) => text.trim().parse::<f64>().ok().filter(|n| n.is_finite()).map(|n| json!(n)),
        ("boolean", Value::String(text)) => text.trim().to_ascii_lowercase().parse::<bool>().ok().map(|b| json!(b)),
        ("array" | "object", Value::String(text)) => serde_json::from_str::<Value>(text).ok().filter(|parsed| matches_json_type(expected, parsed)),
        _ => None,
    }
}

/// "Open" or "search web" for one of the options `open` and `search_web`.
fn to_option(schema: &Value, value: Value) -> Value {
    let (Some(options), Some(text)) = (schema["enum"].as_array(), value.as_str()) else { return value };
    let plain = |text: &str| text.trim().to_lowercase().replace([' ', '-'], "_");
    if options.contains(&value) {
        return value;
    }
    let mut same = options.iter().filter(|option| option.as_str().is_some_and(|option| plain(option) == plain(text)));
    match (same.next(), same.next()) {
        (Some(only), None) => only.clone(),
        _ => value,
    }
}

#[cfg(test)]
#[path = "coercion_tests.rs"]
mod tests;
