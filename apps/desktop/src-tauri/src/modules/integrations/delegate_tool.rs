//! Tool `delegate_code`: a Mika passa uma tarefa de programação a um agente ACP configurado pelo
//! usuário (Claude Code, Gemini CLI, Codex...) numa pasta do PC. Registrada como destrutiva: cada
//! chamada mostra a tarefa e a pasta na tela e só roda com o OK do usuário.
//!
//! O agente trabalha em segundo plano ([`acp::spawn_task`]): a tool responde na hora, a conversa
//! segue, e a Mika conta o resultado quando ele termina. `list_code_agents` mostra o andamento.
//!
//! Evolução ACP: aceita `model`/`mode`/`preset` opcionais, resolve a precedência
//! chamada > projeto/sessão > default do agente, aplica dinamicamente quando o harness suporta
//! (ou cai no preset de spawn) e rotula o relatório como conteúdo externo não confiável antes de
//! voltar ao LLM.

use std::sync::Arc;
use std::time::Duration;

use async_trait::async_trait;
use serde_json::{json, Value};
use tauri::{AppHandle, Manager};

use super::acp::metadata::AcpSessionMetadata;
use super::acp::{self, AcpState, PermissionWait, BackgroundTask, TaskOutcome, TaskPlan};
use super::settings::{self, Settings};
use crate::config::store::ConfigStore;
use crate::modules::brain::tools::prompts;
use crate::modules::browser::label_untrusted_content;
use crate::modules::chat::proactive;
use crate::modules::tools::{ToolDefinition, ToolHandler};

pub const NAME: &str = "delegate_code";
pub const LIST_NAME: &str = "list_code_agents";
pub const STOP_NAME: &str = "stop_code_agent";
const MAX_TASK_CHARS: usize = 4000;
const MAX_RECENT_REPOS: usize = 10;
const MIN_TIMEOUT_SECS: u64 = 30;
const OPEN_PR_CHECKLIST: &str = "\n\nPull request workflow:\n\
1. Create a new git branch from the repository's default branch.\n\
2. Implement the smallest correct fix and run relevant checks/tests.\n\
3. Stage only intended files (never secrets or .env), commit with a clear message, push, and open a pull request summarizing the changes and test results.";

const DESCRIPTION: &str = "Hand a coding task to the user's coding agent (configured in Settings > Integrations). It works in the background: this returns at once, you keep talking with the user, and you announce the result when it finishes. \
Use for real code work in a folder on the user's PC: fix a bug, write tests, explain a repo, create a branch and open a PR. \
If you don't know which agent id or repository folder to use, call list_code_agents first and confirm with the user when ambiguous. \
Set openPr=true when the user asks for a PR so the agent follows the full branch -> test -> commit -> push -> PR workflow. \
When the user asks to fix, change or add something to what a finished task did, or answers a question the agent asked, pass continueTaskId instead of starting over. \
The agent works for as long as it needs: send timeoutSeconds only when the user asks for a time limit. \
Optional agent/model/mode/preset select the harness/model. \
The user approves every call and every permission request the harness asks for.";

const LIST_DESCRIPTION: &str = "List configured ACP coding agents (claude, opencode, agy, grok, codex, gemini, copilot, ...), saved project folders, recently used repositories, and the delegated tasks still running (with their latest step, plan and whether they wait for the user's permission) or just finished (with their reports). \
Call this to answer how a delegated task is going or what it did, and before delegate_code when the user doesn't specify the exact agent id or absolute repository path.";
const STARTED: &str = "The agent is now working in the background. Tell the user it started, never that it is done, and keep the conversation going about anything. Do not check on it in this turn: you will be asked to announce the result when it finishes.";

const STOP_DESCRIPTION: &str = "Stop a coding task started with delegate_code, when the user asks to cancel or stop the agent. \
Omit taskId when only one is running. Files the agent already changed stay changed.";

fn schema() -> Value {
    json!({
        "type": "object",
        "properties": {
            "task": { "type": "string", "description": "What the agent must do, with all context it needs." },
            "cwd": { "type": "string", "description": "Absolute path of the project folder. With continueTaskId, the folder of that task." },
            "continueTaskId": { "type": "string", "description": "Task id from list_code_agents: send this as a follow-up to that finished task. The agent remembers the whole conversation. Send the same cwd and agent list_code_agents shows for it." },
            "agent": { "type": "string", "description": "Agent id; omit for the default/first configured agent." },
            "model": { "type": "string", "description": "Optional model id to use (or a configured preset's model)." },
            "mode": { "type": "string", "description": "Optional session mode id to use." },
            "preset": { "type": "string", "description": "Optional configured preset id for CLI/env model selection." },
            "openPr": { "type": "boolean", "description": "When true, append the branch/test/commit/push/PR checklist to the task." },
            "timeoutSeconds": { "type": "number", "minimum": 30, "maximum": 86400, "description": "Stops the agent after this many seconds. Only when the user asks for a time limit." }
        },
        "required": ["task", "cwd"]
    })
}

fn arg_string(args: &Value, key: &str) -> Option<String> {
    args.get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_string)
}

/// Resolve argumentos, cwd canônico e seleção de agente/preset/modelo/modo contra as configurações.
pub(crate) fn plan_with_settings(args: &Value, settings: &Settings) -> Result<TaskPlan, String> {
    let mut task = args["task"]
        .as_str()
        .map(str::trim)
        .filter(|t| !t.is_empty() && t.chars().count() <= MAX_TASK_CHARS)
        .ok_or("task must have 1 to 4000 characters")?
        .to_string();
    if args.get("openPr").and_then(Value::as_bool) == Some(true) {
        task.push_str(OPEN_PR_CHECKLIST);
    }
    let raw_cwd = args["cwd"].as_str().unwrap_or_default();
    let cwd = acp::validate_cwd(raw_cwd)?;
    let call = acp::CallSelection {
        agent: arg_string(args, "agent"),
        model: arg_string(args, "model"),
        mode: arg_string(args, "mode"),
        preset: arg_string(args, "preset"),
    };
    let resolved = acp::resolve_selection_inner(settings, Some(&cwd), &call, &acp::ContextSelection::default())?;
    let timeout = args
        .get("timeoutSeconds")
        .and_then(Value::as_u64)
        .map(|secs| Duration::from_secs(secs.max(MIN_TIMEOUT_SECS)).min(acp::MAX_TIMEOUT))
        .unwrap_or_else(|| acp::work_timeout(Some(&resolved.agent)));
    Ok(TaskPlan {
        task,
        cwd,
        agent: resolved.agent,
        preset: resolved.preset,
        model: resolved.model,
        mode: resolved.mode,
        timeout,
        continues: None,
    })
}

/// Continuar uma tarefa: mesma pasta e mesmo agente dela; modelo, modo e preset só mudam se pedidos.
/// Quem aprova vê a pasta e o agente da chamada, então os que não batem são recusados, nunca trocados.
fn continuing(mut args: Value, previous: AcpSessionMetadata, settings: &Settings) -> Result<TaskPlan, String> {
    if arg_string(&args, "agent").is_some_and(|agent| agent != previous.agent_id) {
        return Err(format!("this task belongs to agent {}; send that agent or start a new task", previous.agent_id));
    }
    args["agent"] = json!(previous.agent_id);
    // Um preset pedido traz o próprio modelo e modo.
    if arg_string(&args, "preset").is_none() {
        for (key, kept) in [("model", &previous.model), ("mode", &previous.mode), ("preset", &previous.preset)] {
            if arg_string(&args, key).is_none() {
                args[key] = json!(kept);
            }
        }
    }
    let plan = plan_with_settings(&args, settings)?;
    if plan.cwd.to_string_lossy() != previous.cwd {
        return Err(format!("this task ran in {}; send that cwd or start a new task", previous.cwd));
    }
    Ok(TaskPlan { continues: Some(previous), ..plan })
}

struct DelegateHandler {
    app: AppHandle,
}

#[async_trait]
impl ToolHandler for DelegateHandler {
    async fn call(&self, args: Value) -> Result<Value, String> {
        let dir = crate::state::app_data_dir(&self.app).map_err(|e| e.to_string())?;
        let store = crate::state::config_store(&self.app)?;
        let settings = settings::load(&dir, &store);
        let planned = match arg_string(&args, "continueTaskId") {
            Some(id) => self.app.state::<AcpState>().finished_task(&dir, &id).and_then(|previous| continuing(args, previous, &settings)),
            None => plan_with_settings(&args, &settings),
        };
        let planned = match planned {
            Ok(plan) => plan,
            Err(error) => return Ok(json!({ "success": false, "error": error })),
        };
        let (agent, folder) = (planned.agent.name.clone(), planned.cwd.clone());
        let app = self.app.clone();
        let on_waiting = waiting_notice(&self.app, &store, &planned);
        let started = acp::spawn_task(&self.app.state::<AcpState>(), planned, on_waiting, move |plan, outcome, session| async move {
            let (id, stopped_by_user) = (session.id.clone(), session.status == "cancelled");
            if let Err(error) = app.state::<AcpState>().keep_task(&dir, session).await {
                log::warn!("delegate_code: finished session not saved: {error}");
            }
            if !stopped_by_user && !announce(&app, &store, &plan, outcome).await {
                app.state::<AcpState>().background().mark_untold(&id);
            }
        });
        if started.is_ok() {
            super::project_memory::remember(&self.app, folder).await;
        }
        Ok(match started {
            Ok(task_id) => json!({ "success": true, "data": { "status": "running", "taskId": task_id, "agent": agent, "message": STARTED } }),
            Err(error) => json!({ "success": false, "error": error }),
        })
    }
}

/// Um pedido que o usuário escreveu na tela para uma tarefa já encerrada: o mesmo caminho do
/// `continueTaskId`, sem cartão de aprovação, porque quem pede é quem aprovaria.
pub(crate) async fn continue_task(app: &AppHandle, id: &str, text: &str) -> Result<Value, String> {
    let dir = crate::state::app_data_dir(app).map_err(|e| e.to_string())?;
    let previous = app.state::<AcpState>().finished_task(&dir, id)?;
    let args = json!({ "task": text, "cwd": previous.cwd, "continueTaskId": id });
    let reply = DelegateHandler { app: app.clone() }.call(args).await?;
    match reply["error"].as_str() {
        Some(error) => Err(error.to_string()),
        None => Ok(json!({ "ok": true })),
    }
}

fn labeled_report(agent_id: &str, report: &str) -> String {
    label_untrusted_content(&format!("ACP_{}", agent_id.to_uppercase()), report)
}

async fn announce(app: &AppHandle, store: &ConfigStore, plan: &TaskPlan, outcome: Result<TaskOutcome, String>) -> bool {
    let (status, detail) = match outcome {
        Ok(outcome) => ("finished", outcome.report),
        Err(error) => ("failed", error),
    };
    let detail = labeled_report(&plan.agent.id, &detail);
    let locale = crate::config::locale::app_locale(store);
    let vars = [("agent", plan.agent.name.as_str()), ("task", plan.task.as_str()), ("status", status), ("report", detail.as_str()), ("locale", locale.as_str())];
    let prompt = prompts::render(prompts::CODE_AGENT_DONE, &vars);
    let heard = proactive::send_reminder_until_heard(app, store, &prompt, &|| false).await;
    if !heard {
        log::warn!("delegate_code: result was ready but could not be announced; the next chat turn will mention it");
    }
    heard
}

/// Avisa que o agente parou num pedido de permissão; a resposta continua só na tela.
fn waiting_notice(app: &AppHandle, store: &Arc<ConfigStore>, plan: &TaskPlan) -> Arc<dyn Fn(PermissionWait) + Send + Sync> {
    let (app, store, agent, task) = (app.clone(), store.clone(), plan.agent.clone(), plan.task.clone());
    Arc::new(move |wait| {
        let (app, store) = (app.clone(), store.clone());
        let request = labeled_report(&agent.id, &wait.title);
        let locale = crate::config::locale::app_locale(&store);
        let vars = [("agent", agent.name.as_str()), ("task", task.as_str()), ("request", request.as_str()), ("locale", locale.as_str())];
        let prompt = prompts::render(prompts::CODE_AGENT_WAITING, &vars);
        tokio::spawn(async move {
            proactive::send_reminder_until_heard(&app, &store, &prompt, &|| wait.is_over()).await;
        });
    })
}

fn task_view(task: &BackgroundTask) -> Value {
    let (report, error) = match &task.result {
        Some(Ok(report)) => (Some(report), None),
        Some(Err(error)) => (None, Some(error)),
        None => (None, None),
    };
    json!({
        "taskId": task.meta.id,
        "task": task.task,
        "agentId": task.meta.agent_id,
        "model": task.meta.model,
        "mode": task.meta.mode,
        "cwd": task.meta.cwd,
        "status": task.meta.status,
        "progress": task.is_running().then(|| labeled_report(&task.meta.agent_id, &task.progress.describe())),
        "elapsedSeconds": task.elapsed_seconds(),
        "report": report.map(|report| labeled_report(&task.meta.agent_id, report)),
        "error": error.map(|error| labeled_report(&task.meta.agent_id, error)),
    })
}

fn agents_overview(settings: &Settings, mut sessions: Vec<AcpSessionMetadata>) -> Value {
    let default_agent = settings
        .acp_default_agent
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .or_else(|| settings.acp_agents.first().map(|a| a.id.as_str()));
    let agents: Vec<Value> = settings
        .acp_agents
        .iter()
        .map(|agent| {
            let presets: Vec<Value> = agent
                .presets
                .iter()
                .map(|p| json!({ "id": p.id, "name": p.name, "model": p.model, "mode": p.mode }))
                .collect();
            json!({
                "id": agent.id,
                "name": agent.name,
                "command": agent.command,
                "args": agent.args,
                "defaultModel": agent.default_model,
                "defaultMode": agent.default_mode,
                "defaultPreset": agent.default_preset,
                "defaultTimeoutSeconds": agent.timeout_seconds,
                "presets": presets,
            })
        })
        .collect();
    let projects: Vec<Value> = settings
        .acp_projects
        .iter()
        .map(|p| json!({ "cwd": p.cwd, "agentId": p.agent_id, "model": p.model, "mode": p.mode, "preset": p.preset }))
        .collect();
    sessions.sort_by_key(|s| std::cmp::Reverse(s.updated_at));
    let mut seen_cwds = std::collections::HashSet::new();
    let mut recent_repos = Vec::new();
    for session in sessions {
        let cwd = session.cwd.trim();
        if cwd.is_empty() || !seen_cwds.insert(cwd.to_ascii_lowercase()) {
            continue;
        }
        recent_repos.push(json!({ "cwd": cwd, "agentId": session.agent_id, "agentName": session.agent_name }));
        if recent_repos.len() >= MAX_RECENT_REPOS {
            break;
        }
    }
    json!({
        "success": true,
        "data": {
            "defaultAgent": default_agent,
            "agents": agents,
            "projects": projects,
            "recentRepos": recent_repos,
        }
    })
}

struct ListCodeAgentsHandler {
    app: AppHandle,
}

#[async_trait]
impl ToolHandler for ListCodeAgentsHandler {
    async fn call(&self, _args: Value) -> Result<Value, String> {
        let dir = crate::state::app_data_dir(&self.app).map_err(|e| e.to_string())?;
        let store = crate::state::config_store(&self.app)?;
        let settings = settings::load(&dir, &store);
        let sessions = acp::metadata::load_sessions(&dir);
        let mut overview = agents_overview(&settings, sessions);
        let state = self.app.state::<AcpState>();
        overview["data"]["tasks"] = state.background().list().iter().map(task_view).collect();
        state.background().mark_all_told();
        Ok(overview)
    }
}

struct StopCodeAgentHandler {
    app: AppHandle,
}

#[async_trait]
impl ToolHandler for StopCodeAgentHandler {
    async fn call(&self, args: Value) -> Result<Value, String> {
        Ok(match stop(&self.app.state::<AcpState>(), arg_string(&args, "taskId").as_deref()).await {
            Ok(meta) => json!({ "success": true, "data": { "taskId": meta.id, "agent": meta.agent_name, "cwd": meta.cwd, "status": "stopping" } }),
            Err(error) => json!({ "success": false, "error": error }),
        })
    }
}

async fn stop(state: &AcpState, task_id: Option<&str>) -> Result<AcpSessionMetadata, String> {
    let meta = state.background().pick_running(task_id)?;
    state.cancel_session(&meta.id).await
}

pub fn register(app: AppHandle) {
    let state = app.state::<AcpState>();
    super::ongoing_code::watch(state.background().clone(), state.history().clone());
    let definition = ToolDefinition {
        name: NAME.into(),
        description: Some(DESCRIPTION.into()),
        input_schema: schema(),
        plugin_id: super::INTEGRATIONS_PLUGIN_ID.into(),
        requires_window: false,
    };
    crate::modules::tools::registry().register_destructive(definition, Arc::new(DelegateHandler { app: app.clone() }));
    let list_definition = ToolDefinition {
        name: LIST_NAME.into(),
        description: Some(LIST_DESCRIPTION.into()),
        input_schema: json!({ "type": "object", "properties": {} }),
        plugin_id: super::INTEGRATIONS_PLUGIN_ID.into(),
        requires_window: false,
    };
    crate::modules::tools::registry().register(list_definition, Arc::new(ListCodeAgentsHandler { app: app.clone() }));
    let stop_definition = ToolDefinition {
        name: STOP_NAME.into(),
        description: Some(STOP_DESCRIPTION.into()),
        input_schema: json!({
            "type": "object",
            "properties": { "taskId": { "type": "string", "description": "Task id from list_code_agents; omit when only one is running." } }
        }),
        plugin_id: super::INTEGRATIONS_PLUGIN_ID.into(),
        requires_window: false,
    };
    crate::modules::tools::registry().register(stop_definition, Arc::new(StopCodeAgentHandler { app }));
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::modules::integrations::settings::{AcpAgent, AcpPreset, AcpProjectOverride};

    /// Só a lista de agentes importa.
    fn plan(args: &Value, agents: &[AcpAgent]) -> Result<TaskPlan, String> {
        let settings = Settings { acp_agents: agents.to_vec(), ..Default::default() };
        plan_with_settings(args, &settings)
    }

    fn agents() -> Vec<AcpAgent> {
        vec![AcpAgent { id: "claude".into(), name: "Claude Code".into(), command: "claude-code-acp".into(), ..Default::default() }]
    }

    #[test]
    fn a_follow_up_keeps_the_folder_and_choices_of_the_task_it_continues() {
        let tmp = std::env::temp_dir().canonicalize().unwrap().to_string_lossy().to_string();
        let mut agents = agents();
        agents[0].presets.push(AcpPreset { id: "fast".into(), model: Some("haiku".into()), ..Default::default() });
        let settings = Settings { acp_agents: agents, ..Default::default() };
        let previous = AcpSessionMetadata { id: "delegate-1".into(), agent_id: "claude".into(), cwd: tmp.clone(), model: Some("opus".into()), mode: Some("plan".into()), ..Default::default() };

        let follow_up = |extra: Value| {
            let mut args = json!({ "task": "now the docs", "cwd": tmp });
            args.as_object_mut().unwrap().extend(extra.as_object().unwrap().clone());
            continuing(args, previous.clone(), &settings)
        };
        let kept = follow_up(json!({})).unwrap();
        assert_eq!((kept.model.as_deref(), kept.mode.as_deref(), kept.agent.id.as_str()), (Some("opus"), Some("plan"), "claude"));
        assert_eq!(kept.continues.unwrap().id, "delegate-1");
        assert_eq!(follow_up(json!({ "model": "sonnet" })).unwrap().model.as_deref(), Some("sonnet"));
        let preset = follow_up(json!({ "preset": "fast" })).unwrap();
        assert_eq!(preset.model.as_deref(), Some("haiku"), "o preset pedido manda no modelo antigo");

        let elsewhere = std::env::current_dir().unwrap();
        assert!(follow_up(json!({ "cwd": elsewhere })).unwrap_err().contains(&tmp), "a pasta aprovada nunca é trocada por outra");
        assert!(follow_up(json!({ "agent": "other" })).unwrap_err().contains("claude"));
    }

    #[test]
    fn the_tool_name_is_stable_and_schema_advertises_selection_fields() {
        assert_eq!(NAME, "delegate_code");
        let schema = schema();
        for field in ["task", "cwd", "agent", "model", "mode", "preset"] {
            assert!(schema["properties"].get(field).is_some(), "campo {field} ausente no schema");
        }
    }

    #[test]
    fn a_task_needs_an_existing_absolute_folder_and_a_configured_agent() {
        let tmp = std::env::temp_dir();
        let ok = json!({ "task": "rode os testes", "cwd": tmp });
        assert_eq!(plan(&ok, &agents()).unwrap().agent.id, "claude");
        assert!(plan(&json!({ "task": "x", "cwd": "relative/dir" }), &agents()).is_err());
        assert!(plan(&json!({ "task": "x", "cwd": "/definitely/not/here/mika" }), &agents()).is_err());
        assert!(plan(&json!({ "task": " ", "cwd": tmp }), &agents()).is_err());
        assert!(plan(&ok, &[]).unwrap_err().contains("Integrações"));
        assert!(plan(&json!({ "task": "x", "cwd": tmp, "agent": "other" }), &agents()).is_err());
    }

    #[test]
    fn model_mode_and_preset_follow_precedence_and_preset_hints() {
        let tmp = std::env::temp_dir();
        let canonical = std::fs::canonicalize(&tmp).unwrap();
        let settings = Settings {
            acp_agents: vec![AcpAgent {
                default_model: Some("sonnet".into()),
                default_mode: Some("code".into()),
                presets: vec![AcpPreset { id: "opus".into(), name: "Opus".into(), model: Some("opus".into()), mode: Some("plan".into()), args: vec!["--opus".into()], ..Default::default() }],
                ..agents().remove(0)
            }],
            acp_projects: vec![AcpProjectOverride { cwd: canonical.to_string_lossy().to_string(), model: Some("project-model".into()), ..Default::default() }],
            ..Default::default()
        };
        let base = plan_with_settings(&json!({ "task": "t", "cwd": tmp }), &settings).unwrap();
        assert_eq!(base.model.as_deref(), Some("project-model"));
        assert_eq!(base.mode.as_deref(), Some("code"));
        let call = plan_with_settings(&json!({ "task": "t", "cwd": tmp, "preset": "opus", "model": "opus" }), &settings).unwrap();
        assert_eq!(call.preset.as_ref().map(|p| p.id.as_str()), Some("opus"));
        assert_eq!(call.model.as_deref(), Some("opus"));
        assert_eq!(call.mode.as_deref(), Some("plan"));
    }

    /// O prazo de 180 s derrubava a tarefa no meio enquanto a conversa seguia em paralelo.
    #[test]
    fn a_background_task_has_no_short_deadline_unless_someone_set_one() {
        let task = json!({ "task": "refatore o módulo", "cwd": std::env::temp_dir() });
        assert!(plan(&task, &agents()).unwrap().timeout >= Duration::from_secs(3600));
        let mut limited = agents();
        limited[0].timeout_seconds = Some(300);
        assert_eq!(plan(&task, &limited).unwrap().timeout, Duration::from_secs(300));
    }

    #[test]
    fn open_pr_appends_workflow_checklist_and_timeout_override_clamps() {
        let tmp = std::env::temp_dir();
        let planned = plan(&json!({ "task": "fix bug", "cwd": tmp, "openPr": true, "timeoutSeconds": 600 }), &agents()).unwrap();
        assert!(planned.task.starts_with("fix bug"));
        assert!(planned.task.contains("open a pull request"));
        assert_eq!(planned.timeout, Duration::from_secs(600));
        let low = plan(&json!({ "task": "x", "cwd": tmp, "timeoutSeconds": 5 }), &agents()).unwrap();
        let high = plan(&json!({ "task": "x", "cwd": tmp, "timeoutSeconds": 999_999 }), &agents()).unwrap();
        assert_eq!(low.timeout, Duration::from_secs(MIN_TIMEOUT_SECS));
        assert_eq!(high.timeout, acp::MAX_TIMEOUT);
    }

    #[test]
    fn agents_overview_lists_agents_projects_and_deduped_recent_repos_without_secrets() {
        let mut agent = agents().remove(0);
        agent.env.insert("ANTHROPIC_API_KEY".into(), "sk-secret".into());
        let settings = Settings {
            acp_agents: vec![agent],
            acp_projects: vec![AcpProjectOverride { cwd: "D:\\Solutions\\mika".into(), agent_id: Some("claude".into()), ..Default::default() }],
            ..Default::default()
        };
        let sessions = vec![
            acp::metadata::AcpSessionMetadata { cwd: "D:\\Solutions\\mika".into(), agent_id: "opencode".into(), agent_name: "OpenCode".into(), updated_at: 20, ..Default::default() },
            acp::metadata::AcpSessionMetadata { cwd: "d:\\solutions\\mika".into(), agent_id: "claude".into(), agent_name: "Claude".into(), updated_at: 10, ..Default::default() },
            acp::metadata::AcpSessionMetadata { cwd: "D:\\Solutions\\other".into(), agent_id: "agy".into(), agent_name: "Antigravity".into(), updated_at: 15, ..Default::default() },
        ];
        let out = agents_overview(&settings, sessions);
        let serialized = out.to_string();
        assert!(!serialized.contains("sk-secret"));
        assert_eq!(out["data"]["defaultAgent"], "claude");
        assert_eq!(out["data"]["projects"].as_array().unwrap().len(), 1);
        let recent = out["data"]["recentRepos"].as_array().unwrap();
        assert_eq!(recent.len(), 2);
        assert_eq!(recent[0]["agentId"], "opencode");
        assert_eq!(recent[1]["agentId"], "agy");
    }
}
