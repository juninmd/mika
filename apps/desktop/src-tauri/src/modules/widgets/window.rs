//! Where the cards are drawn: beside Mika, never over her, never taking the keyboard from the app the
//! owner is using. Wayland ignores positions, so there the compositor decides.

use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize, WebviewWindow};

use crate::windows::{MAIN, WIDGETS, WIDGETS_WIDTH};

const GAP: i32 = 8;
const MIN_HEIGHT: f64 = 40.0;
/// The rest scrolls inside the window.
const MAX_FRACTION: f64 = 0.8;

#[derive(Debug, Clone, Copy, PartialEq)]
struct Rect {
    x: i32,
    y: i32,
    width: i32,
    height: i32,
}

impl Rect {
    fn new(position: PhysicalPosition<i32>, size: PhysicalSize<u32>) -> Self {
        Self { x: position.x, y: position.y, width: size.width as i32, height: size.height as i32 }
    }

    fn right(self) -> i32 {
        self.x + self.width
    }

    fn bottom(self) -> i32 {
        self.y + self.height
    }

    fn contains(self, x: i32, y: i32) -> bool {
        (self.x..self.right()).contains(&x) && (self.y..self.bottom()).contains(&y)
    }
}

/// Left of Mika, or right of her when she is against that edge, or the top right corner when she is
/// hidden or there is no room on either side. In physical pixels, inside `area` (the work area).
fn place(mika: Option<Rect>, area: Rect, (width, height): (i32, i32)) -> (i32, i32) {
    let corner = (area.right() - width - GAP, area.y + GAP);
    let Some(mika) = mika else { return corner };
    let x = if mika.x - GAP - width >= area.x {
        mika.x - GAP - width
    } else if mika.right() + GAP + width <= area.right() {
        mika.right() + GAP
    } else {
        return corner;
    };
    (x, mika.y.min(area.bottom() - height).max(area.y))
}

fn mika(app: &AppHandle) -> Option<(WebviewWindow, Rect)> {
    let main = app.get_webview_window(MAIN)?;
    let seen = main.is_visible().unwrap_or(false) && !main.is_minimized().unwrap_or(false);
    let rect = Rect::new(main.outer_position().ok()?, main.outer_size().ok()?);
    seen.then_some((main, rect))
}

fn arrange(app: &AppHandle, window: &WebviewWindow) {
    let mika = mika(app);
    let monitor = mika.as_ref().and_then(|(main, _)| main.current_monitor().ok().flatten()).or_else(|| app.primary_monitor().ok().flatten());
    let (Some(monitor), Ok(size)) = (monitor, window.outer_size()) else { return };
    let work = monitor.work_area();
    let area = Rect::new(work.position, work.size);
    let (x, y) = place(mika.map(|(_, rect)| rect), area, (size.width as i32, size.height as i32));
    let _ = window.set_position(PhysicalPosition::new(x, y));
}

/// Shows or hides the window for what is on the board. `keyboard`: a card has a field to type in.
/// Showing goes first without focus, so the app in front keeps it until the owner clicks a card.
pub(super) fn sync(app: &AppHandle, wanted: bool, keyboard: bool) {
    let existing = app.get_webview_window(WIDGETS);
    if !wanted {
        if let Some(window) = existing {
            let _ = window.hide();
        }
        return;
    }
    let window = match existing.map_or_else(|| crate::windows::create_widgets(app), Ok) {
        Ok(window) => window,
        Err(error) => return log::warn!("widgets: the window did not open: {error}"),
    };
    if !window.is_visible().unwrap_or(false) {
        let _ = window.set_focusable(false);
        arrange(app, &window);
        let _ = window.show();
    }
    let _ = window.set_focusable(keyboard);
}

/// The renderer measured its cards (logical pixels).
pub(super) fn resize(app: &AppHandle, height: f64) {
    let Some(window) = app.get_webview_window(WIDGETS) else { return };
    let scale = window.scale_factor().unwrap_or(1.0);
    let limit = window.current_monitor().ok().flatten().map_or(f64::MAX, |m| f64::from(m.work_area().size.height) / scale * MAX_FRACTION);
    let height = height.max(MIN_HEIGHT).min(limit);
    let _ = window.set_size(tauri::LogicalSize::new(WIDGETS_WIDTH, height));
    arrange(app, &window);
}

pub(super) fn close(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(WIDGETS) {
        let _ = window.destroy();
    }
}

/// Hides the cards if they are over a point, and says whether they have to stay away for a moment: also
/// when they are not on screen yet, since the card of that very click may be about to show.
pub(super) fn step_aside(app: &AppHandle, x: i32, y: i32) -> bool {
    let Some(window) = app.get_webview_window(WIDGETS).filter(|window| window.is_visible().unwrap_or(false)) else { return true };
    let (Ok(position), Ok(size)) = (window.outer_position(), window.outer_size()) else { return true };
    let covers = Rect::new(position, size).contains(x, y);
    if covers {
        let _ = window.hide();
        // A getter waits for the main thread, and with it for the `hide` queued before.
        let _ = window.is_visible();
    }
    covers
}

#[cfg(test)]
mod tests {
    use super::*;

    const AREA: Rect = Rect { x: 0, y: 30, width: 1920, height: 1010 };
    const CARD: (i32, i32) = (360, 200);

    fn mika_at(x: i32, y: i32) -> Option<Rect> {
        Some(Rect { x, y, width: 400, height: 640 })
    }

    #[test]
    fn the_cards_sit_beside_her_on_the_side_that_has_room() {
        assert_eq!(place(mika_at(1500, 300), AREA, CARD), (1132, 300));
        assert_eq!(place(mika_at(0, 300), AREA, CARD), (408, 300));
    }

    #[test]
    fn with_her_hidden_or_no_room_they_go_to_the_corner() {
        assert_eq!(place(None, AREA, CARD), (1552, 38));
        let wide = Some(Rect { x: 100, y: 100, width: 1700, height: 800 });
        assert_eq!(place(wide, AREA, CARD), (1552, 38));
    }

    /// Dragged half out of the screen she keeps her cards readable.
    #[test]
    fn they_never_leave_the_work_area() {
        assert_eq!(place(mika_at(1500, 1000), AREA, CARD).1, 840);
        assert_eq!(place(mika_at(1500, -200), AREA, CARD).1, 30);
        let second_screen = Rect { x: -1920, ..AREA };
        assert_eq!(place(mika_at(-1920, 300), second_screen, CARD).0, -1512);
    }
}
