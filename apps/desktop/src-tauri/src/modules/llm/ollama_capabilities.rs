//! O que um modelo do Ollama faz (conversa, vetor, visão, ferramentas), segundo o próprio `/api/show`.
//! `/api/tags` NUNCA traz isso: já foi defeito real aqui, com o app concluindo que o modelo local não
//! suportava ferramentas.

use std::collections::HashMap;
use std::sync::{LazyLock, Mutex};

use serde_json::{json, Value};

/// `capabilities` declaradas. O Ollama antigo não manda o campo: valem as chaves do GGUF em
/// `model_info` que o Ollama atual usa para montá-lo (`pooling_type` = vetor; `vision.*` ou projetor à parte = visão).
pub(super) fn declared(body: &Value) -> Vec<String> {
    let listed: Vec<String> =
        body.get("capabilities").and_then(Value::as_array).map(|caps| caps.iter().filter_map(Value::as_str).map(str::to_string).collect()).unwrap_or_default();
    let Some(info) = body.get("model_info").and_then(Value::as_object).filter(|info| listed.is_empty() && !info.is_empty()) else {
        return listed;
    };
    if info.keys().any(|key| key.ends_with(".pooling_type")) {
        return vec!["embedding".to_string()];
    }
    let projector = body.get("projector_info").and_then(Value::as_object).is_some_and(|p| !p.is_empty());
    let vision = (projector || info.keys().any(|key| key.contains(".vision."))).then(|| "vision".to_string());
    std::iter::once("completion".to_string()).chain(vision).collect()
}

/// Ollama lista chat e embedding no mesmo `/api/tags`: o seletor de embedding oferecia `llama3.2`
/// (não gera vetor) e o de chat, `nomic-embed-text` (não conversa). Sem resposta de `/api/show`, o
/// modelo fica só no chat.
pub(super) fn matches_kind(capabilities: &[&str], kind: &str) -> bool {
    (kind == "embedding") == is_embedding(capabilities)
}

pub(super) fn is_embedding(capabilities: &[&str]) -> bool {
    capabilities.contains(&"embedding") && !capabilities.contains(&"completion")
}

/// `/api/show` por modelo é uma requisição a mais por item a cada abertura da tela; o `digest` de
/// `/api/tags` muda quando o modelo muda, então `url|nome|digest` é chave suficiente.
static CACHE: LazyLock<Mutex<HashMap<String, Value>>> = LazyLock::new(Default::default);

pub(super) async fn cached(url: &str, api_key: &str, name: &str, digest: &str) -> Value {
    let key = format!("{url}|{name}|{digest}");
    if let Some(hit) = CACHE.lock().ok().and_then(|c| c.get(&key).cloned()) {
        return hit;
    }
    let fresh = fetch(url, api_key, name).await;
    if fresh.get("capabilities").and_then(Value::as_array).is_some_and(|c| !c.is_empty()) {
        if let Ok(mut cache) = CACHE.lock() {
            cache.insert(key, fresh.clone());
        }
    }
    fresh
}

async fn show(url: &str, api_key: &str, model_name: &str) -> Option<Value> {
    let mut request = super::http_client()
        .post(format!("{url}/api/show"))
        .json(&json!({ "model": model_name }))
        .timeout(super::CATALOG_TIMEOUT);
    if !api_key.is_empty() {
        request = request.bearer_auth(api_key);
    }
    let response = request.send().await.ok().filter(|r| r.status().is_success())?;
    response.json().await.ok()
}

async fn fetch(url: &str, api_key: &str, model_name: &str) -> Value {
    let Some(body) = show(url, api_key, model_name).await else {
        return json!({});
    };
    let capabilities = declared(&body);
    let has = |name: &str| capabilities.iter().any(|c| c == name);
    json!({
        "capabilities": capabilities,
        "supportsTools": has("tools"),
        "supportsVision": has("vision"),
        "supportsReasoning": has("thinking"),
        "contextWindow": super::model_profile::ollama_context_window(&body),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Defeito real: `/api/tags` mistura os dois e cada seletor oferecia modelos do outro.
    #[test]
    fn catalog_splits_chat_and_embedding_models_by_capability() {
        assert!(matches_kind(&["embedding"], "embedding"));
        assert!(!matches_kind(&["embedding"], "chat"));
        assert!(matches_kind(&["completion", "tools"], "chat"));
        assert!(!matches_kind(&["completion", "tools"], "embedding"));
    }

    /// Ollama antigo não devolve `capabilities`: o GGUF decide, nunca o nome do modelo.
    #[test]
    fn an_old_server_is_read_from_the_gguf_keys() {
        assert_eq!(declared(&json!({ "model_info": { "bert.pooling_type": 1, "bert.context_length": 512 } })), ["embedding"]);
        assert_eq!(declared(&json!({ "model_info": { "gemma4.vision.block_count": 27 } })), ["completion", "vision"]);
        assert_eq!(declared(&json!({ "model_info": { "llama.block_count": 32 }, "projector_info": { "clip.has_vision_encoder": true } })), ["completion", "vision"]);
        assert_eq!(declared(&json!({ "model_info": { "qwen3.context_length": 40960 } })), ["completion"]);
        assert!(declared(&json!({})).is_empty());
    }

    #[test]
    fn listed_capabilities_win_over_the_gguf_keys() {
        let body = json!({ "capabilities": ["completion", "vision"], "model_info": { "x.pooling_type": 1 } });
        assert_eq!(declared(&body), ["completion", "vision"]);
    }
}
