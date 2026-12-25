//! Um agente de código (OpenCode, Gemini CLI, Claude Code…) como provedor da conversa, pelo Agent
//! Client Protocol. O login e a assinatura são os do próprio agente: a Mika não vê nem pede chave.
//!
//! - [`transport`]: o pedido do turno entra e a resposta sai no formato que o `rig-core` já conhece;
//! - [`round`]: casa as rodadas do laço de turno com o pedido único do agente;
//! - [`tool_server`]: as tools da Mika servidas ao agente por MCP local;
//! - [`connection`]: processo e sessões; [`launch`]: o que é próprio de cada agente;
//! - [`models`]: catálogo e capacidades.
//!
//! O núcleo só conhece `llm::external_provider`. A tela mora em `src/features/acp-provider`.

mod chat_request;
mod connection;
mod launch;
mod models;
mod permissions;
mod round;
mod tool_server;
mod transport;

#[cfg(test)]
mod tests;

use std::path::PathBuf;
use std::sync::Arc;

use async_trait::async_trait;
use rig_core::providers::openai::OpenAIConfig;
use serde_json::Value;

use crate::config::store::ConfigStore;
use crate::modules::brain::llm_provider::{image_facts, ChatModel};
use crate::modules::integrations::settings::{self, AcpAgent};
use crate::modules::llm::external_provider::{self, ExternalProvider};
use crate::modules::llm::model_profile::ModelProfile;
use crate::modules::privacy;

pub(crate) const PROVIDER_ID: &str = "acp";
const AGENT_PATH: &str = "llm.acpAgentId";
const MODEL_PATH: &str = "llm.acpModel";

pub struct AcpProvider;

pub fn register() {
    external_provider::register(Arc::new(AcpProvider));
}

fn selected_agent(store: &ConfigStore) -> Result<AcpAgent, String> {
    let id = store.get(AGENT_PATH).and_then(|v| v.as_str().map(str::to_string)).unwrap_or_default();
    if id.is_empty() {
        return Err("nenhum agente ACP escolhido na aba LLM".into());
    }
    let agents = settings::load(store.data_dir(), store).acp_agents;
    agents.into_iter().find(|agent| agent.id == id).ok_or_else(|| format!("o agente ACP '{id}' não está mais configurado"))
}

/// Pasta própria e vazia: o agente não deve achar projeto nenhum do usuário em volta da conversa.
fn working_dir(store: &ConfigStore) -> Result<PathBuf, String> {
    let dir = store.data_dir().join("acp-provider");
    std::fs::create_dir_all(&dir).map_err(|e| format!("não criou a pasta do agente: {e}"))?;
    dir.canonicalize().map_err(|e| e.to_string())
}

fn sampling(store: &ConfigStore) -> launch::Sampling {
    let number = |path: &str| store.get(path).and_then(|v| v.as_f64());
    launch::Sampling { temperature: number("llm.temperature"), top_p: number("llm.topP") }
}

/// Agente pronto para subir e a pasta dele. O agente sai para a internet por conta própria, fora do
/// alcance da Mika, então o modo offline barra aqui.
fn prepared(store: &ConfigStore) -> Result<(AcpAgent, PathBuf), String> {
    privacy::assert_network_allowed(store, "https://agent.invalid", "llm:acp")?;
    Ok((launch::prepare(&selected_agent(store)?, sampling(store)), working_dir(store)?))
}

#[async_trait]
impl ExternalProvider for AcpProvider {
    fn id(&self) -> &'static str {
        PROVIDER_ID
    }

    fn label(&self) -> &'static str {
        "Agente ACP"
    }

    fn model_path(&self) -> &'static str {
        MODEL_PATH
    }

    fn is_ready(&self, store: &ConfigStore) -> bool {
        selected_agent(store).is_ok()
    }

    fn endpoint(&self, store: &ConfigStore) -> String {
        store.get(AGENT_PATH).and_then(|v| v.as_str().map(str::to_string)).unwrap_or_default()
    }

    fn build_model(&self, store: &ConfigStore, model: &str, image_input: Option<bool>) -> Result<ChatModel, String> {
        let (agent, cwd) = prepared(store)?;
        let target = transport::Target {
            agent,
            cwd,
            model: Some(model.to_string()).filter(|model| !model.is_empty()),
            low_effort: !store.get("llm.enableThinking").and_then(|v| v.as_bool()).unwrap_or(false),
        };
        // O endereço nunca é chamado: quem responde é o transporte.
        let mut wire = OpenAIConfig::new("").with_base_url("http://127.0.0.1/acp").chat(model);
        if let Some(facts) = image_facts(PROVIDER_ID, model, image_input != Some(false)) {
            wire = wire.with_facts(facts);
        }
        Ok(rig_core::Model::new(wire, transport::AcpTransport(Arc::new(target))).with_idle_timeout(None).erase())
    }

    async fn list_models(&self, store: &ConfigStore) -> Result<Vec<Value>, String> {
        let (agent, cwd) = prepared(store)?;
        Ok(models::list(&agent, &cwd).await?.iter().map(models::AgentModel::to_item).collect())
    }

    async fn profile(&self, store: &ConfigStore, model: &str) -> Result<ModelProfile, String> {
        let (agent, cwd) = prepared(store)?;
        let models = models::list(&agent, &cwd).await?;
        let chosen = models.iter().find(|item| if model.is_empty() { item.is_default } else { item.id == model });
        chosen.map(models::AgentModel::profile).ok_or_else(|| format!("{} não oferece o modelo '{model}'", agent.name))
    }
}
