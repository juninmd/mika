//! Ponte Discord com o bot DO USUÁRIO, por consulta REST aos canais liberados (sem gateway nem
//! porta aberta). O bot precisa do "Message Content Intent" ligado no portal do Discord para ler o
//! texto. Mensagens antigas não são respondidas: a primeira leitura só marca onde o canal está.

use std::collections::HashMap;
use std::time::Duration;

use serde_json::{json, Value};
use tauri::AppHandle;

use super::settings::BridgeSettings;
use crate::config::store::ConfigStore;

const API: &str = "https://discord.com/api/v10";
const POLL_EVERY: Duration = Duration::from_secs(4);
const MAX_REPLY_CHARS: usize = 1900;

#[derive(Debug, Clone, PartialEq)]
pub(crate) struct Incoming {
    pub id: String,
    pub text: String,
}

/// Mensagens novas de pessoas (bots, inclusive o próprio, ficam de fora), da mais velha à mais nova.
pub(crate) fn parse_messages(doc: &Value) -> Vec<Incoming> {
    let Some(list) = doc.as_array() else { return Vec::new() };
    let mut out: Vec<Incoming> = list
        .iter()
        .filter(|m| m["author"]["bot"].as_bool() != Some(true))
        .filter_map(|m| Some(Incoming { id: m["id"].as_str()?.to_string(), text: m["content"].as_str().unwrap_or_default().to_string() }))
        .collect();
    out.sort_by_key(|m| (m.id.len(), m.id.clone()));
    out
}

/// O id mais novo de uma lista (snowflakes comparados como número).
pub(crate) fn newest_id(doc: &Value) -> Option<String> {
    doc.as_array()?.iter().filter_map(|m| m["id"].as_str()).max_by_key(|id| (id.len(), id.to_string())).map(String::from)
}

async fn request(token: &str, builder: reqwest::RequestBuilder) -> Result<Value, String> {
    let response = builder.header("Authorization", format!("Bot {token}")).send().await.map_err(|e| format!("Discord inacessível: {}", e.without_url()))?;
    let status = response.status();
    let doc: Value = response.json().await.unwrap_or(Value::Null);
    if status.is_success() {
        Ok(doc)
    } else {
        Err(format!("Discord respondeu HTTP {status}: {}", doc["message"].as_str().unwrap_or("")))
    }
}

async fn poll_channel(app: &AppHandle, token: &str, channel: &str, after: &mut Option<String>) -> Result<(), String> {
    let client = crate::modules::privacy::fixed_endpoint_client();
    let url = match after.as_deref() {
        Some(id) => format!("{API}/channels/{channel}/messages?after={id}&limit=20"),
        None => format!("{API}/channels/{channel}/messages?limit=1"),
    };
    let doc = request(token, client.get(url)).await?;
    let first_read = after.is_none();
    if let Some(id) = newest_id(&doc) {
        *after = Some(id);
    } else if first_read {
        *after = Some("0".into());
    }
    if first_read {
        return Ok(());
    }
    for message in parse_messages(&doc).into_iter().filter(|m| !m.text.trim().is_empty()) {
        let (reply, photos) = match crate::modules::chat::send_external(app, "discord", &message.text).await {
            Ok(reply) => (reply.text, super::photos::open(app, &reply.photos)),
            Err(error) => (format!("⚠️ {error}"), vec![]),
        };
        let body = json!({ "content": reply.chars().take(MAX_REPLY_CHARS).collect::<String>(), "message_reference": { "message_id": message.id } });
        let post = client.post(format!("{API}/channels/{channel}/messages"));
        let post = match photos.first() {
            Some(jpeg) => super::photos::Form::new().field("payload_json", &body.to_string()).photo("files[0]", jpeg).on(post),
            None => post.json(&body),
        };
        request(token, post).await?;
    }
    Ok(())
}

/// Nome do bot dono do token: prova o token sem ler canal nem mandar mensagem.
pub(super) async fn identify(store: &ConfigStore, token: &str) -> Result<String, String> {
    crate::modules::privacy::assert_network_allowed(store, API, "discord")?;
    let doc = request(token, crate::modules::privacy::fixed_endpoint_client().get(format!("{API}/users/@me"))).await?;
    Ok(format!("Discord conectado como {}.", doc["username"].as_str().unwrap_or("bot")))
}

/// Laço de consulta até a tarefa ser abortada.
pub async fn run(app: AppHandle, settings: BridgeSettings) {
    let mut cursors: HashMap<String, Option<String>> = settings.allowed.iter().map(|c| (c.clone(), None)).collect();
    loop {
        let online = crate::state::config_store(&app).map(|s| crate::modules::privacy::assert_network_allowed(&s, API, "discord").is_ok()).unwrap_or(false);
        if online {
            for (channel, after) in cursors.iter_mut() {
                if let Err(error) = poll_channel(&app, &settings.token, channel, after).await {
                    log::warn!("ponte Discord (canal {channel}): {error}");
                }
            }
        }
        tokio::time::sleep(POLL_EVERY).await;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Bots (inclusive a própria Mika) nunca disparam resposta: sem isso, ela responderia a si mesma.
    #[test]
    fn only_human_messages_are_answered_oldest_first() {
        let doc = json!([
            {"id": "1000000000000000010", "content": "segunda", "author": {"bot": false}},
            {"id": "1000000000000000009", "content": "eco", "author": {"bot": true}},
            {"id": "999999999999999999", "content": "primeira", "author": {}},
        ]);
        let texts: Vec<String> = parse_messages(&doc).into_iter().map(|m| m.text).collect();
        assert_eq!(texts, vec!["primeira", "segunda"]);
        assert_eq!(newest_id(&doc).as_deref(), Some("1000000000000000010"));
        assert_eq!(newest_id(&json!([])), None);
    }
}
