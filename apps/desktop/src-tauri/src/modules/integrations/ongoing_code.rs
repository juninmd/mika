//! O que cada turno de chat precisa saber das tarefas do `delegate_code`, em voo ou recém-terminadas. As chamadas de tool
//! não voltam ao modelo no turno seguinte: sem este bloco a Mika esquecia que o agente trabalhava
//! assim que o usuário mudava de assunto.

use std::sync::OnceLock;

use super::acp::{BackgroundTask, BackgroundTasks, HistoryLog};
use super::delegate_tool::{LIST_NAME, STOP_NAME};
use super::session_search_tool::NAME as SEARCH_NAME;
use crate::modules::brain::tools::prompts;

const MAX_TASK_CHARS: usize = 200;

static WATCHED: OnceLock<(BackgroundTasks, HistoryLog)> = OnceLock::new();

pub(super) fn watch(tasks: BackgroundTasks, history: HistoryLog) {
    let _ = WATCHED.set((tasks, history));
}

fn ending(task: &BackgroundTask) -> &'static str {
    match &task.result {
        _ if task.meta.status == "cancelled" => "stopped by the user",
        Some(Err(_)) => "failed",
        _ => "finished",
    }
}

/// Nada do que o agente escreveu entra aqui: o texto dele só chega rotulado, por `list_code_agents`.
fn line(task: &BackgroundTask) -> String {
    let status = match &task.result {
        None if task.progress.waits_for_permission() => "stopped until the user answers its permission request on the screen".to_string(),
        None => format!("working for {} min", task.elapsed_seconds() / 60),
        Some(_) if task.untold => format!("{}, and the user has not heard about it yet: call {LIST_NAME} for the report and tell them in this reply", ending(task)),
        Some(_) => ending(task).to_string(),
    };
    let words = task.task.split_whitespace().collect::<Vec<_>>().join(" ");
    let asked: String = words.chars().take(MAX_TASK_CHARS).collect();
    format!("- {} in {} ({status}). Task: \"{asked}\"", task.meta.agent_name, task.meta.cwd)
}

pub(super) fn describe(tasks: &BackgroundTasks) -> Option<String> {
    let tasks = tasks.list();
    if tasks.is_empty() {
        return None;
    }
    let lines = tasks.iter().map(line).collect::<Vec<_>>().join("\n");
    Some(prompts::render(prompts::CODE_AGENTS_ONGOING, &[("tasks", &lines)]))
}

/// Bloco do prompt do turno, ou `None` sem nenhuma tarefa delegada.
pub fn prompt_block() -> Option<String> {
    WATCHED.get().and_then(|(tasks, _)| describe(tasks))
}

/// Tools que o turno já recebe carregadas: "como tá indo?", "para o agente" e "abre o PR que ele fez"
/// não gastam um passo a mais. A busca vale também para as sessões que o usuário abriu na tela.
pub fn tools_in_use() -> &'static [&'static str] {
    match WATCHED.get() {
        Some((tasks, _)) if !tasks.list().is_empty() => &[LIST_NAME, STOP_NAME, SEARCH_NAME],
        Some((_, history)) if !history.is_empty() => &[SEARCH_NAME],
        _ => &[],
    }
}
