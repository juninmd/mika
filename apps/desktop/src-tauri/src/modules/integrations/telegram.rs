//! Ponte Telegram com o bot DO USUÁRIO (token do @BotFather), por long-polling (`getUpdates`):
//! nada de servidor público nem webhook de entrada. Só chats na lista de permitidos falam com a
//! Mika; um chat de fora recebe o próprio ID, para o dono decidir se o libera. The buttons of a
//! permission request (`telegram_approval.rs`) are read while a turn runs, so turns have their own queue.

use std::collections::VecDeque;
use std::sync::Mutex;

use serde_json::{json, Value};
use tauri::AppHandle;
use tokio::sync::Notify;

use super::settings::BridgeSettings;
use super::telegram_approval::{self, Press};
use crate::config::store::ConfigStore;

const API: &str = "https://api.telegram.org";
const POLL_SECONDS: u64 = 25;
const MAX_REPLY_CHARS: usize = 4000;
/// Messages that wait for the turn before them; more than this in line is somebody flooding her.
const MAX_WAITING: usize = 64;

/// Outside the task: every change in the integrations restarts the bridge, and Telegram does not send
/// again what `getUpdates` already confirmed.
static LINE: Mutex<Line> = Mutex::new(Line { token: String::new(), messages: VecDeque::new() });
static ARRIVED: Notify = Notify::const_new();

/// Messages of the bot of `token` that wait for the turn before them.
struct Line {
    token: String,
    messages: VecDeque<Incoming>,
}

impl Line {
    /// The bridge started: another bot's messages are not this one's to answer.
    fn serve(&mut self, token: &str) {
        if self.token != token {
            self.messages.clear();
            self.token = token.into();
        }
    }

    fn push(&mut self, message: Incoming) -> bool {
        let fits = self.messages.len() < MAX_WAITING;
        if fits {
            self.messages.push_back(message);
        }
        fits
    }
}

fn line() -> std::sync::MutexGuard<'static, Line> {
    LINE.lock().unwrap_or_else(|e| e.into_inner())
}

#[derive(Debug, Clone, PartialEq)]
pub(crate) struct Incoming {
    pub update_id: i64,
    pub chat_id: String,
    pub text: Option<String>,
    /// One person on the other side, not a group.
    pub private: bool,
    pub press: Option<Press>,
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
            let private = message.is_some_and(|m| m["chat"]["type"] == "private");
            Some(Incoming { update_id, chat_id, text, private, press: telegram_approval::press_in(u) })
        })
        .collect()
}

/// Corta no limite do Telegram (4096) sem partir um caractere.
pub(crate) fn clip(text: &str) -> String {
    text.chars().take(MAX_REPLY_CHARS).collect()
}

pub(super) async fn call(token: &str, method: &str, body: Value) -> Result<Value, String> {
    post(token, method, |request| request.json(&body)).await
}

async fn post(token: &str, method: &str, fill: impl FnOnce(reqwest::RequestBuilder) -> reqwest::RequestBuilder) -> Result<Value, String> {
    let api = crate::modules::brain::llm_provider::e2e_cloud_base().unwrap_or_else(|| API.into());
    let url = format!("{api}/bot{token}/{method}");
    let response = fill(crate::modules::privacy::fixed_endpoint_client().post(url)).send().await.map_err(|e| format!("Telegram inacessível: {}", e.without_url()))?;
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
        let turn = crate::modules::chat::send_external(app, "telegram", text);
        match telegram_approval::answering(settings, message, turn).await {
            Ok(reply) => {
                send_photos(app, settings, message, &reply.photos).await;
                reply.text
            }
            Err(error) => format!("⚠️ {error}"),
        }
    } else {
        format!("Este chat não está liberado na Mika. ID do chat: {}", message.chat_id)
    };
    call(&settings.token, "sendMessage", json!({ "chat_id": message.chat_id, "text": clip(&reply) })).await.map(|_| ())
}

/// Before the text, as a person would. A photo that does not go through must not take the reply with it.
async fn send_photos(app: &AppHandle, settings: &BridgeSettings, message: &Incoming, photos: &[String]) {
    for jpeg in super::photos::open(app, photos) {
        let form = super::photos::Form::new().field("chat_id", &message.chat_id).photo("photo", &jpeg);
        if let Err(error) = post(&settings.token, "sendPhoto", |request| form.on(request)).await {
            log::warn!("ponte Telegram: foto não enviada: {error}");
        }
    }
}

/// Nome do bot dono do token (`getMe`): prova o token sem mandar mensagem nem consumir updates.
pub(super) async fn identify(store: &ConfigStore, token: &str) -> Result<String, String> {
    crate::modules::privacy::assert_network_allowed(store, API, "telegram")?;
    let doc = call(token, "getMe", json!({})).await?;
    Ok(format!("Telegram conectado como @{}.", doc["result"]["username"].as_str().unwrap_or("bot")))
}

/// Laço de long-polling até a tarefa ser abortada (ponte desligada ou token trocado).
pub async fn run(app: AppHandle, settings: BridgeSettings) {
    line().serve(&settings.token);
    tokio::join!(poll(&app, &settings), answer_in_order(&app, &settings));
}

async fn answer_in_order(app: &AppHandle, settings: &BridgeSettings) {
    loop {
        let next = line().messages.front().cloned();
        let Some(message) = next else {
            ARRIVED.notified().await;
            continue;
        };
        if let Err(error) = answer(app, settings, &message).await {
            log::warn!("ponte Telegram: resposta não enviada: {error}");
        }
        // Only now: a restart in the middle answers it again instead of losing it.
        line().messages.pop_front();
    }
}

async fn poll(app: &AppHandle, settings: &BridgeSettings) {
    let mut offset = 0i64;
    loop {
        let allowed = crate::state::config_store(app).map(|s| crate::modules::privacy::assert_network_allowed(&s, API, "telegram").is_ok()).unwrap_or(false);
        if !allowed {
            tokio::time::sleep(std::time::Duration::from_secs(30)).await;
            continue;
        }
        match call(&settings.token, "getUpdates", json!({ "offset": offset, "timeout": POLL_SECONDS })).await {
            Ok(doc) => {
                for message in parse_updates(&doc) {
                    offset = offset.max(message.update_id + 1);
                    receive(settings, message).await;
                }
            }
            Err(error) => {
                log::warn!("ponte Telegram: {error}");
                tokio::time::sleep(std::time::Duration::from_secs(10)).await;
            }
        }
    }
}

async fn receive(settings: &BridgeSettings, message: Incoming) {
    if let Some(press) = &message.press {
        return telegram_approval::pressed(settings, press).await;
    }
    if line().push(message) {
        ARRIVED.notify_one();
    } else {
        log::warn!("ponte Telegram: {MAX_WAITING} mensagens na fila; a mais nova foi descartada");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn updates_keep_the_offset_and_the_text_of_each_chat() {
        let doc = json!({"ok": true, "result": [
            {"update_id": 7, "message": {"chat": {"id": -1001, "type": "supergroup"}, "text": "oi Mika"}},
            {"update_id": 8, "edited_message": {"chat": {"id": 5}}},
        ]});
        let updates = parse_updates(&doc);
        assert_eq!(updates[0], Incoming { update_id: 7, chat_id: "-1001".into(), text: Some("oi Mika".into()), private: false, press: None });
        assert_eq!(updates[1].text, None, "non-text updates only advance the offset");
        assert!(parse_updates(&json!({"ok": false})).is_empty());
    }

    #[test]
    fn a_restart_keeps_the_line_and_another_bot_starts_an_empty_one() {
        let message = |update_id| Incoming { update_id, chat_id: "42".into(), text: Some("oi".into()), private: true, press: None };
        let mut line = Line { token: "a".into(), messages: VecDeque::new() };
        assert!((0..MAX_WAITING as i64).all(|id| line.push(message(id))));
        assert!(!line.push(message(99)), "a flood does not grow forever");
        line.serve("a");
        assert_eq!(line.messages.len(), MAX_WAITING);
        line.serve("b");
        assert!(line.messages.is_empty());
    }

    #[test]
    fn replies_are_clipped_to_the_telegram_limit_on_char_boundaries() {
        assert_eq!(clip(&"é".repeat(5000)).chars().count(), MAX_REPLY_CHARS);
        assert_eq!(clip("curta"), "curta");
    }
}
