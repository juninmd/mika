//! Cliente ACP (Agent Client Protocol) da Mika: fala JSON-RPC 2.0 pelo stdio de harnesses externos
//! (OpenCode, Claude Code, Codex...), com processo endurecido (allowlist de ambiente, cwd
//! canonizado, `which_command`, stderr capturado, limite de concorrência e shutdown global),
//! probe/handshake, permissões interativas, streaming isolado e sessões persistentes.

mod background;
pub(crate) mod cancel;
pub(crate) mod client;
pub mod commands;
pub mod detect;
mod emit;
pub(crate) mod files;
mod history;
mod images;
pub(crate) mod locate;
mod manager;
pub(crate) mod metadata;
pub(crate) mod negotiate;
pub(crate) mod permissions;
pub(super) mod probe;
pub(crate) mod process;
mod progress;
pub(crate) mod protocol;
mod recall;
mod search;
mod selection;
pub(crate) mod session;
mod task;
mod title;

#[cfg(test)]
mod tests;

pub use background::{spawn_task, BackgroundTask, BackgroundTasks};
pub use history::HistoryLog;
pub use manager::AcpState;
pub use process::{validate_cwd, work_timeout, MAX_TIMEOUT};
pub use progress::PermissionWait;
pub use search::{pattern, SearchHit};
pub use selection::{resolve_selection_inner, CallSelection, ContextSelection};
pub use task::{TaskOutcome, TaskPlan};

use tauri::{AppHandle, Manager};

/// Encerra todas as sessões vivas e qualquer processo ACP registrado (inclusive de tarefas/probes
/// ainda em voo). Chamado no `ExitRequested` ao lado de `mcp::disconnect_all`.
pub async fn shutdown_all(app: &AppHandle) {
    if let Some(state) = app.try_state::<AcpState>() {
        state.shutdown_all().await;
    }
    process::shutdown_all_children().await;
}
