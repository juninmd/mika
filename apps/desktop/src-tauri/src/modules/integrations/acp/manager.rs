//! Gerente de sessões ACP persistentes (estado gerenciado pelo Tauri): cria/listá/retoma/solicita
//! prompt/troca config/cancela/fecha sessões, publica streaming isolado e salva metadados em
//! `<app_data>/acp-sessions.json` para reaparecerem após reiniciar o app.

use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tokio::sync::Mutex as AsyncMutex;

use super::background::BackgroundTasks;
use super::cancel::CancelFlag;
use super::client::AcpClient;
use super::emit::{now_ms, session_update_payload, status_update_payload, EventSink};
use super::history::{HistoryLog, SessionHistory, USER_PROMPT};
use super::files;
use super::images::{self, PromptImage};
use super::metadata::{load_sessions, merge_sessions, save_sessions, AcpSessionMetadata};
use super::negotiate::{apply_selection, set_config_option_value};
use super::permissions::{InteractivePermissionHandler, PermissionContext};
use super::process::{effective_timeout, validate_cwd, validate_cwd_path, work_timeout};
use super::protocol::{translate_session_update, SessionCapabilities};
use super::selection::{resolve_selection_inner, CallSelection, ContextSelection};
use super::session::{open_resumed_session, open_session, send_cancel, send_prompt, AcpSession};
use super::title::{announced_title, name_while_running};
use crate::modules::integrations::settings::Settings;

const MAX_PROMPT_TEXT_CHARS: usize = 20_000;
const DISCONNECTED: &str = "disconnected";
pub(super) const OPEN_ELSEWHERE: &str = "that conversation is open in the coding agents screen; continue it there or close it first";

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct CreateSessionRequest {
    pub agent_id: Option<String>,
    pub preset: Option<String>,
    pub cwd: String,
    pub model: Option<String>,
    pub mode: Option<String>,
    pub timeout_seconds: Option<u64>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ResumeSessionRequest {
    pub session_id: String,
    pub model: Option<String>,
    pub mode: Option<String>,
    pub timeout_seconds: Option<u64>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SessionPromptRequest {
    pub session_id: String,
    #[serde(alias = "prompt")]
    pub text: String,
    pub model: Option<String>,
    pub mode: Option<String>,
    pub timeout_seconds: Option<u64>,
    pub images: Vec<PromptImage>,
    /// Caminhos completos, no computador do usuário.
    pub files: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionPromptResponse {
    pub session_id: String,
    pub acp_session_id: String,
    pub agent_id: String,
    pub agent_name: String,
    pub model: Option<String>,
    pub mode: Option<String>,
    pub preset: Option<String>,
    pub stop_reason: String,
    pub text: String,
    pub cancelled: bool,
    pub duration_ms: u64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ConfigOptionPatch {
    pub config_id: String,
    pub value: Value,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SetSessionConfigRequest {
    pub session_id: String,
    pub model: Option<String>,
    pub mode: Option<String>,
    pub config_option: Option<ConfigOptionPatch>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PermissionResponseRequest {
    pub request_id: String,
    pub option_id: Option<String>,
    #[serde(default)]
    pub cancelled: bool,
}

struct SessionShared {
    metadata: Mutex<AcpSessionMetadata>,
    cancel: CancelFlag,
    report: Mutex<String>,
}

struct SessionEntry {
    shared: Arc<SessionShared>,
    client: AsyncMutex<Option<Arc<AcpClient>>>,
    prompt_lock: AsyncMutex<()>,
    active_prompt: AtomicBool,
}

fn timeout_override(override_seconds: Option<u64>, fallback: Duration) -> Duration {
    override_seconds.map(|s| Duration::from_secs(s.clamp(1, 86_400))).unwrap_or(fallback)
}

fn update_handler(shared: Arc<SessionShared>, events: SessionEvents) -> Arc<dyn Fn(&Value) + Send + Sync> {
    Arc::new(move |params: &Value| {
        let Some(translated) = translate_session_update(params) else { return };
        let kind = translated["kind"].as_str().unwrap_or("").to_string();
        let text = translated.get("text").and_then(Value::as_str).map(str::to_string);
        if kind == "agent_message_chunk" {
            if let Some(text) = &text {
                if let Ok(mut report) = shared.report.lock() {
                    report.push_str(text);
                }
            }
        }
        let report_chars = shared.report.lock().map(|r| r.chars().count() as u64).unwrap_or(0);
        let preview = shared.report.lock().ok().map(|r| {
            let chars: Vec<char> = r.chars().collect();
            let start = chars.len().saturating_sub(200);
            chars[start..].iter().collect::<String>()
        });
        let (snapshot, switched) = {
            let Ok(mut meta) = shared.metadata.lock() else { return };
            let switched = meta.follow_agent(&translated["update"]);
            meta.updated_at = now_ms();
            let summary = &mut meta.history_summary;
            summary.event_count += 1;
            summary.message_chars = report_chars;
            summary.last_update_kind = Some(kind.clone());
            if let Some(title) = translated["update"]["title"].as_str() {
                summary.last_tool_call_title = Some(title.to_string());
            }
            if kind == "plan" {
                if let Some(entries) = translated["update"]["entries"].as_array() {
                    summary.plan_steps = entries.len() as u64;
                }
            }
            if preview.is_some() {
                summary.last_report_preview = preview;
            }
            if let ("session_info_update", Some(title)) = (kind.as_str(), translated["update"]["title"].as_str()) {
                meta.name_by_agent(title);
            }
            (meta.clone(), switched)
        };
        let mut payload = session_update_payload(&snapshot.id, &snapshot.acp_session_id, &snapshot.agent_id, &snapshot.agent_name, translated);
        if switched {
            payload["model"] = serde_json::json!(snapshot.model);
            payload["mode"] = serde_json::json!(snapshot.mode);
        }
        if kind == "session_info_update" {
            payload["title"] = serde_json::json!(snapshot.title);
        }
        events.session_update(payload);
    })
}

/// Barramento + histórico: tudo o que a tela mostra de uma sessão passa por aqui.
#[derive(Clone)]
struct SessionEvents {
    sink: EventSink,
    history: HistoryLog,
}

impl SessionEvents {
    fn session_update(&self, payload: Value) {
        if let Some(payload) = self.history.record(payload) {
            self.sink.session_update(payload);
        }
    }

    fn user_prompt(&self, meta: &AcpSessionMetadata, text: &str, req: &SessionPromptRequest) {
        let event = serde_json::json!({ "kind": USER_PROMPT, "text": text, "images": images::previews(&req.images), "files": files::names(&req.files) });
        self.session_update(session_update_payload(&meta.id, &meta.acp_session_id, &meta.agent_id, &meta.agent_name, event));
    }
}

fn status_event(events: &SessionEvents, meta: &AcpSessionMetadata, status: &str, extra: Value) {
    events.session_update(status_update_payload(&meta.id, &meta.acp_session_id, &meta.agent_id, &meta.agent_name, status, extra));
}

fn permission_context(meta: &AcpSessionMetadata, cancel: CancelFlag) -> PermissionContext {
    PermissionContext {
        session_id: meta.id.clone(),
        agent_id: meta.agent_id.clone(),
        agent_name: meta.agent_name.clone(),
        cancel,
    }
}

fn stored_session(dir: &Path, session_id: &str) -> Result<AcpSessionMetadata, String> {
    load_sessions(dir)
        .into_iter()
        .find(|meta| meta.id == session_id)
        .ok_or_else(|| format!("sessão ACP '{session_id}' não existe ou foi fechada"))
}

pub(super) fn apply_caps_to_metadata(meta: &mut AcpSessionMetadata, caps: &SessionCapabilities, initialize_caps: Value, resumable: bool) {
    meta.capabilities = initialize_caps;
    meta.models = caps.models.clone();
    meta.modes = caps.modes.clone();
    meta.config_options = caps.config_options.clone();
    meta.model = caps.current_model().or_else(|| meta.model.clone());
    meta.mode = caps.current_mode().or_else(|| meta.mode.clone());
    meta.resumable = resumable;
}

/// Um agente que retoma a sessão sem repetir as opções não deixa os seletores vazios.
pub(super) fn keep_known_options(caps: &mut SessionCapabilities, stored: &AcpSessionMetadata) {
    if caps.models.available_models.is_empty() && caps.models.current_model_id.is_none() {
        caps.models = stored.models.clone();
    }
    if caps.modes.available_modes.is_empty() && caps.modes.current_mode_id.is_none() {
        caps.modes = stored.modes.clone();
    }
    if caps.config_options.is_empty() {
        caps.config_options = stored.config_options.clone();
    }
}

pub struct AcpState {
    sessions: Mutex<HashMap<String, Arc<SessionEntry>>>,
    permissions: Arc<InteractivePermissionHandler>,
    events: SessionEvents,
    persist_lock: AsyncMutex<()>,
    background: BackgroundTasks,
    opening: Mutex<HashSet<String>>,
}

/// Sessão sendo retomada: o processo demora a abrir e só então ela entra em `sessions`.
pub(super) struct Opening<'a> {
    ids: &'a Mutex<HashSet<String>>,
    id: String,
}

impl Drop for Opening<'_> {
    fn drop(&mut self) {
        self.ids.lock().unwrap_or_else(|e| e.into_inner()).remove(&self.id);
    }
}

impl Default for AcpState {
    fn default() -> Self {
        Self::with_events(EventSink::global())
    }
}

impl AcpState {
    pub fn with_events(events: EventSink) -> Self {
        let permissions = Arc::new(InteractivePermissionHandler::new(events.clone()));
        let events = SessionEvents { sink: events, history: HistoryLog::default() };
        Self { sessions: Mutex::new(HashMap::new()), permissions, events, persist_lock: AsyncMutex::new(()), background: BackgroundTasks::default(), opening: Mutex::default() }
    }

    pub fn resolve_permission(&self, request_id: &str, option_id: Option<&str>) -> Result<bool, String> {
        self.permissions.resolve(request_id, option_id)
    }

    pub fn permission_handler(&self) -> Arc<dyn super::permissions::PermissionHandler> {
        self.permissions.clone()
    }

    pub fn background(&self) -> &BackgroundTasks {
        &self.background
    }

    /// Quem publica por aqui também entra no histórico da sessão.
    pub fn events(&self) -> EventSink {
        let history = self.events.history.clone();
        self.events.sink.clone().with_step(move |payload| history.record(payload))
    }

    pub(super) fn record_prompt(&self, meta: &AcpSessionMetadata, text: &str) {
        self.events.user_prompt(meta, text, &SessionPromptRequest::default());
    }

    /// Guarda uma tarefa delegada que terminou, para ela seguir na lista e poder ser retomada.
    pub async fn keep_task(&self, dir: &Path, meta: AcpSessionMetadata) -> Result<(), String> {
        if meta.acp_session_id.is_empty() {
            return Ok(());
        }
        // O processo do agente já saiu: a tela oferece retomar, não um pedido que ninguém leria.
        let meta = AcpSessionMetadata { status: DISCONNECTED.into(), background: false, ..meta };
        self.persist(dir, vec![meta.clone()]).await?;
        status_event(&self.events, &meta, DISCONNECTED, serde_json::json!({}));
        Ok(())
    }

    /// Aberta na tela, ou a caminho de abrir.
    pub(super) fn is_open(&self, id: &str) -> bool {
        self.opening.lock().unwrap_or_else(|e| e.into_inner()).contains(id) || self.get_entry(id).is_ok()
    }

    pub(super) fn reserve(&self, id: &str) -> Result<Opening<'_>, String> {
        if !self.opening.lock().unwrap_or_else(|e| e.into_inner()).insert(id.to_string()) {
            return Err("esta sessão já está sendo retomada".into());
        }
        Ok(Opening { ids: &self.opening, id: id.to_string() })
    }

    /// A tarefa encerrada que dá para continuar com um novo pedido.
    pub fn finished_task(&self, dir: &Path, id: &str) -> Result<AcpSessionMetadata, String> {
        if self.background.pick_running(Some(id)).is_ok() {
            return Err("that task is still running; wait for it to finish or stop it first".into());
        }
        if self.is_open(id) {
            return Err(OPEN_ELSEWHERE.into());
        }
        let stored = load_sessions(dir).into_iter().find(|meta| meta.id == id).ok_or("no finished task has this id; call list_code_agents")?;
        if !stored.resumable {
            return Err(format!("{} cannot pick up a finished conversation; delegate a new task with all the context", stored.agent_name));
        }
        Ok(stored)
    }

    pub fn history(&self) -> &HistoryLog {
        &self.events.history
    }

    pub fn session_history(&self, session_id: &str) -> SessionHistory {
        self.events.history.snapshot(session_id)
    }

    fn get_entry(&self, session_id: &str) -> Result<Arc<SessionEntry>, String> {
        self.sessions
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get(session_id)
            .cloned()
            .ok_or_else(|| format!("sessão ACP '{session_id}' não existe ou foi fechada"))
    }

    async fn persist(&self, dir: &Path, overlay: Vec<AcpSessionMetadata>) -> Result<(), String> {
        let _guard = self.persist_lock.lock().await;
        let mut live: Vec<AcpSessionMetadata> = self
            .sessions
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .values()
            .filter_map(|entry| entry.shared.metadata.lock().ok().map(|metadata| metadata.clone()))
            .collect();
        live.extend(overlay);
        let persisted = load_sessions(dir);
        save_sessions(dir, &merge_sessions(persisted, live))
    }

    pub fn list_sessions(&self, dir: &Path) -> Result<Vec<AcpSessionMetadata>, String> {
        let mut live: Vec<AcpSessionMetadata> = self
            .sessions
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .values()
            .filter_map(|entry| entry.shared.metadata.lock().ok().map(|metadata| metadata.clone()))
            .collect();
        live.extend(self.background.running());
        let live_ids: std::collections::HashSet<String> = live.iter().map(|meta| meta.id.clone()).collect();
        let persisted = load_sessions(dir)
            .into_iter()
            .map(|mut meta| {
                if !live_ids.contains(&meta.id) && !matches!(meta.status.as_str(), "closed" | "error" | "cancelled") {
                    meta.status = DISCONNECTED.into();
                }
                meta
            })
            .collect();
        let merged = merge_sessions(persisted, live);
        Ok(merged)
    }

    pub async fn create_session(&self, dir: &Path, settings: &Settings, req: CreateSessionRequest) -> Result<AcpSessionMetadata, String> {
        let cwd = validate_cwd(&req.cwd)?;
        let call = CallSelection { agent: req.agent_id.clone(), model: req.model.clone(), mode: req.mode.clone(), preset: req.preset.clone() };
        let resolved = resolve_selection_inner(settings, Some(&cwd), &call, &ContextSelection::default())?;
        let timeout = timeout_override(req.timeout_seconds, resolved.timeout);
        let id = format!("acp-{}", uuid::Uuid::new_v4());
        let initial = AcpSessionMetadata {
            id: id.clone(),
            agent_id: resolved.agent.id.clone(),
            agent_name: resolved.agent.name.clone(),
            cwd: cwd.to_string_lossy().to_string(),
            model: resolved.model.clone(),
            mode: resolved.mode.clone(),
            preset: resolved.preset.as_ref().map(|p| p.id.clone()),
            status: "starting".into(),
            created_at: now_ms(),
            updated_at: now_ms(),
            ..Default::default()
        };
        let shared = Arc::new(SessionShared { metadata: Mutex::new(initial.clone()), cancel: CancelFlag::new(), report: Mutex::new(String::new()) });
        let context = permission_context(&initial, shared.cancel.clone());
        let mut session = open_session(
            &resolved.agent,
            resolved.preset.as_ref(),
            &cwd,
            self.permissions.clone(),
            context,
            update_handler(Arc::clone(&shared), self.events.clone()),
            timeout,
        )
        .await?;
        if let Err(error) = apply_selection(
            &session.client,
            &session.acp_session_id,
            &mut session.capabilities,
            resolved.model.as_deref(),
            resolved.mode.as_deref(),
            resolved.preset.as_ref(),
            timeout,
        )
        .await
        {
            session.kill().await;
            return Err(error);
        }
        let AcpSession { client, acp_session_id, initialize, capabilities, cwd: cwd_string } = session;
        let resumable = initialize.load_session || initialize.resume_session;
        let meta = {
            let Ok(mut guard) = shared.metadata.lock() else { return Err("metadado de sessão envenenado".into()) };
            guard.acp_session_id = acp_session_id;
            guard.cwd = cwd_string;
            guard.status = "ready".into();
            guard.updated_at = now_ms();
            apply_caps_to_metadata(&mut guard, &capabilities, initialize.agent_capabilities, resumable);
            guard.clone()
        };
        let entry = Arc::new(SessionEntry { shared, client: AsyncMutex::new(Some(Arc::new(client))), prompt_lock: AsyncMutex::new(()), active_prompt: AtomicBool::new(false) });
        self.sessions.lock().unwrap_or_else(|e| e.into_inner()).insert(id, entry);
        status_event(&self.events, &meta, "ready", serde_json::json!({ "model": meta.model, "mode": meta.mode, "preset": meta.preset }));
        self.persist(dir, Vec::new()).await?;
        Ok(meta)
    }

    pub async fn resume_session(&self, dir: &Path, settings: &Settings, req: ResumeSessionRequest) -> Result<AcpSessionMetadata, String> {
        if let Ok(entry) = self.get_entry(&req.session_id) {
            let meta = entry.shared.metadata.lock().unwrap_or_else(|e| e.into_inner()).clone();
            if req.model.is_none() && req.mode.is_none() {
                return Ok(meta);
            }
            return self
                .set_session_config(dir, settings, SetSessionConfigRequest { session_id: req.session_id, model: req.model, mode: req.mode, config_option: None })
                .await;
        }
        let _opening = self.reserve(&req.session_id)?;
        if self.background.pick_running(Some(&req.session_id)).is_ok() {
            return Err("o agente ainda está trabalhando nesta tarefa".into());
        }
        let persisted = load_sessions(dir);
        let stored = persisted
            .into_iter()
            .find(|meta| meta.id == req.session_id || meta.acp_session_id == req.session_id)
            .ok_or_else(|| format!("sessão ACP '{}' não encontrada para retomar", req.session_id))?;
        let agent = settings
            .acp_agents
            .iter()
            .find(|agent| agent.id == stored.agent_id)
            .ok_or_else(|| format!("agente ACP '{}' da sessão não está mais configurado", stored.agent_id))?
            .clone();
        let preset = match &stored.preset {
            Some(id) => Some(agent.presets.iter().find(|p| &p.id == id).cloned().ok_or_else(|| format!("preset '{id}' da sessão não existe mais"))?),
            None => None,
        };
        let cwd = validate_cwd_path(Path::new(&stored.cwd))?;
        let timeout = timeout_override(req.timeout_seconds, effective_timeout(&agent));
        let initial = AcpSessionMetadata { status: "resuming".into(), updated_at: now_ms(), ..stored.clone() };
        let shared = Arc::new(SessionShared { metadata: Mutex::new(initial.clone()), cancel: CancelFlag::new(), report: Mutex::new(String::new()) });
        let context = permission_context(&initial, shared.cancel.clone());
        self.events.history.begin_replay(&stored.id);
        let opened = open_resumed_session(
            &agent,
            preset.as_ref(),
            &cwd,
            &stored.acp_session_id,
            self.permissions.clone(),
            context,
            update_handler(Arc::clone(&shared), self.events.clone()),
            timeout,
        )
        .await;
        self.events.history.end_replay(&stored.id, opened.is_ok());
        let AcpSession { client, acp_session_id, initialize, capabilities: loaded_caps, cwd: cwd_string } = opened?;
        let mut caps = loaded_caps;
        keep_known_options(&mut caps, &stored);
        if let Err(error) = apply_selection(&client, &acp_session_id, &mut caps, req.model.as_deref(), req.mode.as_deref(), preset.as_ref(), timeout).await {
            client.kill().await;
            return Err(error);
        }
        let resumable = initialize.load_session || initialize.resume_session;
        let meta = {
            let Ok(mut guard) = shared.metadata.lock() else { return Err("metadado de sessão envenenado".into()) };
            guard.acp_session_id = acp_session_id;
            guard.cwd = cwd_string;
            guard.status = "ready".into();
            guard.updated_at = now_ms();
            apply_caps_to_metadata(&mut guard, &caps, initialize.agent_capabilities, resumable);
            guard.clone()
        };
        let entry = Arc::new(SessionEntry { shared, client: AsyncMutex::new(Some(Arc::new(client))), prompt_lock: AsyncMutex::new(()), active_prompt: AtomicBool::new(false) });
        self.sessions.lock().unwrap_or_else(|e| e.into_inner()).insert(meta.id.clone(), entry);
        status_event(&self.events, &meta, "ready", serde_json::json!({ "resumed": true }));
        self.persist(dir, Vec::new()).await?;
        Ok(meta)
    }

    pub async fn prompt_session(&self, dir: &Path, settings: &Settings, req: SessionPromptRequest) -> Result<SessionPromptResponse, String> {
        let text = req.text.trim();
        if text.is_empty() || text.chars().count() > MAX_PROMPT_TEXT_CHARS {
            return Err(format!("prompt precisa ter 1 a {MAX_PROMPT_TEXT_CHARS} caracteres"));
        }
        let entry = self.get_entry(&req.session_id)?;
        images::validate(&req.images, &entry.shared.metadata.lock().unwrap_or_else(|e| e.into_inner()).capabilities)?;
        files::validate(&req.files)?;
        let _prompt_guard = entry.prompt_lock.lock().await;
        entry.shared.cancel.reset();
        if let Ok(mut report) = entry.shared.report.lock() {
            report.clear();
        }
        entry.active_prompt.store(true, Ordering::SeqCst);
        let meta = entry.shared.metadata.lock().unwrap_or_else(|e| e.into_inner()).clone();
        let client = entry.client.lock().await.clone().ok_or_else(|| format!("sessão '{}' não está viva; retome-a antes", meta.id))?;
        let agent = settings.acp_agents.iter().find(|agent| agent.id == meta.agent_id);
        let preset = agent.and_then(|agent| agent.presets.iter().find(|p| Some(&p.id) == meta.preset.as_ref()).cloned());
        let selection_timeout = timeout_override(req.timeout_seconds, agent.map(effective_timeout).unwrap_or(Duration::from_secs(180)));
        let prompt_timeout = timeout_override(req.timeout_seconds, work_timeout(agent));
        if req.model.is_some() || req.mode.is_some() {
            let mut caps = super::protocol::SessionCapabilities { models: meta.models.clone(), modes: meta.modes.clone(), config_options: meta.config_options.clone() };
            let applied = match apply_selection(&client, &meta.acp_session_id, &mut caps, req.model.as_deref(), req.mode.as_deref(), preset.as_ref(), selection_timeout).await {
                Ok(applied) => applied,
                Err(error) => {
                    entry.active_prompt.store(false, Ordering::SeqCst);
                    return Err(error);
                }
            };
            if let Ok(mut guard) = entry.shared.metadata.lock() {
                guard.models = caps.models.clone();
                guard.modes = caps.modes.clone();
                guard.config_options = caps.config_options.clone();
                guard.model = caps.current_model().or(applied.model);
                guard.mode = caps.current_mode().or(applied.mode);
                guard.updated_at = now_ms();
            }
        }
        let current = {
            let mut guard = entry.shared.metadata.lock().unwrap_or_else(|e| e.into_inner());
            guard.name_after_request(text);
            // Uma janela aberta no meio do pedido precisa ver a sessão ocupada.
            guard.status = "running".into();
            guard.clone()
        };
        self.events.user_prompt(&current, text, &req);
        status_event(&self.events, &current, "running", serde_json::json!({ "model": current.model, "mode": current.mode, "title": current.title }));
        let started = Instant::now();
        let blocks = [images::prompt_blocks(text, &req.images), files::links(&req.files)].concat();
        let on_update = update_handler(Arc::clone(&entry.shared), self.events.clone());
        let outcome = tokio::select! {
            outcome = send_prompt(&client, &current.acp_session_id, blocks, &entry.shared.cancel, prompt_timeout) => outcome,
            () = name_while_running(&client, &current, on_update.as_ref()) => unreachable!(),
        };
        entry.active_prompt.store(false, Ordering::SeqCst);
        match outcome {
            Ok(outcome) => {
                let raw_text = entry.shared.report.lock().map(|r| r.trim().to_string()).unwrap_or_default();
                let status = if outcome.stop_reason == "cancelled" { "cancelled" } else { "completed" };
                let updated = {
                    let Ok(mut guard) = entry.shared.metadata.lock() else { return Err("metadado de sessão envenenado".into()) };
                    guard.status = if outcome.stop_reason == "cancelled" { "cancelled".into() } else { "ready".into() };
                    guard.updated_at = now_ms();
                    guard.history_summary.last_report_preview = Some(raw_text.chars().rev().take(200).collect::<String>().chars().rev().collect());
                    guard.clone()
                };
                status_event(&self.events, &updated, status, serde_json::json!({ "stopReason": outcome.stop_reason }));
                if let Some(update) = announced_title(&client, &updated).await {
                    on_update(&update);
                }
                self.persist(dir, Vec::new()).await?;
                Ok(SessionPromptResponse {
                    session_id: updated.id,
                    acp_session_id: updated.acp_session_id,
                    agent_id: updated.agent_id,
                    agent_name: updated.agent_name,
                    model: updated.model,
                    mode: updated.mode,
                    preset: updated.preset,
                    stop_reason: outcome.stop_reason.clone(),
                    text: raw_text,
                    cancelled: outcome.stop_reason == "cancelled",
                    duration_ms: started.elapsed().as_millis() as u64,
                })
            }
            Err(error) => {
                let closed = client.is_closed();
                if closed {
                    *entry.client.lock().await = None;
                }
                let updated = {
                    let Ok(mut guard) = entry.shared.metadata.lock() else { return Err(error) };
                    guard.status = if closed { "disconnected".into() } else { "error".into() };
                    guard.updated_at = now_ms();
                    guard.clone()
                };
                status_event(&self.events, &updated, "error", serde_json::json!({ "error": error }));
                let _ = self.persist(dir, Vec::new()).await;
                Err(error)
            }
        }
    }

    pub async fn set_session_config(&self, dir: &Path, settings: &Settings, req: SetSessionConfigRequest) -> Result<AcpSessionMetadata, String> {
        let entry = self.get_entry(&req.session_id)?;
        let client = entry.client.lock().await.clone().ok_or_else(|| format!("sessão '{}' não está viva", req.session_id))?;
        let meta = entry.shared.metadata.lock().unwrap_or_else(|e| e.into_inner()).clone();
        let agent = settings.acp_agents.iter().find(|a| a.id == meta.agent_id);
        let preset = agent.and_then(|a| a.presets.iter().find(|p| Some(&p.id) == meta.preset.as_ref()).cloned());
        let timeout = agent.map(effective_timeout).unwrap_or(Duration::from_secs(180));
        let mut caps = super::protocol::SessionCapabilities { models: meta.models.clone(), modes: meta.modes.clone(), config_options: meta.config_options.clone() };
        if req.model.is_some() || req.mode.is_some() {
            apply_selection(&client, &meta.acp_session_id, &mut caps, req.model.as_deref(), req.mode.as_deref(), preset.as_ref(), timeout).await?;
        }
        if let Some(patch) = &req.config_option {
            if patch.config_id.trim().is_empty() {
                return Err("configId não pode ser vazio".into());
            }
            set_config_option_value(&client, &meta.acp_session_id, &mut caps, patch.config_id.trim(), patch.value.clone(), timeout).await?;
        }
        let updated = {
            let mut guard = entry.shared.metadata.lock().unwrap_or_else(|e| e.into_inner());
            guard.models = caps.models.clone();
            guard.modes = caps.modes.clone();
            guard.config_options = caps.config_options.clone();
            guard.model = caps.current_model().or_else(|| req.model.clone()).or(guard.model.clone());
            guard.mode = caps.current_mode().or_else(|| req.mode.clone()).or(guard.mode.clone());
            guard.updated_at = now_ms();
            guard.clone()
        };
        status_event(&self.events, &updated, "config", serde_json::json!({ "model": updated.model, "mode": updated.mode, "configOptions": updated.config_options }));
        self.persist(dir, Vec::new()).await?;
        Ok(updated)
    }

    fn cancel_background(&self, session_id: &str) -> Option<AcpSessionMetadata> {
        let meta = self.background.cancel(session_id)?;
        self.permissions.cancel_session(session_id);
        status_event(&self.events, &meta, "cancelling", serde_json::json!({}));
        Some(meta)
    }

    pub async fn cancel_session(&self, session_id: &str) -> Result<AcpSessionMetadata, String> {
        if let Some(meta) = self.cancel_background(session_id) {
            return Ok(meta);
        }
        let entry = self.get_entry(session_id)?;
        entry.shared.cancel.cancel();
        self.permissions.cancel_session(session_id);
        let meta = entry.shared.metadata.lock().unwrap_or_else(|e| e.into_inner()).clone();
        if let Some(client) = entry.client.lock().await.clone() {
            send_cancel(&client, &meta.acp_session_id).await;
        }
        status_event(&self.events, &meta, "cancelling", serde_json::json!({}));
        Ok(meta)
    }

    pub async fn close_session(&self, dir: &Path, session_id: &str) -> Result<AcpSessionMetadata, String> {
        if let Some(meta) = self.cancel_background(session_id) {
            return Ok(AcpSessionMetadata { status: "cancelling".into(), ..meta });
        }
        let removed = self.sessions.lock().unwrap_or_else(|e| e.into_inner()).remove(session_id);
        let meta = match removed {
            Some(entry) => {
                entry.shared.cancel.cancel();
                self.permissions.cancel_session(session_id);
                if let Some(client) = entry.client.lock().await.take() {
                    client.kill().await;
                }
                let meta = {
                    let mut guard = entry.shared.metadata.lock().unwrap_or_else(|e| e.into_inner());
                    guard.status = "closed".into();
                    guard.updated_at = now_ms();
                    guard.clone()
                };
                status_event(&self.events, &meta, "closed", serde_json::json!({}));
                meta
            }
            None => {
                let mut meta = stored_session(dir, session_id)?;
                meta.status = "closed".into();
                meta.updated_at = now_ms();
                meta
            }
        };
        self.persist(dir, vec![meta.clone()]).await?;
        Ok(meta)
    }

    pub async fn rename_session(&self, dir: &Path, session_id: &str, title: &str) -> Result<AcpSessionMetadata, String> {
        let live = self.get_entry(session_id).ok().map(|entry| {
            let mut guard = entry.shared.metadata.lock().unwrap_or_else(|e| e.into_inner());
            guard.rename(title);
            guard.clone()
        });
        let meta = match live {
            Some(meta) => meta,
            None => {
                let mut stored = stored_session(dir, session_id)?;
                stored.rename(title);
                stored
            }
        };
        self.persist(dir, vec![meta.clone()]).await?;
        Ok(meta)
    }

    /// Tira a sessão da Mika, encerrando o processo se estiver viva. O histórico do próprio agente
    /// no disco não é tocado.
    pub async fn delete_session(&self, dir: &Path, session_id: &str) -> Result<(), String> {
        self.close_session(dir, session_id).await?;
        self.events.history.forget(session_id);
        let _guard = self.persist_lock.lock().await;
        let mut kept = load_sessions(dir);
        kept.retain(|meta| meta.id != session_id);
        save_sessions(dir, &kept)
    }

    pub async fn shutdown_all(&self) {
        let entries: Vec<Arc<SessionEntry>> = {
            let mut map = self.sessions.lock().unwrap_or_else(|e| e.into_inner());
            map.drain().map(|(_, entry)| entry).collect()
        };
        self.background.cancel_all();
        for entry in entries {
            entry.shared.cancel.cancel();
            if let Ok(meta) = entry.shared.metadata.lock() {
                self.permissions.cancel_session(&meta.id);
            }
            if let Some(client) = entry.client.lock().await.take() {
                client.kill().await;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::modules::integrations::acp::permissions::selected_reply;
    use crate::modules::integrations::settings::AcpAgent;

    #[test]
    fn request_types_parse_camelcase_and_prompt_alias() {
        let prompt: SessionPromptRequest = serde_json::from_value(serde_json::json!({
            "sessionId": "s1", "prompt": "oi", "timeoutSeconds": 7
        }))
        .unwrap();
        assert_eq!(prompt.session_id, "s1");
        assert_eq!(prompt.text, "oi");
        assert_eq!(prompt.timeout_seconds, Some(7));
        let create: CreateSessionRequest = serde_json::from_value(serde_json::json!({
            "agentId": "a", "cwd": "/tmp", "model": "m", "preset": "p"
        }))
        .unwrap();
        assert_eq!(create.agent_id.as_deref(), Some("a"));
        assert_eq!(create.model.as_deref(), Some("m"));
        assert_eq!(create.preset.as_deref(), Some("p"));
    }

    fn agent_for_test() -> AcpAgent {
        AcpAgent { id: "a".into(), name: "A".into(), command: "x".into(), ..Default::default() }
    }

    #[test]
    fn status_helpers_build_expected_payloads() {
        let state = AcpState::with_events(EventSink::from_bus(Arc::new(crate::events::EventBus::new())));
        assert!(state.list_sessions(&std::env::temp_dir().join(format!("mika-acp-missing-{}", uuid::Uuid::new_v4()))).is_ok());
        let meta = AcpSessionMetadata { id: "s".into(), agent_id: "a".into(), ..Default::default() };
        assert_eq!(permission_context(&meta, CancelFlag::new()).session_id, "s");
        let _ = agent_for_test();
        assert_eq!(selected_reply("ok")["outcome"]["outcome"], "selected");
        assert_eq!(timeout_override(Some(0), Duration::from_secs(180)), Duration::from_secs(1));
        assert_eq!(timeout_override(None, Duration::from_secs(180)), Duration::from_secs(180));
    }
}
