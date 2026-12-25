//! Cliente ACP (Agent Client Protocol) da Mika: fala JSON-RPC 2.0 pelo stdio de harnesses externos
//! (OpenCode, Claude Code, Codex...), com processo endurecido (allowlist de ambiente, cwd
//! canonizado, `which_command`, stderr capturado, limite de concorrência e shutdown global),
//! probe/handshake, permissões interativas, streaming isolado e sessões persistentes.

mod background;
mod cancel;
mod client;
pub mod commands;
pub mod detect;
mod emit;
mod history;
mod images;
mod locate;
mod manager;
pub(crate) mod metadata;
mod negotiate;
mod permissions;
pub(super) mod probe;
pub(super) mod process;
mod progress;
mod protocol;
mod selection;
mod session;
mod task;

#[cfg(test)]
mod tests;

pub use background::{spawn_task, BackgroundTask};
pub use manager::AcpState;
pub use process::validate_cwd;
pub use progress::PermissionWait;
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
