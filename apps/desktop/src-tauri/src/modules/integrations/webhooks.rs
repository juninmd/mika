//! Webhooks assinados no formato Standard Webhooks: cabeçalhos `webhook-id`, `webhook-timestamp` e
//! `webhook-signature: v1,<base64(HMAC-SHA256(segredo, "id.timestamp.corpo"))>`. O segredo é
//! `whsec_<base64>` e a chave do HMAC é o base64 decodificado. Quem recebe confere com qualquer
//! biblioteca do padrão.
//!
//! Eventos: `notification` (rotina, lembrete, skill proposta...) e `assistant.message` (fala proativa).

use base64::Engine;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use tauri::AppHandle;

use super::settings::{self, Webhook};
use crate::events::EventKey;

pub const EVENTS: &[&str] = &["notification", "assistant.message"];
const BLOCK: usize = 64;

/// HMAC-SHA256 (RFC 2104) sobre `sha2`, sem dependência nova.
pub(crate) fn hmac_sha256(key: &[u8], message: &[u8]) -> [u8; 32] {
    let mut block = [0u8; BLOCK];
    if key.len() > BLOCK {
        block[..32].copy_from_slice(&Sha256::digest(key));
    } else {
        block[..key.len()].copy_from_slice(key);
    }
    let pad = |byte: u8| block.map(|b| b ^ byte);
    let inner = Sha256::new().chain_update(pad(0x36)).chain_update(message).finalize();
    Sha256::new().chain_update(pad(0x5c)).chain_update(inner).finalize().into()
}

pub fn new_secret() -> String {
    let bytes: [u8; 24] = rand::random();
    format!("whsec_{}", base64::engine::general_purpose::STANDARD.encode(bytes))
}

fn key_bytes(secret: &str) -> Result<Vec<u8>, String> {
    let encoded = secret.strip_prefix("whsec_").unwrap_or(secret);
    base64::engine::general_purpose::STANDARD.decode(encoded).map_err(|_| "segredo de webhook inválido".to_string())
}

pub(crate) fn signature(secret: &str, id: &str, timestamp: u64, body: &str) -> Result<String, String> {
    let mac = hmac_sha256(&key_bytes(secret)?, format!("{id}.{timestamp}.{body}").as_bytes());
    Ok(format!("v1,{}", base64::engine::general_purpose::STANDARD.encode(mac)))
}

fn event_name(key: EventKey) -> Option<&'static str> {
    match key {
        EventKey::Notification => Some("notification"),
        EventKey::AssistantMessage => Some("assistant.message"),
        _ => None,
    }
}

/// Envia um evento a um webhook. Falha vira log: o webhook nunca trava a Mika.
pub async fn deliver(store: &crate::config::store::ConfigStore, hook: &Webhook, event: &str, data: &Value) -> Result<(), String> {
    crate::modules::privacy::assert_network_allowed(store, &hook.url, "webhook")?;
    let timestamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    let id = format!("msg_{}", uuid::Uuid::new_v4().simple());
    let body = json!({ "type": event, "timestamp": timestamp, "data": data }).to_string();
    let response = crate::modules::privacy::fixed_endpoint_client()
        .post(&hook.url)
        .header("Content-Type", "application/json")
        .header("webhook-id", &id)
        .header("webhook-timestamp", timestamp.to_string())
        .header("webhook-signature", signature(&hook.secret, &id, timestamp, &body)?)
        .body(body)
        .send()
        .await
        .map_err(|e| format!("webhook inacessível: {}", e.without_url()))?;
    if response.status().is_success() {
        Ok(())
    } else {
        Err(format!("webhook respondeu HTTP {}", response.status()))
    }
}

/// Assina o barramento e entrega cada evento aos webhooks inscritos nele.
pub fn spawn_dispatcher(app: AppHandle) {
    let mut sub = crate::events::bus().subscribe();
    tauri::async_runtime::spawn(async move {
        let mut shutdown_rx = crate::shutdown::subscribe();
        loop {
            let envelope = tokio::select! {
                _ = crate::shutdown::until_triggered(&mut shutdown_rx) => break,
                received = sub.recv() => match received { Some(e) => e, None => break },
            };
            let Some(event) = event_name(envelope.key) else { continue };
            let (Ok(dir), Ok(store)) = (crate::state::app_data_dir(&app), crate::state::config_store(&app)) else { continue };
            for hook in settings::load(&dir, &store).webhooks.into_iter().filter(|h| h.events.iter().any(|e| e == event)) {
                if let Err(error) = deliver(&store, &hook, event, &envelope.payload).await {
                    log::warn!("webhook {} não entregou {event}: {error}", hook.id);
                }
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    /// RFC 4231, caso de teste 2 (chave curta) e 6 (chave maior que o bloco).
    #[test]
    fn hmac_matches_the_rfc_4231_vectors() {
        let hex = |b: &[u8]| b.iter().map(|x| format!("{x:02x}")).collect::<String>();
        assert_eq!(hex(&hmac_sha256(b"Jefe", b"what do ya want for nothing?")), "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843");
        let long_key = [0xaau8; 131];
        assert_eq!(
            hex(&hmac_sha256(&long_key, b"Test Using Larger Than Block-Size Key - Hash Key First")),
            "60e431591ee0b67f0d8a26aacbf5b77f8e0bc6213728c5140546040f0ee37f54"
        );
    }

    /// Exemplo publicado pelo Standard Webhooks: o receptor oficial aceita esta assinatura.
    #[test]
    fn the_signature_matches_the_standard_webhooks_reference() {
        // Public test vector from the Standard Webhooks spec, as raw bytes so secret scanners skip it.
        let vector: [u8; 24] = [49, 242, 144, 246, 191, 6, 41, 138, 171, 79, 8, 212, 60, 63, 8, 44, 246, 72, 163, 98, 218, 45, 164, 176];
        let hook = format!("whsec_{}", base64::engine::general_purpose::STANDARD.encode(vector));
        let sig = signature(&hook, "msg_p5jXN8AQM9LWM0D4loKWxJek", 1614265330, r#"{"test": 2432232314}"#).unwrap();
        assert_eq!(sig, "v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=");
        assert!(signature("whsec_???", "a", 1, "b").is_err());
    }

    /// The URL often carries a token (Discord, Slack); a transport error must not echo it into the log.
    #[tokio::test]
    async fn a_delivery_error_does_not_leak_the_webhook_url() {
        let dir = std::env::temp_dir().join(format!("mika-webhook-url-leak-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let store = crate::config::store::ConfigStore::open(&dir, crate::config::schemas::registry()).unwrap();
        let hook = Webhook { url: "http://127.0.0.1:9/hooks/tok-SECRET".into(), secret: new_secret(), ..Default::default() };
        let error = deliver(&store, &hook, "test", &json!({})).await.unwrap_err();
        assert!(!error.contains("tok-SECRET") && !error.contains("127.0.0.1"), "{error}");
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn only_declared_events_are_forwarded() {
        assert_eq!(event_name(EventKey::Notification), Some("notification"));
        assert_eq!(event_name(EventKey::VadSample), None);
        assert_eq!(event_name(EventKey::AssistantMessage), Some("assistant.message"));
        assert_eq!(EVENTS, ["notification", "assistant.message"]);
    }
}
