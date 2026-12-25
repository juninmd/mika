//! Em que pé está uma tarefa delegada: o passo atual, o plano e se ela parou num pedido de
//! permissão. Só existe para a Mika responder "como está?" sem inventar.

use std::sync::Arc;

use async_trait::async_trait;
use serde_json::Value;

use super::background::BackgroundTasks;
use super::emit::EventSink;
use super::permissions::{PermissionContext, PermissionHandler};

const MAX_STEP_CHARS: usize = 160;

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
}

#[async_trait]
impl PermissionHandler for TrackedPermission {
    async fn request_permission(&self, context: &PermissionContext, params: &Value) -> Value {
        let title = permission_title(params);
        self.tasks.update_progress(&context.session_id, |progress| progress.awaiting_permission.push(title.clone()));
        let reply = self.inner.request_permission(context, params).await;
        self.tasks.update_progress(&context.session_id, |progress| progress.answered(&title));
        reply
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn answering_one_of_two_requests_still_leaves_the_task_waiting() {
        let mut progress = TaskProgress { awaiting_permission: vec!["git push".into(), "rm build".into()], ..Default::default() };
        progress.answered("git push");
        assert!(progress.describe().contains("permission on screen for: rm build"));
        progress.answered("rm build");
        assert!(!progress.describe().contains("permission"));
    }
}
