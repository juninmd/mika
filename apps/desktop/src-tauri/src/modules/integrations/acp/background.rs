//! Tarefas do `delegate_code` em segundo plano: a tool responde na hora e o agente segue numa task
//! própria, porque segurar o turno até ele terminar (até 30 min) deixava a Mika muda. O registro
//! guarda o que está rodando e os últimos resultados, para listar, parar e não pôr dois agentes na
//! mesma pasta.

use std::collections::VecDeque;
use std::future::Future;
use std::sync::{Arc, Mutex, MutexGuard};

use serde_json::json;

use super::cancel::CancelFlag;
use super::emit::now_ms;
use super::manager::{apply_caps_to_metadata, AcpState, OPEN_ELSEWHERE};
use super::metadata::AcpSessionMetadata;
use super::progress::{track_updates, OnWaiting, TaskProgress, TrackedPermission};
use super::task::{run_task, OpenedSession, TaskOutcome, TaskPlan};
use crate::events::{bus, EventKey};

const MAX_FINISHED: usize = 3;
const RUNNING: &str = "running";

#[derive(Debug, Clone)]
pub struct BackgroundTask {
    pub meta: AcpSessionMetadata,
    pub task: String,
    pub progress: TaskProgress,
    /// Relatório do agente ou, se falhou, o erro.
    pub result: Option<Result<String, String>>,
    /// Terminou e a Mika não conseguiu contar: a próxima conversa precisa saber.
    pub untold: bool,
    /// Início desta rodada: uma tarefa continuada mantém o `created_at` da conversa.
    started_at: u64,
    cancel: CancelFlag,
}

impl BackgroundTask {
    pub fn is_running(&self) -> bool {
        self.result.is_none()
    }

    /// Quanto esta rodada durou; rodando, até agora.
    pub fn elapsed_seconds(&self) -> u64 {
        let end = if self.is_running() { now_ms() } else { self.meta.updated_at };
        end.saturating_sub(self.started_at) / 1000
    }

    /// For the card on the desktop (`live_cards`): a click there stops the task.
    fn announce(&self) {
        let mut change = self.progress.facts();
        let folder = std::path::Path::new(&self.meta.cwd).file_name().map(|name| name.to_string_lossy());
        change["id"] = json!(self.meta.id);
        change["agent"] = json!(self.meta.agent_name);
        change["folder"] = json!(folder);
        change["status"] = json!(self.meta.status);
        change["startedAt"] = json!(self.started_at);
        change["elapsedSeconds"] = json!(self.elapsed_seconds());
        bus().publish(EventKey::CodeTaskChanged, change);
    }
}

#[derive(Clone, Default)]
pub struct BackgroundTasks {
    inner: Arc<Mutex<VecDeque<BackgroundTask>>>,
}

/// Uma tarefa em voo. Solta sem `finish` (panic, runtime encerrando), vira erro: "rodando" para
/// sempre travaria a pasta.
struct Ticket {
    tasks: BackgroundTasks,
    id: String,
    cancel: CancelFlag,
}

impl Ticket {
    /// A sessão como ficou, para quem vai guardá-la e contar o resultado.
    fn finish(&self, outcome: &Result<TaskOutcome, String>) -> Option<AcpSessionMetadata> {
        let status = match outcome {
            _ if self.cancel.is_cancelled() => "cancelled",
            Ok(outcome) if outcome.stop_reason == "cancelled" => "cancelled",
            Ok(_) => "completed",
            Err(_) => "error",
        };
        let result = outcome.as_ref().map(|outcome| outcome.report.clone()).map_err(Clone::clone);
        self.tasks.settle(&self.id, status, result)
    }
}

impl Drop for Ticket {
    fn drop(&mut self) {
        self.tasks.settle(&self.id, "error", Err("a tarefa foi interrompida".into()));
    }
}

impl BackgroundTasks {
    fn lock(&self) -> MutexGuard<'_, VecDeque<BackgroundTask>> {
        self.inner.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn start(&self, plan: &TaskPlan) -> Result<Ticket, String> {
        let cwd = plan.cwd.to_string_lossy().to_string();
        let mut tasks = self.lock();
        if let Some(busy) = tasks.iter().find(|task| task.is_running() && task.meta.cwd == cwd) {
            return Err(format!("{} is already working in this folder; wait for it to finish", busy.meta.agent_name));
        }
        let previous = plan.continues.clone().unwrap_or_else(|| AcpSessionMetadata {
            id: format!("delegate-{}", uuid::Uuid::new_v4()),
            created_at: now_ms(),
            ..Default::default()
        });
        let id = previous.id.clone();
        tasks.retain(|task| task.meta.id != id);
        let cancel = CancelFlag::new();
        let meta = AcpSessionMetadata {
            id: id.clone(),
            agent_id: plan.agent.id.clone(),
            agent_name: plan.agent.name.clone(),
            cwd,
            model: plan.model.clone(),
            mode: plan.mode.clone(),
            preset: plan.preset.as_ref().map(|preset| preset.id.clone()),
            status: RUNNING.into(),
            background: true,
            updated_at: now_ms(),
            ..previous
        };
        let task = BackgroundTask { meta, task: plan.task.clone(), progress: TaskProgress::default(), result: None, untold: false, started_at: now_ms(), cancel: cancel.clone() };
        tasks.push_back(task);
        Ok(Ticket { tasks: self.clone(), id, cancel })
    }

    pub(super) fn update_progress(&self, id: &str, change: impl FnOnce(&mut TaskProgress)) {
        if let Some(task) = self.lock().iter_mut().find(|task| task.meta.id == id) {
            let before = task.progress.clone();
            change(&mut task.progress);
            // An agent sends dozens of updates a second, most of them pieces of text.
            if task.progress != before {
                task.announce();
            }
        }
    }

    fn record_opened(&self, id: &str, opened: &OpenedSession<'_>) {
        if let Some(task) = self.lock().iter_mut().find(|task| task.meta.id == id) {
            let resumable = opened.initialize.load_session || opened.initialize.resume_session;
            task.meta.acp_session_id = opened.acp_session_id.to_string();
            task.meta.model = opened.model.clone();
            task.meta.mode = opened.mode.clone();
            apply_caps_to_metadata(&mut task.meta, opened.capabilities, opened.initialize.agent_capabilities.clone(), resumable);
        }
    }

    pub fn mark_untold(&self, id: &str) {
        if let Some(task) = self.lock().iter_mut().find(|task| task.meta.id == id) {
            task.untold = true;
        }
    }

    pub fn mark_all_told(&self) {
        self.lock().iter_mut().for_each(|task| task.untold = false);
    }

    fn announce(&self, id: &str) {
        self.lock().iter().filter(|task| task.meta.id == id).for_each(BackgroundTask::announce);
    }

    fn forget(&self, id: &str) {
        self.lock().retain(|task| task.meta.id != id);
    }

    fn meta(&self, id: &str) -> Option<AcpSessionMetadata> {
        self.lock().iter().find(|task| task.meta.id == id).map(|task| task.meta.clone())
    }

    fn settle(&self, id: &str, status: &str, result: Result<String, String>) -> Option<AcpSessionMetadata> {
        let mut tasks = self.lock();
        let at = tasks.iter().position(|task| task.meta.id == id && task.is_running())?;
        // O registro fica em ordem de término: quem sai é o que acabou há mais tempo.
        let mut task = tasks.remove(at)?;
        task.meta.status = status.into();
        task.meta.updated_at = now_ms();
        task.result = Some(result);
        task.announce();
        let meta = task.meta.clone();
        tasks.push_back(task);
        while tasks.iter().filter(|task| !task.is_running()).count() > MAX_FINISHED {
            let oldest = tasks.iter().position(|task| !task.is_running())?;
            tasks.remove(oldest);
        }
        Some(meta)
    }

    pub fn list(&self) -> Vec<BackgroundTask> {
        self.lock().iter().cloned().collect()
    }

    pub fn running(&self) -> Vec<AcpSessionMetadata> {
        self.lock().iter().filter(|task| task.is_running()).map(|task| task.meta.clone()).collect()
    }

    /// A tarefa que o usuário quis dizer: a do id ou, sem id, a única em voo.
    pub fn pick_running(&self, id: Option<&str>) -> Result<AcpSessionMetadata, String> {
        let mut running = self.running();
        if let Some(id) = id {
            running.retain(|meta| meta.id == id);
        }
        match running.len() {
            0 => Err("no delegated task is running".into()),
            1 => Ok(running.remove(0)),
            _ => {
                let options: Vec<String> = running.iter().map(|meta| format!("{} ({} in {})", meta.id, meta.agent_name, meta.cwd)).collect();
                Err(format!("more than one task is running, send taskId: {}", options.join("; ")))
            }
        }
    }

    /// Pede para uma tarefa em voo parar; `None` quando o id não é de uma delas.
    pub fn cancel(&self, id: &str) -> Option<AcpSessionMetadata> {
        let tasks = self.lock();
        let task = tasks.iter().find(|task| task.meta.id == id && task.is_running())?;
        task.cancel.cancel();
        Some(task.meta.clone())
    }

    pub fn cancel_all(&self) {
        self.lock().iter().filter(|task| task.is_running()).for_each(|task| task.cancel.cancel());
    }
}

/// Solta a tarefa e devolve o id dela na hora. `on_done` recebe o desfecho e a sessão como ficou;
/// `status` "cancelled" é o usuário que parou. `on_waiting` é chamado quando um pedido de permissão
/// fica sem resposta.
pub fn spawn_task<F, Fut>(state: &AcpState, plan: TaskPlan, on_waiting: OnWaiting, on_done: F) -> Result<String, String>
where
    F: FnOnce(TaskPlan, Result<TaskOutcome, String>, AcpSessionMetadata) -> Fut + Send + 'static,
    Fut: Future<Output = ()> + Send,
{
    let ticket = state.background().start(&plan)?;
    // Depois de registrar: quem retoma pela tela reserva antes de olhar aqui, então um dos dois sempre vê o outro.
    if plan.continues.is_some() && state.is_open(&ticket.id) {
        state.background().forget(&ticket.id);
        return Err(OPEN_ELSEWHERE.into());
    }
    let id = ticket.id.clone();
    state.background().announce(&id);
    let tasks = state.background().clone();
    let events = track_updates(state.events(), tasks.clone(), id.clone());
    let permission = Arc::new(TrackedPermission { inner: state.permission_handler(), tasks, on_waiting });
    if let Some(meta) = state.background().meta(&id) {
        state.record_prompt(&meta, &plan.task);
    }
    tokio::spawn(async move {
        let on_open = |opened: OpenedSession<'_>| ticket.tasks.record_opened(&ticket.id, &opened);
        let outcome = run_task(&plan, &ticket.id, &ticket.cancel, events, permission, &on_open).await;
        if let Some(meta) = ticket.finish(&outcome) {
            on_done(plan, outcome, meta).await;
        }
    });
    Ok(id)
}
