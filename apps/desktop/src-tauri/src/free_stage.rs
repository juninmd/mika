//! Free stage (`app.freeStage`): the avatar window grows a transparent margin on every side, so effects,
//! props and arms run past the area she lives in instead of being cut at its edge. The renderer keeps the
//! interface inside that area (the "stage"), and lets every click on empty glass through (`useClickThrough`).
//!
//! Same route as fullscreen and mini: the setting is the source of truth and the watcher applies it. Mini
//! and fullscreen have no margin; the geometry they give back on the way out does.

use std::sync::atomic::{AtomicBool, Ordering};

use serde_json::{json, Value};
use tauri::{AppHandle, LogicalSize, Manager, PhysicalPosition, PhysicalSize, WebviewWindow};

pub const CONFIG_PATH: &str = "app.freeStage";
const WIDTH_PATH: &str = "app.stageWidth";
const HEIGHT_PATH: &str = "app.stageHeight";

/// Mirrors `DESKTOP_RENDERER_EVENT_CHANNELS.WindowStage` (`packages/sdk/src/contracts/desktop-ipc-channels.ts`).
pub const EVENT: &str = "window:stage";

/// Margin on each side, in logical px. Shorter above and below: with the default area the window still
/// fits a 1080p monitor, where Windows and some Linux window managers cap its height.
const BLEED: (f64, f64) = (240.0, 160.0);
/// Windows caps a resizable window at the size of the desktop unless it is told otherwise.
const NO_LIMIT: LogicalSize<f64> = LogicalSize::new(16_000.0, 16_000.0);

pub type Bounds = (PhysicalPosition<i32>, PhysicalSize<u32>);

/// The normal geometry of the window (not the mini or fullscreen one) includes the margin.
static EXPANDED: AtomicBool = AtomicBool::new(false);

pub fn is_on() -> bool {
    expanded() && !crate::mini_mode::is_mini()
}

fn expanded() -> bool {
    EXPANDED.load(Ordering::Relaxed)
}

/// The margin the window has right now, in logical px.
fn bleed(expanded: bool, mini: bool, fullscreen: bool) -> (f64, f64) {
    if expanded && !mini && !fullscreen { BLEED } else { (0.0, 0.0) }
}

/// Moves every edge out by `by` physical px (in, when negative): the stage stays where it was on screen.
fn grow((at, size): Bounds, by: (i32, i32)) -> Bounds {
    let side = |len: u32, by: i32| (len as i32 + 2 * by).max(1) as u32;
    (PhysicalPosition::new(at.x - by.0, at.y - by.1), PhysicalSize::new(side(size.width, by.0), side(size.height, by.1)))
}

/// A stage of another size around the same centre.
fn resized((at, old): Bounds, size: PhysicalSize<u32>) -> Bounds {
    let shift = |old: u32, new: u32| (old as i32 - new as i32) / 2;
    (PhysicalPosition::new(at.x + shift(old.width, size.width), at.y + shift(old.height, size.height)), size)
}

fn physical(bleed: (f64, f64), scale: f64) -> (i32, i32) {
    ((bleed.0 * scale).round() as i32, (bleed.1 * scale).round() as i32)
}

fn main_window(app: &AppHandle) -> Result<WebviewWindow, String> {
    app.get_webview_window(crate::windows::MAIN).ok_or_else(|| "main window does not exist".to_string())
}

fn wanted(app: &AppHandle) -> bool {
    crate::state::config_store(app).ok().and_then(|store| store.get(CONFIG_PATH)).and_then(|value| value.as_bool()).unwrap_or(false)
}

/// The size the owner gave the stage by its corner.
fn saved_size(app: &AppHandle, scale: f64) -> Option<PhysicalSize<u32>> {
    let store = crate::state::config_store(app).ok()?;
    // 0 is "never resized".
    let side = |path: &str| store.get(path).and_then(|value| value.as_f64()).filter(|side| *side > 0.0);
    Some(LogicalSize::new(side(WIDTH_PATH)?, side(HEIGHT_PATH)?).to_physical(scale))
}

fn current(app: &AppHandle) -> (f64, f64) {
    bleed(expanded(), crate::mini_mode::is_mini(), crate::fullscreen::is_fullscreen(app).unwrap_or(false))
}

fn payload((x, y): (f64, f64)) -> Value {
    json!({ "bleedX": x, "bleedY": y })
}

/// `window-get-stage`.
pub fn state(app: &AppHandle) -> Value {
    payload(current(app))
}

/// Fullscreen is a parameter: the window only reports it once the system is done with the transition.
fn announce(app: &AppHandle, fullscreen: bool) {
    let margin = bleed(expanded(), crate::mini_mode::is_mini(), fullscreen);
    crate::shell_actions::notify(app, EVENT, payload(margin));
}

/// Where she is on screen: the window without the transparent margin.
pub fn stage_bounds(app: &AppHandle, window: &WebviewWindow) -> Option<Bounds> {
    let bounds = (window.outer_position().ok()?, window.outer_size().ok()?);
    let (x, y) = physical(current(app), window.scale_factor().ok()?);
    Some(grow(bounds, (-x, -y)))
}

/// Smallest window that still fits the smallest stage.
fn min_size(expanded: bool) -> LogicalSize<f64> {
    let (width, height) = crate::windows::AVATAR_MIN_SIZE;
    let (x, y) = bleed(expanded, false, false);
    LogicalSize::new(width + 2.0 * x, height + 2.0 * y)
}

/// The new size and the limits that go with it. A minimum above the size the window has makes the window
/// manager answer with that minimum, and on Linux the answer can land on top of the size asked for: going
/// up, the size comes first.
fn fit(window: &WebviewWindow, size: PhysicalSize<u32>) -> tauri::Result<()> {
    let minimum = Some(min_size(expanded()));
    window.set_max_size(expanded().then_some(NO_LIMIT))?;
    if window.inner_size()?.width < size.width {
        window.set_size(size)?;
        return window.set_min_size(minimum);
    }
    window.set_min_size(minimum)?;
    window.set_size(size)
}

fn put(window: &WebviewWindow, (position, size): Bounds) -> tauri::Result<()> {
    fit(window, size)?;
    window.set_position(position)
}

/// Gives the window its normal geometry, with or without the margin as the setting says. `bounds` is the
/// geometry of when [`EXPANDED`] was last right.
fn settle(app: &AppHandle, window: &WebviewWindow, bounds: Bounds) -> tauri::Result<()> {
    let (was, on) = (expanded(), wanted(app));
    let scale = window.scale_factor()?;
    let margin = physical(BLEED, scale);
    let mut stage = if was { grow(bounds, (-margin.0, -margin.1)) } else { bounds };
    if on && !was {
        if let Some(size) = saved_size(app, scale) {
            stage = resized(stage, size);
        }
    }
    EXPANDED.store(on, Ordering::Relaxed);
    put(window, if on { grow(stage, margin) } else { stage })
}

/// Mini mode is over: back to the geometry of before it, or to the default one when it was not known.
pub fn leave_mini(window: &WebviewWindow, before: Option<Bounds>) -> tauri::Result<()> {
    let app = window.app_handle();
    if let Some(bounds) = before {
        return settle(app, window, bounds);
    }
    let (width, height) = crate::windows::AVATAR_SIZE;
    let on = wanted(app);
    EXPANDED.store(on, Ordering::Relaxed);
    let (x, y) = bleed(on, false, false);
    let size = LogicalSize::new(width + 2.0 * x, height + 2.0 * y);
    fit(window, size.to_physical(window.scale_factor()?))?;
    window.center()
}

/// Applies the setting to the window. In mini or fullscreen it waits for the way out.
fn apply(app: &AppHandle) {
    if crate::mini_mode::is_mini() || crate::fullscreen::is_fullscreen(app).unwrap_or(false) || expanded() == wanted(app) {
        return;
    }
    let done = main_window(app).and_then(|window| {
        let bounds = window.outer_position().and_then(|at| Ok((at, window.inner_size()?))).map_err(|e| e.to_string())?;
        settle(app, &window, bounds).map_err(|e| e.to_string())
    });
    if let Err(error) = done {
        log::warn!("free stage not applied: {error}");
    }
    announce(app, false);
}

/// The mini window came or went.
pub fn on_mini(app: &AppHandle) {
    announce(app, false);
}

/// Tauri keeps the geometry of before fullscreen, margin included: only the renderer has to know.
pub fn on_fullscreen(app: &AppHandle, on: bool) {
    announce(app, on);
    if on || expanded() == wanted(app) {
        return;
    }
    // Switched while in fullscreen: the old geometry has to be back before it is measured.
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_millis(400)).await;
        apply(&app);
    });
}

/// Boot, before fullscreen and mini take their own geometry from this one.
pub fn restore(app: &AppHandle) {
    apply(app);
}

/// `window-set-stage-size`, from the corner she is resized by: the top left corner of the stage stays put.
/// Answers the size it settled on, which the window itself only shows a few frames later.
pub fn set_size(app: &AppHandle, width: f64, height: f64) -> Result<(f64, f64), String> {
    let window = main_window(app)?;
    let (x, y) = current(app);
    if x == 0.0 || !width.is_finite() || !height.is_finite() {
        return Err("the stage is not free right now".into());
    }
    let (min_width, min_height) = crate::windows::AVATAR_MIN_SIZE;
    let screen = window.current_monitor().ok().flatten().map(|m| m.size().to_logical::<f64>(m.scale_factor()));
    let limit = screen.unwrap_or(NO_LIMIT);
    let width = width.min(limit.width).max(min_width);
    let height = height.min(limit.height).max(min_height);
    window.set_size(LogicalSize::new(width + 2.0 * x, height + 2.0 * y)).map_err(|e| e.to_string())?;
    Ok((width, height))
}

pub fn spawn(app: &AppHandle) {
    let store = match crate::state::config_store(app) {
        Ok(store) => store,
        Err(error) => return log::error!("free stage: ConfigStore unavailable ({error}); the switch will do nothing"),
    };
    let app = app.clone();
    store.watch(Box::new(move |path, value| {
        if path != CONFIG_PATH || !value.is_boolean() {
            return;
        }
        // Outside the `set()` stack: moving the window inside the store callback would hold whoever saved.
        let app = app.clone();
        tauri::async_runtime::spawn(async move { apply(&app) });
    }));
}

#[cfg(test)]
mod tests {
    use super::*;

    const STAGE: Bounds = (PhysicalPosition::new(1500, 380), PhysicalSize::new(400, 640));

    #[test]
    fn the_margin_never_moves_her_on_screen() {
        let window = grow(STAGE, (240, 160));
        assert_eq!(window, (PhysicalPosition::new(1260, 220), PhysicalSize::new(880, 960)));
        assert_eq!(grow(window, (-240, -160)), STAGE, "switching off gives the same window back");
    }

    #[test]
    fn a_saved_size_opens_around_the_same_centre() {
        let (at, size) = resized(STAGE, PhysicalSize::new(600, 840));
        assert_eq!((at.x, at.y), (1400, 280));
        assert_eq!((size.width, size.height), (600, 840));
    }

    #[test]
    fn mini_and_fullscreen_have_no_margin() {
        assert_eq!(bleed(true, false, false), BLEED);
        for (expanded, mini, fullscreen) in [(false, false, false), (true, true, false), (true, false, true)] {
            assert_eq!(bleed(expanded, mini, fullscreen), (0.0, 0.0));
        }
    }

    /// Taller than the monitor, Windows and some window managers would shrink her on the way in.
    #[test]
    fn the_default_stage_with_its_margin_fits_a_full_hd_monitor() {
        assert!(crate::windows::AVATAR_SIZE.1 + 2.0 * BLEED.1 <= 1000.0);
    }
}
