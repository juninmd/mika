//! Quais modelos o agente oferece e o que cada um aceita, perguntado ao próprio agente.
//!
//! O ACP lista ids e nomes, sem capacidades; o OpenCode as publica por modelo em
//! `opencode models --verbose`. Para os demais vale o que a conexão anuncia para todos os modelos, e o
//! que ninguém informou fica desconhecido em vez de virar palpite pelo nome.

use std::path::Path;
use std::time::Duration;

use serde_json::{json, Value};

use super::connection::connect;
use super::{launch, PROVIDER_ID};
use crate::modules::integrations::acp::process::build_command;
use crate::modules::integrations::settings::AcpAgent;
use crate::modules::llm::model_profile::ModelProfile;

const LIST_TIMEOUT: Duration = Duration::from_secs(30);

#[derive(Debug, Clone, Default, PartialEq)]
pub struct AgentModel {
    pub id: String,
    pub name: String,
    pub image: Option<bool>,
    pub tools: Option<bool>,
    pub reasoning: Option<bool>,
    pub context_window: Option<u64>,
    pub max_output_tokens: Option<u64>,
    pub is_default: bool,
}

impl AgentModel {
    pub fn to_item(&self) -> Value {
        json!({
            "id": self.id,
            "name": self.name,
            "provider": PROVIDER_ID,
            "source": "remote",
            "vendor": self.id.split_once('/').map(|(vendor, _)| vendor),
            "contextWindow": self.context_window,
            "supportsTools": self.tools,
            "supportsVision": self.image,
            "supportsReasoning": self.reasoning,
        })
    }

    pub fn profile(&self) -> ModelProfile {
        ModelProfile {
            context_window: self.context_window,
            max_output_tokens: self.max_output_tokens,
            reasoning: self.reasoning,
            top_p: None,
            image_input: self.image,
            ..ModelProfile::default()
        }
    }
}

pub async fn list(agent: &AcpAgent, cwd: &Path) -> Result<Vec<AgentModel>, String> {
    if launch::is_opencode(agent) {
        let models = parse_opencode(&opencode_catalog(agent, cwd).await?);
        return if models.is_empty() { Err("o OpenCode não listou nenhum modelo".into()) } else { Ok(models) };
    }
    let connection = connect(agent, cwd).await?;
    let options = connection.session_options().await?;
    let current = options.current_model();
    let from_config = options.config_option_for("model").into_iter().flat_map(|option| &option.options);
    let mut models: Vec<(String, Option<String>)> = from_config.filter_map(|choice| Some((choice.value.as_str()?.to_string(), choice.name.clone()))).collect();
    if models.is_empty() {
        models = options.models.available_models.iter().map(|model| (model.id.clone(), model.name.clone())).collect();
    }
    Ok(models
        .into_iter()
        .map(|(id, name)| AgentModel {
            is_default: current.as_deref() == Some(id.as_str()),
            name: name.unwrap_or_else(|| id.clone()),
            image: Some(connection.accepts_images()),
            tools: Some(connection.accepts_http_tools()),
            id,
            ..Default::default()
        })
        .collect())
}

async fn opencode_catalog(agent: &AcpAgent, cwd: &Path) -> Result<String, String> {
    let mut lister = agent.clone();
    let before_acp = lister.args.iter().position(|arg| arg == "acp").unwrap_or(lister.args.len());
    lister.args.truncate(before_acp);
    lister.args.extend(["models", "--verbose"].map(str::to_string));
    let output = tokio::time::timeout(LIST_TIMEOUT, build_command(&lister, None, cwd)?.output())
        .await
        .map_err(|_| "o OpenCode demorou demais para listar os modelos".to_string())?
        .map_err(|e| format!("não abriu o OpenCode: {e}"))?;
    if !output.status.success() {
        let reason = String::from_utf8_lossy(&output.stderr);
        return Err(format!("o OpenCode não listou os modelos: {}", reason.lines().last().unwrap_or_default()));
    }
    Ok(String::from_utf8_lossy(&output.stdout).into_owned())
}

/// Saída de `opencode models --verbose`: uma linha `provedor/modelo` seguida do JSON do modelo.
fn parse_opencode(text: &str) -> Vec<AgentModel> {
    let mut models = Vec::new();
    let mut rest = text;
    while let Some((line, after)) = rest.split_once('\n') {
        rest = after;
        let id = line.trim();
        if id.is_empty() || !after.trim_start().starts_with('{') || !id.contains('/') {
            continue;
        }
        let mut documents = serde_json::Deserializer::from_str(after).into_iter::<Value>();
        let Some(Ok(info)) = documents.next() else { continue };
        rest = &after[documents.byte_offset()..];
        models.extend(opencode_model(id, &info));
    }
    models
}

fn opencode_model(id: &str, info: &Value) -> Option<AgentModel> {
    let can = |pointer: &str| info.pointer(pointer).and_then(Value::as_bool);
    let limit = |pointer: &str| info.pointer(pointer).and_then(Value::as_u64).filter(|&n| n > 0);
    // Modelo que não escreve texto (imagem, áudio, embedding) não conversa.
    if can("/capabilities/output/text") == Some(false) {
        return None;
    }
    Some(AgentModel {
        id: id.to_string(),
        name: info["name"].as_str().unwrap_or(id).to_string(),
        image: can("/capabilities/input/image"),
        tools: can("/capabilities/toolcall"),
        reasoning: can("/capabilities/reasoning"),
        context_window: limit("/limit/context"),
        max_output_tokens: limit("/limit/output"),
        is_default: false,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const LISTING: &str = r#"Update available
opencode/kimi-k3
{
  "id": "kimi-k3", "name": "Kimi K3",
  "capabilities": { "reasoning": true, "toolcall": true, "input": { "image": true }, "output": { "text": true } },
  "limit": { "context": 262144, "output": 32768 }
}
opencode-go/glm-5
{
  "name": "GLM 5",
  "capabilities": { "reasoning": false, "toolcall": true, "input": { "image": false }, "output": { "text": true } },
  "limit": { "context": 0 }
}
x/painter
{ "capabilities": { "output": { "text": false } } }
broken/one
{ "name":
"#;

    /// Vision and tools come from the agent's own catalog: a new model works the day it is listed.
    #[test]
    fn capabilities_are_read_per_model_and_never_guessed() {
        let models = parse_opencode(LISTING);
        assert_eq!(models.iter().map(|m| m.id.as_str()).collect::<Vec<_>>(), ["opencode/kimi-k3", "opencode-go/glm-5"]);
        assert_eq!((models[0].image, models[0].tools, models[0].context_window), (Some(true), Some(true), Some(262_144)));
        assert_eq!((models[1].image, models[1].context_window), (Some(false), None), "a limit of zero means the catalog does not know it");
        assert_eq!(models[1].to_item()["vendor"], "opencode-go");
    }

    #[test]
    fn a_model_that_says_nothing_about_images_stays_unknown() {
        let models = parse_opencode("a/b\n{}\n");
        assert_eq!((models[0].image, models[0].tools, models[0].name.as_str()), (None, None, "a/b"));
    }
}
