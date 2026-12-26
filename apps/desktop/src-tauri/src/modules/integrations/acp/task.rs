//! Execução avulsa de uma tarefa ACP (`delegate_code`): uma sessão nova ou retomada, streaming isolado no
//! barramento ACP, permissões interativas e relatório final. O texto do harness nunca vira fala da
//! Mika; o retorno da tool é rotulado como conteúdo externo por `delegate_tool`.

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde_json::Value;

use super::cancel::CancelFlag;
use super::emit::{session_update_payload, status_update_payload, EventSink};
use super::manager::keep_known_options;
use super::metadata::AcpSessionMetadata;
use super::negotiate::apply_selection;
use super::permissions::{PermissionContext, PermissionHandler};
use super::process::effective_timeout;
use super::protocol::{translate_session_update, InitializeInfo, SessionCapabilities};
use super::session::{open_resumed_session, open_session, AcpSession};
use crate::modules::integrations::settings::{AcpAgent, AcpPreset};

const MAX_REPORT_CHARS: usize = 6000;

/// Uma tarefa já resolvida contra as configurações (agente, preset, modelo, modo e prazo).
#[derive(Debug, Clone)]
pub struct TaskPlan {
    pub task: String,
    pub cwd: PathBuf,
    pub agent: AcpAgent,
    pub preset: Option<AcpPreset>,
    pub model: Option<String>,
    pub mode: Option<String>,
    pub timeout: Duration,
    /// Conversa já encerrada que esta tarefa continua, em vez de abrir uma nova.
    pub continues: Option<AcpSessionMetadata>,
}

/// O que a sessão aberta anunciou: o necessário para mostrá-la e retomá-la depois.
pub struct OpenedSession<'a> {
    pub acp_session_id: &'a str,
    /// O que o harness aplicou de fato, não o que foi pedido.
    pub model: Option<String>,
    pub mode: Option<String>,
    pub capabilities: &'a SessionCapabilities,
    pub initialize: &'a InitializeInfo,
}

#[derive(Debug, Clone)]
pub struct TaskOutcome {
    pub report: String,
    pub stop_reason: String,
}

struct TaskStream {
    events: EventSink,
    session_id: String,
    acp_session_id: Arc<Mutex<Option<String>>>,
    agent_id: String,
    agent_name: String,
    report: Arc<Mutex<String>>,
    /// O agente reenvia a conversa antiga ao retomar; ela já foi mostrada e não é relatório desta tarefa.
    replaying: AtomicBool,
}

impl TaskStream {
    fn on_update(&self, params: &Value) {
        if self.replaying.load(Ordering::SeqCst) {
            return;
        }
        let Some(mut translated) = translate_session_update(params) else { return };
        let kind = translated["kind"].as_str().unwrap_or("").to_string();
        if matches!(kind.as_str(), "agent_message_chunk") {
            if let Some(text) = translated["text"].as_str() {
                if let Ok(mut report) = self.report.lock() {
                    report.push_str(text);
                }
            }
        }
        let acp_id = params
            .get("sessionId")
            .and_then(Value::as_str)
            .map(str::to_string)
            .or_else(|| self.acp_session_id.lock().ok().and_then(|guard| guard.clone()))
            .unwrap_or_default();
        if let Ok(mut guard) = self.acp_session_id.lock() {
            if guard.is_none() && !acp_id.is_empty() {
                *guard = Some(acp_id.clone());
            }
        }
        if let Some(obj) = translated.as_object_mut() {
            obj.insert("sessionId".into(), Value::String(self.session_id.clone()));
        }
        translated = session_update_payload(&self.session_id, &acp_id, &self.agent_id, &self.agent_name, translated);
        self.events.session_update(translated);
    }

    fn status(&self, status: &str, extra: Value) {
        let acp_id = self.acp_session_id.lock().ok().and_then(|guard| guard.clone()).unwrap_or_default();
        let payload = status_update_payload(&self.session_id, &acp_id, &self.agent_id, &self.agent_name, status, extra);
        self.events.session_update(payload);
    }
}

fn remaining(started: Instant, timeout: Duration) -> Result<Duration, String> {
    let deadline = started + timeout;
    let now = Instant::now();
    if now >= deadline {
        return Err(format!("prazo de {}s da tarefa ACP esgotado", timeout.as_secs()));
    }
    Ok(deadline - now)
}

fn final_report(raw: &str, stop_reason: &str) -> String {
    // Fica o fim: o texto junta tudo o que o agente disse, e a conclusão (o link do PR) vem por último.
    let raw = raw.trim();
    let text: String = raw.chars().skip(raw.chars().count().saturating_sub(MAX_REPORT_CHARS)).collect();
    if stop_reason == "end_turn" {
        text
    } else {
        format!("{text}\n[o agente parou: {stop_reason}]")
    }
}

pub async fn run_task(
    plan: &TaskPlan,
    session_id: &str,
    cancel: &CancelFlag,
    events: EventSink,
    permission: Arc<dyn PermissionHandler>,
    on_open: &(dyn Fn(OpenedSession<'_>) + Send + Sync),
) -> Result<TaskOutcome, String> {
    let started = Instant::now();
    let TaskPlan { task, cwd, agent, timeout, .. } = plan;
    let (preset, timeout) = (plan.preset.as_ref(), *timeout);
    let stream = Arc::new(TaskStream {
        events,
        session_id: session_id.to_string(),
        acp_session_id: Arc::new(Mutex::new(None)),
        agent_id: agent.id.clone(),
        agent_name: agent.name.clone(),
        report: Arc::new(Mutex::new(String::new())),
        replaying: AtomicBool::new(plan.continues.is_some()),
    });
    let context = PermissionContext {
        session_id: session_id.to_string(),
        agent_id: agent.id.clone(),
        agent_name: agent.name.clone(),
        cancel: cancel.clone(),
    };
    let stream_for_update = Arc::clone(&stream);
    let on_update = Arc::new(move |params: &Value| stream_for_update.on_update(params));

    stream.status("starting", serde_json::json!({ "preset": preset.map(|p| p.id.clone()) }));
    let deadline = remaining(started, timeout)?;
    let opened = match &plan.continues {
        Some(previous) => open_resumed_session(agent, preset, cwd, &previous.acp_session_id, permission, context, on_update, deadline).await,
        None => open_session(agent, preset, cwd, permission, context, on_update, deadline).await,
    };
    stream.replaying.store(false, Ordering::SeqCst);
    let session: AcpSession = match opened {
        Ok(session) => session,
        Err(error) => {
            stream.status("error", serde_json::json!({ "error": error }));
            return Err(error);
        }
    };
    if let Ok(mut guard) = stream.acp_session_id.lock() {
        *guard = Some(session.acp_session_id.clone());
    }

    let mut caps = session.capabilities.clone();
    if let Some(previous) = &plan.continues {
        keep_known_options(&mut caps, previous);
    }
    let applied = match apply_selection(
        &session.client,
        &session.acp_session_id,
        &mut caps,
        plan.model.as_deref(),
        plan.mode.as_deref(),
        preset,
        remaining(started, timeout)?.min(effective_timeout(agent)),
    )
    .await
    {
        Ok(applied) => applied,
        Err(error) => {
            stream.status("error", serde_json::json!({ "error": error }));
            session.kill().await;
            return Err(error);
        }
    };
    let (model, mode) = (caps.current_model().or(applied.model), caps.current_mode().or(applied.mode));
    on_open(OpenedSession {
        acp_session_id: &session.acp_session_id,
        model: model.clone(),
        mode: mode.clone(),
        capabilities: &caps,
        initialize: &session.initialize,
    });
    stream.status(
        "running",
        serde_json::json!({ "model": model, "mode": mode, "preset": preset.map(|p| p.id.clone()) }),
    );

    // Parada durante a abertura: nem manda a tarefa, para o agente não começar a mexer nos arquivos.
    if cancel.is_cancelled() {
        stream.status("cancelled", serde_json::json!({}));
        session.kill().await;
        return Err("sessão ACP cancelada antes de começar".into());
    }
    let prompt = match session.prompt(task, cancel, remaining(started, timeout)?).await {
        Ok(outcome) => outcome,
        Err(error) => {
            let status = if cancel.is_cancelled() { "cancelled" } else { "error" };
            stream.status(status, serde_json::json!({ "error": error }));
            session.kill().await;
            return Err(error);
        }
    };
    let report_raw = stream.report.lock().map(|guard| guard.clone()).unwrap_or_default();
    let report = final_report(&report_raw, &prompt.stop_reason);
    let status = if prompt.stop_reason == "cancelled" { "cancelled" } else { "completed" };
    stream.status(status, serde_json::json!({ "stopReason": prompt.stop_reason, "model": model, "mode": mode }));
    session.kill().await;
    Ok(TaskOutcome {
        report,
        stop_reason: prompt.stop_reason,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn final_report_keeps_the_conclusion_and_marks_non_end_turn_stop_reasons() {
        let long = format!("{}PR aberto: pull/390", "á".repeat(MAX_REPORT_CHARS));
        let report = final_report(&long, "end_turn");
        assert_eq!(report.chars().count(), MAX_REPORT_CHARS);
        assert!(report.ends_with("pull/390"), "o link vem no fim do que o agente escreveu");
        assert!(final_report("parcial", "max_tokens").ends_with("[o agente parou: max_tokens]"));
    }
}
