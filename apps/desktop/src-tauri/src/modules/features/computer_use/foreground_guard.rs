//! Refuses to click/type/press keys against Mika's own windows — the LLM asked to "click the
//! settings toggle" is a self-modification vector the approval dialog alone doesn't stop (the
//! human approves "let Mika click something", not each pixel).
//!
//! **Detection, not a window list.** Every `WebviewWindow` Mika opens (main, settings, wizard,
//! plugin-view, …) is a native window of THIS same OS process — Tauri/WebView2 windows are not
//! separate child processes. So "is the foreground window one of Mika's" reduces to "does the
//! foreground window belong to this process", which needs no `AppHandle`/window-label list to stay
//! correct as windows are added or renamed. The page inside a WebView2 window does run in another
//! process: the probes ask about the top-level window, never about what is inside it.
//!
//! The probes themselves are `window_focus`'s, one per system. Wayland answers neither question for
//! other apps' windows, so there the approval dialog is the only guard.

use std::time::{Duration, Instant};

use super::input_backend::InputBackend;
use super::window_focus;

/// The avatar window only learns what is under the pointer from a poll (up to 360 ms apart on a power
/// budget) and from the pixels of a frame drawn after it: about 100 ms, and up to 1.2 s at 2 frames per
/// second (measured without a GPU). Only a refusal waits for all of it.
const LET_THROUGH: Duration = Duration::from_millis(2500);
const POLL: Duration = Duration::from_millis(20);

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
fn point_is_own_window(x: i32, y: i32) -> Option<bool> {
    crate::modules::widgets::clear_at(x, y);
    window_focus::pid_at(x, y).map(|pid| is_own_window(Some(pid), std::process::id()))
}

/// Whether a click at this point would land on something of Mika's that is really there to see. The
/// window around her is mostly empty glass, and it only lets a click through once the pointer is over it:
/// so the pointer goes there first, and only a window that keeps the point is a refusal.
pub fn lands_on_own_window((x, y): (i32, i32), backend: &dyn InputBackend) -> bool {
    keeps_point(|| point_is_own_window(x, y) == Some(true), || backend.move_to(x, y), LET_THROUGH)
}

fn keeps_point(mut is_own: impl FnMut() -> bool, move_there: impl FnOnce() -> Result<(), String>, limit: Duration) -> bool {
    if !is_own() {
        return false;
    }
    if move_there().is_err() {
        return true;
    }
    let started = Instant::now();
    while started.elapsed() < limit {
        std::thread::sleep(POLL);
        if !is_own() {
            return false;
        }
    }
    true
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

    const SHORT: Duration = Duration::from_millis(80);

    /// The empty glass around Mika only opens after the pointer arrives. Refusing on the first answer
    /// left her unable to click anything within 240 px of herself.
    #[test]
    fn empty_glass_lets_the_click_through_once_the_pointer_is_there() {
        let (pointer_there, answers) = (std::cell::Cell::new(false), std::cell::Cell::new(0));
        let is_own = || {
            answers.set(answers.get() + 1);
            !(pointer_there.get() && answers.get() > 2)
        };
        let moved = || {
            pointer_there.set(true);
            Ok(())
        };
        assert!(!keeps_point(is_own, moved, Duration::from_secs(5)));
    }

    #[test]
    fn what_is_seen_of_her_still_refuses_the_click() {
        assert!(keeps_point(|| true, || Ok(()), SHORT));
        assert!(keeps_point(|| true, || Err("no input".into()), SHORT));
    }

    #[test]
    fn a_point_on_another_app_costs_no_wait_and_no_extra_move() {
        assert!(!keeps_point(|| false, || panic!("the action moves the pointer itself"), SHORT));
    }
}
