//! Histórico de chat — porte de `HistoryState`/`HistoryService`
//! (`apps/desktop/src/main/services/chat/history-state.ts` + `history.service.ts`). O array
//! `this.messages` do TypeScript é a fonte de verdade EM MEMÓRIA de uma sessão; o banco é
//! persistência por trás dela. Este arquivo cobre só o tipo `ChatMessage` e os dois handlers de
//! IPC que leem/apagam o histórico — a store em si (`HistoryStore`) mora em `history_store.rs`, e
//! a persistência SQLite em `chat_db.rs`/`session_adoption.rs` (ver o cabeçalho de cada um).
//!
//! **Por que não `modules::memory::MemoryStore` (rusqlite) para o histórico.** Aquele store guarda
//! memória EPISÓDICA — fatos e resumos que sobrevivem entre sessões, schema que a fase 3 da
//! migração já decidiu para esse propósito. Histórico de conversa é outra coisa: as mensagens
//! brutas do turno atual, no formato que `mika:chat-send`/`mika:chat-history` trocam com o
//! renderer. Gravar nas tabelas de memória episódica misturaria dois formatos que a fase 3 manteve
//! deliberadamente separados — por isso `chat_db.rs` abre seu PRÓPRIO arquivo (`chat.db`, o mesmo
//! caminho que o TypeScript já usa hoje), não `memory.db`.
//!
//! **Conversas nomeadas (porte de `session-manager.ts`).** `chat_sessions` guarda título e ordem de
//! atividade; `chat_db.rs` expõe listar/criar/renomear/apagar e `history_store.rs` troca o estado em
//! memória sob o mesmo lock (subindo o `epoch` para descartar turno/resumo em voo da conversa
//! anterior). O resumo rolante e as mensagens continuam por `session_id`, então cada conversa tem
//! seu próprio contexto sem apagar nada.

use rig_core::completion::Message as RigMessage;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use super::chat_db::{self, ChatSession};
use super::history_store::HistoryStore;
use crate::protocol::InvokeContext;
use crate::shell_actions::is_owner_surface;

/// Miniatura de uma imagem anexada ao turno, guardada junto da mensagem do usuário. O renderer
/// só manda data URL `data:image/...;base64,` já reduzida; a validação de fronteira mora em
/// `attachments.rs` e o teto vale para o banco inteiro (nunca entra no prompt do LLM).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AttachmentPreview {
    pub mime_type: String,
    pub preview: String,
}

/// Espelha `ChatMessage` de `packages/sdk/src/contracts/types/runtime-types.ts` nos campos que
/// `desktopChatHistoryResponseSchema` expõe (`id`, `role`, `content`, `timestamp` e, quando há
/// imagem, `attachmentPreviews`). `toolCallId`/`toolName`/`usage` continuam sem produtor nesta rodada.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ChatMessage {
    pub id: String,
    pub role: String,
    pub content: String,
    pub timestamp_ms: u64,
    pub attachment_previews: Vec<AttachmentPreview>,
}

impl ChatMessage {
    pub fn to_json(&self) -> Value {
        let mut body = json!({
            "id": self.id,
            "role": self.role,
            "content": self.content,
            "timestamp": self.timestamp_ms,
        });
        if !self.attachment_previews.is_empty() {
            body["attachmentPreviews"] = json!(self.attachment_previews);
        }
        body
    }

    /// Porte do filtro em `HistoryStore::to_turn_history`: `system` aqui é sempre um turno que
    /// FALHOU (o `content` é a mensagem de erro, convenção de `send.rs`) — dar isso ao modelo como
    /// fala real confundiria o próximo turno sobre o que de fato foi dito.
    pub(super) fn to_rig(&self) -> Option<RigMessage> {
        match self.role.as_str() {
            // `UNANSWERED_ROLE` stays out: a request without its reply reads as still pending, and the
            // next turn would run the stopped action again.
            "user" => Some(RigMessage::user(&self.content)),
            "assistant" => Some(RigMessage::assistant(&self.content)),
            _ => None,
        }
    }
}

/// `mika:chat-history`: devolve a forma de `desktopChatHistoryResponseSchema` a partir do store.
pub fn handle_chat_history(ctx: &InvokeContext, history: &HistoryStore) -> Result<Value, String> {
    if !is_owner_surface(ctx.window_type) {
        return Err(format!("mika:chat-history recusado para {:?}", ctx.window_type));
    }
    let messages: Vec<Value> = history.all()?.iter().map(ChatMessage::to_json).collect();
    Ok(json!({ "messages": messages }))
}

const MAX_SEARCH_SESSIONS: usize = 50;
const MAX_SEARCH_MESSAGES_PER_SESSION: usize = 200;
const MAX_SEARCH_MESSAGE_CHARS: usize = 8_000;

fn parse_search_session_limit(payload: &Value) -> Result<usize, String> {
    match payload.get("limit") {
        None | Some(Value::Null) => Ok(MAX_SEARCH_SESSIONS),
        Some(Value::Number(raw)) => match raw.as_u64() {
            Some(value) if (1..=MAX_SEARCH_SESSIONS as u64).contains(&value) => Ok(value as usize),
            _ => Err(format!("mika:chat-search-sessions: limit tem de ser inteiro entre 1 e {MAX_SEARCH_SESSIONS}")),
        },
        Some(_) => Err("mika:chat-search-sessions: limit tem de ser número".to_string()),
    }
}

/// `mika:chat-search-sessions`: bounded, owner-gated cross-session read for Ctrl+K Recall. Each
/// returned message carries `sessionId` and `sessionTitle` so the palette labels and jumps to the
/// conversation that owns the hit.
pub fn handle_chat_search_sessions(ctx: &InvokeContext, history: &HistoryStore, payload: &Value) -> Result<Value, String> {
    require_owner(ctx, "mika:chat-search-sessions")?;
    let session_limit = parse_search_session_limit(payload)?;
    let rows = history.search_messages(session_limit, MAX_SEARCH_MESSAGES_PER_SESSION, MAX_SEARCH_MESSAGE_CHARS)?;
    let messages: Vec<Value> = rows
        .into_iter()
        .map(|row| {
            json!({
                "id": row.message.id,
                "role": row.message.role,
                "content": row.message.content,
                "timestamp": row.message.timestamp_ms,
                "sessionId": row.session_id,
                "sessionTitle": row.session_title,
            })
        })
        .collect();
    Ok(json!({ "messages": messages }))
}

/// `mika:chat-clear`: esvazia o store (memória + disco) — mesma resposta `{ success: true }` de
/// `chat/ipc.ts::registerChatIPC`. `history.clear()` propaga erro se o delete no disco falhar —
/// nunca devolve sucesso para um apagar que não aconteceu (ver o cabeçalho de `history_store.rs`).
pub fn handle_chat_clear(ctx: &InvokeContext, history: &HistoryStore) -> Result<Value, String> {
    if !is_owner_surface(ctx.window_type) {
        return Err(format!("mika:chat-clear recusado para {:?}", ctx.window_type));
    }
    history.clear()?;
    Ok(json!({ "success": true }))
}

fn require_owner(ctx: &InvokeContext, channel: &str) -> Result<(), String> {
    if is_owner_surface(ctx.window_type) {
        Ok(())
    } else {
        Err(format!("{channel} recusado para {:?}", ctx.window_type))
    }
}

fn parse_session_id(channel: &str, payload: &Value) -> Result<String, String> {
    let raw = payload.get("sessionId").and_then(Value::as_str).ok_or_else(|| format!("{channel}: sessionId obrigatório"))?;
    let id = raw.trim();
    if id.is_empty() || id.chars().count() > 128 || id.chars().any(char::is_control) {
        return Err(format!("{channel}: sessionId inválido"));
    }
    Ok(id.to_string())
}

fn parse_message_id(channel: &str, payload: &Value) -> Result<String, String> {
    let raw = payload.get("messageId").and_then(Value::as_str).ok_or_else(|| format!("{channel}: messageId obrigatório"))?;
    let id = raw.trim();
    if id.is_empty() || id.chars().count() > 128 || id.chars().any(char::is_control) {
        return Err(format!("{channel}: messageId inválido"));
    }
    Ok(id.to_string())
}

/// `mika:chat-truncate-from`: corta a conversa atual a partir da mensagem escolhida (editar e
/// reenviar / regenerar). `removed` conta as linhas apagadas; o renderer recarrega o histórico.
pub fn handle_chat_truncate_from(ctx: &InvokeContext, history: &HistoryStore, payload: &Value) -> Result<Value, String> {
    require_owner(ctx, "mika:chat-truncate-from")?;
    let message_id = parse_message_id("mika:chat-truncate-from", payload)?;
    let removed = history.truncate_from(&message_id)?;
    Ok(json!({ "success": true, "removed": removed }))
}

fn parse_optional_title(channel: &str, payload: &Value) -> Result<Option<String>, String> {
    match payload.get("title") {
        None | Some(Value::Null) => Ok(None),
        Some(Value::String(raw)) => chat_db::validate_session_title(raw).map(Some).map_err(|e| format!("{channel}: {e}")),
        Some(_) => Err(format!("{channel}: title tem de ser texto")),
    }
}

fn parse_required_title(channel: &str, payload: &Value) -> Result<String, String> {
    parse_optional_title(channel, payload)?.ok_or_else(|| format!("{channel}: title obrigatório"))
}

fn sessions_json(store: &HistoryStore) -> Result<Vec<Value>, String> {
    Ok(store.sessions()?.iter().map(ChatSession::to_json).collect())
}

fn sessions_response(store: &HistoryStore, session: Option<ChatSession>) -> Result<Value, String> {
    let active = store.current_session_id()?;
    let mut body = json!({ "sessions": sessions_json(store)?, "activeSessionId": active });
    if let Some(session) = session {
        body["session"] = session.to_json();
    }
    Ok(body)
}

pub fn handle_chat_sessions_list(ctx: &InvokeContext, history: &HistoryStore) -> Result<Value, String> {
    require_owner(ctx, "mika:chat-session-list")?;
    sessions_response(history, None)
}

pub fn handle_chat_session_create(ctx: &InvokeContext, history: &HistoryStore, payload: &Value) -> Result<Value, String> {
    require_owner(ctx, "mika:chat-session-create")?;
    let title = parse_optional_title("mika:chat-session-create", payload)?.unwrap_or_else(|| chat_db::NEW_SESSION_TITLE.to_string());
    let session = history.create_session(&title)?;
    sessions_response(history, Some(session))
}

pub fn handle_chat_session_switch(ctx: &InvokeContext, history: &HistoryStore, payload: &Value) -> Result<Value, String> {
    require_owner(ctx, "mika:chat-session-switch")?;
    let id = parse_session_id("mika:chat-session-switch", payload)?;
    let session = history.switch_session(&id)?;
    sessions_response(history, Some(session))
}

pub fn handle_chat_session_rename(ctx: &InvokeContext, history: &HistoryStore, payload: &Value) -> Result<Value, String> {
    require_owner(ctx, "mika:chat-session-rename")?;
    let id = parse_session_id("mika:chat-session-rename", payload)?;
    let title = parse_required_title("mika:chat-session-rename", payload)?;
    let session = history.rename_session(&id, &title)?;
    sessions_response(history, Some(session))
}

pub fn handle_chat_session_delete(ctx: &InvokeContext, history: &HistoryStore, payload: &Value) -> Result<Value, String> {
    require_owner(ctx, "mika:chat-session-delete")?;
    let id = parse_session_id("mika:chat-session-delete", payload)?;
    history.delete_session(&id)?;
    sessions_response(history, None)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::protocol::WindowType;

    fn ctx(window_type: WindowType) -> InvokeContext {
        InvokeContext { window_type, window_label: "main".to_string(), plugin_id: None }
    }

    fn message(role: &str, content: &str) -> ChatMessage {
        ChatMessage {
            id: format!("{role}-1"),
            role: role.to_string(),
            content: content.to_string(),
            timestamp_ms: 1,
            attachment_previews: Vec::new(),
        }
    }

    /// Ids únicos entre conversas: o banco recusa PK duplicada (ver `chat_db.rs`).
    fn stored(role: &str, content: &str) -> ChatMessage {
        ChatMessage {
            id: format!("stored-{role}-{content}"),
            role: role.to_string(),
            content: content.to_string(),
            timestamp_ms: 1,
            attachment_previews: Vec::new(),
        }
    }

    #[test]
    fn to_json_carries_the_four_response_fields() {
        let json = message("user", "oi").to_json();
        assert_eq!(json["id"], "user-1");
        assert_eq!(json["role"], "user");
        assert_eq!(json["content"], "oi");
        assert_eq!(json["timestamp"], 1);
    }

    #[test]
    fn attached_previews_are_serialized_for_history_only_when_present() {
        let plain = message("user", "oi").to_json();
        assert!(plain.get("attachmentPreviews").is_none());

        let preview = AttachmentPreview {
            mime_type: "image/png".to_string(),
            preview: "data:image/jpeg;base64,UHJldmlldw==".to_string(),
        };
        let mut attached = message("user", "que cor?");
        attached.attachment_previews = vec![preview.clone()];
        let json = attached.to_json();
        assert_eq!(json["attachmentPreviews"][0]["mimeType"], "image/png");
        assert_eq!(json["attachmentPreviews"][0]["preview"], preview.preview);
    }

    #[test]
    fn to_rig_keeps_only_user_and_assistant() {
        assert!(message("user", "oi").to_rig().is_some());
        assert!(message("assistant", "oi").to_rig().is_some());
        assert!(message("system", "erro de um turno anterior").to_rig().is_none());
    }

    #[test]
    fn handle_chat_history_reflects_what_was_pushed_to_the_store() {
        let store = HistoryStore::new();
        store.push(message("user", "oi")).unwrap();
        store.push(message("assistant", "oi, tudo bem?")).unwrap();

        let response = handle_chat_history(&ctx(WindowType::Main), &store).unwrap();
        let messages = response["messages"].as_array().unwrap();
        assert_eq!(messages.len(), 2);
        assert_eq!(messages[0]["content"], "oi");
        assert_eq!(messages[1]["role"], "assistant");
    }

    #[test]
    fn handle_chat_history_refuses_a_non_owner_surface() {
        let store = HistoryStore::new();
        assert!(handle_chat_history(&ctx(WindowType::PluginView), &store).is_err());
    }

    #[test]
    fn handle_chat_clear_empties_the_store_and_reports_success() {
        let store = HistoryStore::new();
        store.push(message("user", "oi")).unwrap();

        let response = handle_chat_clear(&ctx(WindowType::Main), &store).unwrap();
        assert_eq!(response, json!({ "success": true }));
        assert!(store.all().unwrap().is_empty());
    }

    #[test]
    fn handle_chat_clear_refuses_a_non_owner_surface() {
        let store = HistoryStore::new();
        assert!(handle_chat_clear(&ctx(WindowType::PluginView), &store).is_err());
    }

    fn attached_store() -> HistoryStore {
        let store = HistoryStore::new();
        store.attach_for_test(super::super::chat_db::ChatDb::open_in_memory().unwrap()).unwrap();
        store
    }

    #[test]
    fn sessions_list_and_create_return_the_persisted_list_and_active_id() {
        let store = attached_store();
        let initial = handle_chat_sessions_list(&ctx(WindowType::Main), &store).unwrap();
        assert_eq!(initial["sessions"].as_array().unwrap().len(), 1);
        assert_eq!(initial["sessions"][0]["title"], "Conversa principal");
        assert_eq!(initial["activeSessionId"], initial["sessions"][0]["id"]);

        let created = handle_chat_session_create(&ctx(WindowType::Main), &store, &json!({})).unwrap();
        assert_eq!(created["session"]["title"], "Nova conversa");
        assert_eq!(created["activeSessionId"], created["session"]["id"]);
        assert_eq!(created["sessions"].as_array().unwrap().len(), 2);

        let named = handle_chat_session_create(&ctx(WindowType::Main), &store, &json!({ "title": "  Guia  " })).unwrap();
        assert_eq!(named["session"]["title"], "Guia");
    }

    #[test]
    fn session_mutations_validate_payloads_and_owner_surface() {
        let store = attached_store();
        for window in [WindowType::PluginView, WindowType::Unknown] {
            assert!(handle_chat_sessions_list(&ctx(window), &store).is_err());
            assert!(handle_chat_session_create(&ctx(window), &store, &json!({})).is_err());
            assert!(handle_chat_session_switch(&ctx(window), &store, &json!({ "sessionId": "x" })).is_err());
            assert!(handle_chat_session_rename(&ctx(window), &store, &json!({ "sessionId": "x", "title": "t" })).is_err());
            assert!(handle_chat_session_delete(&ctx(window), &store, &json!({ "sessionId": "x" })).is_err());
        }
        let main = ctx(WindowType::Main);
        assert!(handle_chat_session_create(&main, &store, &json!({ "title": "   " })).is_err());
        assert!(handle_chat_session_create(&main, &store, &json!({ "title": "a".repeat(81) })).is_err());
        assert!(handle_chat_session_create(&main, &store, &json!({ "title": 7 })).is_err());
        assert!(handle_chat_session_switch(&main, &store, &json!({})).is_err());
        assert!(handle_chat_session_switch(&main, &store, &json!({ "sessionId": "  " })).is_err());
        assert!(handle_chat_session_switch(&main, &store, &json!({ "sessionId": "nao-existe" })).is_err());
        assert!(handle_chat_session_rename(&main, &store, &json!({ "sessionId": "x" })).is_err());
        assert!(handle_chat_session_delete(&main, &store, &json!({ "sessionId": "nao-existe" })).is_err());
    }

    #[test]
    fn search_sessions_returns_hits_from_every_conversation_with_session_id_and_title() {
        let store = attached_store();
        let main = ctx(WindowType::Main);
        let initial = handle_chat_sessions_list(&main, &store).unwrap();
        let first_id = initial["activeSessionId"].as_str().unwrap().to_string();
        store.push(stored("user", "Conversa principal")).unwrap();

        let created = handle_chat_session_create(&main, &store, &json!({ "title": "Malenia" })).unwrap();
        let second_id = created["session"]["id"].as_str().unwrap().to_string();
        store.push(stored("user", "Malenia é a chefe mais difícil")).unwrap();

        let response = handle_chat_search_sessions(&main, &store, &json!({})).unwrap();
        let messages = response["messages"].as_array().unwrap();
        assert_eq!(messages.len(), 2);
        assert_eq!(messages[0]["sessionId"], second_id);
        assert_eq!(messages[0]["sessionTitle"], "Malenia");
        assert_eq!(messages[0]["content"], "Malenia é a chefe mais difícil");
        assert_eq!(messages[1]["sessionId"], first_id);
        assert_eq!(messages[1]["sessionTitle"], "Conversa principal");

        let limited = handle_chat_search_sessions(&main, &store, &json!({ "limit": 1 })).unwrap();
        assert_eq!(limited["messages"].as_array().unwrap().len(), 1);
        assert_eq!(limited["messages"][0]["sessionTitle"], "Malenia");
    }

    #[test]
    fn search_sessions_validates_owner_surface_and_limit() {
        let store = attached_store();
        for window in [WindowType::PluginView, WindowType::Unknown] {
            assert!(handle_chat_search_sessions(&ctx(window), &store, &json!({})).is_err());
        }
        let main = ctx(WindowType::Main);
        for bad in [json!({ "limit": 0 }), json!({ "limit": 51 }), json!({ "limit": -1 }), json!({ "limit": "5" })] {
            assert!(handle_chat_search_sessions(&main, &store, &bad).is_err(), "payload inválido passou: {bad}");
        }
        assert!(handle_chat_search_sessions(&main, &store, &json!({ "limit": 50 })).is_ok());
    }

    #[test]
    fn truncate_from_handler_cuts_from_the_chosen_message_and_validates_input() {
        let store = attached_store();
        let main = ctx(WindowType::Main);
        for (role, content) in [("user", "um"), ("assistant", "dois"), ("user", "três"), ("assistant", "quatro")] {
            store.push(stored(role, content)).unwrap();
        }

        let response = handle_chat_truncate_from(&main, &store, &json!({ "messageId": "stored-user-três" })).unwrap();
        assert_eq!(response, json!({ "success": true, "removed": 2 }));
        assert_eq!(store.all().unwrap().len(), 2);

        for window in [WindowType::PluginView, WindowType::Unknown] {
            assert!(handle_chat_truncate_from(&ctx(window), &store, &json!({ "messageId": "stored-user-um" })).is_err());
        }
        for bad in [json!({}), json!({ "messageId": "   " }), json!({ "messageId": 7 }), json!({ "messageId": "a".repeat(129) })] {
            assert!(handle_chat_truncate_from(&main, &store, &bad).is_err(), "payload inválido passou: {bad}");
        }
        assert!(handle_chat_truncate_from(&main, &store, &json!({ "messageId": "nao-existe" })).is_err());
    }

    #[test]
    fn switch_rename_and_delete_round_trip_through_the_handlers() {
        let store = attached_store();
        let main = ctx(WindowType::Main);
        let initial = handle_chat_sessions_list(&main, &store).unwrap();
        let first_id = initial["activeSessionId"].as_str().unwrap().to_string();
        store.push(stored("user", "da principal")).unwrap();

        let created = handle_chat_session_create(&main, &store, &json!({})).unwrap();
        let second_id = created["session"]["id"].as_str().unwrap().to_string();
        store.push(stored("user", "da nova")).unwrap();

        let renamed = handle_chat_session_rename(&main, &store, &json!({ "sessionId": second_id, "title": "  Malenia  " })).unwrap();
        assert_eq!(renamed["session"]["title"], "Malenia");

        let switched = handle_chat_session_switch(&main, &store, &json!({ "sessionId": first_id })).unwrap();
        assert_eq!(switched["activeSessionId"], first_id);
        assert_eq!(switched["session"]["messageCount"], 1);
        assert_eq!(store.all().unwrap()[0].content, "da principal");

        // Apagar a conversa que não está aberta funciona e mantém a atual.
        let deleted = handle_chat_session_delete(&main, &store, &json!({ "sessionId": second_id })).unwrap();
        assert_eq!(deleted["activeSessionId"], first_id);
        assert_eq!(deleted["sessions"].as_array().unwrap().len(), 1);
        // Apagar a última conversa é recusado.
        assert!(handle_chat_session_delete(&main, &store, &json!({ "sessionId": first_id })).is_err());
    }
}
