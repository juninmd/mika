//! The global shortcuts the app offers and the rules a key has to pass to be one of them. Pure: the
//! OS side is `registry.rs`.

use serde_json::Value;
use tauri_plugin_global_shortcut::{Code, Modifiers, Shortcut};

use crate::config::store::ConfigStore;

use super::Action;

/// Config prefix: `shortcuts.<id>` holds the accelerator, `shortcuts.disabled` the ids turned off.
pub(super) const NAMESPACE: &str = "shortcuts.";
pub(super) const DISABLED_PATH: &str = "shortcuts.disabled";

pub(super) struct Entry {
    pub id: &'static str,
    pub default: &'static str,
    pub action: Action,
}

const fn entry(id: &'static str, default: &'static str, action: Action) -> Entry {
    Entry { id, default, action }
}

/// Ids and defaults are mirrored by `GLOBAL_SHORTCUTS` (`app-shortcuts.ts`) and by the `shortcuts`
/// config namespace. The PC-control emergency stop is not here on purpose: it can't be moved or lost.
pub(super) const CATALOG: [Entry; 9] = [
    entry("toggleMic", "F9", Action::ToggleMic),
    entry("pushToTalk", "F8", Action::PushToTalk),
    entry("toggleInput", "CommandOrControl+Space", Action::ToggleInput),
    entry("dockTalk", "CommandOrControl+Shift+Space", Action::DockTalk),
    entry("toggleVisibility", "CommandOrControl+Shift+M", Action::ToggleVisibility),
    entry("muteSpeech", "CommandOrControl+Shift+S", Action::MuteSpeech),
    entry("visionScreenshot", "CommandOrControl+Shift+T", Action::VisionScreenshot),
    entry("screenAsk", "CommandOrControl+Shift+A", Action::ScreenAsk),
    entry("pauseSenses", "CommandOrControl+Shift+F9", Action::PauseSenses),
];

/// Keys that already do something else, besides the families in [`is_reserved`]: the emergency stop,
/// closing a window and Mika's own window shortcuts (`WINDOW_SHORTCUTS`). A global F11 would swallow
/// the fullscreen of the user's game or browser.
const RESERVED: [&str; 5] = [
    crate::modules::features::computer_use::EMERGENCY_STOP_ACCELERATOR,
    "Alt+F4",
    "F11",
    "CommandOrControl+Shift+H",
    "CommandOrControl+Shift+B",
];

/// Why a key can't be used; `channel::explain` turns it into the `reason` the settings screen translates.
#[derive(Debug, PartialEq, Eq)]
pub(super) enum Refusal {
    /// Not a key the OS can reserve.
    Invalid,
    /// A letter or a number alone: it would stop typing in every app.
    NeedsModifier,
    /// Copy, paste, save…, window switching or the emergency stop.
    Reserved,
    /// Another shortcut of Mika, turned on, already has it.
    Taken(&'static str),
    /// The OS said no to the registration, usually because another program has the key.
    Busy,
}

pub(super) fn find(id: &str) -> Option<&'static Entry> {
    CATALOG.iter().find(|entry| entry.id == id)
}

/// The accelerator in use. The config file can be edited by hand and imported from a backup, so a value
/// the settings tab would have refused falls back to the default: a global "A" stops all typing.
pub(super) fn accelerator(store: &ConfigStore, entry: &Entry) -> String {
    let saved = store.get(&format!("{NAMESPACE}{}", entry.id));
    match saved.as_ref().and_then(Value::as_str) {
        Some(saved) if usable(saved).is_ok() => saved.to_string(),
        _ => entry.default.to_string(),
    }
}

pub(super) fn disabled(store: &ConfigStore) -> Vec<String> {
    let saved = store.get(DISABLED_PATH);
    let ids = saved.as_ref().and_then(Value::as_array).into_iter().flatten();
    ids.filter_map(Value::as_str).map(str::to_string).collect()
}

pub(super) fn is_enabled(store: &ConfigStore, id: &str) -> bool {
    !disabled(store).iter().any(|off| off == id)
}

/// The rules of the key itself, whoever else uses it.
fn usable(wanted: &str) -> Result<Shortcut, Refusal> {
    let shortcut: Shortcut = wanted.parse().map_err(|_| Refusal::Invalid)?;
    if is_punctuation(shortcut.key) {
        return Err(Refusal::Invalid);
    }
    if !works_alone(shortcut.key) && !shortcut.mods.intersects(COMMAND_MODIFIERS) {
        return Err(Refusal::NeedsModifier);
    }
    if is_reserved(&shortcut) {
        return Err(Refusal::Reserved);
    }
    Ok(shortcut)
}

pub(super) fn check(store: &ConfigStore, id: &str, wanted: &str) -> Result<(), Refusal> {
    let shortcut = usable(wanted)?;
    let holder = CATALOG.iter().find(|other| {
        other.id != id && is_enabled(store, other.id) && accelerator(store, other).parse::<Shortcut>().ok() == Some(shortcut)
    });
    holder.map_or(Ok(()), |other| Err(Refusal::Taken(other.id)))
}

/// Modifiers that turn a typing key into a command. On macOS Option+letter types a character.
#[cfg(target_os = "macos")]
const COMMAND_MODIFIERS: Modifiers = Modifiers::CONTROL.union(Modifiers::SUPER);
#[cfg(not(target_os = "macos"))]
const COMMAND_MODIFIERS: Modifiers = Modifiers::CONTROL.union(Modifiers::ALT).union(Modifiers::SUPER);

/// The OS registers these by what a US keyboard types, so on ABNT2 the "Ç" would register ";".
fn is_punctuation(key: Code) -> bool {
    use Code::*;
    matches!(key, Backquote | Backslash | BracketLeft | BracketRight | Comma | Equal | Minus | Period | Quote | Semicolon | Slash)
}

/// Keys nobody types with, so they need no Ctrl or Alt.
fn works_alone(key: Code) -> bool {
    is_function_key(key) || matches!(key, Code::Pause | Code::ScrollLock)
}

fn is_function_key(key: Code) -> bool {
    key.to_string().strip_prefix('F').is_some_and(|number| number.parse::<u8>().is_ok())
}

fn is_reserved(shortcut: &Shortcut) -> bool {
    let command = if cfg!(target_os = "macos") { Modifiers::SUPER } else { Modifiers::CONTROL };
    let command_and_letter = shortcut.mods == command && shortcut.key.to_string().starts_with("Key");
    let editing_key = matches!(shortcut.key, Code::Tab | Code::Enter | Code::Escape | Code::Backspace);
    // On Linux the OS accepts Ctrl+Alt+F7, but the key never arrives: it switches to a text console.
    let console = cfg!(target_os = "linux") && shortcut.mods == Modifiers::CONTROL | Modifiers::ALT && is_function_key(shortcut.key);
    command_and_letter || editing_key || console || RESERVED.iter().any(|reserved| reserved.parse::<Shortcut>().ok().as_ref() == Some(shortcut))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn store(name: &str) -> (ConfigStore, std::path::PathBuf) {
        let dir = std::env::temp_dir().join(format!("mika-shortcuts-{name}-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        (ConfigStore::open(&dir, crate::config::schemas::registry()).unwrap(), dir)
    }

    fn listed(source: &'static str, field: &str) -> Vec<&'static str> {
        source.split(&format!("{field}: '")).skip(1).filter_map(|rest| rest.split('\'').next()).collect()
    }

    /// The settings screen, the dock hints and the wizard show what `app-shortcuts.ts` lists: ids and
    /// default keys have to be the ones registered here, in the same order.
    #[test]
    fn the_typescript_list_and_the_config_defaults_match_the_catalog() {
        let source = include_str!("../../../../src/renderer/src/lib/app-shortcuts.ts");
        let (global, window) = source.split_once("export const WINDOW_SHORTCUTS").expect("WINDOW_SHORTCUTS");
        assert_eq!(listed(global, "  id"), CATALOG.map(|entry| entry.id));
        assert_eq!(listed(global, "  accelerator"), CATALOG.map(|entry| entry.default));

        let (store, dir) = store("defaults");
        for entry in &CATALOG {
            assert_eq!(store.get(&format!("{NAMESPACE}{}", entry.id)), Some(json!(entry.default)), "{}", entry.id);
            assert_eq!(check(&store, entry.id, entry.default), Ok(()), "{}", entry.id);
        }
        // A key of Mika's own window can't be taken over by a global one.
        for key in listed(window, "  accelerator") {
            assert!(check(&store, "toggleMic", key).is_err(), "{key}");
        }
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn a_key_that_would_break_other_programs_is_refused() {
        let (store, dir) = store("refused");
        for (wanted, refusal) in [
            ("A", Refusal::NeedsModifier),
            ("Shift+1", Refusal::NeedsModifier),
            ("CommandOrControl+C", Refusal::Reserved),
            ("CommandOrControl+Alt+End", Refusal::Reserved),
            ("Alt+F4", Refusal::Reserved),
            ("Alt+Tab", Refusal::Reserved),
            ("CommandOrControl+Alt+Semicolon", Refusal::Invalid),
            ("CommandOrControl+Shift+M", Refusal::Taken("toggleVisibility")),
            ("Banana", Refusal::Invalid),
            ("", Refusal::Invalid),
        ] {
            assert_eq!(check(&store, "toggleMic", wanted), Err(refusal), "{wanted}");
        }
        #[cfg(target_os = "linux")]
        assert_eq!(check(&store, "toggleMic", "CommandOrControl+Alt+F7"), Err(Refusal::Reserved));
        for wanted in ["F7", "F13", "Pause", "Alt+F9", "CommandOrControl+Shift+K", "CommandOrControl+Alt+C", "Super+F9"] {
            assert_eq!(check(&store, "toggleMic", wanted), Ok(()), "{wanted}");
        }
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn the_key_of_a_shortcut_that_is_off_is_free() {
        let (store, dir) = store("free");
        assert_eq!(check(&store, "toggleMic", "F8"), Err(Refusal::Taken("pushToTalk")));
        store.set(DISABLED_PATH, json!(["pushToTalk"])).unwrap();
        assert_eq!(check(&store, "toggleMic", "F8"), Ok(()));
        let _ = std::fs::remove_dir_all(dir);
    }

    /// A backup is edited by hand, and a global "A" would stop typing in every program.
    #[test]
    fn a_saved_key_the_tab_would_refuse_falls_back_to_the_default() {
        let (store, dir) = store("imported");
        for saved in ["Banana+F9", "A", "CommandOrControl+C"] {
            store.set("shortcuts.toggleMic", json!(saved)).unwrap();
            assert_eq!(accelerator(&store, find("toggleMic").unwrap()), "F9", "{saved}");
        }
        let _ = std::fs::remove_dir_all(dir);
    }

    /// Ids and actions carry the same name: with two of them swapped, F9 would bring the window to the
    /// front in the middle of a game instead of toggling the mic.
    #[test]
    fn each_id_runs_the_action_of_the_same_name() {
        for entry in &CATALOG {
            assert_eq!(format!("{:?}", entry.action).to_lowercase(), entry.id.to_lowercase());
        }
    }
}
