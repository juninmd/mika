//! Refuses to click/type/press keys against Mika's own windows — the LLM asked to "click the
//! settings toggle" is a self-modification vector the approval dialog alone doesn't stop (the
//! human approves "let Mika click something", not each pixel).
//!
//! **Detection, not a window list.** Every `WebviewWindow` Mika opens (main, settings, wizard,
//! plugin-view, …) is a native window of THIS same OS process — Tauri/WebView2 windows are not
//! separate child processes. So "is the foreground window one of Mika's" reduces to "does the
//! foreground window belong to this process", which needs no `AppHandle`/window-label list to stay
//! correct as windows are added or renamed.
//!
//! The probes themselves are `window_focus`'s, one per system. Wayland answers neither question for
//! other apps' windows, so there the approval dialog is the only guard.

use super::window_focus;

/// Pure decision: refuse only when we could positively identify the foreground window as this
/// process. `None` (probe unavailable/failed) is NOT refused — see the module header: a platform
/// gap in the secondary check must not silently disable the whole tool everywhere the primary gate
/// (human approval) already runs.
pub fn is_own_window(foreground_pid: Option<u32>, current_pid: u32) -> bool {
    foreground_pid == Some(current_pid)
}

/// `None` when we cannot verify (probe unavailable/failed) — the caller decides whether that means
/// "proceed" (approval already ran) or "refuse", never this function.
pub fn foreground_is_own_window() -> Option<bool> {
    window_focus::foreground_pid().map(|pid| is_own_window(Some(pid), std::process::id()))
}

/// Precise counterpart to [`foreground_is_own_window`] for the actions that have coordinates:
/// resolves the window actually AT that point, not whatever currently has OS focus. Mika is a
/// background companion by design — NOT being foreground is the common case — so the foreground-only
/// probe trivially passes while clicking a visible-but-unfocused Mika window (settings on a second
/// monitor, an always-on-top overlay). `type_text`/`key` have no coordinates and keep the foreground
/// probe, which is correct for them (keyboard input always lands on whatever has focus).
///
/// `None` when we cannot verify — same "capability gap degrades to allow, not refuse" rule as
/// [`foreground_is_own_window`].
pub fn point_is_own_window(x: i32, y: i32) -> Option<bool> {
    crate::modules::widgets::clear_at(x, y);
    window_focus::pid_at(x, y).map(|pid| is_own_window(Some(pid), std::process::id()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn refuses_when_the_foreground_pid_matches_this_process() {
        assert!(is_own_window(Some(42), 42));
    }

    #[test]
    fn allows_a_different_process() {
        assert!(!is_own_window(Some(42), 99));
    }

    /// Unable to verify is NOT the same as "it is our window" — a probe failure must never look
    /// like a positive match to the caller.
    #[test]
    fn an_unavailable_probe_is_not_treated_as_a_match() {
        assert!(!is_own_window(None, 42));
    }
}
