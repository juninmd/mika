//! Tool `calculator` (LLM) — aritmética determinística sem eval e sem aprovação.
//!
//! Config-livre: registrada na primeira passada de [`super::super::modules`], como `code` e `mood`.
//! Não é destrutiva (`register`, não `register_destructive`): não toca arquivo, rede nem processo.

use std::sync::Arc;

use async_trait::async_trait;
use serde_json::{json, Value};

use crate::modules::tools::{ToolDefinition, ToolHandler};

use super::eval::{evaluate, format_number};

fn definition() -> ToolDefinition {
    ToolDefinition {
        name: "calculator".into(),
        description: Some(
            "Evaluates one arithmetic expression with a safe parser: + - * / ^, parentheses, postfix % (15% = 0.15), constants pi and e, functions sqrt, cbrt, abs, round, floor, ceil, ln, log, log10, sin, cos, tan, min, max. Use for bills, discounts, split totals, game damage and ratios instead of mental math; numbers use a dot decimal. Malformed input, division by zero and overflow come back as named errors. No side effects and no approval dialog — call directly, never ask for permission in text."
                .into(),
        ),
        input_schema: json!({
            "type": "object",
            "properties": {
                "action": { "type": "string", "enum": ["evaluate"] },
                "expression": {
                    "type": "string",
                    "maxLength": 512,
                    "description": "Arithmetic expression, e.g. \"(200 * 15%) + 12.5\"."
                },
            },
            "required": ["action", "expression"],
        }),
        plugin_id: "core".into(),
        requires_window: false,
    }
}

pub(super) struct CalculatorHandler;

#[async_trait]
impl ToolHandler for CalculatorHandler {
    async fn call(&self, args: Value) -> Result<Value, String> {
        let action = args
            .get("action")
            .and_then(Value::as_str)
            .unwrap_or_default();
        match action {
            "evaluate" => {
                let expression = args
                    .get("expression")
                    .and_then(Value::as_str)
                    .map(str::trim)
                    .unwrap_or_default();
                if expression.is_empty() {
                    return Err("calculator: campo 'expression' é obrigatório.".into());
                }
                let result =
                    evaluate(expression).map_err(|error| format!("calculator: {error}"))?;
                Ok(json!({
                    "success": true,
                    "data": {
                        "expression": expression,
                        "result": result,
                        "formatted": format_number(result),
                    }
                }))
            }
            other => Err(format!("calculator: ação desconhecida \"{other}\"")),
        }
    }
}

pub(crate) fn register_tools() {
    crate::modules::tools::registry().register(definition(), Arc::new(CalculatorHandler));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn evaluate_returns_result_and_formatted_value() {
        let value = CalculatorHandler
            .call(json!({ "action": "evaluate", "expression": "200 * 15%" }))
            .await
            .unwrap();
        assert_eq!(value["success"], json!(true));
        assert_eq!(value["data"]["expression"], json!("200 * 15%"));
        assert_eq!(value["data"]["result"], json!(30.0));
        assert_eq!(value["data"]["formatted"], json!("30"));
    }

    #[tokio::test]
    async fn missing_or_blank_expression_is_a_named_error() {
        let missing = CalculatorHandler
            .call(json!({ "action": "evaluate" }))
            .await
            .unwrap_err();
        assert!(missing.contains("expression"), "got: {missing}");

        let blank = CalculatorHandler
            .call(json!({ "action": "evaluate", "expression": "   " }))
            .await
            .unwrap_err();
        assert!(blank.contains("expression"), "got: {blank}");
    }

    #[tokio::test]
    async fn bad_syntax_and_unknown_action_degrade_named() {
        let syntax = CalculatorHandler
            .call(json!({ "action": "evaluate", "expression": "1 / 0" }))
            .await
            .unwrap_err();
        assert!(syntax.contains("divisão por zero"), "got: {syntax}");

        let unknown = CalculatorHandler
            .call(json!({ "action": "graph" }))
            .await
            .unwrap_err();
        assert!(unknown.contains("ação desconhecida"), "got: {unknown}");
    }

    #[test]
    fn definition_is_a_core_tool_that_never_asks_for_permission() {
        let def = definition();
        assert_eq!(def.name, "calculator");
        assert_eq!(def.plugin_id, "core");
        assert!(!def.requires_window);
        assert_eq!(
            def.input_schema["properties"]["action"]["enum"],
            json!(["evaluate"])
        );
        let description = def.description.unwrap();
        assert!(
            description.contains("never ask for permission in text"),
            "{description}"
        );
    }

    #[tokio::test]
    async fn registered_tool_dispatches_through_the_validation_registry() {
        register_tools();
        assert!(!crate::modules::tools::registry().is_destructive_tool("calculator"));
        let result = crate::modules::tools::registry()
            .execute(
                "calculator",
                json!({ "action": "evaluate", "expression": "(1200 - 15%)" }),
            )
            .await
            .unwrap();
        println!("tool calculator -> {result}");
        assert_eq!(result["data"]["result"], json!(1199.85));
    }
}
