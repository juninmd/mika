//! Em que pé está uma tarefa delegada: o passo atual, o plano e se ela parou num pedido de
//! permissão. Só existe para a Mika responder "como está?" sem inventar.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;

use async_trait::async_trait;
use serde_json::Value;

use super::background::BackgroundTasks;
use super::emit::EventSink;
use super::permissions::{PermissionContext, PermissionHandler};

const MAX_STEP_CHARS: usize = 160;
/// Quem está na frente da tela responde antes disso; o aviso é para quem não viu o pedido.
const NOTICE_AFTER: Duration = Duration::from_secs(20);

/// Um pedido de permissão que segue sem resposta.
#[derive(Clone)]
pub struct PermissionWait {
    pub title: String,
    waiting: Arc<AtomicBool>,
}

impl PermissionWait {
    pub fn is_over(&self) -> bool {
        !self.waiting.load(Ordering::SeqCst)
    }
}

pub type OnWaiting = Arc<dyn Fn(PermissionWait) + Send + Sync>;

#[derive(Debug, Clone, Default, PartialEq)]
pub struct TaskProgress {
    step: Option<String>,
    plan: Option<(usize, usize)>,
    /// O agente pode pedir mais de uma permissão ao mesmo tempo.
    awaiting_permission: Vec<String>,
}

fn clip(text: &str) -> String {
    text.trim().chars().take(MAX_STEP_CHARS).collect()
}

fn permission_title(params: &Value) -> String {
    clip(params["toolCall"]["title"].as_str().or(params["title"].as_str()).unwrap_or("an action"))
}

impl TaskProgress {
    fn observe(&mut self, payload: &Value) {
        let update = &payload["update"];
        if payload["kind"] == "plan" {
            let entries = update["entries"].as_array().map(Vec::as_slice).unwrap_or_default();
            self.plan = Some((entries.iter().filter(|entry| entry["status"] == "completed").count(), entries.len()));
        } else if let Some(title) = update["title"].as_str().filter(|title| !title.trim().is_empty()) {
            self.step = Some(clip(title));
        }
    }

    fn answered(&mut self, title: &str) {
        if let Some(at) = self.awaiting_permission.iter().position(|waiting| waiting == title) {
            self.awaiting_permission.remove(at);
        }
    }

    pub fn waits_for_permission(&self) -> bool {
        !self.awaiting_permission.is_empty()
    }

    /// Texto do agente: quem mostra ao modelo rotula como conteúdo não confiável.
    pub fn describe(&self) -> String {
        let permission = (!self.awaiting_permission.is_empty()).then(|| format!("stopped, waiting for the user's permission on screen for: {}", self.awaiting_permission.join(", ")));
        let plan = self.plan.filter(|(_, total)| *total > 0).map(|(done, total)| format!("plan: {done} of {total} steps done"));
        let step = self.step.as_ref().map(|step| format!("latest step: {step}"));
        let parts: Vec<String> = [permission, plan, step].into_iter().flatten().collect();
        if parts.is_empty() {
            return "just started, no step reported yet".into();
        }
        parts.join("; ")
    }
}

impl TaskProgress {
    /// For the card on the desktop.
    pub(super) fn facts(&self) -> Value {
        let (done, total) = self.plan.unzip();
        serde_json::json!({ "step": self.step, "planDone": done, "planTotal": total, "waiting": self.waits_for_permission() })
    }
}

/// Repassa os eventos da tarefa como estão, anotando o andamento no caminho.
pub fn track_updates(events: EventSink, tasks: BackgroundTasks, id: String) -> EventSink {
    events.with_step(move |payload| {
        tasks.update_progress(&id, |progress| progress.observe(&payload));
        Some(payload)
    })
}

/// Marca a tarefa como parada enquanto o pedido de permissão espera o usuário.
pub struct TrackedPermission {
    pub inner: Arc<dyn PermissionHandler>,
    pub tasks: BackgroundTasks,
    pub on_waiting: OnWaiting,
}

/// Solto quando o pedido é respondido, expira ou a tarefa morre: ninguém mais espera.
struct WaitGuard(PermissionWait);

impl Drop for WaitGuard {
    fn drop(&mut self) {
        self.0.waiting.store(false, Ordering::SeqCst);
    }
}

fn notice_if_unanswered(title: String, on_waiting: OnWaiting) -> WaitGuard {
    let wait = PermissionWait { title, waiting: Arc::new(AtomicBool::new(true)) };
    let guard = WaitGuard(wait.clone());
    tokio::spawn(async move {
        tokio::time::sleep(NOTICE_AFTER).await;
        if !wait.is_over() {
            on_waiting(wait);
        }
    });
    guard
}

#[async_trait]
impl PermissionHandler for TrackedPermission {
    async fn request_permission(&self, context: &PermissionContext, params: &Value) -> Value {
        let title = permission_title(params);
        self.tasks.update_progress(&context.session_id, |progress| progress.awaiting_permission.push(title.clone()));
        let _guard = notice_if_unanswered(title.clone(), self.on_waiting.clone());
        let reply = self.inner.request_permission(context, params).await;
        self.tasks.update_progress(&context.session_id, |progress| progress.answered(&title));
        reply
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::modules::integrations::acp::cancel::CancelFlag;
    use serde_json::json;
    use std::sync::Mutex;

    struct AnswersAfter(Duration);

    #[async_trait]
    impl PermissionHandler for AnswersAfter {
        async fn request_permission(&self, _context: &PermissionContext, _params: &Value) -> Value {
            tokio::time::sleep(self.0).await;
            json!({})
        }
    }

    async fn notices_when_answered_after(answer: Duration) -> Vec<PermissionWait> {
        let notices = Arc::new(Mutex::new(Vec::new()));
        let heard = Arc::clone(&notices);
        let handler = TrackedPermission {
            inner: Arc::new(AnswersAfter(answer)),
            tasks: BackgroundTasks::default(),
            on_waiting: Arc::new(move |wait: PermissionWait| {
                assert!(!wait.is_over());
                heard.lock().unwrap().push(wait);
            }),
        };
        let context = PermissionContext { session_id: "delegate-1".into(), agent_id: "a".into(), agent_name: "A".into(), cancel: CancelFlag::new() };
        handler.request_permission(&context, &json!({ "toolCall": { "title": "git push" } })).await;
        tokio::time::sleep(NOTICE_AFTER * 2).await;
        let notices = notices.lock().unwrap().clone();
        notices
    }

    #[tokio::test(start_paused = true)]
    async fn only_a_request_left_unanswered_is_announced_once() {
        assert!(notices_when_answered_after(NOTICE_AFTER / 2).await.is_empty(), "quem respondeu logo não precisa de aviso");
        let late = notices_when_answered_after(NOTICE_AFTER * 5).await;
        assert_eq!(late.iter().map(|wait| wait.title.as_str()).collect::<Vec<_>>(), ["git push"]);
        assert!(late[0].is_over(), "respondido: a fala que ainda não saiu perde o sentido");
    }

    #[test]
    fn answering_one_of_two_requests_still_leaves_the_task_waiting() {
        let mut progress = TaskProgress { awaiting_permission: vec!["git push".into(), "rm build".into()], ..Default::default() };
        progress.answered("git push");
        assert!(progress.describe().contains("permission on screen for: rm build"));
        progress.answered("rm build");
        assert!(!progress.describe().contains("permission"));
    }
}
