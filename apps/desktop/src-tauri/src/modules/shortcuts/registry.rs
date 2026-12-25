//! Keeps what the OS has registered equal to the config: [`sync`] runs at boot, on every change of a
//! `shortcuts.*` key and around a recording.

use std::collections::BTreeMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use tauri::AppHandle;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut};

use crate::config::store::ConfigStore;

use super::catalog::{accelerator, find, is_enabled, Entry, CATALOG};

/// A settings window that closed or froze mid-recording must not leave the app without shortcuts.
const RECORDING_LIMIT: Duration = Duration::from_secs(20);

/// What the OS accepted, by shortcut id.
static ACCEPTED: Mutex<BTreeMap<&'static str, Shortcut>> = Mutex::new(BTreeMap::new());
/// The recording in course; `0` = none. A number and not a flag, so that the time limit of one
/// recording never ends the next.
static RECORDING: AtomicU64 = AtomicU64::new(0);
static LAST_RECORDING: AtomicU64 = AtomicU64::new(0);

fn accepted() -> MutexGuard<'static, BTreeMap<&'static str, Shortcut>> {
    ACCEPTED.lock().unwrap_or_else(PoisonError::into_inner)
}

/// `false` = the OS refused the key in use. A recording is not a refusal: the keys come back after it.
pub(super) fn is_active(store: &ConfigStore, entry: &Entry) -> bool {
    let registered = accepted().get(entry.id).copied();
    is_recording() || (registered.is_some() && registered == accelerator(store, entry).parse().ok())
}

fn is_recording() -> bool {
    RECORDING.load(Ordering::SeqCst) != 0
}

/// While a new key is being recorded none of them is registered: the OS swallows a registered key, and
/// the settings window would never see the F9 the user pressed.
fn wanted(store: &ConfigStore, recording: bool) -> BTreeMap<&'static str, Shortcut> {
    if recording {
        return BTreeMap::new();
    }
    let on = CATALOG.iter().filter(|entry| is_enabled(store, entry.id));
    on.filter_map(|entry| Some((entry.id, accelerator(store, entry).parse().ok()?))).collect()
}

pub(super) fn sync(app: &AppHandle, store: &ConfigStore) {
    let mut accepted = accepted();
    let wanted = wanted(store, is_recording());
    let gone: Vec<_> = accepted.iter().filter(|(id, shortcut)| wanted.get(*id) != Some(*shortcut)).map(|(id, s)| (*id, *s)).collect();
    // All the old keys go before any new one comes (two shortcuts can swap keys), and in one call: on
    // X11 each call takes a turn of a 50 ms loop.
    if !gone.is_empty() {
        if let Err(error) = app.global_shortcut().unregister_multiple(gone.iter().map(|(_, shortcut)| *shortcut)) {
            log::warn!("atalhos {gone:?} não foram liberados: {error}");
        }
    }
    for (id, _) in gone {
        accepted.remove(id);
        if let Some(entry) = find(id) {
            super::release(app, entry.action);
        }
    }
    for entry in &CATALOG {
        let Some(shortcut) = wanted.get(entry.id).filter(|_| !accepted.contains_key(entry.id)) else { continue };
        let action = entry.action;
        match app.global_shortcut().on_shortcut(*shortcut, move |app, _, event| super::run(app, action, event.state())) {
            Ok(()) => drop(accepted.insert(entry.id, *shortcut)),
            // Expected when another program owns the key; the settings screen shows it.
            Err(error) => crate::human_log!(log::Level::Warn, "shortcuts: {shortcut} ({}) não vai funcionar porque o sistema recusou o registro ({error})", entry.id),
        }
    }
}

pub(super) fn start_recording(app: &AppHandle, store: &std::sync::Arc<ConfigStore>) {
    let recording = LAST_RECORDING.fetch_add(1, Ordering::SeqCst) + 1;
    RECORDING.store(recording, Ordering::SeqCst);
    sync(app, store);
    let (app, store) = (app.clone(), store.clone());
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(RECORDING_LIMIT).await;
        if RECORDING.compare_exchange(recording, 0, Ordering::SeqCst, Ordering::SeqCst).is_ok() {
            sync(&app, &store);
        }
    });
}

pub(super) fn stop_recording(app: &AppHandle, store: &ConfigStore) {
    if RECORDING.swap(0, Ordering::SeqCst) != 0 {
        sync(app, store);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_disabled_shortcut_and_a_recording_ask_the_os_for_nothing() {
        let dir = std::env::temp_dir().join(format!("mika-shortcuts-wanted-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let store = ConfigStore::open(&dir, crate::config::schemas::registry()).unwrap();
        assert_eq!(wanted(&store, false).len(), CATALOG.len());

        store.set("shortcuts.disabled", json!(["toggleMic"])).unwrap();
        store.set("shortcuts.pushToTalk", json!("F7")).unwrap();
        let now = wanted(&store, false);
        assert_eq!(now.get("toggleMic"), None);
        assert_eq!(now.get("pushToTalk"), Some(&"F7".parse().unwrap()));
        assert!(wanted(&store, true).is_empty());
        let _ = std::fs::remove_dir_all(dir);
    }
}
