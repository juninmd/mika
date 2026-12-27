//! What the model is doing right now, one `EventKey::ActionProgress` per phase of a tool call:
//! `running`, `waiting` (the approval dialog is open), then `finished`.
//!
//! It leaves from the registry, the one place every call goes through, so a tool added tomorrow (an MCP
//! server's, an extension's) is reported without knowing about it. Only the model's calls are: the
//! owner already sees what they clicked, and system calls are not actions they asked for.

use std::future::Future;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use serde_json::{json, Value};

use super::outcome;
use super::registry::ToolOrigin;
use crate::events::{bus, EventKey};

tokio::task_local! {
    static CURRENT: Arc<ActionProgress>;
}

pub(super) struct ActionProgress {
    id: String,
    tool: String,
    plugin_id: String,
    args: Value,
    waited: AtomicBool,
    finished: AtomicBool,
}

impl ActionProgress {
    pub(super) fn begin(origin: ToolOrigin, tool: &str, plugin_id: &str, args: &Value) -> Option<Arc<Self>> {
        if origin != ToolOrigin::Llm {
            return None;
        }
        let progress = Self {
            id: uuid::Uuid::new_v4().to_string(),
            tool: tool.to_string(),
            plugin_id: plugin_id.to_string(),
            args: args.clone(),
            waited: AtomicBool::new(false),
            finished: AtomicBool::new(false),
        };
        progress.publish("running", Value::Null);
        Some(Arc::new(progress))
    }

    fn publish(&self, phase: &str, result: Value) {
        bus().publish(
            EventKey::ActionProgress,
            json!({ "id": self.id, "tool": self.tool, "pluginId": self.plugin_id, "args": self.args, "phase": phase, "result": result }),
        );
    }

    /// The gates are over: the action itself starts, if the owner had to be asked first.
    pub(super) fn resume(&self) {
        if self.waited.swap(false, Ordering::Relaxed) {
            self.publish("running", Value::Null);
        }
    }

    pub(super) fn finish(&self, result: &Result<Value, String>) {
        self.finished.store(true, Ordering::Relaxed);
        let mut summary = match result {
            Ok(value) => value.clone(),
            Err(error) => json!({ "error": error }),
        };
        if !summary.is_object() {
            summary = json!({});
        }
        summary["success"] = Value::Bool(outcome::succeeded(result));
        self.publish("finished", summary);
    }
}

/// The turn was stopped and the call dropped halfway: without this the action would look like it is
/// still running for ever.
impl Drop for ActionProgress {
    fn drop(&mut self) {
        if !self.finished.load(Ordering::Relaxed) {
            self.publish("finished", json!({ "success": false, "error": "cancelled" }));
        }
    }
}

/// Runs the approval gates of a call; [`waiting_for_owner`] inside them finds which call it is.
pub(super) async fn gated<T>(progress: Option<&Arc<ActionProgress>>, gates: impl Future<Output = T>) -> T {
    match progress {
        Some(progress) => {
            let outcome = CURRENT.scope(Arc::clone(progress), gates).await;
            progress.resume();
            outcome
        }
        None => gates.await,
    }
}

/// The approval dialog is about to open.
pub(super) fn waiting_for_owner() {
    let _ = CURRENT.try_with(|progress| {
        progress.waited.store(true, Ordering::Relaxed);
        progress.publish("waiting", Value::Null);
    });
}
