//! Tool `unit_converter` (LLM) — deterministic unit conversion with no approval or side effects.
//!
//! Config-free: registered on the first pass of [`super::super::modules`], like `calculator`.
//! Not destructive (`register`, not `register_destructive`): it touches no file, network or
//! process.

use std::sync::Arc;

use async_trait::async_trait;
use serde_json::{json, Map, Value};

use crate::modules::features::calculator::format_number;
use crate::modules::tools::{ToolDefinition, ToolHandler};

use super::table::{self, Dimension};
use super::units::convert;

const MAX_UNIT_CHARS: usize = 64;

pub(super) fn definition() -> ToolDefinition {
    ToolDefinition {
        name: "unit_converter".into(),
        description: Some(
            "Converts values between units with a deterministic table: length, mass, temperature, volume, time, speed, area, data and energy, with English and Portuguese aliases. Actions: \"convert\" takes a finite numeric value, from and to (e.g. 10 km to mi, 100 C to F, 1 gib to mib); \"list\" returns every category and canonical unit. Unknown units, incompatible categories and overflow come back as named errors. No side effects and no approval dialog — call directly, never ask for permission in text."
                .into(),
        ),
        input_schema: json!({
            "type": "object",
            "properties": {
                "action": { "type": "string", "enum": ["convert", "list"] },
                "value": {
                    "type": "number",
                    "description": "Numeric value to convert (action=convert)."
                },
                "from": {
                    "type": "string",
                    "minLength": 1,
                    "maxLength": MAX_UNIT_CHARS,
                    "description": "Source unit, e.g. \"km\", \"°C\" or \"gib\"."
                },
                "to": {
                    "type": "string",
                    "minLength": 1,
                    "maxLength": MAX_UNIT_CHARS,
                    "description": "Target unit, e.g. \"mi\", \"°F\" or \"mib\"."
                }
            },
            "required": ["action"]
        }),
        plugin_id: "core".into(),
        requires_window: false,
    }
}

pub(super) struct UnitConverterHandler;

#[async_trait]
impl ToolHandler for UnitConverterHandler {
    async fn call(&self, args: Value) -> Result<Value, String> {
        let action = args
            .get("action")
            .and_then(Value::as_str)
            .unwrap_or_default();
        match action {
            "convert" => convert_action(&args),
            "list" => {
                let mut categories = Map::new();
                for dimension in Dimension::ALL {
                    categories.insert(
                        dimension.label().to_string(),
                        json!(table::ids_for(dimension)),
                    );
                }
                Ok(json!({ "success": true, "data": { "categories": categories } }))
            }
            other => Err(format!("unit_converter: ação desconhecida \"{other}\"")),
        }
    }
}

fn convert_action(args: &Value) -> Result<Value, String> {
    let value = args
        .get("value")
        .ok_or_else(|| "unit_converter: campo 'value' é obrigatório.".to_string())?
        .as_f64()
        .ok_or_else(|| "unit_converter: campo 'value' precisa ser numérico.".to_string())?;
    let from = unit_arg(args, "from")?;
    let to = unit_arg(args, "to")?;
    let conversion =
        convert(value, from, to).map_err(|error| format!("unit_converter: {error}"))?;
    Ok(json!({
        "success": true,
        "data": {
            "value": conversion.value,
            "from": conversion.from,
            "to": conversion.to,
            "dimension": conversion.dimension.label(),
            "result": conversion.result,
            "formatted": format_number(conversion.result),
        }
    }))
}

fn unit_arg<'a>(args: &'a Value, key: &str) -> Result<&'a str, String> {
    let raw = args
        .get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .unwrap_or_default();
    if raw.is_empty() {
        return Err(format!("unit_converter: campo '{key}' é obrigatório."));
    }
    if raw.chars().count() > MAX_UNIT_CHARS {
        return Err(format!(
            "unit_converter: campo '{key}' passa de {MAX_UNIT_CHARS} caracteres."
        ));
    }
    Ok(raw)
}

pub(crate) fn register_tools() {
    crate::modules::tools::registry().register(definition(), Arc::new(UnitConverterHandler));
}
