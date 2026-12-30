//! Próxima mensagem sugerida: depois de um turno do chat, um pedido curto ao modelo de FUNDO
//! (`ModelRole::Background`) prevê o que o usuário deve digitar em seguida. O compositor mostra o
//! texto apagado no campo vazio e o Tab o aceita. Só com `llm.suggestNextPrompt` ligado: é um
//! pedido a mais por turno no provedor do papel de fundo.

use std::collections::HashMap;

use serde_json::json;
use tauri::{AppHandle, Emitter};

use super::history::ChatMessage;
use crate::config::store::ConfigStore;
use crate::modules::brain::turn;

/// Espelhado em `DESKTOP_EVENT_CHANNELS.ChatPromptSuggestion`.
pub const SUGGESTION_EVENT: &str = "mika:event:chat:prompt-suggestion";
const NONE_TOKEN: &str = "[NONE]";
const RECENT_MESSAGES: usize = 6;
const LINE_CHARS: usize = 400;
const MAX_SUGGESTION_CHARS: usize = 120;

pub fn enabled(store: &ConfigStore) -> bool {
    store.get("llm.suggestNextPrompt").and_then(|v| v.as_bool()).unwrap_or(false)
}

/// As últimas `last` falas, uma por linha (`user:`/`assistant:`), cada uma cortada em [`LINE_CHARS`].
pub(crate) fn transcript(messages: &[ChatMessage], last: usize) -> String {
    let recent: Vec<&ChatMessage> = messages.iter().filter(|m| m.role == "user" || m.role == "assistant").collect();
    let start = recent.len().saturating_sub(last);
    recent[start..]
        .iter()
        .map(|m| format!("{}: {}", m.role, m.content.chars().take(LINE_CHARS).collect::<String>().replace('\n', " ")))
        .collect::<Vec<_>>()
        .join("\n")
}

/// Limpa a resposta do modelo: `None` para `[NONE]`, vazio, texto longo demais ou com segredo.
pub(crate) fn clean(raw: &str) -> Option<String> {
    let text = crate::modules::voice::strip_emotion_tags(raw.trim()).trim().trim_matches(['"', '“', '”']).trim().to_string();
    if text.is_empty() || text.contains(NONE_TOKEN) || text.contains('\n') || text.chars().count() > MAX_SUGGESTION_CHARS {
        return None;
    }
    if !text.chars().any(char::is_alphanumeric) {
        return None;
    }
    let redacted = crate::modules::memory::redact::redact_secrets(&text);
    (redacted == text).then_some(text)
}

/// Pede a sugestão e a entrega à janela do chat. Falha só loga: a sugestão é opcional.
pub fn spawn(app: AppHandle, window_label: String, store: std::sync::Arc<ConfigStore>, messages: Vec<ChatMessage>) {
    if !enabled(&store) {
        return;
    }
    tauri::async_runtime::spawn(async move {
        let Ok(system) = super::load_prompt_no_handle("brain", "next-prompt", &HashMap::new()) else {
            return log::warn!("sugestão de mensagem sem prompt");
        };
        let (_handle, signal) = turn::TurnAbortHandle::new();
        let outcome = turn::run_turn_llm_raw(&store, Some(&system), &transcript(&messages, RECENT_MESSAGES), signal, &turn::NullObserver).await;
        let text = match outcome {
            Ok(result) => clean(&result.text),
            Err(error) => return log::info!("sugestão de mensagem indisponível: {error}"),
        };
        let _ = app.emit_to(window_label.as_str(), SUGGESTION_EVENT, json!({ "text": text }));
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn message(role: &str, content: &str) -> ChatMessage {
        ChatMessage { id: content.into(), role: role.into(), content: content.into(), timestamp_ms: 1, attachment_previews: Vec::new() }
    }

    #[test]
    fn the_transcript_keeps_the_last_turns_and_drops_failed_ones() {
        let mut messages: Vec<ChatMessage> = (0..10).map(|i| message(if i % 2 == 0 { "user" } else { "assistant" }, &format!("m{i}"))).collect();
        messages.push(message("system", "erro"));
        let text = transcript(&messages, RECENT_MESSAGES);
        assert!(!text.contains("m3") && text.contains("user: m4") && text.ends_with("assistant: m9"), "{text}");
        assert!(!text.contains("erro"));
    }

    /// The ghost text is typed by the user with one key: anything odd is dropped, never shown.
    #[test]
    fn only_a_short_single_line_follow_up_is_kept() {
        assert_eq!(clean("  \"E no modo difícil?\" "), Some("E no modo difícil?".into()));
        assert_eq!(clean("[NONE]"), None);
        assert_eq!(clean("linha um\nlinha dois"), None);
        assert_eq!(clean(&"a".repeat(200)), None);
        assert_eq!(clean("..."), None);
    }

    #[test]
    fn suggestion_event_is_declared_in_the_typescript_contract() {
        let contract = include_str!("../../../../../../packages/sdk/src/contracts/desktop-ipc-channels.ts");
        assert!(contract.contains(&format!("ChatPromptSuggestion: '{SUGGESTION_EVENT}'")));
    }

    #[test]
    fn the_prompt_file_names_the_none_token() {
        assert!(include_str!("../../../../prompts/brain/next-prompt.md").contains(NONE_TOKEN));
    }
}
