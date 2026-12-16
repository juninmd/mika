//! Tool `delegate_code`: a Mika passa uma tarefa de programação a um agente ACP configurado pelo
//! usuário (Claude Code, Gemini CLI, Codex...) numa pasta do PC. Registrada como destrutiva: cada
//! chamada mostra a tarefa e a pasta na tela e só roda com o OK do usuário.

use std::path::PathBuf;
use std::sync::Arc;

use async_trait::async_trait;
use serde_json::{json, Value};
use tauri::AppHandle;

use super::settings::{self, AcpAgent};
use crate::modules::tools::{ToolDefinition, ToolHandler};

pub const NAME: &str = "delegate_code";
const MAX_TASK_CHARS: usize = 4000;

const DESCRIPTION: &str = "Hand a coding task to the user's coding agent (configured in Settings > Integrations) and get its final report. \
Use for real code work in a folder on the user's PC: fix a bug, write tests, explain a repo. Needs the folder's absolute path. \
The user approves every call.";

fn schema() -> Value {
    json!({
        "type": "object",
        "properties": {
            "task": { "type": "string", "description": "What the agent must do, with all context it needs." },
            "cwd": { "type": "string", "description": "Absolute path of the project folder." },
            "agent": { "type": "string", "description": "Agent id; omit for the first configured agent." }
        },
        "required": ["task", "cwd"]
    })
}

/// Valida os argumentos e escolhe o agente. Pasta precisa existir e ser absoluta.
pub(crate) fn plan(args: &Value, agents: &[AcpAgent]) -> Result<(AcpAgent, PathBuf, String), String> {
    let task = args["task"].as_str().map(str::trim).filter(|t| !t.is_empty() && t.chars().count() <= MAX_TASK_CHARS).ok_or("task must have 1 to 4000 characters")?;
    let cwd = PathBuf::from(args["cwd"].as_str().unwrap_or_default());
    if !cwd.is_absolute() || !cwd.is_dir() {
        return Err(format!("cwd must be an existing absolute folder, got '{}'", cwd.display()));
    }
    let agent = match args["agent"].as_str() {
        Some(id) => agents.iter().find(|a| a.id == id).ok_or(format!("no agent with id '{id}'"))?,
        None => agents.first().ok_or("no coding agent configured: add one in Settings > Integrations")?,
    };
    Ok((agent.clone(), cwd, task.to_string()))
}

struct DelegateHandler {
    app: AppHandle,
}

#[async_trait]
impl ToolHandler for DelegateHandler {
    async fn call(&self, args: Value) -> Result<Value, String> {
        let dir = crate::state::app_data_dir(&self.app).map_err(|e| e.to_string())?;
        let store = crate::state::config_store(&self.app)?;
        let agents = settings::load(&dir, &store).acp_agents;
        let (agent, cwd, task) = match plan(&args, &agents) {
            Ok(plan) => plan,
            Err(error) => return Ok(json!({ "success": false, "error": error })),
        };
        Ok(match super::acp::run_task(&agent, &cwd, &task).await {
            Ok(report) => json!({ "success": true, "data": { "agent": agent.name, "report": report } }),
            Err(error) => json!({ "success": false, "error": error }),
        })
    }
}

pub fn register(app: AppHandle) {
    let definition = ToolDefinition { name: NAME.into(), description: Some(DESCRIPTION.into()), input_schema: schema(), plugin_id: super::INTEGRATIONS_PLUGIN_ID.into(), requires_window: false };
    crate::modules::tools::registry().register_destructive(definition, Arc::new(DelegateHandler { app }));
}

#[cfg(test)]
mod tests {
    use super::*;

    fn agents() -> Vec<AcpAgent> {
        vec![AcpAgent { id: "claude".into(), name: "Claude Code".into(), command: "claude-code-acp".into(), args: vec![] }]
    }

    #[test]
    fn the_tool_name_is_stable() {
        assert_eq!(NAME, "delegate_code");
    }

    #[test]
    fn a_task_needs_an_existing_absolute_folder_and_a_configured_agent() {
        let tmp = std::env::temp_dir();
        let ok = json!({ "task": "rode os testes", "cwd": tmp });
        assert_eq!(plan(&ok, &agents()).unwrap().0.id, "claude");
        assert!(plan(&json!({ "task": "x", "cwd": "relative/dir" }), &agents()).is_err());
        assert!(plan(&json!({ "task": "x", "cwd": "/definitely/not/here/mika" }), &agents()).is_err());
        assert!(plan(&json!({ "task": " ", "cwd": tmp }), &agents()).is_err());
        assert!(plan(&ok, &[]).unwrap_err().contains("Integrations"));
        assert!(plan(&json!({ "task": "x", "cwd": tmp, "agent": "other" }), &agents()).is_err());
    }
}
