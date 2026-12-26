//! Ponte interativa de permissões ACP (`session/request_permission`): substitui o antigo
//! `allow_once` automático. O pedido do harness é publicado tipado (`AcpPermissionRequest`) com as
//! opções EXATAS recebidas; o usuário responde pelo comando `acp_permission_response`, e o
//! resultado volta ao harness no formato ACP (`selected`/`cancelled`).
//!
//! Timeout longo (10 min, não o prazo curto do gate de tools), cancelamento acordado pelo `CancelFlag`
//! da sessão e fail-closed quando não há ninguém escutando o barramento.

use std::collections::{HashMap, HashSet};
use std::sync::Mutex;
use std::time::Duration;

use async_trait::async_trait;
use serde_json::{json, Value};
use tokio::sync::oneshot;

use super::cancel::CancelFlag;
use super::emit::{now_ms, EventSink};
use crate::modules::brain::action_summary::{summarize_until_answered, ActionFacts};

/// Tempo máximo que um pedido de permissão espera a resposta da UI. Maior que o gate de tools
/// porque no meio de uma tarefa o usuário pode estar longe da tela.
pub const PERMISSION_TIMEOUT: Duration = Duration::from_secs(600);

#[derive(Debug, Clone)]
pub struct PermissionContext {
    pub session_id: String,
    pub agent_id: String,
    pub agent_name: String,
    pub cancel: CancelFlag,
}

#[async_trait]
pub trait PermissionHandler: Send + Sync {
    async fn request_permission(&self, context: &PermissionContext, params: &Value) -> Value;
}

/// Handler que recusa imediatamente — usado em probe (que não manda prompt) e fallback seguro.
pub struct DenyPermissionHandler;

#[async_trait]
impl PermissionHandler for DenyPermissionHandler {
    async fn request_permission(&self, _context: &PermissionContext, _params: &Value) -> Value {
        cancelled_reply()
    }
}

pub fn selected_reply(option_id: &str) -> Value {
    json!({ "outcome": { "outcome": "selected", "optionId": option_id } })
}

pub fn cancelled_reply() -> Value {
    json!({ "outcome": { "outcome": "cancelled" } })
}

fn option_ids(params: &Value) -> Vec<String> {
    params["options"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|option| option["optionId"].as_str().map(str::to_string))
        .collect()
}

/// Payload do evento `mika:event:acp:permission-request` (via `AcpPermissionRequest`). Mantém o
/// `toolCall` cru (com `content`/diff/locations/rawInput) e expõe título/kind/arguments/options no
/// topo para a UI.
pub fn permission_payload(request_id: &str, context: &PermissionContext, params: &Value) -> Value {
    let tool_call = params.get("toolCall").cloned().unwrap_or_else(|| json!({}));
    let title = tool_call
        .get("title")
        .and_then(Value::as_str)
        .or_else(|| params.get("title").and_then(Value::as_str))
        .unwrap_or("tool call")
        .to_string();
    let kind = tool_call
        .get("kind")
        .and_then(Value::as_str)
        .or_else(|| params.get("kind").and_then(Value::as_str))
        .map(str::to_string);
    let acp_session_id = params
        .get("sessionId")
        .and_then(Value::as_str)
        .map(str::to_string)
        .unwrap_or_else(|| context.session_id.clone());
    let arguments = tool_call
        .get("rawInput")
        .cloned()
        .or_else(|| params.get("arguments").cloned())
        .unwrap_or_else(|| json!({}));
    let options = params.get("options").and_then(Value::as_array).cloned().unwrap_or_default();
    let diff = tool_call.get("content").cloned().unwrap_or(Value::Null);
    json!({
        "requestId": request_id,
        "sessionId": context.session_id,
        "acpSessionId": acp_session_id,
        "agentId": context.agent_id,
        "agentName": context.agent_name,
        "title": title,
        "kind": kind,
        "arguments": arguments,
        "diff": diff,
        "toolCall": tool_call,
        "options": options,
        "createdAt": now_ms(),
    })
}

/// The diff stays out: it is the user's source code, and the dialog already shows it.
fn action_facts(payload: &Value) -> ActionFacts {
    ActionFacts {
        action: payload["title"].as_str().unwrap_or_default().to_string(),
        purpose: payload["kind"].as_str().map(str::to_string),
        arguments: payload["arguments"].clone(),
    }
}

struct PendingPermission {
    sender: oneshot::Sender<Value>,
    allowed: HashSet<String>,
    session_id: String,
}

#[derive(Default)]
pub struct PendingPermissions {
    inner: Mutex<HashMap<String, PendingPermission>>,
}

impl PendingPermissions {
    fn insert(&self, request_id: String, allowed: HashSet<String>, session_id: String) -> oneshot::Receiver<Value> {
        let (sender, receiver) = oneshot::channel();
        self.inner
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .insert(request_id, PendingPermission { sender, allowed, session_id });
        receiver
    }

    fn remove(&self, request_id: &str) {
        self.inner.lock().unwrap_or_else(|e| e.into_inner()).remove(request_id);
    }

    /// Resolve um pedido pendente. `option_id = None` significa cancelar. Opção fora das devolvidas
    /// pelo harness é recusada sem consumir o pedido (a UI continua podendo responder certo).
    pub fn resolve(&self, request_id: &str, option_id: Option<&str>) -> Result<bool, String> {
        let mut map = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        let Some(entry) = map.get(request_id) else { return Ok(false) };
        let reply = match option_id {
            Some(option) if !entry.allowed.contains(option) => {
                return Err(format!("opção '{option}' não foi oferecida pelo harness"));
            }
            Some(option) => selected_reply(option),
            None => cancelled_reply(),
        };
        if let Some(entry) = map.remove(request_id) {
            let _ = entry.sender.send(reply);
        }
        Ok(true)
    }

    /// Cancela todos os pedidos de uma sessão (usado no close/kill da sessão).
    pub fn cancel_session(&self, session_id: &str) -> usize {
        let mut map = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        let keys: Vec<String> = map
            .iter()
            .filter(|(_, entry)| entry.session_id == session_id)
            .map(|(key, _)| key.clone())
            .collect();
        for key in &keys {
            if let Some(entry) = map.remove(key) {
                let _ = entry.sender.send(cancelled_reply());
            }
        }
        keys.len()
    }

    #[cfg(test)]
    fn len(&self) -> usize {
        self.inner.lock().unwrap_or_else(|e| e.into_inner()).len()
    }
}

struct PendingGuard<'a> {
    pending: &'a PendingPermissions,
    request_id: String,
}

impl Drop for PendingGuard<'_> {
    fn drop(&mut self) {
        self.pending.remove(&self.request_id);
    }
}

pub struct InteractivePermissionHandler {
    pending: PendingPermissions,
    events: EventSink,
    timeout: Duration,
}

impl InteractivePermissionHandler {
    pub fn new(events: EventSink) -> Self {
        Self { pending: PendingPermissions::default(), events, timeout: PERMISSION_TIMEOUT }
    }

    #[cfg(test)]
    pub fn with_timeout(events: EventSink, timeout: Duration) -> Self {
        Self { pending: PendingPermissions::default(), events, timeout }
    }

    pub fn resolve(&self, request_id: &str, option_id: Option<&str>) -> Result<bool, String> {
        self.pending.resolve(request_id, option_id)
    }

    pub fn cancel_session(&self, session_id: &str) -> usize {
        self.pending.cancel_session(session_id)
    }

    #[cfg(test)]
    pub(crate) fn pending_len(&self) -> usize {
        self.pending.len()
    }
}

#[async_trait]
impl PermissionHandler for InteractivePermissionHandler {
    async fn request_permission(&self, context: &PermissionContext, params: &Value) -> Value {
        let ids = option_ids(params);
        if ids.is_empty() {
            return cancelled_reply();
        }
        if !self.events.has_subscribers() {
            log::warn!("ACP permission request sem UI escutando; cancelando por segurança (agent={})", context.agent_id);
            return cancelled_reply();
        }
        let request_id = format!("acp-{}", uuid::Uuid::new_v4());
        let allowed: HashSet<String> = ids.into_iter().collect();
        let receiver = self.pending.insert(request_id.clone(), allowed, context.session_id.clone());
        let _guard = PendingGuard { pending: &self.pending, request_id: request_id.clone() };
        let payload = permission_payload(&request_id, context, params);
        let facts = action_facts(&payload);
        self.events.permission_request(payload);

        tokio::select! {
            received = summarize_until_answered(&request_id, facts, receiver) => match received {
                Ok(reply) => reply,
                Err(_) => cancelled_reply(),
            },
            _ = context.cancel.cancelled() => cancelled_reply(),
            _ = tokio::time::sleep(self.timeout) => {
                log::warn!("ACP permission request expirou sem resposta (agent={}, request={request_id})", context.agent_id);
                cancelled_reply()
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::events::{EventBus, EventKey};
    use std::sync::Arc;

    fn context() -> PermissionContext {
        PermissionContext {
            session_id: "mika-s1".into(),
            agent_id: "claude".into(),
            agent_name: "Claude Code".into(),
            cancel: CancelFlag::new(),
        }
    }

    #[test]
    fn payload_carries_exact_options_and_tool_call_fields() {
        let params = json!({
            "sessionId": "acp-s1",
            "toolCall": {
                "toolCallId": "tc1",
                "title": "Editar arquivo",
                "kind": "edit",
                "rawInput": {"path": "a.rs"},
                "content": [{"type": "diff", "path": "a.rs"}]
            },
            "options": [
                {"optionId": "allow_once", "name": "Permitir uma vez", "kind": "allow_once"},
                {"optionId": "reject_once", "name": "Recusar", "kind": "reject_once"}
            ]
        });
        let payload = permission_payload("req-1", &context(), &params);
        assert_eq!(payload["requestId"], json!("req-1"));
        assert_eq!(payload["sessionId"], json!("mika-s1"));
        assert_eq!(payload["acpSessionId"], json!("acp-s1"));
        assert_eq!(payload["agentId"], json!("claude"));
        assert_eq!(payload["title"], json!("Editar arquivo"));
        assert_eq!(payload["kind"], json!("edit"));
        assert_eq!(payload["arguments"]["path"], json!("a.rs"));
        assert_eq!(payload["options"].as_array().unwrap().len(), 2);
        assert_eq!(payload["diff"][0]["type"], json!("diff"));
    }

    #[test]
    fn resolve_validates_option_and_unknown_request_is_tolerated() {
        let pending = PendingPermissions::default();
        let (tx, _rx) = oneshot::channel();
        let mut allowed = HashSet::new();
        allowed.insert("allow_once".to_string());
        pending.inner.lock().unwrap().insert(
            "r1".into(),
            PendingPermission { sender: tx, allowed, session_id: "s".into() },
        );
        assert!(pending.resolve("r1", Some("bypass")).unwrap_err().contains("não foi oferecida"));
        assert_eq!(pending.len(), 1, "opção inválida não consome o pedido");
        assert!(!pending.resolve("missing", Some("allow_once")).unwrap());
        assert!(pending.cancel_session("s") > 0);
        assert_eq!(pending.len(), 0);
    }

    #[tokio::test]
    async fn approve_flow_returns_selected_option() {
        let bus = Arc::new(EventBus::new());
        let mut sub = bus.subscribe();
        let handler = Arc::new(InteractivePermissionHandler::with_timeout(
            EventSink::from_bus(Arc::clone(&bus)),
            Duration::from_secs(2),
        ));
        let params = json!({
            "sessionId": "acp-s1",
            "toolCall": {"toolCallId": "tc1", "title": "Shell", "kind": "execute"},
            "options": [
                {"optionId": "allow_once", "kind": "allow_once"},
                {"optionId": "reject_once", "kind": "reject_once"}
            ]
        });
        let h = Arc::clone(&handler);
        let job = tokio::spawn(async move { h.request_permission(&context(), &params).await });
        let envelope = sub.recv().await.expect("pedido emitido");
        assert_eq!(envelope.key, EventKey::AcpPermissionRequest);
        let request_id = envelope.payload["requestId"].as_str().unwrap().to_string();
        assert!(handler.resolve(&request_id, Some("allow_once")).unwrap());
        let reply = tokio::time::timeout(Duration::from_secs(1), job).await.expect("respondido").unwrap();
        assert_eq!(reply, selected_reply("allow_once"));
        assert_eq!(handler.pending_len(), 0);
    }

    #[tokio::test]
    async fn reject_and_cancel_flows_return_cancelled_or_reject() {
        let bus = Arc::new(EventBus::new());
        let mut sub = bus.subscribe();
        let handler = Arc::new(InteractivePermissionHandler::with_timeout(
            EventSink::from_bus(Arc::clone(&bus)),
            Duration::from_secs(2),
        ));
        let params = json!({
            "sessionId": "acp-s1",
            "toolCall": {"title": "Shell", "kind": "execute"},
            "options": [{"optionId": "reject_once", "kind": "reject_once"}]
        });
        let h = Arc::clone(&handler);
        let params_for_first = params.clone();
        let job = tokio::spawn(async move { h.request_permission(&context(), &params_for_first).await });
        let envelope = sub.recv().await.expect("pedido emitido");
        let request_id = envelope.payload["requestId"].as_str().unwrap().to_string();
        assert!(handler.resolve(&request_id, Some("reject_once")).unwrap());
        let reply = tokio::time::timeout(Duration::from_secs(1), job).await.unwrap().unwrap();
        assert_eq!(reply, selected_reply("reject_once"));

        // Cancel while waiting
        let h = Arc::clone(&handler);
        let ctx = context();
        let cancel = ctx.cancel.clone();
        let params_for_cancel = params.clone();
        let job = tokio::spawn(async move { h.request_permission(&ctx, &params_for_cancel).await });
        let _ = sub.recv().await.expect("segundo pedido");
        cancel.cancel();
        let reply = tokio::time::timeout(Duration::from_secs(1), job).await.expect("cancel acorda").unwrap();
        assert_eq!(reply, cancelled_reply());
        assert_eq!(handler.pending_len(), 0);
    }

    #[tokio::test]
    async fn no_subscribers_fails_closed_without_hanging() {
        let bus = Arc::new(EventBus::new());
        let handler = InteractivePermissionHandler::new(EventSink::from_bus(bus));
        let params = json!({"options": [{"optionId": "allow_once"}]});
        let reply = handler.request_permission(&context(), &params).await;
        assert_eq!(reply, cancelled_reply());
    }
}
