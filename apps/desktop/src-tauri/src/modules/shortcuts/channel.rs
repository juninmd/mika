//! `mika:global-shortcuts`: the "Atalhos" settings tab lists, records, changes and turns off keys here.

use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use async_trait::async_trait;
use serde_json::{json, Value};
use tauri::AppHandle;

use crate::config::store::ConfigStore;
use crate::modules::settings::set_and_broadcast;
use crate::native::NativeModule;
use crate::protocol::InvokeContext;
use crate::shell_actions::is_owner_surface;

use super::catalog::{accelerator, check, disabled, find, is_enabled, Entry, Refusal, CATALOG, DISABLED_PATH, NAMESPACE};
use super::registry::{is_active, start_recording, stop_recording, sync};

const CH_GLOBAL_SHORTCUTS: &str = "mika:global-shortcuts";

pub(super) struct GlobalShortcutsModule;

/// One change at a time: each one reads the config, writes it and waits for the OS.
static EDITING: Mutex<()> = Mutex::new(());

pub(super) fn editing() -> MutexGuard<'static, ()> {
    EDITING.lock().unwrap_or_else(PoisonError::into_inner)
}

#[async_trait]
impl NativeModule for GlobalShortcutsModule {
    fn name(&self) -> &'static str {
        "global-shortcuts"
    }

    fn channels(&self) -> &'static [&'static str] {
        &[CH_GLOBAL_SHORTCUTS]
    }

    async fn invoke(&self, app: &AppHandle, ctx: &InvokeContext, channel: &str, payload: Value) -> Result<Value, String> {
        if !is_owner_surface(ctx.window_type) {
            return Err(format!("{channel} recusado para {:?}", ctx.window_type));
        }
        let store = crate::state::config_store(app)?;
        let _editing = editing();
        let refusal = handle(app, &store, &payload)?;
        Ok(json!({ "shortcuts": list(&store), "refusal": refusal }))
    }
}

/// Runs the action; `Some` = the key was refused and nothing changed.
fn handle(app: &AppHandle, store: &Arc<ConfigStore>, payload: &Value) -> Result<Value, String> {
    let entry = || payload["id"].as_str().and_then(find).ok_or_else(|| format!("atalho desconhecido: {}", payload["id"]));
    match payload["action"].as_str() {
        Some("list") => {}
        Some("record") => start_recording(app, store),
        Some("cancel") => stop_recording(app, store),
        Some("set") => {
            stop_recording(app, store);
            let wanted = payload["accelerator"].as_str().ok_or("accelerator ausente")?;
            return set_accelerator(app, store, entry()?, wanted);
        }
        Some("enable") => {
            stop_recording(app, store);
            let on = payload["enabled"].as_bool().ok_or("enabled ausente")?;
            return set_enabled(app, store, entry()?, on);
        }
        Some("reset") => {
            stop_recording(app, store);
            reset(app, store)?;
        }
        other => return Err(format!("ação desconhecida em {CH_GLOBAL_SHORTCUTS}: {other:?}")),
    }
    Ok(Value::Null)
}

fn list(store: &ConfigStore) -> Vec<Value> {
    let row = |entry: &Entry| json!({
        "id": entry.id,
        "accelerator": accelerator(store, entry),
        "enabled": is_enabled(store, entry.id),
        "active": is_active(store, entry),
    });
    CATALOG.iter().map(row).collect()
}

fn explain(refusal: &Refusal) -> Value {
    match refusal {
        Refusal::Invalid => json!({ "reason": "invalid" }),
        Refusal::NeedsModifier => json!({ "reason": "needsModifier" }),
        Refusal::Reserved => json!({ "reason": "reserved" }),
        Refusal::Taken(by) => json!({ "reason": "taken", "by": by }),
        Refusal::Busy => json!({ "reason": "busy" }),
    }
}

fn set_accelerator(app: &AppHandle, store: &ConfigStore, entry: &Entry, wanted: &str) -> Result<Value, String> {
    if let Err(refusal) = check(store, entry.id, wanted) {
        return Ok(explain(&refusal));
    }
    let path = format!("{NAMESPACE}{}", entry.id);
    let previous = accelerator(store, entry);
    set_and_broadcast(app, store, &path, json!(wanted))?;
    sync(app, store);
    if !is_enabled(store, entry.id) || is_active(store, entry) {
        return Ok(Value::Null);
    }
    // The OS said no: the key that worked comes back.
    set_and_broadcast(app, store, &path, json!(previous))?;
    sync(app, store);
    Ok(explain(&Refusal::Busy))
}

fn set_enabled(app: &AppHandle, store: &ConfigStore, entry: &Entry, on: bool) -> Result<Value, String> {
    if on {
        if let Err(refusal) = check(store, entry.id, &accelerator(store, entry)) {
            return Ok(explain(&refusal));
        }
    }
    let mut off = disabled(store);
    off.retain(|id| id != entry.id);
    if !on {
        off.push(entry.id.to_string());
    }
    set_and_broadcast(app, store, DISABLED_PATH, json!(off))?;
    sync(app, store);
    Ok(Value::Null)
}

fn reset(app: &AppHandle, store: &ConfigStore) -> Result<(), String> {
    for entry in &CATALOG {
        set_and_broadcast(app, store, &format!("{NAMESPACE}{}", entry.id), json!(entry.default))?;
    }
    set_and_broadcast(app, store, DISABLED_PATH, json!([]))?;
    sync(app, store);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_channel_and_every_refusal_are_in_the_typescript_contract() {
        let channels = include_str!("../../../../../../packages/sdk/src/contracts/desktop-ipc-channels.ts");
        assert!(channels.contains(&format!("'{CH_GLOBAL_SHORTCUTS}'")));
        let schemas = include_str!("../../../../../../packages/sdk/src/contracts/desktop-ipc-integrations-schemas.ts");
        for refusal in [Refusal::Invalid, Refusal::NeedsModifier, Refusal::Reserved, Refusal::Taken("toggleMic"), Refusal::Busy] {
            let reason = explain(&refusal)["reason"].as_str().unwrap().to_string();
            assert!(schemas.contains(&format!("'{reason}'")), "{reason}");
        }
    }
}
