//! Probe/"Testar" de um agente ACP: sobe o processo, faz `initialize` + `session/new` (e aplica
//! modelo/modo pedidos, se houver), devolve capabilities/modelos/modos/configOptions/latência e
//! encerra o processo com `kill`. É a base do botão "Testar" da aba Integrações.

use std::path::Path;
use std::sync::Arc;
use std::time::{Duration, Instant};

use serde_json::{json, Value};

use super::cancel::CancelFlag;
use super::negotiate::apply_selection;
use super::permissions::{DenyPermissionHandler, PermissionContext, PermissionHandler};
use super::session::open_session;
use crate::modules::integrations::settings::{AcpAgent, AcpPreset};

pub async fn probe_agent(
    agent: &AcpAgent,
    preset: Option<&AcpPreset>,
    cwd: &Path,
    model: Option<&str>,
    mode: Option<&str>,
    timeout: Duration,
    permission: Arc<dyn PermissionHandler>,
) -> Value {
    let started = Instant::now();
    let context = PermissionContext {
        session_id: format!("probe-{}", uuid::Uuid::new_v4()),
        agent_id: agent.id.clone(),
        agent_name: agent.name.clone(),
        cancel: CancelFlag::new(),
    };
    let outcome = open_session(
        agent,
        preset,
        cwd,
        permission,
        context,
        Arc::new(|_| {}),
        timeout,
    )
    .await;
    let mut session = match outcome {
        Ok(session) => session,
        Err(error) => {
            return json!({
                "ok": false,
                "agentId": agent.id,
                "agentName": agent.name,
                "error": error,
                "latencyMs": started.elapsed().as_millis() as u64,
            });
        }
    };
    let applied = apply_selection(&session.client, &session.acp_session_id, &mut session.capabilities, model, mode, preset, timeout).await;
    let latency_ms = started.elapsed().as_millis() as u64;
    let init = session.initialize.clone();
    let caps = session.capabilities.clone();
    let session_id = session.acp_session_id.clone();
    let applied = match applied {
        Ok(applied) => applied,
        Err(error) => {
            session.client.kill().await;
            return json!({
                "ok": false,
                "agentId": agent.id,
                "agentName": agent.name,
                "name": init.name,
                "version": init.version,
                "protocolVersion": init.protocol_version,
                "capabilities": init.agent_capabilities,
                "error": error,
                "latencyMs": latency_ms,
            });
        }
    };
    session.client.kill().await;
    json!({
        "ok": true,
        "agentId": agent.id,
        "agentName": agent.name,
        "name": init.name,
        "version": init.version,
        "title": init.title,
        "protocolVersion": init.protocol_version,
        "capabilities": init.agent_capabilities,
        "loadSession": init.load_session,
        "resumeSession": init.resume_session,
        "promptCapabilities": init.prompt_capabilities,
        "models": caps.models,
        "modes": caps.modes,
        "configOptions": caps.config_options,
        "availableModels": caps.models.available_models,
        "availableModes": caps.modes.available_modes,
        "currentModelId": caps.current_model(),
        "currentModeId": caps.current_mode(),
        "sessionId": session_id,
        "appliedModel": applied.model,
        "appliedMode": applied.mode,
        "latencyMs": latency_ms,
    })
}

/// Wrapper público para o comando Tauri: usa handler que recusa permissões (o probe nunca manda
/// prompt, então um pedido de permissão no handshake é sinal de harness fora do esperado).
pub async fn probe_denied(
    agent: &AcpAgent,
    preset: Option<&AcpPreset>,
    cwd: &Path,
    model: Option<&str>,
    mode: Option<&str>,
    timeout: Duration,
) -> Value {
    probe_agent(agent, preset, cwd, model, mode, timeout, Arc::new(DenyPermissionHandler)).await
}
