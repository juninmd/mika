//! Ponte Telegram com o bot DO USUÁRIO (token do @BotFather), por long-polling (`getUpdates`):
//! nada de servidor público nem webhook de entrada. Só chats na lista de permitidos falam com a
//! Mika; um chat de fora recebe o próprio ID, para o dono decidir se o libera.

use serde_json::{json, Value};
use tauri::AppHandle;

use super::settings::BridgeSettings;
use crate::config::store::ConfigStore;

const API: &str = "https://api.telegram.org";
const POLL_SECONDS: u64 = 25;
const MAX_REPLY_CHARS: usize = 4000;

#[derive(Debug, Clone, PartialEq)]
pub(crate) struct Incoming {
    pub update_id: i64,
    pub chat_id: String,
    pub text: Option<String>,
}

/// Mensagens de texto de `getUpdates` (outros tipos contam só para avançar o offset).
pub(crate) fn parse_updates(doc: &Value) -> Vec<Incoming> {
    let Some(updates) = doc.get("result").and_then(Value::as_array) else { return Vec::new() };
    updates
        .iter()
        .filter_map(|u| {
            let update_id = u.get("update_id")?.as_i64()?;
            let message = u.get("message");
            let chat_id = message.and_then(|m| m["chat"]["id"].as_i64()).map(|id| id.to_string()).unwrap_or_default();
            let text = message.and_then(|m| m["text"].as_str()).map(String::from);
            Some(Incoming { update_id, chat_id, text })
        })
        .collect()
}

/// Corta no limite do Telegram (4096) sem partir um caractere.
pub(crate) fn clip(text: &str) -> String {
    text.chars().take(MAX_REPLY_CHARS).collect()
}

async fn call(token: &str, method: &str, body: Value) -> Result<Value, String> {
    let url = format!("{API}/bot{token}/{method}");
    let response = crate::modules::privacy::fixed_endpoint_client().post(url).json(&body).send().await.map_err(|e| format!("Telegram inacessível: {}", e.without_url()))?;
    let doc: Value = response.json().await.map_err(|e| e.without_url().to_string())?;
    if doc["ok"].as_bool() == Some(true) {
        Ok(doc)
    } else {
        Err(format!("Telegram recusou: {}", doc["description"].as_str().unwrap_or("erro desconhecido")))
    }
}

async fn answer(app: &AppHandle, settings: &BridgeSettings, message: &Incoming) -> Result<(), String> {
    let Some(text) = message.text.as_deref().filter(|t| !t.trim().is_empty()) else { return Ok(()) };
    let reply = if settings.allowed.iter().any(|id| id == &message.chat_id) {
        crate::modules::chat::send_external(app, "telegram", text).await.unwrap_or_else(|e| format!("⚠️ {e}"))
    } else {
        format!("Este chat não está liberado na Mika. ID do chat: {}", message.chat_id)
    };
    call(&settings.token, "sendMessage", json!({ "chat_id": message.chat_id, "text": clip(&reply) })).await.map(|_| ())
}

/// Nome do bot dono do token (`getMe`): prova o token sem mandar mensagem nem consumir updates.
pub(super) async fn identify(store: &ConfigStore, token: &str) -> Result<String, String> {
    crate::modules::privacy::assert_network_allowed(store, API, "telegram")?;
    let doc = call(token, "getMe", json!({})).await?;
    Ok(format!("Telegram conectado como @{}.", doc["result"]["username"].as_str().unwrap_or("bot")))
}

/// Laço de long-polling até a tarefa ser abortada (ponte desligada ou token trocado).
pub async fn run(app: AppHandle, settings: BridgeSettings) {
    let mut offset = 0i64;
    loop {
        let allowed = crate::state::config_store(&app).map(|s| crate::modules::privacy::assert_network_allowed(&s, API, "telegram").is_ok()).unwrap_or(false);
        if !allowed {
            tokio::time::sleep(std::time::Duration::from_secs(30)).await;
            continue;
        }
        match call(&settings.token, "getUpdates", json!({ "offset": offset, "timeout": POLL_SECONDS })).await {
            Ok(doc) => {
                for message in parse_updates(&doc) {
                    offset = offset.max(message.update_id + 1);
                    if let Err(error) = answer(&app, &settings, &message).await {
                        log::warn!("ponte Telegram: resposta não enviada: {error}");
                    }
                }
            }
            Err(error) => {
                log::warn!("ponte Telegram: {error}");
                tokio::time::sleep(std::time::Duration::from_secs(10)).await;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn updates_keep_the_offset_and_the_text_of_each_chat() {
        let doc = json!({"ok": true, "result": [
            {"update_id": 7, "message": {"chat": {"id": -1001}, "text": "oi Mika"}},
            {"update_id": 8, "edited_message": {"chat": {"id": 5}}},
        ]});
        let updates = parse_updates(&doc);
        assert_eq!(updates[0], Incoming { update_id: 7, chat_id: "-1001".into(), text: Some("oi Mika".into()) });
        assert_eq!(updates[1].text, None, "non-text updates only advance the offset");
        assert!(parse_updates(&json!({"ok": false})).is_empty());
    }

    #[test]
    fn replies_are_clipped_to_the_telegram_limit_on_char_boundaries() {
        assert_eq!(clip(&"é".repeat(5000)).chars().count(), MAX_REPLY_CHARS);
        assert_eq!(clip("curta"), "curta");
    }
}
