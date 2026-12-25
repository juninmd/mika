//! Tool `dice` (LLM) — rolagens determinísticas por seed e sem aprovação.
//!
//! Config-livre: registrada na primeira passada de [`super::super::modules`], como `calculator`.
//! Não é destrutiva (`register`, não `register_destructive`): não toca arquivo, rede nem processo.

use std::sync::Arc;

use async_trait::async_trait;
use serde_json::{json, Value};

use crate::modules::tools::{ToolDefinition, ToolHandler};

use super::notation::{parse, RollSpec};
use super::roll::{roll_random, roll_seeded, RollOutcome};

fn definition() -> ToolDefinition {
    ToolDefinition {
        name: "dice".into(),
        description: Some(
            "Rolls tabletop dice fairly. Notation: [N]dS (N 1-100, S 2-1000, default N=1), optional keep/drop highest/lowest (kh, kl, dh, dl with count), and one flat modifier (+M or -M), e.g. \"3d6+2\", \"2d20kh1\" (advantage), \"4d6dl1\" (drop lowest), \"d100\". Use for RPG checks, loot, damage, random picks and game decisions instead of guessing numbers. A positive integer seed makes the roll reproducible; omit it for OS randomness. Malformed notation and out-of-range values come back as named errors. No side effects and no approval dialog — call directly, never ask for permission in text."
                .into(),
        ),
        input_schema: json!({
            "type": "object",
            "properties": {
                "action": { "type": "string", "enum": ["roll"] },
                "notation": {
                    "type": "string",
                    "maxLength": 64,
                    "description": "Dice notation, e.g. \"2d20kh1+3\" or \"4d6dl1\"."
                },
                "seed": {
                    "type": "integer",
                    "minimum": 0,
                    "description": "Optional seed for a reproducible roll; omit for fresh randomness."
                },
            },
            "required": ["action", "notation"],
        }),
        plugin_id: "core".into(),
        requires_window: false,
    }
}

pub(super) struct DiceHandler;

#[async_trait]
impl ToolHandler for DiceHandler {
    async fn call(&self, args: Value) -> Result<Value, String> {
        let action = args
            .get("action")
            .and_then(Value::as_str)
            .unwrap_or_default();
        match action {
            "roll" => {
                let notation = args
                    .get("notation")
                    .and_then(Value::as_str)
                    .map(str::trim)
                    .unwrap_or_default();
                if notation.is_empty() {
                    return Err("dice: campo 'notation' é obrigatório.".into());
                }
                let spec = parse(notation).map_err(|error| format!("dice: {error}"))?;
                let seed = parse_seed(args.get("seed"))?;
                let outcome = match seed {
                    Some(seed) => roll_seeded(&spec, seed),
                    None => roll_random(&spec),
                };
                Ok(success_payload(notation, &spec, &outcome, seed))
            }
            other => Err(format!("dice: ação desconhecida \"{other}\"")),
        }
    }
}

fn parse_seed(raw: Option<&Value>) -> Result<Option<u64>, String> {
    match raw {
        None | Some(Value::Null) => Ok(None),
        Some(value) => value
            .as_u64()
            .map(Some)
            .ok_or_else(|| "dice: campo 'seed' deve ser um inteiro maior ou igual a 0.".into()),
    }
}

fn success_payload(
    notation: &str,
    spec: &RollSpec,
    outcome: &RollOutcome,
    seed: Option<u64>,
) -> Value {
    let display = notation.trim().to_ascii_lowercase();
    let mut lines = vec![format!(
        "{display} → [{}]",
        outcome
            .rolls
            .iter()
            .map(u32::to_string)
            .collect::<Vec<_>>()
            .join(", ")
    )];
    if !outcome.dropped.is_empty() {
        lines.push(format!(
            "descartados [{}]",
            outcome
                .dropped
                .iter()
                .map(u32::to_string)
                .collect::<Vec<_>>()
                .join(", ")
        ));
    }
    if spec.modifier != 0 {
        lines.push(format!("modificador {}", format_signed(spec.modifier)));
    }
    lines.push(format!("total {}", outcome.total));
    let mut data = json!({
        "notation": display,
        "count": spec.count,
        "sides": spec.sides,
        "rolls": outcome.rolls,
        "kept": outcome.kept,
        "dropped": outcome.dropped,
        "modifier": spec.modifier,
        "total": outcome.total,
        "breakdown": lines.join(" · "),
        "seeded": seed.is_some(),
    });
    if let Some(seed) = seed {
        data["seed"] = json!(seed);
    }
    json!({ "success": true, "data": data })
}

fn format_signed(value: i32) -> String {
    if value >= 0 {
        format!("+{value}")
    } else {
        value.to_string()
    }
}

pub(crate) fn register_tools() {
    crate::modules::tools::registry().register(definition(), Arc::new(DiceHandler));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn roll_returns_breakdown_and_values() {
        let value = DiceHandler
            .call(json!({ "action": "roll", "notation": "2d20kh1+3", "seed": 7 }))
            .await
            .unwrap();
        assert_eq!(value["success"], json!(true));
        assert_eq!(value["data"]["notation"], json!("2d20kh1+3"));
        assert_eq!(value["data"]["seed"], json!(7));
        assert_eq!(value["data"]["seeded"], json!(true));
        let kept = value["data"]["kept"].as_array().unwrap();
        let dropped = value["data"]["dropped"].as_array().unwrap();
        assert_eq!(kept.len(), 1);
        assert_eq!(dropped.len(), 1);
        let top = kept[0].as_i64().unwrap();
        assert!(top >= dropped[0].as_i64().unwrap());
        assert_eq!(value["data"]["total"], json!(top + 3));
        let breakdown = value["data"]["breakdown"].as_str().unwrap();
        assert!(breakdown.contains("total"), "{breakdown}");
    }

    #[tokio::test]
    async fn same_seed_repeats_and_different_seed_changes() {
        let first = DiceHandler
            .call(json!({ "action": "roll", "notation": "4d6dl1", "seed": 11 }))
            .await
            .unwrap();
        let same = DiceHandler
            .call(json!({ "action": "roll", "notation": "4d6dl1", "seed": 11 }))
            .await
            .unwrap();
        let other = DiceHandler
            .call(json!({ "action": "roll", "notation": "4d6dl1", "seed": 12 }))
            .await
            .unwrap();
        assert_eq!(first["data"]["rolls"], same["data"]["rolls"]);
        assert_ne!(first["data"]["rolls"], other["data"]["rolls"]);
    }

    #[tokio::test]
    async fn unseeded_rolls_omit_seed_and_stay_in_range() {
        let value = DiceHandler
            .call(json!({ "action": "roll", "notation": "3d6" }))
            .await
            .unwrap();
        assert_eq!(value["data"]["seeded"], json!(false));
        assert!(value["data"].get("seed").is_none());
        for roll in value["data"]["rolls"].as_array().unwrap() {
            let roll = roll.as_i64().unwrap();
            assert!((1..=6).contains(&roll));
        }
    }

    #[tokio::test]
    async fn missing_or_bad_inputs_are_named_errors() {
        let missing = DiceHandler
            .call(json!({ "action": "roll" }))
            .await
            .unwrap_err();
        assert!(missing.contains("notation"), "got: {missing}");

        let syntax = DiceHandler
            .call(json!({ "action": "roll", "notation": "3d1" }))
            .await
            .unwrap_err();
        assert!(syntax.contains("faces fora do limite"), "got: {syntax}");

        let seed = DiceHandler
            .call(json!({ "action": "roll", "notation": "d6", "seed": -1 }))
            .await
            .unwrap_err();
        assert!(seed.contains("seed"), "got: {seed}");

        let unknown = DiceHandler
            .call(json!({ "action": "rolls", "notation": "d6" }))
            .await
            .unwrap_err();
        assert!(unknown.contains("ação desconhecida"), "got: {unknown}");
    }

    #[tokio::test]
    async fn demo_prints_real_rolls_for_evidence() {
        for (notation, seed) in [
            ("2d20kh1+3", 42),
            ("4d6dl1", 42),
            ("d100", 7),
            ("3d6+2", 42),
            ("3d6+2", 42),
        ] {
            let value = DiceHandler
                .call(json!({ "action": "roll", "notation": notation, "seed": seed }))
                .await
                .unwrap();
            let breakdown = value["data"]["breakdown"].as_str().unwrap();
            assert!(breakdown.contains("total"), "{breakdown}");
            println!("seed={seed:<3} {breakdown}");
        }
        let err = DiceHandler
            .call(json!({ "action": "roll", "notation": "3d1" }))
            .await
            .unwrap_err();
        println!("notação inválida -> {err}");
    }

    #[test]
    fn definition_is_a_core_tool_that_never_asks_for_permission() {
        let def = definition();
        assert_eq!(def.name, "dice");
        assert_eq!(def.plugin_id, "core");
        assert!(!def.requires_window);
        assert_eq!(
            def.input_schema["properties"]["action"]["enum"],
            json!(["roll"])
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
        assert!(!crate::modules::tools::registry().is_destructive_tool("dice"));
        let result = crate::modules::tools::registry()
            .execute(
                "dice",
                json!({ "action": "roll", "notation": "2d6+1", "seed": 99 }),
            )
            .await
            .unwrap();
        println!("tool dice -> {result}");
        assert_eq!(result["success"], json!(true));
        assert_eq!(result["data"]["rolls"].as_array().unwrap().len(), 2);
    }
}
