//! `<app_data>/integrations.json` (0600): API local, webhooks, pontes de chat e agentes ACP.
//! Tokens e segredos ficam cifrados com a `master.key` do `ConfigStore` (como o `mcp.json`); a UI
//! recebe só se cada um está definido, nunca o valor — exceto o token da API, que o dono pede
//! explicitamente para copiar.

use std::collections::BTreeMap;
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
    /// The allowed people may also answer her permission requests (Telegram only).
    pub approvals: bool,
}

/// Preset nomeado de um agente ACP para harnesses que só aceitam escolher modelo/modo por
/// argumentos de linha de comando ou variáveis de ambiente no spawn (Claude Code, OpenCode etc.).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AcpPreset {
    pub id: String,
    pub name: String,
    pub label: Option<String>,
    pub model: Option<String>,
    pub mode: Option<String>,
    pub args: Vec<String>,
    pub env: BTreeMap<String, String>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AcpAgent {
    pub id: String,
    pub name: String,
    pub command: String,
    pub args: Vec<String>,
    pub default_model: Option<String>,
    pub default_mode: Option<String>,
    pub default_preset: Option<String>,
    /// Prazo da tarefa/sessão em segundos. Ausente = 24 h (180 s só para abrir a sessão).
    pub timeout_seconds: Option<u64>,
    /// Nomes adicionais do ambiente do app que podem ser herdados pelo processo filho. A
    /// allowlist base é a mesma do cliente MCP; `MIKA_*` nunca é herdado.
    pub env_allowlist: Option<Vec<String>>,
    /// Variáveis extras entregues ao filho (cifradas em disco como os demais segredos).
    pub env: BTreeMap<String, String>,
    pub presets: Vec<AcpPreset>,
}

/// Override de agente/modelo/modo/preset por pasta de projeto (cwd canônico).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AcpProjectOverride {
    pub cwd: String,
    pub agent_id: Option<String>,
    pub preset: Option<String>,
    pub model: Option<String>,
    pub mode: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub api: ApiSettings,
    pub webhooks: Vec<Webhook>,
    pub telegram: BridgeSettings,
    pub discord: BridgeSettings,
    pub acp_agents: Vec<AcpAgent>,
    pub acp_default_agent: Option<String>,
    pub acp_projects: Vec<AcpProjectOverride>,
    /// Desliga a configuração automática dos CLIs detectados (nasce ligada).
    pub acp_auto_detect_off: bool,
    /// Agentes detectados que o usuário removeu: a varredura não os traz de volta.
    pub acp_ignored: Vec<String>,
}

impl Settings {
    fn secrets_mut(&mut self) -> Vec<&mut String> {
        let mut out = vec![&mut self.api.token, &mut self.telegram.token, &mut self.discord.token];
        out.extend(self.webhooks.iter_mut().map(|w| &mut w.secret));
        for agent in &mut self.acp_agents {
            out.extend(agent.env.values_mut());
            for preset in &mut agent.presets {
                out.extend(preset.env.values_mut());
            }
        }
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

/// O que a UI vê: tudo menos os valores dos segredos. Para agentes ACP, `env` e `presets[].env`
/// saem com os valores apagados (só `envKeys`/`preset.envKeys`), nunca o segredo em claro.
pub fn describe(settings: &Settings) -> Value {
    let bridge = |b: &BridgeSettings| json!({ "enabled": b.enabled, "tokenSet": !b.token.is_empty(), "allowed": b.allowed, "approvals": b.approvals });
    let agent_view = |a: &AcpAgent| {
        let mut view = serde_json::to_value(a).unwrap_or_else(|_| json!({}));
        if let Some(obj) = view.as_object_mut() {
            obj.insert("envKeys".into(), json!(a.env.keys().collect::<Vec<_>>()));
            obj.insert("env".into(), json!({}));
            if let Some(presets) = obj.get_mut("presets").and_then(Value::as_array_mut) {
                for (preset_view, preset) in presets.iter_mut().zip(a.presets.iter()) {
                    if let Some(pobj) = preset_view.as_object_mut() {
                        pobj.insert("envKeys".into(), json!(preset.env.keys().collect::<Vec<_>>()));
                        pobj.insert("env".into(), json!({}));
                    }
                }
            }
        }
        view
    };
    json!({
        "api": { "enabled": settings.api.enabled, "port": settings.api.port, "tokenSet": !settings.api.token.is_empty() },
        "webhooks": settings.webhooks.iter().map(|w| json!({ "id": w.id, "url": w.url, "events": w.events })).collect::<Vec<_>>(),
        "telegram": bridge(&settings.telegram),
        "discord": bridge(&settings.discord),
        "acpAgents": settings.acp_agents.iter().map(agent_view).collect::<Vec<_>>(),
        "acpDefaultAgent": settings.acp_default_agent,
        "acpProjects": settings.acp_projects,
        "acpAutoDetect": !settings.acp_auto_detect_off,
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
        settings.telegram = BridgeSettings { enabled: true, token: "123:tg-secret".into(), allowed: vec!["42".into()], approvals: false };
        settings.webhooks.push(Webhook { id: "w".into(), url: "https://x".into(), secret: ["whsec", "c2VjcmV0"].join("_"), events: vec!["notification".into()] });
        let mut agent = AcpAgent { id: "claude".into(), name: "Claude".into(), command: "claude".into(), ..Default::default() };
        agent.env.insert("ANTHROPIC_API_KEY".into(), "acp-agent-secret".into());
        agent.presets.push(AcpPreset {
            id: "opus".into(),
            name: "Opus".into(),
            env: [("ACP_PRESET_SECRET".to_string(), "acp-preset-secret".to_string())].into_iter().collect(),
            ..Default::default()
        });
        settings.acp_agents.push(agent);
        save(&dir, &store, &settings).unwrap();
        let raw = std::fs::read_to_string(dir.join(FILE)).unwrap();
        let loaded = load(&dir, &store);
        let _ = std::fs::remove_dir_all(&dir);
        for secret in ["api-secret-1", "tg-secret", "c2VjcmV0", "acp-agent-secret", "acp-preset-secret"] {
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
