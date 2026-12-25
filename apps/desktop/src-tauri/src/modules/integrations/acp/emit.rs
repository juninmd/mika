//! Publicação dos eventos ACP no barramento tipado (`EventKey`), de onde a ponte HUD leva ao
//! renderer. O `EventSink` é injetável para testes; produção usa [`EventSink::global`].

use std::sync::Arc;

use serde_json::{json, Value};

use crate::events::EventKey;

pub fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

#[derive(Clone)]
pub struct EventSink {
    publish: Arc<dyn Fn(EventKey, Value) + Send + Sync>,
    has_subscribers: Arc<dyn Fn() -> bool + Send + Sync>,
}

impl EventSink {
    pub fn global() -> Self {
        Self {
            publish: Arc::new(|key, payload| crate::events::bus().publish(key, payload)),
            has_subscribers: Arc::new(|| crate::events::bus().has_subscribers()),
        }
    }

    /// O mesmo destino, com cada `session/update` passando antes por `step`, que pode retê-lo.
    pub fn with_step(self, step: impl Fn(Value) -> Option<Value> + Send + Sync + 'static) -> Self {
        let publish = self.publish;
        Self {
            publish: Arc::new(move |key, payload| {
                let payload = if key == EventKey::AcpSessionUpdate { step(payload) } else { Some(payload) };
                if let Some(payload) = payload {
                    publish(key, payload);
                }
            }),
            has_subscribers: self.has_subscribers,
        }
    }

    #[cfg(test)]
    pub fn from_bus(bus: Arc<crate::events::EventBus>) -> Self {
        let listener_bus = Arc::clone(&bus);
        Self {
            publish: Arc::new(move |key, payload| bus.publish(key, payload)),
            has_subscribers: Arc::new(move || listener_bus.has_subscribers()),
        }
    }

    pub fn has_subscribers(&self) -> bool {
        (self.has_subscribers)()
    }

    pub fn emit(&self, key: EventKey, payload: Value) {
        (self.publish)(key, payload);
    }

    pub fn session_update(&self, payload: Value) {
        self.emit(EventKey::AcpSessionUpdate, payload);
    }

    pub fn permission_request(&self, payload: Value) {
        self.emit(EventKey::AcpPermissionRequest, payload);
    }
}

pub fn session_update_payload(
    session_id: &str,
    acp_session_id: &str,
    agent_id: &str,
    agent_name: &str,
    mut translated: Value,
) -> Value {
    if let Some(obj) = translated.as_object_mut() {
        obj.insert("sessionId".into(), json!(session_id));
        obj.insert("acpSessionId".into(), json!(acp_session_id));
        obj.insert("agentId".into(), json!(agent_id));
        obj.insert("agentName".into(), json!(agent_name));
        obj.insert("timestamp".into(), json!(now_ms()));
    }
    translated
}

pub fn status_update_payload(
    session_id: &str,
    acp_session_id: &str,
    agent_id: &str,
    agent_name: &str,
    status: &str,
    extra: Value,
) -> Value {
    let mut payload = json!({
        "kind": "status",
        "status": status,
        "sessionId": session_id,
        "acpSessionId": acp_session_id,
        "agentId": agent_id,
        "agentName": agent_name,
        "timestamp": now_ms(),
        "update": { "sessionUpdate": "status", "status": status },
    });
    if let (Some(target), Some(extra)) = (payload.as_object_mut(), extra.as_object()) {
        target.extend(extra.clone());
    }
    payload
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::events::EventBus;

    #[tokio::test]
    async fn session_and_permission_events_are_published_on_typed_keys() {
        let bus = Arc::new(EventBus::new());
        let mut sub = bus.subscribe();
        let sink = EventSink::from_bus(Arc::clone(&bus));
        sink.session_update(json!({"kind": "agent_message_chunk", "text": "oi"}));
        sink.permission_request(json!({"requestId": "r1"}));

        let first = sub.recv().await.expect("primeiro evento");
        assert_eq!(first.key, EventKey::AcpSessionUpdate);
        assert_eq!(first.payload["kind"], json!("agent_message_chunk"));
        let second = sub.recv().await.expect("segundo evento");
        assert_eq!(second.key, EventKey::AcpPermissionRequest);
        assert_eq!(second.payload["requestId"], json!("r1"));
    }

    #[test]
    fn payload_builders_keep_mika_session_separate_from_acp_session() {
        let payload = session_update_payload(
            "mika-1",
            "acp-9",
            "claude",
            "Claude Code",
            json!({"kind": "agent_thought_chunk", "text": "hmm", "sessionId": "acp-9"}),
        );
        assert_eq!(payload["sessionId"], json!("mika-1"));
        assert_eq!(payload["acpSessionId"], json!("acp-9"));
        assert_eq!(payload["agentId"], json!("claude"));
        assert_eq!(payload["kind"], json!("agent_thought_chunk"));
        assert!(payload["timestamp"].as_u64().unwrap() > 0);

        let status = status_update_payload("mika-1", "acp-9", "claude", "Claude Code", "running", json!({"model": "sonnet"}));
        assert_eq!(status["kind"], json!("status"));
        assert_eq!(status["status"], json!("running"));
        assert_eq!(status["model"], json!("sonnet"));
    }
}
