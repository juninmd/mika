//! Puts "that one is you" before a vision prompt (`character::self_image`): the avatar is on the same
//! desktop the model reads. The prompt stays last, so the output format it asks for still rules.

use std::sync::OnceLock;

use tauri::{AppHandle, Manager};

use crate::config::store::ConfigStore;
use crate::modules::features::character::self_image::{self, WindowBox};

static APP: OnceLock<AppHandle> = OnceLock::new();

pub(super) fn arm(app: AppHandle) {
    let _ = APP.set(app);
}

/// Origin and size, in physical pixels.
type Area = ((i32, i32), (u32, u32));

/// The part of the monitor the window covers, 0-1000. `None` when it is not on that monitor.
fn box_on_monitor(window: Area, monitor: Area) -> Option<[u32; 4]> {
    let side = |at: i32, len: u32, origin: i32, size: u32| {
        let scaled = |edge: i64| ((edge - i64::from(origin)) * 1000 / i64::from(size.max(1))).clamp(0, 1000) as u32;
        (scaled(at.into()), scaled(i64::from(at) + i64::from(len)))
    };
    let (x0, x1) = side(window.0 .0, window.1 .0, monitor.0 .0, monitor.1 .0);
    let (y0, y1) = side(window.0 .1, window.1 .1, monitor.0 .1, monitor.1 .1);
    (x0 < x1 && y0 < y1).then_some([x0, y0, x1, y1])
}

/// Where her window is in the captured frames. From Tauri, not xcap: on Windows xcap leaves out every
/// window of its own process. `None` when hidden, minimized or on a system that does not tell (Wayland).
fn main_window_box() -> Option<WindowBox> {
    let app = APP.get()?;
    let window = app.get_webview_window("main")?;
    if !window.is_visible().ok()? || window.is_minimized().ok()? {
        return None;
    }
    let monitor = window.current_monitor().ok()??;
    let (at, size) = crate::free_stage::stage_bounds(app, &window)?;
    let (origin, logical) = (monitor.position(), monitor.position().to_logical::<i32>(monitor.scale_factor()));
    let area = box_on_monitor(((at.x, at.y), (size.width, size.height)), ((origin.x, origin.y), (monitor.size().width, monitor.size().height)))?;
    Some((crate::capture::frame_of_monitor((origin.x, origin.y), (logical.x, logical.y))?, area))
}

fn with_note(store: &ConfigStore, prompt: &str, window: Option<WindowBox>) -> String {
    let note = self_image::recognition_note(store, window);
    if note.trim().is_empty() {
        return prompt.to_string();
    }
    format!("{}\n\n## Your task\n{prompt}", note.trim())
}

/// For frames of `capture_screen_frames`, of which the model gets the first `image_count`.
pub(super) fn screen_prompt(store: &ConfigStore, prompt: &str, image_count: usize) -> String {
    with_note(store, prompt, main_window_box().filter(|(image, _)| *image < image_count))
}

/// For a crop or an image that did not come from the screen: she may be in it, but not at a known place.
pub(super) fn image_prompt(store: &ConfigStore, prompt: &str) -> String {
    with_note(store, prompt, None)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn her_window_is_measured_inside_the_monitor_it_is_on() {
        let second = ((1920, 0), (1920, 1080));
        assert_eq!(box_on_monitor(((3360, 540), (480, 540)), second), Some([750, 500, 1000, 1000]));
        assert_eq!(box_on_monitor(((3600, -108), (480, 540)), second), Some([875, 0, 1000, 400]), "partly outside");
        assert_eq!(box_on_monitor(((0, 0), (480, 540)), second), None, "on the other monitor");
    }
}
