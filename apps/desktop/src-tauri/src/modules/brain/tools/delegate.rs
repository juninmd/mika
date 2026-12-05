//! `delegate` — a Mika (modelo coordenador) entrega de 1 a 3 tarefas fechadas a subagentes, que
//! rodam em paralelo no modelo do papel `Subagent` (`brain::model_route`) e devolvem só o achado.
//!
//! O subagente não vê a conversa, não fala com o usuário e só enxerga as tools de [`SUBAGENT_TOOLS`]
//! (leitura): nunca `delegate` (sem recursão) nem tool de efeito. Cada chamada de tool dele passa
//! pelo MESMO gate de permissão do chat (`ToolOrigin::Llm`).
//!
//! `background=true` devolve na hora e a Mika avisa por voz quando termina
//! (`chat::proactive::send_reminder`, a mesma fala gerada por LLM dos lembretes).

use std::sync::{Arc, OnceLock};
use std::time::Duration;

use async_trait::async_trait;
use serde_json::{json, Value};
use tauri::AppHandle;

use crate::config::store::ConfigStore;
use crate::modules::brain::turn::{self, TurnAbortHandle};
use crate::modules::tools::ToolHandler;

use super::prompts;

pub(super) const DESCRIPTION: &str = "Hand 1-3 self-contained tasks to helper agents that work in parallel (they can search and read the web) and return their findings. Helpers do not see this conversation: each task must carry every detail it needs. Use for multi-part research or comparisons. background=true returns at once and you tell the user when the result is ready: use it for long work.";

/// Tudo que um subagente pode chamar. Só leitura: um efeito disparado por um modelo que o usuário
/// não está ouvindo seria invisível.
pub(crate) const SUBAGENT_TOOLS: &[&str] = &["web"];
const MAX_TASKS: usize = 3;
const MAX_TASK_CHARS: usize = 2_000;
const MAX_RESULT_CHARS: usize = 4_000;
/// Teto de UM subagente: sem ele, um provedor travado segura a resposta da Mika para sempre.
const SUBAGENT_TIMEOUT: Duration = Duration::from_secs(120);
/// Em segundo plano o subagente cede a vez a cada turno de conversa e recomeça: o teto é maior.
const BACKGROUND_TIMEOUT: Duration = Duration::from_secs(600);
/// O aviso de "terminei" é descartado se o usuário estiver falando; tenta de novo depois.
const ANNOUNCE_ATTEMPTS: u32 = 4;
const ANNOUNCE_RETRY: Duration = Duration::from_secs(20);

static APP: OnceLock<AppHandle> = OnceLock::new();

/// Para o aviso de "terminei" do modo em segundo plano, que fala pela janela do app.
pub(crate) fn arm(app: &AppHandle) {
    let _ = APP.set(app.clone());
}

fn fail(message: impl Into<String>) -> Value {
    json!({ "success": false, "error": message.into(), "errorCode": "invalid_args" })
}

/// Uma tarefa limpa. Item que não é string não-vazia é recusado, nunca descartado em silêncio.
fn task_text(index: usize, item: &Value) -> Result<String, String> {
    match item.as_str().map(str::trim) {
        Some(text) if !text.is_empty() => Ok(text.to_string()),
        _ => Err(format!("delegate: task {} must be a non-empty string, got {item}.", index + 1)),
    }
}

/// As tarefas pedidas, limpas. `Err` é a mensagem que volta ao modelo.
fn parse_tasks(args: &Value) -> Result<Vec<String>, String> {
    let Some(items) = args["tasks"].as_array() else {
        return Err(format!("delegate: send 1 to {MAX_TASKS} non-empty tasks."));
    };
    if items.is_empty() || items.len() > MAX_TASKS {
        return Err(format!("delegate: send 1 to {MAX_TASKS} non-empty tasks."));
    }
    let tasks = items.iter().enumerate().map(|(index, item)| task_text(index, item)).collect::<Result<Vec<_>, _>>()?;
    if tasks.iter().any(|task| task.chars().count() > MAX_TASK_CHARS) {
        return Err(format!("delegate: each task must be at most {MAX_TASK_CHARS} characters."));
    }
    Ok(tasks)
}

fn clip(text: &str) -> String {
    text.chars().take(MAX_RESULT_CHARS).collect()
}

async fn run_one(store: &ConfigStore, task: &str, limit: Duration) -> Value {
    let (handle, signal) = TurnAbortHandle::new();
    let work = turn::run_subagent(store, prompts::SUBAGENT, task, SUBAGENT_TOOLS, signal);
    match tokio::time::timeout(limit, work).await {
        Ok(Ok(result)) => json!({ "task": task, "result": clip(&result.text) }),
        Ok(Err(error)) => json!({ "task": task, "error": error.to_string() }),
        Err(_) => {
            handle.abort();
            json!({ "task": task, "error": "timeout" })
        }
    }
}

/// No MESMO task do chamador: `tokio::spawn` perderia a marca de "dentro do turno de chat" e os
/// subagentes esperariam na fila de fundo o turno que os chamou.
async fn run_all(store: &ConfigStore, tasks: &[String], limit: Duration) -> Vec<Value> {
    futures::future::join_all(tasks.iter().map(|task| run_one(store, task, limit))).await
}

async fn announce(store: Arc<ConfigStore>, results: Vec<Value>) {
    let Some(app) = APP.get() else {
        log::warn!("delegate: background result ready but no app window to announce it");
        return;
    };
    let locale = crate::config::locale::app_locale(&store);
    let listed = serde_json::to_string_pretty(&results).unwrap_or_default();
    let prompt = prompts::render(prompts::DELEGATE_DONE, &[("results", &listed), ("locale", &locale)]);
    // `send_reminder` devolve vazio quando a fala foi descartada (o usuário falou no meio): o
    // resultado de um trabalho longo não pode sumir por isso.
    for attempt in 1..=ANNOUNCE_ATTEMPTS {
        if !crate::modules::chat::proactive::send_reminder(app, &store, &prompt).await.is_empty() {
            return;
        }
        if attempt < ANNOUNCE_ATTEMPTS {
            tokio::time::sleep(ANNOUNCE_RETRY).await;
        }
    }
    log::warn!("delegate: background result was ready but could not be announced after {ANNOUNCE_ATTEMPTS} attempts");
}

pub(super) struct DelegateHandler {
    store: Arc<ConfigStore>,
}

impl DelegateHandler {
    pub(super) fn new(store: Arc<ConfigStore>) -> Self {
        Self { store }
    }
}

#[async_trait]
impl ToolHandler for DelegateHandler {
    async fn call(&self, args: Value) -> Result<Value, String> {
        let tasks = match parse_tasks(&args) {
            Ok(tasks) => tasks,
            Err(message) => return Ok(fail(message)),
        };
        if args["background"].as_bool().unwrap_or(false) {
            let store = Arc::clone(&self.store);
            let count = tasks.len();
            tokio::spawn(async move {
                let results = run_all(&store, &tasks, BACKGROUND_TIMEOUT).await;
                announce(store, results).await;
            });
            return Ok(json!({ "success": true, "data": { "started": count, "message": "Working in the background. The user will be told when it is ready." } }));
        }
        Ok(json!({ "success": true, "data": { "results": run_all(&self.store, &tasks, SUBAGENT_TIMEOUT).await } }))
    }
}

pub(super) fn schema() -> Value {
    json!({
        "type": "object",
        "properties": {
            "tasks": { "type": "array", "items": { "type": "string" }, "minItems": 1, "maxItems": MAX_TASKS, "description": "One self-contained task per helper." },
            "background": { "type": "boolean", "description": "true: return now, announce the result later." },
        },
        "required": ["tasks"],
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// O modelo erra a forma do pedido (vazio, demais, gigante): volta `invalid_args`, nunca um
    /// subagente rodando uma tarefa vazia ou quatro chamadas pagas.
    #[test]
    fn tasks_outside_the_bounds_are_refused_before_any_model_runs() {
        assert!(parse_tasks(&json!({})).is_err());
        assert!(parse_tasks(&json!({ "tasks": ["  ", ""] })).is_err());
        assert!(parse_tasks(&json!({ "tasks": ["a", "b", "c", "d"] })).is_err());
        assert!(parse_tasks(&json!({ "tasks": ["x".repeat(MAX_TASK_CHARS + 1)] })).is_err());
        assert_eq!(parse_tasks(&json!({ "tasks": [" compare A and B ", "price of C"] })).unwrap(), ["compare A and B", "price of C"]);
    }

    /// Um item inválido não some em silêncio: o modelo precisa saber que a tarefa não rodou.
    #[test]
    fn a_non_string_or_blank_task_is_refused_not_dropped() {
        assert!(parse_tasks(&json!({ "tasks": ["a", 5, null] })).is_err());
        assert!(parse_tasks(&json!({ "tasks": ["a", ""] })).is_err());
        assert!(parse_tasks(&json!({ "tasks": ["a", "  "] })).is_err());
        let message = parse_tasks(&json!({ "tasks": ["a", 5] })).unwrap_err();
        assert!(message.contains("task 2"), "message should name the bad item: {message}");
    }

    /// Sem recursão e sem efeito: um subagente que pudesse chamar "delegate" multiplicaria chamadas
    /// pagas sem teto.
    #[test]
    fn a_subagent_can_never_delegate_again() {
        assert!(!SUBAGENT_TOOLS.contains(&"delegate"));
    }
}
