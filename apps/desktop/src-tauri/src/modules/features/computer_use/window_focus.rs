//! Which window an action lands on, and bringing it to the front. Shared by `pc_control
//! focus_window` and by the `computer` actions that take a `window`. The choice ([`pick_window`],
//! [`pick_default`]) is pure; listing the windows and moving the focus is each system's own:
//! Win32, the Accessibility API on macOS, X11 (plus AT-SPI for the list on Wayland) on Linux.

use std::time::{Duration, Instant};

use serde_json::{json, Value};

/// "Abre a calculadora e clica no 7": an app takes a second or two to show its window, more on a slow PC.
const WINDOW_TIMEOUT: Duration = Duration::from_millis(5000);
const POLL: Duration = Duration::from_millis(150);
/// The keys that follow go to whatever has the focus.
const FOCUS_SETTLE: Duration = Duration::from_millis(120);
const MAX_LISTED_TITLES: usize = 12;

#[cfg(target_os = "windows")]
#[path = "window_focus_windows.rs"]
mod os;
#[cfg(target_os = "macos")]
#[path = "window_focus_macos.rs"]
mod os;
#[cfg(target_os = "linux")]
#[path = "window_focus_linux.rs"]
mod os;
#[cfg(target_os = "linux")]
pub(super) use os::content;
pub(crate) use os::Handle;
#[cfg(not(target_os = "macos"))]
pub(crate) use os::{closable, close};

/// A top-level window, in front-to-back order.
#[derive(Debug, Clone)]
pub struct OpenWindow {
    pub title: String,
    /// Name of the app, where the system tells it: a browser window is titled after its page.
    pub app: String,
    pub pid: u32,
    /// Really on screen: not minimized, not a tool or overlay window, not a suspended store app
    /// (Windows keeps those "visible" but cloaked).
    pub on_screen: bool,
}

pub struct Target {
    pub handle: os::Handle,
    pub title: String,
    #[cfg_attr(target_os = "windows", allow(dead_code))]
    pub pid: u32,
}

impl Target {
    fn new(handle: os::Handle, window: OpenWindow) -> Self {
        Self { handle, title: window.title, pid: window.pid }
    }

    /// `false` when the system kept another window in front.
    pub fn bring_to_front(&self) -> bool {
        os::bring_to_front(self)
    }
}

/// `false` on Wayland, where the position of an element is only known inside its own window: a click
/// there by coordinates would land somewhere else.
pub(super) fn knows_screen_positions() -> bool {
    os::cannot_focus().is_none()
}

/// Exact title (case-insensitive) beats a part of it, which beats the name of the app; a window on
/// screen beats a hidden one; Mika's own windows never count.
pub(super) fn pick_window(windows: &[OpenWindow], query: &str, own_pid: u32) -> Option<usize> {
    let query = query.trim().to_lowercase();
    if query.is_empty() {
        return None;
    }
    let rank = |window: &OpenWindow| {
        let title = window.title.trim().to_lowercase();
        let closeness = match () {
            _ if title == query => 0,
            _ if title.contains(&query) => 1,
            _ if window.app.to_lowercase().contains(&query) => 2,
            _ => return None,
        };
        Some((closeness, !window.on_screen))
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
pub(super) fn pick_default(windows: &[OpenWindow], own_pid: u32) -> Option<usize> {
    windows.iter().position(|window| window.on_screen && window.pid != own_pid && !window.title.trim().is_empty())
}

/// Titles the model can choose from on its next call, with personal data redacted.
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

/// The open window whose title matches, waiting for an app that was just launched.
pub fn target(query: &str) -> Result<Target, Value> {
    let started = Instant::now();
    loop {
        let (mut handles, mut windows) = os::windows_front_to_back()?;
        if let Some(index) = pick_window(&windows, query, std::process::id()) {
            return Ok(Target::new(handles.swap_remove(index), windows.swap_remove(index)));
        }
        if started.elapsed() >= WINDOW_TIMEOUT {
            return Err(json!({
                "success": false, "errorCode": "not_found", "openWindows": listed_titles(&windows, std::process::id()),
                "error": format!("no open window matches \"{query}\"; use one of openWindows"),
            }));
        }
        std::thread::sleep(POLL);
    }
}

/// The window in front, or the first one behind Mika when she is the one in front.
pub fn foreground_target() -> Result<Target, Value> {
    if let Some(front) = os::foreground().filter(|front| front.pid != std::process::id()) {
        return Ok(front);
    }
    let (mut handles, mut windows) = os::windows_front_to_back()?;
    pick_default(&windows, std::process::id())
        .map(|index| Target::new(handles.swap_remove(index), windows.swap_remove(index)))
        .ok_or_else(|| json!({ "success": false, "errorCode": "not_found", "error": "no window is open besides Mika herself" }))
}

/// Whether a real click at this point would land on `target`, and not on something covering it.
pub fn belongs_to_window(x: i32, y: i32, target: &Target) -> bool {
    os::belongs_to_window(x, y, target)
}

pub fn focus(query: &str) -> Value {
    match target(query) {
        Ok(found) if found.bring_to_front() => json!({ "success": true, "action": "focus_window", "title": found.title }),
        Ok(found) => focus_refused(&found.title),
        Err(error) => error,
    }
}

fn focus_refused(title: &str) -> Value {
    match os::cannot_focus() {
        Some(reason) => json!({ "success": false, "error": reason, "errorCode": "unsupported", "title": title }),
        None => json!({ "success": false, "error": "the system refused to switch the foreground window", "errorCode": "focus_refused", "title": title }),
    }
}

/// `type_text`/`key` with a `window`: the keystrokes go to whatever has focus, so that window must
/// really be in front first. Returns its title.
pub fn focus_for_keyboard(query: &str) -> Result<String, Value> {
    let found = target(query)?;
    if !found.bring_to_front() {
        return Err(focus_refused(&found.title));
    }
    std::thread::sleep(FOCUS_SETTLE);
    Ok(found.title)
}

/// Open windows for the "Mika's chat has the focus" refusal.
pub fn open_titles() -> Vec<String> {
    os::windows_front_to_back().map(|(_, windows)| listed_titles(&windows, std::process::id())).unwrap_or_default()
}

/// Process that owns the window in front, or the one at a point; `None` where the system can't tell.
pub fn foreground_pid() -> Option<u32> {
    os::foreground_pid()
}

pub fn pid_at(x: i32, y: i32) -> Option<u32> {
    os::pid_at(x, y)
}

#[cfg(test)]
mod tests {
    use super::*;

    const MIKA: u32 = 7;

    fn window(title: &str, pid: u32, on_screen: bool) -> OpenWindow {
        OpenWindow { title: title.into(), app: String::new(), pid, on_screen }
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

    /// A browser window is titled after its page; "vai pro Chrome" still has to find it.
    #[test]
    fn the_app_name_finds_a_window_only_when_no_title_does() {
        let mut page = window("Receitas de bolo", 1, true);
        page.app = "Google Chrome".into();
        assert_eq!(pick_window(&[page.clone()], "chrome", MIKA), Some(0));
        assert_eq!(pick_window(&[page, window("Baixar o Chrome", 2, true)], "chrome", MIKA), Some(1));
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
