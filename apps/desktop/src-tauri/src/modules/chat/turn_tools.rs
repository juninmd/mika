//! O que a Mika FEZ num turno, gravado no histórico: cada tool que terminou vira uma linha
//! `role = "tool"` antes da resposta, para o painel de histórico mostrar "Buscou na memória",
//! "Criou lembrete" etc. sob a fala dela. `ChatMessage::to_rig` descarta `tool`, então nada disso
//! volta ao modelo nem ao resumo rolante.
//!
//! Só um resumo curto e redigido do resultado é gravado: o resultado cru pode ser uma página
//! inteira ou ter segredo, e histórico de conversa já é dado privado do usuário.

use std::sync::Mutex;

use serde_json::{json, Value};

use super::history::ChatMessage;
use crate::modules::brain::turn::TurnEvent;

pub(super) const TOOL_ROLE: &str = "tool";
const SUMMARY_MAX_CHARS: usize = 160;
const MAX_TOOLS_PER_TURN: usize = 12;
const SUMMARY_KEYS: [&str; 6] = ["summary", "message", "text", "content", "result", "error"];

#[derive(Default)]
pub(super) struct TurnTools(Mutex<Vec<Value>>);

impl TurnTools {
    /// Guarda a tool que terminou; ignora o resto e passa do teto sem crescer.
    pub(super) fn observe(&self, event: &TurnEvent) {
        let TurnEvent::ToolCallFinished { name, action, ok, result, duration_ms } = event else { return };
        // Abrir o catálogo de tools é bastidor do modelo, não algo que ela fez pelo usuário.
        if name == crate::modules::brain::turn::CATALOG_TOOL {
            return;
        }
        let Ok(mut tools) = self.0.lock() else { return };
        if tools.len() < MAX_TOOLS_PER_TURN {
            tools.push(json!({ "name": name, "action": action, "ok": ok, "summary": summarize(result), "durationMs": duration_ms }));
        }
    }

    /// Uma `ChatMessage` por tool, com o mesmo instante: entram entre a pergunta e a resposta.
    pub(super) fn into_messages(self, id: impl Fn() -> String, timestamp_ms: u64) -> Vec<ChatMessage> {
        let tools = self.0.into_inner().unwrap_or_default();
        tools.into_iter().map(|tool| ChatMessage { id: id(), role: TOOL_ROLE.into(), content: tool.to_string(), timestamp_ms }).collect()
    }
}

/// Primeiro texto útil do resultado (campos comuns das tools), senão o JSON compacto; cortado e redigido.
fn summarize(result: &Value) -> String {
    let text = match result {
        Value::String(text) => text.clone(),
        Value::Object(map) => SUMMARY_KEYS
            .iter()
            .find_map(|key| map.get(*key).and_then(Value::as_str).filter(|s| !s.trim().is_empty()).map(str::to_string))
            .unwrap_or_else(|| result.to_string()),
        Value::Null => String::new(),
        other => other.to_string(),
    };
    let redacted = crate::modules::system::log_redact::redact(text.trim());
    truncate_chars(&redacted, SUMMARY_MAX_CHARS)
}

fn truncate_chars(text: &str, max: usize) -> String {
    match text.char_indices().nth(max) {
        Some((cut, _)) => format!("{}…", &text[..cut]),
        None => text.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn finished(name: &str, result: Value) -> TurnEvent {
        TurnEvent::ToolCallFinished { name: name.into(), action: Some("search".into()), ok: true, result, duration_ms: 42 }
    }

    fn collected(events: &[TurnEvent]) -> Vec<Value> {
        let tools = TurnTools::default();
        events.iter().for_each(|event| tools.observe(event));
        tools.into_messages(|| "id".into(), 7).into_iter().map(|m| serde_json::from_str(&m.content).unwrap()).collect()
    }

    #[test]
    fn only_finished_tools_become_history_rows_and_never_reach_the_model() {
        let tools = TurnTools::default();
        tools.observe(&TurnEvent::ToolCallStarted { name: "memory".into() });
        tools.observe(&TurnEvent::TextChunk("oi".into()));
        tools.observe(&finished("memory", json!({ "message": "3 lembranças" })));
        let messages = tools.into_messages(|| "tool-1".into(), 7);
        assert_eq!(messages.len(), 1);
        assert_eq!(messages[0].role, "tool");
        assert!(messages[0].to_rig().is_none(), "o modelo não pode reler o resultado como fala");
        let row: Value = serde_json::from_str(&messages[0].content).unwrap();
        assert_eq!((row["name"].as_str(), row["summary"].as_str(), row["ok"].as_bool()), (Some("memory"), Some("3 lembranças"), Some(true)));
    }

    #[test]
    fn opening_the_tool_catalog_is_not_shown_as_something_she_did() {
        let rows = collected(&[finished("tool_catalog", json!({ "loaded": ["steam"] })), finished("steam", json!({ "message": "3 jogos" }))]);
        assert_eq!(rows.iter().map(|r| r["name"].as_str().unwrap()).collect::<Vec<_>>(), vec!["steam"]);
    }

    #[test]
    fn a_long_result_is_cut_on_a_char_boundary() {
        let rows = collected(&[finished("web", json!({ "content": "ã".repeat(500) }))]);
        let summary = rows[0]["summary"].as_str().unwrap();
        assert_eq!(summary.chars().count(), SUMMARY_MAX_CHARS + 1, "{summary}");
        assert!(summary.ends_with('…'));
    }

    #[test]
    fn a_result_without_text_fields_falls_back_to_compact_json() {
        let rows = collected(&[finished("reminder", json!({ "id": 3, "at": "14:00" }))]);
        let summary: Value = serde_json::from_str(rows[0]["summary"].as_str().unwrap()).unwrap();
        assert_eq!(summary, json!({ "id": 3, "at": "14:00" }));
    }

    #[test]
    fn a_runaway_tool_loop_does_not_grow_the_history_without_bound() {
        let events: Vec<TurnEvent> = (0..50).map(|i| finished("loop", json!(i))).collect();
        assert_eq!(collected(&events).len(), MAX_TOOLS_PER_TURN);
    }
}
