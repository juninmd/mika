//! Camada de sessão ACP: abre processo/cliente, faz `initialize` + `session/new` (ou
//! `session/load`/`session/resume`), e expõe `session/prompt` com cancelamento real e fallback de
//! kill após prazo de graça. Usada pela tool `delegate_code`, pelo probe e pelo gerente de sessões.

use std::path::Path;
use std::sync::Arc;
use std::time::Duration;

use serde_json::{json, Value};

use super::images::prompt_blocks;
use super::cancel::CancelFlag;
use super::client::{AcpClient, NotificationHandler};
use super::permissions::{PermissionContext, PermissionHandler};
use super::process::{start_limit, validate_cwd_path};
use super::protocol::{
    parse_initialize_result, parse_session_capabilities, InitializeInfo, SessionCapabilities,
};
use crate::modules::integrations::settings::{AcpAgent, AcpPreset};

pub const PROTOCOL_VERSION: u64 = 1;
fn client_capabilities() -> Value {
    json!({
        "fs": { "readTextFile": false, "writeTextFile": false },
        "terminal": false
    })
}
const HANDSHAKE_MAX: Duration = Duration::from_secs(30);
/// Tempo de graça depois de mandar `session/cancel` antes de matar o processo.
pub const CANCEL_GRACE: Duration = Duration::from_secs(2);

pub struct AcpSession {
    pub client: AcpClient,
    pub acp_session_id: String,
    pub initialize: InitializeInfo,
    pub capabilities: SessionCapabilities,
    pub cwd: String,
}

fn wrap_update_handler(on_update: Arc<dyn Fn(&Value) + Send + Sync>) -> NotificationHandler {
    Arc::new(move |method, params| {
        if method == "session/update" {
            on_update(params);
        } else {
            log::debug!("ACP: notificação ignorada: {method}");
        }
    })
}

pub(crate) async fn handshake(
    client: &AcpClient,
    agent: &AcpAgent,
    timeout: Duration,
) -> Result<InitializeInfo, String> {
    let result = client
        .request(
            "initialize",
            json!({
                "protocolVersion": PROTOCOL_VERSION,
                "clientCapabilities": client_capabilities(),
                "clientInfo": { "name": "Mika", "version": env!("CARGO_PKG_VERSION") }
            }),
            timeout.min(start_limit(agent, HANDSHAKE_MAX)),
        )
        .await;
    match result {
        Ok(result) => Ok(parse_initialize_result(&result)),
        Err(error) => Err(format!("initialize falhou: {error}{}", client.exit_reason().await)),
    }
}

#[allow(clippy::too_many_arguments)]
pub async fn open_session(
    agent: &AcpAgent,
    preset: Option<&AcpPreset>,
    cwd: &Path,
    permission: Arc<dyn PermissionHandler>,
    permission_context: PermissionContext,
    on_update: Arc<dyn Fn(&Value) + Send + Sync>,
    timeout: Duration,
) -> Result<AcpSession, String> {
    let cwd = validate_cwd_path(cwd)?;
    let client = AcpClient::spawn(agent, preset, &cwd, wrap_update_handler(on_update), permission, permission_context).await?;
    let initialize = match handshake(&client, agent, timeout).await {
        Ok(info) => info,
        Err(error) => {
            client.kill().await;
            return Err(error);
        }
    };
    let cwd_string = cwd.to_string_lossy().to_string();
    let created = match client
        .request("session/new", json!({ "cwd": cwd_string, "mcpServers": [] }), timeout.min(HANDSHAKE_MAX))
        .await
    {
        Ok(result) => result,
        Err(error) => {
            client.kill().await;
            return Err(format!("session/new falhou: {error}"));
        }
    };
    let Some(acp_session_id) = created.get("sessionId").and_then(Value::as_str).map(str::to_string) else {
        client.kill().await;
        return Err("o agente não retornou sessionId em session/new".into());
    };
    let capabilities = parse_session_capabilities(&created);
    Ok(AcpSession { client, acp_session_id, initialize, capabilities, cwd: cwd_string })
}

/// Retoma uma sessão existente via `session/load` (ou o alias `session/resume`). Devolve erro
/// nomeado quando o harness não anuncia suporte ou recusa ambos os métodos.
#[allow(clippy::too_many_arguments)]
pub async fn open_resumed_session(
    agent: &AcpAgent,
    preset: Option<&AcpPreset>,
    cwd: &Path,
    acp_session_id: &str,
    permission: Arc<dyn PermissionHandler>,
    permission_context: PermissionContext,
    on_update: Arc<dyn Fn(&Value) + Send + Sync>,
    timeout: Duration,
) -> Result<AcpSession, String> {
    let cwd = validate_cwd_path(cwd)?;
    let client = AcpClient::spawn(agent, preset, &cwd, wrap_update_handler(on_update), permission, permission_context).await?;
    let initialize = match handshake(&client, agent, timeout).await {
        Ok(info) => info,
        Err(error) => {
            client.kill().await;
            return Err(error);
        }
    };
    if !initialize.load_session && !initialize.resume_session {
        client.kill().await;
        return Err(format!("o agente '{}' não suporta retomar sessões (loadSession/resumeSession)", agent.name));
    }
    let cwd_string = cwd.to_string_lossy().to_string();
    let params = json!({ "sessionId": acp_session_id, "cwd": cwd_string, "mcpServers": [] });
    let (result, _method) = match client.request("session/load", params.clone(), timeout.min(HANDSHAKE_MAX)).await {
        Ok(result) => (result, "session/load"),
        Err(load_error) => match client.request("session/resume", params, timeout.min(HANDSHAKE_MAX)).await {
            Ok(result) => (result, "session/resume"),
            Err(resume_error) => {
                client.kill().await;
                return Err(format!(
                    "não foi possível retomar a sessão '{acp_session_id}': session/load={load_error}; session/resume={resume_error}"
                ));
            }
        },
    };
    let resolved_id = result.get("sessionId").and_then(Value::as_str).unwrap_or(acp_session_id).to_string();
    let mut capabilities = parse_session_capabilities(&result);
    if result.get("models").is_none() && result.get("modes").is_none() && result.get("configOptions").is_none() {
        capabilities = SessionCapabilities::default();
    }
    Ok(AcpSession { client, acp_session_id: resolved_id, initialize, capabilities, cwd: cwd_string })
}

#[derive(Debug, Clone)]
pub struct PromptOutcome {
    pub stop_reason: String,
}

pub async fn send_cancel(client: &AcpClient, acp_session_id: &str) {
    if let Err(error) = client.notify("session/cancel", json!({ "sessionId": acp_session_id })).await {
        log::debug!("ACP: falha enviando session/cancel (sessão {acp_session_id}): {error}");
    }
}

impl AcpSession {
    /// Manda um prompt e espera a resposta com cancelamento real:
    /// - `cancel` cancela o pedido de permissão pendente e dispara `session/cancel`;
    /// - depois de [`CANCEL_GRACE`] sem resposta do harness, o processo é morto;
    /// - `timeout` tem o mesmo caminho de cancelamento + kill (sem processo órfão).
    pub async fn prompt(&self, text: &str, cancel: &CancelFlag, timeout: Duration) -> Result<PromptOutcome, String> {
        send_prompt(&self.client, &self.acp_session_id, prompt_blocks(text, &[]), cancel, timeout).await
    }

    pub async fn kill(&self) {
        self.client.kill().await;
    }
}

/// Mesma máquina de `AcpSession::prompt`, mas sobre um cliente/sessão já vivos — usada pelo
/// gerenciador de sessões persistentes sem reconstruir um `AcpSession`.
pub async fn send_prompt(
    client: &AcpClient,
    acp_session_id: &str,
    prompt: Vec<Value>,
    cancel: &CancelFlag,
    timeout: Duration,
) -> Result<PromptOutcome, String> {
    let params = json!({ "sessionId": acp_session_id, "prompt": prompt });
    // Prazo interno maior: quem manda no deadline é o select abaixo, para dar tempo do
    // `session/cancel` + prazo de graça antes de matar.
    let request = client.request("session/prompt", params, timeout + CANCEL_GRACE + Duration::from_secs(2));
    tokio::pin!(request);
    let result = tokio::select! {
        response = &mut request => response,
        _ = cancel.cancelled() => {
            send_cancel(client, acp_session_id).await;
            match tokio::time::timeout(CANCEL_GRACE, &mut request).await {
                Ok(response) => response,
                Err(_) => {
                    client.kill().await;
                    return Err("sessão ACP cancelada; processo encerrado".into());
                }
            }
        }
        _ = tokio::time::sleep(timeout) => {
            send_cancel(client, acp_session_id).await;
            if tokio::time::timeout(CANCEL_GRACE, &mut request).await.is_err() {
                client.kill().await;
            }
            // Há agente que responde `end_turn` ao cancelamento: cortado pelo prazo nunca é concluído.
            return Err(format!("sessão ACP passou do prazo de {}s", timeout.as_secs()));
        }
    };
    let result = result?;
    let stop_reason = result
        .get("stopReason")
        .and_then(Value::as_str)
        .unwrap_or("end_turn")
        .to_string();
    Ok(PromptOutcome { stop_reason })
}
