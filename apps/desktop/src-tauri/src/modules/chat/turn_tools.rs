//! O que a Mika FEZ num turno, gravado no histórico: cada tool que terminou vira uma linha
//! `role = "tool"` antes da resposta, para o painel de histórico mostrar "Buscou na memória",
//! "Criou lembrete" etc. sob a fala dela. `ChatMessage::to_rig` descarta `tool`, então nenhuma linha
//! volta ao modelo como fala nem entra no resumo rolante; o que o modelo relê é `tool_recall.rs`.
//!
//! Só um resumo curto e redigido do resultado é gravado: o resultado cru pode ser uma página
//! inteira ou ter segredo, e histórico de conversa já é dado privado do usuário.

use std::sync::Mutex;

use serde_json::{json, Value};

use super::history::ChatMessage;
use crate::modules::brain::turn::TurnEvent;

pub(super) const TOOL_ROLE: &str = "tool";
/// The request of a turn that acted but never replied: shown to the user, never sent to the model.
pub(super) const UNANSWERED_ROLE: &str = "user-unanswered";
const SUMMARY_MAX_CHARS: usize = 160;
const MAX_TOOLS_PER_TURN: usize = 12;
/// What they return is never written: the owner was told that the sound of the computer becomes no file.
const NEVER_WRITTEN: [&str; 1] = ["computer_audio"];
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
            let mut row = json!({ "name": name, "action": action, "ok": ok, "summary": summarize(result), "durationMs": duration_ms });
            if NEVER_WRITTEN.contains(&name.as_str()) {
                row["summary"] = json!("");
            }
            if is_still_running(result) {
                row["stillRunning"] = json!(true);
                row["summary"] = json!("");
            }
            if let Some(photo) = result["data"]["photo"].as_str() {
                row["photo"] = json!(photo);
                row["summary"] = json!("");
            }
            tools.push(row);
        }
    }

    /// Whether something happened that a turn WITHOUT a reply (stopped, failed) must still leave in the
    /// history: a tool that worked, or one that stopping did not interrupt.
    pub(super) fn left_a_mark(&self) -> bool {
        self.0.lock().is_ok_and(|tools| tools.iter().any(|tool| tool["ok"] == true || tool["stillRunning"] == true))
    }

    /// Addresses of the photos she sent in this turn (`features::selfie`), for whoever shows the reply.
    pub(super) fn photos(&self) -> Vec<String> {
        let Ok(tools) = self.0.lock() else { return vec![] };
        tools.iter().filter_map(|tool| tool["photo"].as_str().map(str::to_string)).collect()
    }

    /// Uma `ChatMessage` por tool, com o mesmo instante: entram entre a pergunta e a resposta.
    pub(super) fn into_messages(self, id: impl Fn() -> String, timestamp_ms: u64) -> Vec<ChatMessage> {
        let tools = self.0.into_inner().unwrap_or_default();
        tools.into_iter().map(|tool| ChatMessage { id: id(), role: TOOL_ROLE.into(), content: tool.to_string(), timestamp_ms, attachment_previews: Vec::new() }).collect()
    }
}

/// `brain::turn::tool_step`: the user stopped the turn, but this action was not interrupted.
fn is_still_running(result: &Value) -> bool {
    result.get("stillRunning").and_then(Value::as_bool).unwrap_or(false)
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

    /// The history opens again days later: without the address in the row the photo would be lost.
    #[test]
    fn a_photo_she_sent_stays_with_the_reply() {
        let address = "mika-selfie:selfie-0.jpg";
        let sent = finished("selfie", json!({ "success": true, "data": { "photo": address, "scene": "beach" } }));
        let tools = TurnTools::default();
        [&finished("memory", json!({ "message": "3" })), &sent].into_iter().for_each(|event| tools.observe(event));
        assert_eq!(tools.photos(), [address]);
        assert_eq!(collected(&[sent])[0]["photo"], address);
    }

    #[test]
    fn what_she_heard_on_the_computer_is_not_written_to_the_history() {
        let heard = json!({ "success": true, "data": { "words": "a senha do cofre", "seconds": 5 } });
        let rows = collected(&[finished("computer_audio", heard)]);
        assert_eq!(rows[0]["name"], "computer_audio");
        assert!(!rows[0].to_string().contains("senha"), "{}", rows[0]);
    }

    #[test]
    fn opening_the_tool_catalog_is_not_shown_as_something_she_did() {
        let rows = collected(&[finished("tool_catalog", json!({ "loaded": ["steam"] })), finished("steam", json!({ "message": "3 jogos" }))]);
        assert_eq!(rows.iter().map(|r| r["name"].as_str().unwrap()).collect::<Vec<_>>(), vec!["steam"]);
    }

    /// A turn stopped midway used to leave nothing in the history, even with the erase still going.
    #[test]
    fn only_a_turn_that_did_something_leaves_a_mark_without_a_reply() {
        let failed = |result: Value| TurnEvent::ToolCallFinished { name: "memory_console".into(), action: None, ok: false, result, duration_ms: 1 };
        let left_a_mark = |event: TurnEvent| {
            let tools = TurnTools::default();
            tools.observe(&event);
            tools.left_a_mark()
        };
        assert!(!TurnTools::default().left_a_mark());
        assert!(!left_a_mark(failed(json!({ "success": false, "error": "cancelled" }))));
        assert!(left_a_mark(finished("reminder", json!({ "id": 1 }))));

        let still_running = failed(json!({ "success": false, "stillRunning": true }));
        assert!(left_a_mark(still_running.clone()));
        let row = &collected(&[still_running])[0];
        assert_eq!((&row["stillRunning"], &row["ok"], &row["summary"]), (&json!(true), &json!(false), &json!("")));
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
