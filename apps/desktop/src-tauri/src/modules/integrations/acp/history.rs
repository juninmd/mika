//! Histórico das conversas ACP, só em memória: a janela de Configurações é recriada a cada abertura
//! e reconstrói a conversa daqui. O texto do harness nunca vai para o disco (ver `metadata.rs`);
//! depois de reiniciar o app, quem devolve a conversa é o próprio agente, no `session/load`.

use std::collections::{BTreeMap, HashMap, VecDeque};
use std::sync::{Arc, Mutex, MutexGuard};

use serde::Serialize;
use serde_json::{json, Value};

const MAX_BYTES_PER_SESSION: usize = 4 * 1024 * 1024;
const MAX_SESSIONS: usize = 30;

/// Pedido do usuário, na mesma fila dos eventos do harness.
pub const USER_PROMPT: &str = "user_prompt";
const USER_CHUNK: &str = "user_message_chunk";

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionHistory {
    pub events: Vec<Value>,
    /// Número do último evento incluído; os que chegarem ao vivo depois dele são novos.
    pub last_seq: u64,
}

#[derive(Default)]
struct SessionLog {
    events: VecDeque<(Value, usize)>,
    /// Eventos que descrevem o estado atual da sessão: só o último de cada tipo interessa.
    latest: BTreeMap<String, Value>,
    bytes: usize,
    last_seq: u64,
}

#[derive(Default)]
struct HistoryState {
    seq: u64,
    logs: HashMap<String, SessionLog>,
    /// Conversas sendo reenviadas pelo agente no `session/load`.
    replays: HashMap<String, SessionLog>,
}

#[derive(Clone, Default)]
pub struct HistoryLog(Arc<Mutex<HistoryState>>);

fn kind_of(event: &Value) -> &str {
    event["kind"].as_str().unwrap_or("")
}

fn is_text_chunk(kind: &str) -> bool {
    matches!(kind, "agent_message_chunk" | "agent_thought_chunk" | USER_PROMPT)
}

fn is_session_state(kind: &str) -> bool {
    matches!(
        kind,
        "usage_update" | "available_commands_update" | "current_mode_update" | "config_option_update" | "session_info_update"
    )
}

/// Só entram os status que mudam a conversa exibida.
fn is_silent_status(event: &Value) -> bool {
    kind_of(event) == "status" && matches!(event["status"].as_str(), Some("ready" | "config" | "cancelling" | "disconnected"))
}

fn has_diff(event: &Value) -> bool {
    event["update"]["content"].as_array().is_some_and(|blocks| blocks.iter().any(|block| block["type"] == "diff"))
}

impl SessionLog {
    fn push(&mut self, mut event: Value) {
        let kind = kind_of(&event).to_string();
        self.last_seq = event["seq"].as_u64().unwrap_or(self.last_seq);
        if is_session_state(&kind) {
            self.latest.insert(kind, event);
            return;
        }
        if is_silent_status(&event) || self.append_text(&kind, &event) || self.merge_tool(&kind, &event) {
            return;
        }
        if is_text_chunk(&kind) && event["text"].is_string() {
            // O texto já está em `text`; guardar também o bloco cru dobraria o tamanho.
            event.as_object_mut().map(|fields| fields.remove("update"));
        }
        let size = event.to_string().len();
        self.bytes += size;
        self.events.push_back((event, size));
        self.trim();
    }

    fn append_text(&mut self, kind: &str, event: &Value) -> bool {
        // Dois pedidos seguidos do usuário são dois pedidos; só o replay chega em pedaços.
        if !is_text_chunk(kind) || (kind == USER_PROMPT && event["replay"] != json!(true)) {
            return false;
        }
        let Some(text) = event["text"].as_str() else { return false };
        let Some((last, size)) = self.events.back_mut() else { return false };
        if kind_of(last) != kind {
            return false;
        }
        let Some(Value::String(stored)) = last.get_mut("text") else { return false };
        stored.push_str(text);
        *size += text.len();
        self.bytes += text.len();
        self.trim();
        true
    }

    /// Atualizações seguidas da mesma ferramenta trazem a saída inteira de novo; sem juntar, um
    /// comando falante expulsaria o resto da conversa.
    fn merge_tool(&mut self, kind: &str, event: &Value) -> bool {
        if kind != "tool_call_update" {
            return false;
        }
        let id = &event["update"]["toolCallId"];
        let same_tool = |stored: &Value| kind_of(stored) == kind && &stored["update"]["toolCallId"] == id;
        let Some((stored, size)) = self.events.iter_mut().rev().find(|(stored, _)| same_tool(stored)) else { return false };
        // O diff vem só no primeiro aviso; a tela o combina com o que chega depois.
        if has_diff(stored) {
            return false;
        }
        let (Some(target), Some(fields)) = (stored["update"].as_object_mut(), event["update"].as_object()) else { return false };
        target.extend(fields.clone());
        let new_size = stored.to_string().len();
        self.bytes = self.bytes - *size + new_size;
        *size = new_size;
        self.trim();
        true
    }

    fn trim(&mut self) {
        while self.bytes > MAX_BYTES_PER_SESSION && self.events.len() > 1 {
            if let Some((_, size)) = self.events.pop_front() {
                self.bytes -= size;
            }
        }
    }

    fn snapshot(&self) -> SessionHistory {
        let events = self.events.iter().map(|(event, _)| event).chain(self.latest.values()).cloned().collect();
        SessionHistory { events, last_seq: self.last_seq }
    }
}

impl HistoryLog {
    fn lock(&self) -> MutexGuard<'_, HistoryState> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Numera e guarda o evento. `None` quando ele pertence a um replay e não deve ir para a tela.
    pub fn record(&self, mut event: Value) -> Option<Value> {
        let mut state = self.lock();
        let Some(id) = event["sessionId"].as_str().map(str::to_string) else { return Some(event) };
        state.seq += 1;
        event["seq"] = json!(state.seq);
        if let Some(replay) = state.replays.get_mut(&id) {
            if kind_of(&event) == USER_CHUNK {
                event["kind"] = json!(USER_PROMPT);
                event["replay"] = json!(true);
            }
            replay.push(event);
            return None;
        }
        // O agente pode ecoar o pedido, que já foi guardado ao ser enviado.
        if kind_of(&event) != USER_CHUNK {
            state.logs.entry(id).or_default().push(event.clone());
            state.evict();
        }
        Some(event)
    }

    pub fn begin_replay(&self, session_id: &str) {
        self.lock().replays.insert(session_id.to_string(), SessionLog::default());
    }

    /// Troca o histórico pelo que o agente reenviou; um agente que retoma sem reenviar nada mantém
    /// o que já estava guardado.
    pub fn end_replay(&self, session_id: &str, succeeded: bool) {
        let mut state = self.lock();
        let Some(replay) = state.replays.remove(session_id) else { return };
        if !succeeded {
            return;
        }
        if !replay.events.is_empty() {
            state.logs.insert(session_id.to_string(), replay);
            state.evict();
        } else if !replay.latest.is_empty() {
            let log = state.logs.entry(session_id.to_string()).or_default();
            log.last_seq = log.last_seq.max(replay.last_seq);
            log.latest.extend(replay.latest);
        }
    }

    pub fn snapshot(&self, session_id: &str) -> SessionHistory {
        self.lock().logs.get(session_id).map(SessionLog::snapshot).unwrap_or_default()
    }

    pub fn has(&self, session_id: &str) -> bool {
        self.lock().logs.contains_key(session_id)
    }

    pub fn is_empty(&self) -> bool {
        self.lock().logs.is_empty()
    }

    /// Lê os eventos do mais novo ao mais velho sem copiar a conversa, que pode ter megabytes.
    pub fn newest_first<R>(&self, session_id: &str, read: impl FnOnce(&mut dyn Iterator<Item = &Value>) -> R) -> Option<R> {
        let state = self.lock();
        let log = state.logs.get(session_id)?;
        Some(read(&mut log.events.iter().rev().map(|(event, _)| event)))
    }

    pub fn forget(&self, session_id: &str) {
        self.lock().logs.remove(session_id);
    }
}

impl HistoryState {
    fn evict(&mut self) {
        while self.logs.len() > MAX_SESSIONS {
            let Some(oldest) = self.logs.iter().min_by_key(|(_, log)| log.last_seq).map(|(id, _)| id.clone()) else { return };
            self.logs.remove(&oldest);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn event(kind: &str, extra: Value) -> Value {
        let mut value = json!({ "sessionId": "s1", "kind": kind });
        value.as_object_mut().unwrap().extend(extra.as_object().unwrap().clone());
        value
    }

    fn texts(log: &HistoryLog) -> Vec<(String, String)> {
        let events = log.snapshot("s1").events;
        events.iter().map(|e| (kind_of(e).to_string(), e["text"].as_str().unwrap_or("").to_string())).collect()
    }

    #[test]
    fn a_reopened_window_reads_the_whole_conversation_and_where_it_ends() {
        let log = HistoryLog::default();
        log.record(event(USER_PROMPT, json!({ "text": "um" })));
        log.record(event(USER_PROMPT, json!({ "text": "dois" })));
        log.record(event("agent_message_chunk", json!({ "text": "fe" })));
        log.record(event("usage_update", json!({ "update": { "used": 1 } })));
        log.record(event("usage_update", json!({ "update": { "used": 2 } })));
        let live = log.record(event("agent_message_chunk", json!({ "text": "ito" }))).unwrap();

        let snapshot = log.snapshot("s1");
        assert_eq!(snapshot.last_seq, live["seq"].as_u64().unwrap());
        assert_eq!(snapshot.events.last().unwrap()["update"]["used"], json!(2));
        let expected = [(USER_PROMPT, "um"), (USER_PROMPT, "dois"), ("agent_message_chunk", "feito"), ("usage_update", "")];
        assert_eq!(texts(&log), expected.map(|(kind, text)| (kind.to_string(), text.to_string())));
        assert!(log.snapshot("outra").events.is_empty());
    }

    #[test]
    fn a_chatty_command_neither_evicts_the_conversation_nor_loses_the_diff() {
        let log = HistoryLog::default();
        log.record(event(USER_PROMPT, json!({ "text": "rode" })));
        let diff = json!([{ "type": "diff", "path": "a.ts", "newText": "x" }]);
        log.record(event("tool_call_update", json!({ "update": { "toolCallId": "t", "content": diff } })));
        let output = "x".repeat(MAX_BYTES_PER_SESSION / 4);
        for _ in 0..10 {
            log.record(event("tool_call_update", json!({ "update": { "toolCallId": "t", "content": [{ "type": "content", "text": output }] } })));
        }
        log.record(event("tool_call_update", json!({ "update": { "toolCallId": "t", "status": "completed" } })));
        let events = log.snapshot("s1").events;
        assert_eq!(events[0]["text"], json!("rode"));
        assert!(has_diff(&events[1]));
        assert_eq!(events.len(), 3);
        assert_eq!(events[2]["update"]["status"], json!("completed"));
        assert_eq!(events[2]["update"]["content"][0]["text"], json!(output));
    }

    #[test]
    fn a_huge_conversation_drops_the_oldest_events_first() {
        let log = HistoryLog::default();
        let big = "x".repeat(MAX_BYTES_PER_SESSION / 2);
        for text in ["primeiro", &big, &big, "último"] {
            log.record(event(USER_PROMPT, json!({ "text": text })));
        }
        let kept = texts(&log);
        assert_eq!(kept.last().unwrap().1, "último");
        assert!(kept.iter().all(|(_, text)| text != "primeiro"));
    }

    #[test]
    fn a_replay_replaces_the_log_without_reaching_the_screen() {
        let log = HistoryLog::default();
        log.record(event(USER_PROMPT, json!({ "text": "velho" })));
        log.begin_replay("s1");
        for (kind, text) in [(USER_CHUNK, "o"), (USER_CHUNK, "i"), ("agent_message_chunk", "olá")] {
            assert!(log.record(event(kind, json!({ "text": text }))).is_none());
        }
        assert_eq!(texts(&log)[0].1, "velho");
        log.end_replay("s1", true);
        assert_eq!(texts(&log), [(USER_PROMPT, "oi"), ("agent_message_chunk", "olá")].map(|(k, t)| (k.to_string(), t.to_string())));

        // Nem uma retomada vazia nem uma que falhou apagam o que já existe.
        for succeeded in [true, false] {
            log.begin_replay("s1");
            log.end_replay("s1", succeeded);
            assert_eq!(texts(&log).len(), 2);
        }
    }
}
