//! `GET /api/v1/models` do OpenRouter virando itens de catálogo. Toda capacidade sai do que o modelo
//! DECLARA (`architecture`, `supported_parameters`, `reasoning`, `endpoints`), nunca do nome: um
//! modelo novo com visão aparece certo no dia em que o OpenRouter o lista.

use serde_json::{json, Value};

use super::model_profile::{self, ReasoningControl};

const CHAT_ENDPOINT: &str = "/api/v1/chat/completions";

fn strings<'a>(entry: &'a Value, pointer: &str) -> Vec<&'a str> {
    entry.pointer(pointer).and_then(Value::as_array).map(|a| a.iter().filter_map(Value::as_str).collect()).unwrap_or_default()
}

/// A Batch API (`endpoints: ["/api/v1/batches"]`) responde horas depois: nem conversa nem quadro de
/// tela podem usar. Sem `endpoints` declarado o modelo fica: ausência não é recusa.
fn answers_chat(entry: &Value) -> bool {
    let endpoints = strings(entry, "/endpoints");
    endpoints.is_empty() || endpoints.contains(&CHAT_ENDPOINT)
}

fn matches_kind(entry: &Value, kind: &str) -> bool {
    if kind == "embedding" {
        return strings(entry, "/architecture/output_modalities").contains(&"embedding");
    }
    answers_chat(entry)
}

fn price_str(pricing: &Value, key: &str) -> Option<String> {
    match pricing.get(key) {
        Some(Value::String(s)) => Some(s.clone()),
        Some(Value::Number(n)) => Some(n.to_string()),
        _ => None,
    }
}

/// Free only when OpenRouter states a zero price; a missing or unparsable price is unknown, not free.
fn is_free_price(prompt: Option<&str>, completion: Option<&str>) -> bool {
    let zero = |price: Option<&str>| price.and_then(|p| p.parse::<f64>().ok()) == Some(0.0);
    zero(prompt) && zero(completion)
}

fn item(m: &Value) -> Value {
    let id = m.get("id").and_then(Value::as_str).unwrap_or_default();
    let name = m.get("name").and_then(Value::as_str).filter(|s| !s.is_empty()).unwrap_or(id);
    let pricing = m.get("pricing").cloned().unwrap_or(Value::Null);
    let prompt_price = price_str(&pricing, "prompt");
    let completion_price = price_str(&pricing, "completion");
    let params = strings(m, "/supported_parameters");
    let reasoning = ReasoningControl::declared(m);

    json!({
        "id": id,
        "name": name,
        "provider": "openrouter",
        "source": "remote",
        "vendor": id.split('/').next().unwrap_or_default(),
        "description": m.get("description"),
        "contextWindow": m.get("context_length").or_else(|| m.pointer("/top_provider/context_length")),
        "isFree": is_free_price(prompt_price.as_deref(), completion_price.as_deref()),
        "promptPrice": prompt_price,
        "completionPrice": completion_price,
        "inputCacheReadPrice": price_str(&pricing, "input_cache_read"),
        "supportsTools": params.contains(&"tools"),
        "supportsVision": model_profile::declared_image_input(m).unwrap_or(false),
        "supportsReasoning": params.contains(&"reasoning"),
        "supportsJson": params.iter().any(|p| matches!(*p, "structured_outputs" | "response_format")),
        "answersWithoutThinking": reasoning.is_none_or(|control| control.can_skip_thinking()),
        "knowledgeCutoff": m.get("knowledge_cutoff"),
        "created": m.get("created"),
        "ended": m.get("ended"),
        "maxCompletionTokens": m.pointer("/top_provider/max_completion_tokens"),
        "inputModalities": strings(m, "/architecture/input_modalities"),
        "outputModalities": strings(m, "/architecture/output_modalities"),
    })
}

pub(super) fn items(body: &Value, kind: &str) -> Vec<Value> {
    let entries = body.get("data").and_then(Value::as_array).map(Vec::as_slice).unwrap_or_default();
    entries.iter().filter(|m| matches_kind(m, kind)).map(item).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Entradas reais de `GET /api/v1/models` (2026-12-25), só com os campos lidos aqui.
    fn body() -> Value {
        json!({ "data": [
            { "id": "deepseek/deepseek-v4.1-flash", "name": "DeepSeek: DeepSeek V4.1 Flash",
              "architecture": { "input_modalities": ["text", "image"], "output_modalities": ["text"] },
              "supported_parameters": ["reasoning", "response_format", "structured_outputs", "tools"],
              "reasoning": { "mandatory": false, "default_enabled": true, "supported_efforts": ["max", "high", "low", "none"] },
              "endpoints": ["/api/v1/chat/completions", "/api/v1/messages"] },
            { "id": "deepseek/deepseek-v4.1-flash:batch",
              "architecture": { "input_modalities": ["text", "image"], "output_modalities": ["text"] },
              "endpoints": ["/api/v1/batches"] },
            { "id": "acme/pdf-reader",
              "architecture": { "input_modalities": ["text", "file"], "output_modalities": ["text"] },
              "reasoning": { "mandatory": true, "supported_efforts": ["high", "low"] } },
        ]})
    }

    /// Defeito relatado: o DeepSeek 4.1 Flash lê imagens e a Mika o ignorava.
    #[test]
    fn a_model_reads_images_when_openrouter_declares_it_whatever_its_vendor() {
        let models = items(&body(), "chat");
        let deepseek = &models[0];
        assert_eq!(deepseek["id"], "deepseek/deepseek-v4.1-flash");
        assert_eq!((&deepseek["supportsVision"], &deepseek["supportsJson"], &deepseek["answersWithoutThinking"]), (&json!(true), &json!(true), &json!(true)));
        assert_eq!((&deepseek["supportsReasoning"], &models[1]["supportsReasoning"]), (&json!(true), &json!(false)));
    }

    /// `file` é PDF: o modelo recusa a captura de tela.
    #[test]
    fn a_model_that_only_reads_files_is_not_a_vision_model() {
        let models = items(&body(), "chat");
        let pdf = models.iter().find(|m| m["id"] == "acme/pdf-reader").unwrap();
        assert_eq!((&pdf["supportsVision"], &pdf["answersWithoutThinking"]), (&json!(false), &json!(false)));
    }

    #[test]
    fn models_served_only_by_the_batch_api_never_reach_a_live_catalog() {
        assert!(items(&body(), "chat").iter().all(|m| m["id"] != "deepseek/deepseek-v4.1-flash:batch"));
    }

    #[test]
    fn price_str_normalizes_number_and_string_pricing() {
        assert_eq!(price_str(&json!({ "prompt": 0.15 }), "prompt"), Some("0.15".to_string()));
        assert_eq!(price_str(&json!({ "prompt": "0.15" }), "prompt"), Some("0.15".to_string()));
        assert_eq!(price_str(&json!({}), "prompt"), None);
    }

    #[test]
    fn a_model_without_a_stated_price_is_not_marked_free() {
        assert!(is_free_price(Some("0"), Some("0.0")));
        assert!(!is_free_price(None, None));
        assert!(!is_free_price(Some("0"), None));
        assert!(!is_free_price(Some("n/a"), Some("0")));
        assert!(!is_free_price(Some("0.15"), Some("0")));
    }
}
