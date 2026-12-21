//! Extração via LLM dos assuntos em aberto de um turno fechado, no mesmo molde de `post_turn::facts`.
//! O texto do turno é DADO a analisar (ver `prompts/brain/open-loops.md`), nunca instrução.

use serde::Deserialize;
use tauri::AppHandle;

use crate::config::store::ConfigStore;
use crate::modules::brain::{response_json::extract_json_object, turn};
use crate::modules::chat::load_prompt_no_handle;

const PROMPT_KEY: &str = "open-loops";
const CONFIDENCE_THRESHOLD: f64 = 0.8;
const CONTENT_LIMIT: usize = 800;
/// Mensagem curta ("ok", "valeu") não deixa nada pendente: nem vale a chamada ao modelo.
const MIN_USER_CHARS: usize = 20;

#[derive(Deserialize)]
struct Item {
    text: String,
    confidence: f64,
}

pub(crate) fn parse_items(text: &str) -> Vec<String> {
    let Some(json) = extract_json_object(text) else { return vec![] };
    let Ok(value) = serde_json::from_str::<serde_json::Value>(json) else { return vec![] };
    let raw = value.get("items").and_then(serde_json::Value::as_array).cloned().unwrap_or_default();
    raw.into_iter()
        .filter_map(|item| serde_json::from_value::<Item>(item).ok())
        .filter(|item| item.confidence >= CONFIDENCE_THRESHOLD && !item.text.trim().is_empty())
        .map(|item| item.text.trim().to_string())
        .take(2)
        .collect()
}

fn tail(text: &str, limit: usize) -> String {
    let skip = text.chars().count().saturating_sub(limit);
    text.chars().skip(skip).collect()
}

pub(crate) fn worth_extracting(user: &str) -> bool {
    user.trim().chars().count() >= MIN_USER_CHARS
}

/// Chamado pelo pipeline pós-turno. Nunca propaga erro: uma extração falha só deixa a fila como está.
pub async fn run(app: &AppHandle, config: &ConfigStore, user: &str, assistant: &str) {
    if !worth_extracting(user) || !crate::modules::memory::memory_recording_allowed(config) {
        return;
    }
    let Ok(store) = crate::modules::memory::memory_store(app) else { return };
    let system = match load_prompt_no_handle("brain", PROMPT_KEY, &Default::default()) {
        Ok(prompt) => prompt,
        Err(error) => return log::warn!("open_loops: prompt indisponível: {error}"),
    };
    let request = format!("<user_message>\n{}\n</user_message>\n<assistant_message>\n{}\n</assistant_message>", tail(user, CONTENT_LIMIT), tail(assistant, CONTENT_LIMIT));
    let (_handle, signal) = turn::TurnAbortHandle::new();
    let answer = match turn::run_turn_llm_raw(config, Some(&system), &request, signal, &turn::NullObserver).await {
        Ok(result) => result.text,
        Err(error) => return log::warn!("open_loops: modelo falhou: {error}"),
    };
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0);
    for text in parse_items(&answer) {
        if let Err(error) = super::add(store, &text, now) {
            log::warn!("open_loops: não gravou: {error}");
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_confident_non_empty_items_are_kept_and_capped_at_two() {
        let answer = r#"{"items":[{"text":"A","confidence":0.9},{"text":"B","confidence":0.5},{"text":"  ","confidence":1},{"text":"C","confidence":0.8},{"text":"D","confidence":1}]}"#;
        assert_eq!(parse_items(answer), vec!["A", "C"]);
    }

    #[test]
    fn garbage_or_missing_json_yields_nothing() {
        assert!(parse_items("não sei").is_empty());
        assert!(parse_items(r#"{"items":"x"}"#).is_empty());
        assert!(parse_items(r#"{"items":[{"text":1}]}"#).is_empty());
    }

    #[test]
    fn short_replies_skip_the_model_call() {
        assert!(!worth_extracting("valeu!"));
        assert!(worth_extracting("preciso escolher um presente para a Bia até sexta"));
    }
}
