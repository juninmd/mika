//! Comandos Tauri do ACP (registrados em `lib.rs::invoke_handler`): probe/"Testar", resposta da
//! ponte de permissões e CRUD/prompt das sessões persistentes. Todos exigem superfície do dono
//! (`is_owner_surface`); nada aqui aceita `plugin-view`.

use std::time::Duration;

use serde::Deserialize;
use serde_json::{json, Value};
use tauri::{AppHandle, Manager, Webview};
use tauri_plugin_dialog::{DialogExt, FileDialogBuilder};

use super::files::{self, PickedFile};
use super::manager::{
    AcpState, CreateSessionRequest, PermissionResponseRequest, ResumeSessionRequest, SessionPromptRequest,
    SetSessionConfigRequest,
};
use super::process::{start_limit, validate_cwd_path};
use super::probe::probe_denied;
use super::selection::{resolve_selection_inner, CallSelection, ContextSelection};
use crate::modules::integrations::channels::merge_agent_secrets;
use crate::modules::integrations::delegate_tool::continue_task;
use crate::modules::integrations::settings::{self, AcpAgent, Settings};

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ProbeAgentRequest {
    pub agent_id: Option<String>,
    pub agent: Option<AcpAgent>,
    pub cwd: Option<String>,
    pub model: Option<String>,
    pub mode: Option<String>,
    pub preset: Option<String>,
    pub timeout_seconds: Option<u64>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SessionIdRequest {
    #[serde(alias = "id")]
    pub session_id: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PickRequest {
    pub start_in: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct RenameSessionRequest {
    pub session_id: String,
    pub title: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ContinueTaskRequest {
    pub session_id: String,
    pub text: String,
}

fn ensure_owner(webview: &Webview, command: &str) -> Result<(), String> {
    let ctx = crate::bridge::context_from_label(webview.window().label());
    if crate::shell_actions::is_owner_surface(ctx.window_type) {
        Ok(())
    } else {
        Err(format!("{command} recusado para {:?}", ctx.window_type))
    }
}

pub(crate) fn load_settings(app: &AppHandle) -> Result<(std::path::PathBuf, Settings), String> {
    let dir = crate::state::app_data_dir(app).map_err(|e| e.to_string())?;
    let store = crate::state::config_store(app)?;
    let current = settings::load(&dir, &store);
    Ok((dir, current))
}

struct ProbeResolved {
    agent: AcpAgent,
    preset_id: Option<String>,
    model: Option<String>,
    mode: Option<String>,
    cwd: std::path::PathBuf,
    timeout: Duration,
}

fn resolve_probe_selection(app: &AppHandle, request: &ProbeAgentRequest) -> Result<ProbeResolved, String> {
    let dir = crate::state::app_data_dir(app).map_err(|e| e.to_string())?;
    let _ = std::fs::create_dir_all(&dir);
    let cwd = match request.cwd.as_deref().map(str::trim).filter(|raw| !raw.is_empty()) {
        Some(raw) => super::process::validate_cwd(raw)?,
        None => validate_cwd_path(&dir)?,
    };
    let call = CallSelection {
        agent: request.agent_id.clone(),
        model: request.model.clone(),
        mode: request.mode.clone(),
        preset: request.preset.clone(),
    };
    let (agent, preset, model, mode, timeout) = if let Some(mut agent) = request.agent.clone() {
        // A UI testa o rascunho sem nunca ter visto os segredos: completa com os já salvos.
        let (_, saved) = load_settings(app)?;
        let previous = saved.acp_agents.iter().find(|old| old.id == agent.id);
        merge_agent_secrets(&mut agent, previous);
        if agent.id.trim().is_empty() {
            agent.id = "probe".into();
        }
        let settings = Settings { acp_agents: vec![agent.clone()], ..Default::default() };
        let call = CallSelection { agent: Some(agent.id.clone()), ..call };
        let resolved = resolve_selection_inner(&settings, Some(&cwd), &call, &ContextSelection::default())?;
        (resolved.agent, resolved.preset.map(|p| p.id), resolved.model, resolved.mode, resolved.timeout)
    } else {
        let (_, settings) = load_settings(app)?;
        let resolved = resolve_selection_inner(&settings, Some(&cwd), &call, &ContextSelection::default())?;
        (resolved.agent, resolved.preset.map(|p| p.id), resolved.model, resolved.mode, resolved.timeout)
    };
    let timeout = request
        .timeout_seconds
        .map(|seconds| Duration::from_secs(seconds.clamp(1, 86_400)))
        .unwrap_or_else(|| start_limit(&agent, timeout.min(Duration::from_secs(60))));
    Ok(ProbeResolved { agent, preset_id: preset, model, mode, cwd, timeout })
}

#[tauri::command]
pub async fn acp_probe_agent(webview: Webview, app: AppHandle, request: ProbeAgentRequest) -> Result<Value, String> {
    ensure_owner(&webview, "acp_probe_agent")?;
    probe(&app, &request).await
}

/// Pasta inicial do diálogo: a que está no campo, só se ainda existir.
fn dialog_start(raw: Option<&str>) -> Option<std::path::PathBuf> {
    let path = std::path::PathBuf::from(raw?.trim());
    (path.is_absolute() && path.is_dir()).then_some(path)
}

fn file_dialog(webview: &Webview, app: &AppHandle, request: &PickRequest) -> FileDialogBuilder<tauri::Wry> {
    let dialog = app.dialog().file().set_parent(&webview.window());
    match dialog_start(request.start_in.as_deref()) {
        Some(start) => dialog.set_directory(start),
        None => dialog,
    }
}

/// Abre o seletor de pastas do sistema. `null` quando o usuário cancela.
#[tauri::command]
pub async fn acp_pick_folder(webview: Webview, app: AppHandle, request: PickRequest) -> Result<Option<String>, String> {
    ensure_owner(&webview, "acp_pick_folder")?;
    let (sender, receiver) = tokio::sync::oneshot::channel();
    file_dialog(&webview, &app, &request).pick_folder(move |picked| {
        let _ = sender.send(picked);
    });
    let Some(picked) = receiver.await.map_err(|e| e.to_string())? else { return Ok(None) };
    let path = picked.into_path().map_err(|e| e.to_string())?;
    Ok(Some(path.to_string_lossy().into_owned()))
}

/// Abre o seletor de arquivos do sistema. Lista vazia quando o usuário cancela.
#[tauri::command]
pub async fn acp_pick_files(webview: Webview, app: AppHandle, request: PickRequest) -> Result<Vec<PickedFile>, String> {
    ensure_owner(&webview, "acp_pick_files")?;
    let (sender, receiver) = tokio::sync::oneshot::channel();
    file_dialog(&webview, &app, &request).pick_files(move |picked| {
        let _ = sender.send(picked);
    });
    let picked = receiver.await.map_err(|e| e.to_string())?.unwrap_or_default();
    let paths = picked.into_iter().map(|file| file.into_path()).collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?;
    tokio::task::spawn_blocking(move || files::describe(&paths)).await.map_err(|e| e.to_string())
}

/// Corpo de `acp_probe_agent`, também servido pelo host E2E (sem `Webview`).
pub(crate) async fn probe(app: &AppHandle, request: &ProbeAgentRequest) -> Result<Value, String> {
    let resolved = match resolve_probe_selection(app, request) {
        Ok(resolved) => resolved,
        Err(error) => return Ok(json!({ "ok": false, "error": error, "latencyMs": 0 })),
    };
    let preset = resolved.preset_id.and_then(|id| resolved.agent.presets.iter().find(|p| p.id == id).cloned());
    let result = probe_denied(
        &resolved.agent,
        preset.as_ref(),
        &resolved.cwd,
        resolved.model.as_deref(),
        resolved.mode.as_deref(),
        resolved.timeout,
    )
    .await;
    Ok(result)
}

#[tauri::command]
pub async fn acp_permission_response(webview: Webview, app: AppHandle, request: PermissionResponseRequest) -> Result<Value, String> {
    ensure_owner(&webview, "acp_permission_response")?;
    if request.request_id.trim().is_empty() {
        return Err("requestId é obrigatório".into());
    }
    let option = if request.cancelled { None } else { request.option_id.as_deref().filter(|id| !id.trim().is_empty()) };
    let state = app.state::<AcpState>();
    let resolved = state.resolve_permission(request.request_id.trim(), option)?;
    if !resolved {
        log::warn!("acp_permission_response sem pedido pendente: {}", request.request_id);
    }
    Ok(json!({ "resolved": resolved }))
}

#[tauri::command]
pub async fn acp_session_create(webview: Webview, app: AppHandle, request: CreateSessionRequest) -> Result<Value, String> {
    ensure_owner(&webview, "acp_session_create")?;
    let (dir, settings) = load_settings(&app)?;
    let state = app.state::<AcpState>();
    let meta = state.create_session(&dir, &settings, request).await?;
    crate::modules::integrations::project_memory::remember(&app, (&meta.cwd).into()).await;
    serde_json::to_value(meta).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn acp_session_list(webview: Webview, app: AppHandle) -> Result<Value, String> {
    ensure_owner(&webview, "acp_session_list")?;
    let (dir, _) = load_settings(&app)?;
    let state = app.state::<AcpState>();
    let sessions = state.list_sessions(&dir)?;
    Ok(json!({ "sessions": sessions }))
}

#[tauri::command]
pub async fn acp_session_history(webview: Webview, app: AppHandle, request: SessionIdRequest) -> Result<Value, String> {
    ensure_owner(&webview, "acp_session_history")?;
    let history = app.state::<AcpState>().session_history(request.session_id.trim());
    serde_json::to_value(history).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn acp_session_resume(webview: Webview, app: AppHandle, request: ResumeSessionRequest) -> Result<Value, String> {
    ensure_owner(&webview, "acp_session_resume")?;
    let (dir, settings) = load_settings(&app)?;
    let state = app.state::<AcpState>();
    let meta = state.resume_session(&dir, &settings, request).await?;
    serde_json::to_value(meta).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn acp_session_prompt(webview: Webview, app: AppHandle, request: SessionPromptRequest) -> Result<Value, String> {
    ensure_owner(&webview, "acp_session_prompt")?;
    let (dir, settings) = load_settings(&app)?;
    let state = app.state::<AcpState>();
    let outcome = state.prompt_session(&dir, &settings, request).await?;
    serde_json::to_value(outcome).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn acp_session_set_config(webview: Webview, app: AppHandle, request: SetSessionConfigRequest) -> Result<Value, String> {
    ensure_owner(&webview, "acp_session_set_config")?;
    let (dir, settings) = load_settings(&app)?;
    let state = app.state::<AcpState>();
    let meta = state.set_session_config(&dir, &settings, request).await?;
    serde_json::to_value(meta).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn acp_session_rename(webview: Webview, app: AppHandle, request: RenameSessionRequest) -> Result<Value, String> {
    ensure_owner(&webview, "acp_session_rename")?;
    let (dir, _) = load_settings(&app)?;
    let state = app.state::<AcpState>();
    let meta = state.rename_session(&dir, request.session_id.trim(), &request.title).await?;
    serde_json::to_value(meta).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn acp_session_delete(webview: Webview, app: AppHandle, request: SessionIdRequest) -> Result<Value, String> {
    ensure_owner(&webview, "acp_session_delete")?;
    let (dir, _) = load_settings(&app)?;
    app.state::<AcpState>().delete_session(&dir, request.session_id.trim()).await?;
    Ok(json!({ "ok": true }))
}

#[tauri::command]
pub async fn acp_session_cancel(webview: Webview, app: AppHandle, request: SessionIdRequest) -> Result<Value, String> {
    ensure_owner(&webview, "acp_session_cancel")?;
    let state = app.state::<AcpState>();
    let meta = state.cancel_session(request.session_id.trim()).await?;
    serde_json::to_value(meta).map_err(|e| e.to_string())
}

/// Mais um pedido para uma conversa cujo agente já saiu; a Mika conta o resultado, como na primeira vez.
#[tauri::command]
pub async fn acp_task_continue(webview: Webview, app: AppHandle, request: ContinueTaskRequest) -> Result<Value, String> {
    ensure_owner(&webview, "acp_task_continue")?;
    continue_task(&app, request.session_id.trim(), &request.text).await
}

#[tauri::command]
pub async fn acp_session_close(webview: Webview, app: AppHandle, request: SessionIdRequest) -> Result<Value, String> {
    ensure_owner(&webview, "acp_session_close")?;
    let (dir, _) = load_settings(&app)?;
    let state = app.state::<AcpState>();
    let meta = state.close_session(&dir, request.session_id.trim()).await?;
    serde_json::to_value(meta).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_folder_dialog_only_starts_in_a_folder_that_still_exists() {
        let dir = std::env::temp_dir();
        assert_eq!(dialog_start(Some(&format!(" {} ", dir.display()))), Some(dir.clone()));
        assert_eq!(dialog_start(Some(&dir.join("mika-pasta-apagada").to_string_lossy())), None);
        assert_eq!(dialog_start(Some("projetos/loja")), None);
        assert_eq!(dialog_start(Some("  ")), None);
        assert_eq!(dialog_start(None), None);
    }

    #[test]
    fn probe_request_parses_camel_case_payload() {
        let req: ProbeAgentRequest = serde_json::from_value(json!({
            "agentId": "claude", "cwd": "/tmp", "model": "opus", "timeoutSeconds": 45
        }))
        .unwrap();
        assert_eq!(req.agent_id.as_deref(), Some("claude"));
        assert_eq!(req.model.as_deref(), Some("opus"));
        assert_eq!(req.timeout_seconds, Some(45));
        let id_req: SessionIdRequest = serde_json::from_value(json!({"id": "s1"})).unwrap();
        assert_eq!(id_req.session_id, "s1");
    }
}
