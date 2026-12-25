//! What the live monitor (Cognição > Visão) shows after the settings window is closed and reopened.
//!
//! The renderer used to hold the only copy, so closing that window lost it. The readings describe the
//! user's screen, hence the limits: RAM only (never disk, never the log), the last [`CAPACITY`]
//! readings, only the fields the monitor draws, owner windows only, and wiped by the monitor's own
//! button and by `clear_history`.

use std::collections::VecDeque;
use std::sync::{Mutex, MutexGuard};

use async_trait::async_trait;
use serde_json::{json, Map, Value};
use tauri::AppHandle;

use crate::events::EventKey;
use crate::native::NativeModule;
use crate::protocol::InvokeContext;
use crate::shell_actions::is_owner_surface;

pub const CH_VISION_MONITOR: &str = "mika:vision-monitor";
/// More than the monitor lists: consecutive readings of one window are merged there.
const CAPACITY: usize = 40;
const SHOWN_FIELDS: [&str; 8] = ["analysis", "foregroundApp", "isLikelyGame", "isFunny", "memeContext", "people", "reading", "at"];

static HISTORY: History = History::new();

struct History(Mutex<VecDeque<Value>>);

impl History {
    const fn new() -> Self {
        Self(Mutex::new(VecDeque::new()))
    }

    fn lock(&self) -> MutexGuard<'_, VecDeque<Value>> {
        self.0.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    fn record(&self, payload: &Value) {
        let shown: Map<String, Value> =
            SHOWN_FIELDS.iter().filter_map(|field| Some((field.to_string(), payload.get(field)?.clone()))).collect();
        let mut readings = self.lock();
        if readings.len() == CAPACITY {
            readings.pop_front();
        }
        readings.push_back(Value::Object(shown));
    }

    /// Oldest first, the order in which the monitor would have received them live.
    fn snapshot(&self) -> Vec<Value> {
        self.lock().iter().cloned().collect()
    }

    fn clear(&self) {
        self.lock().clear();
    }
}

/// `clear_history` calls this too: a wipe that left the last screens readable would be a lie.
pub(crate) fn clear() {
    HISTORY.clear();
}

pub fn spawn_monitor_history() -> tauri::async_runtime::JoinHandle<()> {
    // Subscribes before the spawn: the bus does not replay.
    let mut sub = crate::events::bus().subscribe();
    tauri::async_runtime::spawn(async move {
        let mut shutdown_rx = crate::shutdown::subscribe();
        loop {
            let envelope = tokio::select! {
                _ = crate::shutdown::until_triggered(&mut shutdown_rx) => break,
                received = sub.recv() => match received {
                    Some(envelope) => envelope,
                    None => break,
                },
            };
            if envelope.key == EventKey::ScreenObservation {
                HISTORY.record(&envelope.payload);
            }
        }
    })
}

pub struct VisionMonitorModule;

#[async_trait]
impl NativeModule for VisionMonitorModule {
    fn name(&self) -> &'static str {
        "vision-monitor"
    }

    fn channels(&self) -> &'static [&'static str] {
        &[CH_VISION_MONITOR]
    }

    async fn invoke(&self, _app: &AppHandle, ctx: &InvokeContext, channel: &str, payload: Value) -> Result<Value, String> {
        if !is_owner_surface(ctx.window_type) {
            return Err(format!("{channel} recusado para {:?}", ctx.window_type));
        }
        handle(&HISTORY, &payload)
    }
}

fn handle(history: &History, payload: &Value) -> Result<Value, String> {
    match payload.get("action").and_then(Value::as_str) {
        Some("history") => Ok(json!({ "observations": history.snapshot() })),
        Some("clear") => {
            history.clear();
            Ok(json!({ "observations": [] }))
        }
        Some("status") => Ok(json!({ "observations": [], "status": super::watch_status::last() })),
        other => Err(format!("ação desconhecida em {CH_VISION_MONITOR}: {other:?}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn analyses(history: &History) -> Vec<Value> {
        history.snapshot().iter().map(|reading| reading["analysis"].clone()).collect()
    }

    #[test]
    fn keeps_the_latest_readings_oldest_first_and_forgets_the_rest() {
        let history = History::new();
        for n in 0..CAPACITY + 2 {
            history.record(&json!({ "analysis": n }));
        }
        let kept = analyses(&history);
        assert_eq!(kept.len(), CAPACITY);
        assert_eq!((&kept[0], &kept[CAPACITY - 1]), (&json!(2), &json!(CAPACITY + 1)));
    }

    /// The bus payload also carries what the monitor never draws; holding it would widen what a
    /// single read of this channel exposes.
    #[test]
    fn holds_only_what_the_monitor_draws() {
        let history = History::new();
        history.record(&json!({ "analysis": "planilha", "at": 5, "entities": ["Nubank"], "imageCount": 1 }));
        assert_eq!(history.snapshot(), vec![json!({ "analysis": "planilha", "at": 5 })]);
    }

    #[test]
    fn clear_empties_it_and_an_unknown_action_is_refused() {
        let history = History::new();
        history.record(&json!({ "analysis": "tela" }));
        assert!(handle(&history, &json!({ "action": "drop" })).is_err());
        assert_eq!(analyses(&history), vec![json!("tela")]);
        handle(&history, &json!({ "action": "clear" })).unwrap();
        assert_eq!(handle(&history, &json!({ "action": "history" })).unwrap(), json!({ "observations": [] }));
    }

    #[test]
    fn the_channel_is_declared_in_the_typescript_contract() {
        let contract = include_str!("../../../../../../packages/sdk/src/contracts/desktop-ipc-channels.ts");
        assert!(contract.contains(&format!("'{CH_VISION_MONITOR}'")));
    }
}
