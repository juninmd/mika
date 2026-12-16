//! Canal `mika:integrations` da aba Integrações. Só a superfície do dono; cada ação valida o
//! próprio payload antes de gravar `integrations.json` e reaplicar.

use async_trait::async_trait;
use serde_json::{json, Value};
use tauri::AppHandle;

use super::settings::{self, AcpAgent, BridgeSettings, Settings, Webhook};
use crate::native::NativeModule;
use crate::protocol::InvokeContext;
use crate::shell_actions::is_owner_surface;

pub const CH_INTEGRATIONS: &str = "mika:integrations";
const MAX_WEBHOOKS: usize = 10;
const MAX_AGENTS: usize = 8;

pub struct IntegrationsModule;

fn text<'a>(payload: &'a Value, key: &str) -> &'a str {
    payload.get(key).and_then(Value::as_str).map(str::trim).unwrap_or_default()
}

fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 40 && id.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

pub(crate) fn apply_api(s: &mut Settings, payload: &Value) -> Result<(), String> {
    let port = payload.get("port").and_then(Value::as_u64).unwrap_or(u64::from(settings::DEFAULT_PORT));
    s.api.port = u16::try_from(port).ok().filter(|p| *p >= 1024).ok_or("porta precisa estar entre 1024 e 65535")?;
    s.api.enabled = payload.get("enabled").and_then(Value::as_bool).unwrap_or(false);
    if s.api.enabled && s.api.token.is_empty() {
        s.api.token = settings::random_secret();
    }
    Ok(())
}

pub(crate) fn add_webhook(s: &mut Settings, payload: &Value) -> Result<String, String> {
    let url = url::Url::parse(text(payload, "url")).map_err(|_| "URL inválida")?;
    let local = matches!(url.host_str(), Some("127.0.0.1" | "localhost"));
    if url.scheme() != "https" && !(url.scheme() == "http" && local) {
        return Err("use https:// (http só para 127.0.0.1/localhost)".into());
    }
    let events: Vec<String> = payload["events"].as_array().into_iter().flatten().filter_map(Value::as_str).filter(|e| super::webhooks::EVENTS.contains(e)).map(String::from).collect();
    if events.is_empty() || s.webhooks.len() >= MAX_WEBHOOKS {
        return Err(format!("escolha ao menos um evento (máx. {MAX_WEBHOOKS} webhooks)"));
    }
    let secret = super::webhooks::new_secret();
    let id = format!("wh-{}", &uuid::Uuid::new_v4().simple().to_string()[..8]);
    s.webhooks.push(Webhook { id, url: url.to_string(), secret: secret.clone(), events });
    Ok(secret)
}

pub(crate) fn apply_bridge(s: &mut Settings, payload: &Value) -> Result<(), String> {
    let bridge: &mut BridgeSettings = match text(payload, "kind") {
        "telegram" => &mut s.telegram,
        "discord" => &mut s.discord,
        other => return Err(format!("ponte desconhecida: {other}")),
    };
    if let Some(token) = payload.get("token").and_then(Value::as_str).map(str::trim).filter(|t| !t.is_empty()) {
        bridge.token = token.to_string();
    }
    let allowed = payload["allowed"].as_array().into_iter().flatten().filter_map(Value::as_str).map(str::trim);
    bridge.allowed = allowed.filter(|id| !id.is_empty() && id.len() <= 32 && id.chars().all(|c| c.is_ascii_digit() || c == '-')).map(String::from).collect();
    bridge.enabled = payload.get("enabled").and_then(Value::as_bool).unwrap_or(false) && !bridge.token.is_empty();
    Ok(())
}

pub(crate) fn apply_agents(s: &mut Settings, payload: &Value) -> Result<(), String> {
    let list = payload["agents"].as_array().ok_or("agents precisa ser uma lista")?;
    if list.len() > MAX_AGENTS {
        return Err(format!("no máximo {MAX_AGENTS} agentes"));
    }
    let agents = list.iter().map(|a| serde_json::from_value::<AcpAgent>(a.clone()).map_err(|e| e.to_string())).collect::<Result<Vec<_>, _>>()?;
    if let Some(bad) = agents.iter().find(|a| !valid_id(&a.id) || a.command.trim().is_empty() || a.name.trim().is_empty()) {
        return Err(format!("agente '{}' precisa de id [a-z0-9-], nome e comando", bad.id));
    }
    s.acp_agents = agents;
    Ok(())
}

#[async_trait]
impl NativeModule for IntegrationsModule {
    fn name(&self) -> &'static str {
        "integrations"
    }

    fn channels(&self) -> &'static [&'static str] {
        &[CH_INTEGRATIONS]
    }

    async fn invoke(&self, app: &AppHandle, ctx: &InvokeContext, channel: &str, payload: Value) -> Result<Value, String> {
        if !is_owner_surface(ctx.window_type) {
            return Err(format!("{channel} recusado para {:?}", ctx.window_type));
        }
        let dir = crate::state::app_data_dir(app).map_err(|e| e.to_string())?;
        let store = crate::state::config_store(app)?;
        let mut current = settings::load(&dir, &store);
        let mut extra = json!({});
        match text(&payload, "action") {
            "get" => return Ok(settings::describe(&current)),
            "reveal-api-token" => return Ok(json!({ "token": current.api.token })),
            "test-webhook" => {
                let hook = current.webhooks.iter().find(|w| w.id == text(&payload, "id")).ok_or("webhook não existe")?;
                super::webhooks::deliver(&store, hook, "test", &json!({ "message": "Teste da Mika" })).await?;
                return Ok(json!({ "ok": true }));
            }
            "save-api" => apply_api(&mut current, &payload)?,
            "rotate-api-token" => current.api.token = settings::random_secret(),
            "add-webhook" => extra = json!({ "secret": add_webhook(&mut current, &payload)? }),
            "remove-webhook" => current.webhooks.retain(|w| w.id != text(&payload, "id")),
            "save-bridge" => apply_bridge(&mut current, &payload)?,
            "save-agents" => apply_agents(&mut current, &payload)?,
            other => return Err(format!("ação desconhecida em {CH_INTEGRATIONS}: {other}")),
        }
        settings::save(&dir, &store, &current)?;
        let applied = super::apply(app).await;
        let mut view = settings::describe(&current);
        view["applyError"] = json!(applied.err());
        if let (Some(target), Some(more)) = (view.as_object_mut(), extra.as_object()) {
            target.extend(more.clone());
        }
        Ok(view)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn enabling_the_api_creates_a_token_and_low_ports_are_refused() {
        let mut s = Settings::default();
        apply_api(&mut s, &json!({ "enabled": true, "port": 48000 })).unwrap();
        assert!(s.api.enabled && s.api.port == 48000 && s.api.token.len() >= 40);
        assert!(apply_api(&mut s, &json!({ "enabled": true, "port": 80 })).is_err());
        assert!(apply_api(&mut s, &json!({ "enabled": true, "port": 70000 })).is_err());
    }

    /// Webhook em texto claro só para a própria máquina; eventos fora da lista são descartados.
    #[test]
    fn webhooks_need_https_or_loopback_and_a_known_event() {
        let mut s = Settings::default();
        let secret = add_webhook(&mut s, &json!({ "url": "https://hooks.example/x", "events": ["notification", "rm -rf"] })).unwrap();
        assert!(secret.starts_with("whsec_"));
        assert_eq!(s.webhooks[0].events, vec!["notification"]);
        assert!(add_webhook(&mut s, &json!({ "url": "http://127.0.0.1:9000/h", "events": ["assistant.message"] })).is_ok());
        assert!(add_webhook(&mut s, &json!({ "url": "http://hooks.example/x", "events": ["notification"] })).is_err());
        assert!(add_webhook(&mut s, &json!({ "url": "https://hooks.example/x", "events": [] })).is_err());
    }

    #[test]
    fn a_bridge_keeps_its_token_when_none_is_sent_and_filters_chat_ids() {
        let mut s = Settings::default();
        apply_bridge(&mut s, &json!({ "kind": "telegram", "enabled": true, "token": "1:abc", "allowed": ["42", "-1001", "x; drop"] })).unwrap();
        apply_bridge(&mut s, &json!({ "kind": "telegram", "enabled": true, "allowed": ["42"] })).unwrap();
        assert_eq!(s.telegram.token, "1:abc");
        assert_eq!(s.telegram.allowed, vec!["42"]);
        apply_bridge(&mut s, &json!({ "kind": "discord", "enabled": true, "allowed": [] })).unwrap();
        assert!(!s.discord.enabled, "no token, no bridge");
        assert!(apply_bridge(&mut s, &json!({ "kind": "irc" })).is_err());
    }

    #[test]
    fn agents_need_an_id_name_and_command() {
        let mut s = Settings::default();
        let ok = json!({ "agents": [{ "id": "claude", "name": "Claude Code", "command": "claude-code-acp", "args": [] }] });
        apply_agents(&mut s, &ok).unwrap();
        assert_eq!(s.acp_agents.len(), 1);
        assert!(apply_agents(&mut s, &json!({ "agents": [{ "id": "Bad Id", "name": "x", "command": "y" }] })).is_err());
        assert!(apply_agents(&mut s, &json!({ "agents": [{ "id": "a", "name": "x", "command": " " }] })).is_err());
    }

    #[test]
    fn the_channel_is_declared_in_the_typescript_contract() {
        let contract = include_str!("../../../../../../packages/sdk/src/contracts/desktop-ipc-channels.ts");
        assert!(contract.contains(&format!("'{CH_INTEGRATIONS}'")));
        assert!(contract.contains(&format!("ChatExternalMessage: '{}'", crate::modules::chat::EXTERNAL_MESSAGE_EVENT)));
    }
}
