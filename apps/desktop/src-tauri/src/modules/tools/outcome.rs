//! Tools report failure in two shapes: `Err(..)` from the registry and `Ok({"success": false})`
//! from the handler itself — which includes the approval gate's denial. Counting only `Err` as a
//! failure told the renderer a denied `clear_history` had succeeded.

use serde_json::Value;

pub fn succeeded(outcome: &Result<Value, String>) -> bool {
    match outcome {
        Ok(value) => value.get("success").and_then(Value::as_bool) != Some(false),
        Err(_) => false,
    }
}

/// An installed plugin refused the call before it ran (`modules/agent_plugins`); `reason` says why.
pub const BLOCKED_BY_PLUGIN: &str = "blocked_by_plugin";

fn error_code(value: &Value) -> Option<&str> {
    value.get("error").and_then(Value::as_str)
}

/// Someone said no — the user (approval dialog, timeout, no handler) or a plugin: the tool never ran, so
/// it is no evidence the tool is broken. Counting it as a failure blocked a perfectly healthy tool for 5
/// minutes after three refusals.
pub fn is_refusal(outcome: &Result<Value, String>) -> bool {
    matches!(outcome, Ok(value) if matches!(error_code(value), Some("user_denied" | BLOCKED_BY_PLUGIN)))
}

pub fn plugin_reason(result: &Value) -> Option<&str> {
    (error_code(result) == Some(BLOCKED_BY_PLUGIN)).then(|| result.get("reason").and_then(Value::as_str)).flatten()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_denied_tool_is_not_a_success() {
        assert!(!succeeded(&Ok(json!({ "success": false, "error": "user_denied" }))));
    }

    #[test]
    fn errors_fail_and_plain_values_succeed() {
        assert!(!succeeded(&Err("boom".into())));
        assert!(succeeded(&Ok(json!({ "success": true }))));
        assert!(succeeded(&Ok(json!("12:00"))));
        assert!(succeeded(&Ok(json!({ "data": 1 }))));
    }

    #[test]
    fn a_refusal_is_told_apart_from_a_broken_tool() {
        assert!(is_refusal(&Ok(json!({ "success": false, "error": "user_denied" }))));
        assert!(is_refusal(&Ok(json!({ "success": false, "error": "blocked_by_plugin", "reason": "x" }))));
        assert!(!is_refusal(&Ok(json!({ "success": false, "error": "boom" }))));
        assert!(!is_refusal(&Err("user_denied".into())));
    }
}
