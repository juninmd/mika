//! Writes at a JSON Pointer the way `updateDataModel` of A2UI does, so the board knows what the window has.

use serde_json::{json, Value};

/// A path comes from a server, and each step nests the data one level deeper: reading back a very deep one
/// would overflow the stack.
const MAX_STEPS: usize = 32;

/// `None` removes what is there. Objects and lists on the way are made; a list only grows by its next item.
pub(super) fn write(data: &mut Value, path: &str, value: Option<&Value>) -> Result<(), String> {
    let path = path.strip_prefix('/').ok_or_else(|| format!("the path \"{path}\" must start with /"))?;
    // Empty steps are skipped, as the renderer does.
    let keys: Vec<String> = path.split('/').filter(|key| !key.is_empty()).map(|key| key.replace("~1", "/").replace("~0", "~")).collect();
    let Some((last, parents)) = keys.split_last() else {
        let value = value.cloned().unwrap_or_else(|| json!({}));
        return if value.is_object() { Ok(*data = value) } else { Err("the data of a card must be an object".into()) };
    };
    if keys.len() > MAX_STEPS {
        return Err(format!("the path has {} steps, the limit is {MAX_STEPS}", keys.len()));
    }
    let mut place = data;
    for key in parents {
        place = child(place, key)?;
    }
    match (value, &mut *place) {
        (Some(value), _) => *child(place, last)? = value.clone(),
        (None, Value::Object(fields)) => drop(fields.remove(last)),
        (None, Value::Array(items)) => {
            if let Some(item) = last.parse::<usize>().ok().and_then(|index| items.get_mut(index)) {
                *item = Value::Null;
            }
        }
        (None, _) => {}
    }
    Ok(())
}

fn child<'a>(place: &'a mut Value, key: &str) -> Result<&'a mut Value, String> {
    if place.is_null() {
        *place = if key.bytes().all(|byte| byte.is_ascii_digit()) { json!([]) } else { json!({}) };
    }
    match place {
        Value::Object(fields) => Ok(fields.entry(key).or_insert(Value::Null)),
        Value::Array(items) => {
            let index = key.parse::<usize>().ok().filter(|index| *index <= items.len()).ok_or_else(|| format!("\"{key}\" is not an item of the list"))?;
            if index == items.len() {
                items.push(Value::Null);
            }
            Ok(&mut items[index])
        }
        _ => Err(format!("nothing can be written at \"{key}\"")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_write_reaches_only_its_place() {
        let mut data = json!({ "title": "a", "items": [{ "n": 1 }] });
        for (path, value) in [("/items/0/n", json!(2)), ("/items/1", json!({ "n": 3 })), ("/new/deep", json!(true)), ("/a~1b", json!("slash")), ("/list/0/n", json!(4)), ("/open/", json!(5))] {
            write(&mut data, path, Some(&value)).unwrap();
        }
        write(&mut data, "/title", None).unwrap();
        assert_eq!(data, json!({ "items": [{ "n": 2 }, { "n": 3 }], "new": { "deep": true }, "a/b": "slash", "list": [{ "n": 4 }], "open": 5 }));
    }

    /// The index comes from a server: a big one must not make a list of that size.
    #[test]
    fn what_cannot_be_written_is_refused() {
        for (path, value) in [("/items/4000000000", json!(1)), ("/title/x", json!(1)), ("title", json!(1)), ("/", json!("text"))] {
            let mut data = json!({ "title": "a", "items": [] });
            assert!(write(&mut data, path, Some(&value)).is_err(), "{path}");
        }
        assert!(write(&mut json!({}), &"/a".repeat(100_000), Some(&json!(1))).is_err(), "deep enough to overflow the stack");
    }
}
