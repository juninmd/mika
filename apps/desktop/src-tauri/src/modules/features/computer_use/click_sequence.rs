//! `click_element`: one element (`name`) or several in order (`names`). A sum on a calculator is
//! four clicks; one call per click cost four model rounds, and a wrong one in the middle went
//! unnoticed. The sequence stops at the first failure and says what was already clicked.

use serde_json::{json, Value};

/// A longer list is a runaway, not a request.
const MAX_NAMES: usize = 40;

fn invalid_args(message: &str) -> Value {
    json!({ "success": false, "error": message, "errorCode": "invalid_args" })
}

/// The names asked for, in order. Models send digits as numbers too (`[7, 8]`).
fn requested(args: &Value) -> Result<Vec<String>, Value> {
    let text = |value: &Value| match value {
        Value::String(text) => Some(text.trim().to_string()).filter(|t| !t.is_empty()),
        Value::Number(number) => Some(number.to_string()),
        _ => None,
    };
    let names: Option<Vec<String>> = match args.get("names").and_then(Value::as_array).filter(|names| !names.is_empty()) {
        Some(names) => names.iter().map(text).collect(),
        None => args.get("name").and_then(text).map(|name| vec![name]),
    };
    match names {
        Some(names) if names.len() <= MAX_NAMES => Ok(names),
        Some(_) => Err(invalid_args("click_element accepts at most 40 'names'")),
        None => Err(invalid_args("click_element requires a non-empty 'name' (or 'names', a list of them)")),
    }
}

/// `click` acts on one name; `still_enabled` is read before each one, so the emergency stop also
/// ends a sequence that is already running.
pub fn run(args: &Value, click: impl Fn(&str) -> Value, still_enabled: impl Fn() -> bool) -> Value {
    let names = match requested(args) {
        Ok(names) => names,
        Err(error) => return error,
    };
    if let [only] = names.as_slice() {
        return click(only);
    }
    let mut clicked: Vec<Value> = Vec::new();
    for name in &names {
        let result = if still_enabled() {
            click(name)
        } else {
            json!({ "success": false, "error": "computer use was turned off during the sequence", "errorCode": "disabled" })
        };
        if result["success"] != json!(true) {
            let mut failure = result;
            failure["clicked"] = Value::Array(clicked);
            failure["stoppedAt"] = json!(name);
            return failure;
        }
        clicked.push(result["name"].clone());
    }
    json!({ "success": true, "clicked": clicked })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::{Cell, RefCell};

    fn ok(name: &str) -> Value {
        json!({ "success": true, "found": true, "name": format!("botão {name}") })
    }

    #[test]
    fn a_sum_is_clicked_in_order_in_one_call() {
        let seen = RefCell::new(Vec::new());
        let click = |name: &str| {
            seen.borrow_mut().push(name.to_string());
            ok(name)
        };
        let result = run(&json!({ "names": ["7", "+", 8, "="] }), click, || true);
        assert_eq!(*seen.borrow(), ["7", "+", "8", "="]);
        assert_eq!(result["clicked"], json!(["botão 7", "botão +", "botão 8", "botão ="]));
    }

    /// Going on after a miss would leave a wrong number on the display.
    #[test]
    fn it_stops_at_the_first_failure_and_reports_what_was_already_clicked() {
        let calls = Cell::new(0);
        let click = |name: &str| {
            calls.set(calls.get() + 1);
            if name == "x" { json!({ "success": false, "errorCode": "not_found" }) } else { ok(name) }
        };
        let result = run(&json!({ "names": ["7", "x", "8"] }), click, || true);
        assert_eq!(calls.get(), 2);
        assert_eq!((&result["success"], &result["errorCode"], &result["stoppedAt"]), (&json!(false), &json!("not_found"), &json!("x")));
        assert_eq!(result["clicked"], json!(["botão 7"]));
    }

    #[test]
    fn the_emergency_stop_ends_a_running_sequence() {
        let calls = Cell::new(0);
        let click = |name: &str| {
            calls.set(calls.get() + 1);
            ok(name)
        };
        let result = run(&json!({ "names": ["1", "2", "3"] }), click, || calls.get() < 1);
        assert_eq!(calls.get(), 1);
        assert_eq!(result["errorCode"], json!("disabled"));
    }

    #[test]
    fn empty_malformed_or_runaway_lists_click_nothing() {
        let long: Vec<String> = (0..41).map(|n| n.to_string()).collect();
        for args in [json!({}), json!({ "name": " " }), json!({ "names": [] }), json!({ "names": ["7", null] }), json!({ "names": long })] {
            let result = run(&args, |_| panic!("clicked"), || true);
            assert_eq!(result["errorCode"], json!("invalid_args"), "{args}");
        }
    }
}
