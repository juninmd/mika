//! Tool `search_code_session`: a Mika procura, por regex, um valor no que os agentes de código
//! escreveram (o link do PR, o nome do branch, um número). Vale para sessões em andamento e
//! encerradas, delegadas por ela ou abertas pelo usuário na tela.

use std::path::Path;
use std::sync::Arc;

use async_trait::async_trait;
use regex::Regex;
use serde_json::{json, Value};
use tauri::{AppHandle, Manager};

use super::acp::metadata::AcpSessionMetadata;
use super::acp::{self, AcpState, SearchHit};
use super::settings::{self, Settings};
use crate::modules::browser::label_untrusted_content;
use crate::modules::tools::{ToolDefinition, ToolHandler};

pub const NAME: &str = "search_code_session";
const MAX_HITS: usize = 10;

const DESCRIPTION: &str = "Find a value in what a coding agent (OpenCode, Claude Code...) wrote or did, by regex. \
Use it whenever the user refers to something from that work that you don't have: the pull request link, a branch name, a file, a number, an error. \
It covers sessions still running and finished ones. Matches come newest session first, and in each session what the agent said comes before tool output. \
Example for a pull request link: https?://\\S+/pull/\\d+";

fn schema() -> Value {
    json!({
        "type": "object",
        "properties": {
            "pattern": { "type": "string", "description": "Regular expression, case-insensitive, matched line by line. No lookaround or backreferences." },
            "sessionId": { "type": "string", "description": "Task id from list_code_agents; omit to search every session." }
        },
        "required": ["pattern"]
    })
}

struct Found {
    session: AcpSessionMetadata,
    hits: Vec<SearchHit>,
}

fn search(state: &AcpState, sessions: &[AcpSessionMetadata], pattern: &Regex) -> Vec<Found> {
    let mut left = MAX_HITS;
    let mut found = Vec::new();
    for session in sessions {
        let hits = state.history().search(&session.id, pattern, left);
        left -= hits.len();
        if !hits.is_empty() {
            found.push(Found { session: session.clone(), hits });
        }
        if left == 0 {
            break;
        }
    }
    found
}

fn view(found: &Found) -> Value {
    let Found { session, hits } = found;
    let lines: Vec<String> = hits.iter().map(|hit| format!("- {} ({}): {}", hit.found, hit.from, hit.context)).collect();
    json!({
        "sessionId": session.id,
        "agent": session.agent_name,
        "title": session.title,
        "cwd": session.cwd,
        "matches": label_untrusted_content(&format!("ACP_{}", session.agent_id.to_uppercase()), &format!("\n{}", lines.join("\n"))),
    })
}

/// Procura no que está em memória e, sem achar, pede ao agente a conversa mais nova que o app não tem mais.
pub(super) async fn run(state: &AcpState, dir: &Path, settings: &Settings, args: &Value) -> Result<Value, String> {
    let pattern = acp::pattern(args["pattern"].as_str().unwrap_or_default())?;
    let mut sessions = state.list_sessions(dir)?;
    // Uma tarefa que falhou ao abrir não é guardada em disco, mas segue na lista das recentes.
    sessions.extend(state.background().list().into_iter().map(|task| task.meta).filter(|meta| !sessions.iter().any(|known| known.id == meta.id)).collect::<Vec<_>>());
    if let Some(id) = args["sessionId"].as_str().map(str::trim).filter(|id| !id.is_empty()) {
        sessions.retain(|session| session.id == id);
    }
    if sessions.is_empty() {
        return Err("there is no coding session to search; call list_code_agents".into());
    }
    sessions.sort_by_key(|session| std::cmp::Reverse(session.updated_at));
    let mut found = search(state, &sessions, &pattern);
    if found.is_empty() {
        if let Some(lost) = sessions.iter().find(|session| !state.history().has(&session.id)) {
            match state.recall(settings, lost).await {
                Ok(()) => found = search(state, std::slice::from_ref(lost), &pattern),
                Err(error) => log::info!("{NAME}: session text could not be read again: {error}"),
            }
        }
    }
    if found.is_empty() {
        return Ok(json!({ "success": true, "data": { "sessions": [], "message": "No match. Try a broader pattern once; if it still finds nothing, tell the user you did not find it." } }));
    }
    Ok(json!({ "success": true, "data": { "sessions": found.iter().map(view).collect::<Vec<_>>() } }))
}

struct SearchHandler {
    app: AppHandle,
}

#[async_trait]
impl ToolHandler for SearchHandler {
    async fn call(&self, args: Value) -> Result<Value, String> {
        let dir = crate::state::app_data_dir(&self.app).map_err(|e| e.to_string())?;
        let settings = settings::load(&dir, &*crate::state::config_store(&self.app)?);
        Ok(run(&self.app.state::<AcpState>(), &dir, &settings, &args).await.unwrap_or_else(|error| json!({ "success": false, "error": error })))
    }
}

pub fn register(app: AppHandle) {
    let definition = ToolDefinition {
        name: NAME.into(),
        description: Some(DESCRIPTION.into()),
        input_schema: schema(),
        plugin_id: super::INTEGRATIONS_PLUGIN_ID.into(),
        requires_window: false,
    };
    crate::modules::tools::registry().register(definition, Arc::new(SearchHandler { app }));
}
