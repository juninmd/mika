//! Which window an action lands on, and bringing it to the front. Shared by `pc_control
//! focus_window` and by the `computer` actions that take a `window`. The choice ([`pick_window`],
//! [`pick_default`]) is pure; the Win32 calls around it are Windows only, and elsewhere answer
//! with a named `unsupported` result, same cut as `ui_automation`.

use serde_json::{json, Value};

/// A titled top-level window, in front-to-back order.
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
#[derive(Debug, Clone)]
pub struct OpenWindow {
    pub title: String,
    pub pid: u32,
    /// Really on screen: not minimized, not a tool or overlay window, not a suspended store app
    /// (Windows keeps those "visible" but cloaked).
    pub on_screen: bool,
}

/// Exact title (case-insensitive) beats a substring match, and a window on screen beats a hidden
/// one; Mika's own windows never count.
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
pub(super) fn pick_window(windows: &[OpenWindow], query: &str, own_pid: u32) -> Option<usize> {
    let query = query.trim().to_lowercase();
    if query.is_empty() {
        return None;
    }
    let rank = |window: &OpenWindow| {
        let title = window.title.to_lowercase();
        (title.contains(&query)).then_some((title.trim() != query, !window.on_screen))
    };
    windows
        .iter()
        .enumerate()
        .filter(|(_, window)| window.pid != own_pid && !window.title.trim().is_empty())
        .filter_map(|(index, window)| Some((rank(window)?, index)))
        .min()
        .map(|(_, index)| index)
}

/// The window the user was in before turning to Mika: talking to her puts HER chat in the
/// foreground, so "clica no 7" right after typing it means the first window behind it.
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
pub(super) fn pick_default(windows: &[OpenWindow], own_pid: u32) -> Option<usize> {
    windows.iter().position(|window| window.on_screen && window.pid != own_pid && !window.title.trim().is_empty())
}

#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
const MAX_LISTED_TITLES: usize = 12;

/// Titles the model can choose from on its next call, with personal data redacted.
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
pub(super) fn listed_titles(windows: &[OpenWindow], own_pid: u32) -> Vec<String> {
    let mut titles: Vec<String> = Vec::new();
    for window in windows.iter().filter(|w| w.on_screen && w.pid != own_pid && !w.title.trim().is_empty()) {
        let title = crate::modules::features::person_catalog::pii::redact_pii(window.title.trim());
        if titles.len() < MAX_LISTED_TITLES && !titles.contains(&title) {
            titles.push(title);
        }
    }
    titles
}

#[cfg(target_os = "windows")]
#[path = "window_focus_win.rs"]
mod win;

#[cfg(target_os = "windows")]
pub(super) use win::{belongs_to_window, foreground_target, target, Target};

#[cfg(target_os = "windows")]
pub fn focus(query: &str) -> Value {
    match win::target(query) {
        Ok(found) if found.bring_to_front() => json!({ "success": true, "action": "focus_window", "title": found.title }),
        Ok(found) => focus_refused(&found.title),
        Err(error) => error,
    }
}

#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
fn focus_refused(title: &str) -> Value {
    json!({ "success": false, "error": "Windows refused to switch the foreground window", "errorCode": "focus_refused", "title": title })
}

/// `type_text`/`key` with a `window`: the keystrokes go to whatever has focus, so that window must
/// really be in front first. Returns its title.
#[cfg(target_os = "windows")]
pub fn focus_for_keyboard(query: &str) -> Result<String, Value> {
    let found = win::target(query)?;
    if !found.bring_to_front() {
        return Err(focus_refused(&found.title));
    }
    std::thread::sleep(std::time::Duration::from_millis(120));
    Ok(found.title)
}

/// Open windows for the "Mika's chat has the focus" refusal.
#[cfg(target_os = "windows")]
pub fn open_titles() -> Vec<String> {
    listed_titles(&win::titled_windows(), std::process::id())
}

#[cfg(not(target_os = "windows"))]
pub fn open_titles() -> Vec<String> {
    Vec::new()
}

#[cfg(not(target_os = "windows"))]
pub fn focus(_query: &str) -> Value {
    json!({ "success": false, "error": "focus_window is unsupported on this platform (Windows only)", "errorCode": "unsupported" })
}

#[cfg(not(target_os = "windows"))]
pub fn focus_for_keyboard(_query: &str) -> Result<String, Value> {
    Err(json!({ "success": false, "error": "'window' is unsupported on this platform (Windows only); omit it to type at the current focus", "errorCode": "unsupported" }))
}

#[cfg(test)]
mod tests {
    use super::*;

    const MIKA: u32 = 7;

    fn window(title: &str, pid: u32, on_screen: bool) -> OpenWindow {
        OpenWindow { title: title.into(), pid, on_screen }
    }

    #[test]
    fn pick_window_prefers_exact_title_then_substring_and_skips_mika() {
        let windows = [
            window("Mika — Settings", MIKA, true),
            window("Discord Updater", 1, true),
            window("discord", 2, true),
            window("YouTube - Google Chrome", 3, true),
        ];
        assert_eq!(pick_window(&windows, "Discord", MIKA), Some(2));
        assert_eq!(pick_window(&windows, "chrome", MIKA), Some(3));
        assert_eq!(pick_window(&windows, "settings", MIKA), None, "never focuses Mika's own window");
        assert_eq!(pick_window(&windows, "  ", MIKA), None);
    }

    /// Windows keeps a closed store app as a "visible" cloaked window with the same title.
    #[test]
    fn a_suspended_twin_loses_to_the_window_on_screen_but_a_minimized_one_is_still_found() {
        let windows = [window("Calculadora", 1, false), window("Calculadora", 2, true), window("Spotify", 3, false)];
        assert_eq!(pick_window(&windows, "calculadora", MIKA), Some(1));
        assert_eq!(pick_window(&windows, "spotify", MIKA), Some(2));
    }

    /// Antonio types to Mika, so HER window is in front: the click goes to the one right behind,
    /// not to a refusal.
    #[test]
    fn the_default_window_is_the_first_one_behind_mika() {
        let windows = [
            window("Mika", MIKA, true),
            window("NVIDIA GeForce Overlay", 1, false),
            window("", 2, true),
            window("Calculadora", 3, true),
            window("Discord", 4, true),
        ];
        assert_eq!(pick_default(&windows, MIKA), Some(3));
        assert_eq!(pick_default(&windows[..3], MIKA), None);
    }

    #[test]
    fn listed_titles_leave_out_mika_hidden_windows_and_repeats() {
        let windows = [window("Mika", MIKA, true), window("Calculadora", 1, true), window("Calculadora", 2, true), window("Fotos", 3, false)];
        assert_eq!(listed_titles(&windows, MIKA), ["Calculadora"]);
    }
}
