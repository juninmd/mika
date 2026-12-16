//! `<app_data>/integrations.json` (0600): API local, webhooks, pontes de chat e agentes ACP.
//! Tokens e segredos ficam cifrados com a `master.key` do `ConfigStore` (como o `mcp.json`); a UI
//! recebe só se cada um está definido, nunca o valor — exceto o token da API, que o dono pede
//! explicitamente para copiar.

use std::path::Path;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::config::store::ConfigStore;

pub const FILE: &str = "integrations.json";
pub const DEFAULT_PORT: u16 = 47615;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ApiSettings {
    pub enabled: bool,
    pub port: u16,
    pub token: String,
}

impl Default for ApiSettings {
    fn default() -> Self {
        Self { enabled: false, port: DEFAULT_PORT, token: String::new() }
    }
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Webhook {
    pub id: String,
    pub url: String,
    pub secret: String,
    pub events: Vec<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct BridgeSettings {
    pub enabled: bool,
    pub token: String,
    /// Chats (Telegram) ou canais (Discord) que podem falar com a Mika. Vazio: ninguém.
    pub allowed: Vec<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AcpAgent {
    pub id: String,
    pub name: String,
    pub command: String,
    pub args: Vec<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub api: ApiSettings,
    pub webhooks: Vec<Webhook>,
    pub telegram: BridgeSettings,
    pub discord: BridgeSettings,
    pub acp_agents: Vec<AcpAgent>,
}

impl Settings {
    fn secrets_mut(&mut self) -> Vec<&mut String> {
        let mut out = vec![&mut self.api.token, &mut self.telegram.token, &mut self.discord.token];
        out.extend(self.webhooks.iter_mut().map(|w| &mut w.secret));
        out
    }
}

/// Lê e abre os segredos. Arquivo ausente ou quebrado: tudo desligado. Segredo que não decifra vira vazio.
pub fn load(dir: &Path, store: &ConfigStore) -> Settings {
    let mut settings: Settings = std::fs::read_to_string(dir.join(FILE)).ok().and_then(|text| serde_json::from_str(&text).ok()).unwrap_or_default();
    for secret in settings.secrets_mut() {
        *secret = store.open_secret(secret).unwrap_or_default();
    }
    settings
}

pub fn save(dir: &Path, store: &ConfigStore, settings: &Settings) -> Result<(), String> {
    let mut sealed = settings.clone();
    for secret in sealed.secrets_mut().into_iter().filter(|s| !s.is_empty()) {
        *secret = store.seal_secret(secret)?;
    }
    let doc = serde_json::to_value(&sealed).map_err(|e| e.to_string())?;
    crate::modules::mcp::editor::write_atomic_named(dir, FILE, &doc)
}

/// Token novo de 32 bytes aleatórios (base64url), para a API ou um segredo de webhook.
pub fn random_secret() -> String {
    use base64::Engine;
    let bytes: [u8; 32] = rand::random();
    base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(bytes)
}

/// O que a UI vê: tudo menos os valores dos segredos.
pub fn describe(settings: &Settings) -> Value {
    let bridge = |b: &BridgeSettings| json!({ "enabled": b.enabled, "tokenSet": !b.token.is_empty(), "allowed": b.allowed });
    json!({
        "api": { "enabled": settings.api.enabled, "port": settings.api.port, "tokenSet": !settings.api.token.is_empty() },
        "webhooks": settings.webhooks.iter().map(|w| json!({ "id": w.id, "url": w.url, "events": w.events })).collect::<Vec<_>>(),
        "telegram": bridge(&settings.telegram),
        "discord": bridge(&settings.discord),
        "acpAgents": settings.acp_agents,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Nenhum token vai em claro para o disco nem para a UI; abre igual ao que foi gravado.
    #[test]
    fn secrets_are_sealed_on_disk_hidden_from_the_ui_and_round_trip() {
        let dir = std::env::temp_dir().join(format!("mika-integrations-{}", uuid::Uuid::new_v4()));
        let store = ConfigStore::open(&dir.join("cfg"), crate::config::registry::SchemaRegistry::new(vec![])).unwrap();
        let mut settings = Settings::default();
        settings.api.token = "api-secret-1".into();
        settings.telegram = BridgeSettings { enabled: true, token: "123:tg-secret".into(), allowed: vec!["42".into()] };
        settings.webhooks.push(Webhook { id: "w".into(), url: "https://x".into(), secret: ["whsec", "c2VjcmV0"].join("_"), events: vec!["notification".into()] });
        save(&dir, &store, &settings).unwrap();
        let raw = std::fs::read_to_string(dir.join(FILE)).unwrap();
        let loaded = load(&dir, &store);
        let _ = std::fs::remove_dir_all(&dir);
        for secret in ["api-secret-1", "tg-secret", "c2VjcmV0"] {
            assert!(!raw.contains(secret), "{secret} em claro: {raw}");
            assert!(!describe(&settings).to_string().contains(secret));
        }
        assert_eq!(loaded, settings);
    }

    #[test]
    fn a_missing_or_broken_file_means_everything_is_off() {
        let dir = std::env::temp_dir().join(format!("mika-integrations-{}", uuid::Uuid::new_v4()));
        let store = ConfigStore::open(&dir.join("cfg"), crate::config::registry::SchemaRegistry::new(vec![])).unwrap();
        assert_eq!(load(&dir, &store), Settings::default());
        std::fs::write(dir.join(FILE), "{not json").unwrap();
        let loaded = load(&dir, &store);
        let _ = std::fs::remove_dir_all(&dir);
        assert!(!loaded.api.enabled && loaded.api.port == DEFAULT_PORT);
    }
}
