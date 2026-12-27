//! `PreToolUse` e `PostToolUse` dos plugins em volta de UMA chamada de tool do chat ou de um subagente.
//! O "não" de um plugin impede a chamada; o "sim" não pula a aprovação da Mika, que continua no registro.

use std::future::Future;
use std::time::Duration;

use serde_json::{json, Value};

use super::tool_step::{execute_observing_abort, Stopped};
use super::TurnAbortSignal;
use crate::modules::agent_plugins::ToolUse;
use crate::modules::tools::{outcome, registry};

pub(super) struct Ran {
    pub(super) outcome: Result<Value, String>,
    pub(super) contexts: Vec<String>,
}

async fn unless_aborted<T>(abort: &TurnAbortSignal, work: impl Future<Output = T>) -> Option<T> {
    let mut abort = abort.clone();
    tokio::select! {
        done = work => Some(done),
        _ = abort.wait_aborted() => None,
    }
}

pub(super) async fn execute(name: &str, args: Value, abort: &TurnAbortSignal, limit: Duration) -> Result<Ran, Stopped> {
    // Os plugins julgam o que a tool vai receber de verdade: os argumentos já convertidos pelo schema.
    let call = ToolUse::new(name, &registry().coerced_args(name, &args));
    let denied = unless_aborted(abort, call.denied()).await.ok_or(Stopped { still_running: false })?;
    if let Some(reason) = denied {
        let refusal = json!({ "success": false, "error": outcome::BLOCKED_BY_PLUGIN, "reason": reason });
        return Ok(Ran { outcome: Ok(refusal), contexts: vec![] });
    }
    let outcome = execute_observing_abort(name, args, abort, limit).await?;
    if outcome::is_refusal(&outcome) {
        return Ok(Ran { outcome, contexts: vec![] });
    }
    // Parado aqui, a tool já terminou: o resultado verdadeiro segue e o laço encerra o turno.
    let contexts = unless_aborted(abort, call.finished(&outcome)).await.unwrap_or_default();
    Ok(Ran { outcome, contexts })
}
