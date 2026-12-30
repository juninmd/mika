//! Moves the avatar window with the mouse, from the press the page saw until the button is let go.
//!
//! Windows has a move loop of its own, meant for windows with a title bar: a window let go above the top of
//! the screen is pushed back down, and one taken to an edge is maximized or fills half of the screen. Her
//! window has a see-through margin ([`crate::free_stage`]), so that kept her 160 px away from the top and,
//! with the pointer at the edge, left her stuck in a maximized window. There she follows the pointer here.

use tauri::AppHandle;

#[cfg(not(target_os = "windows"))]
pub fn start(app: &AppHandle) -> Result<(), String> {
    use tauri::Manager;
    let window = app.get_webview_window(crate::windows::MAIN).ok_or("janela principal não existe")?;
    window.start_dragging().map_err(|e| e.to_string())
}

#[cfg(target_os = "windows")]
pub fn start(app: &AppHandle) -> Result<(), String> {
    use tauri::Manager;
    let window = app.get_webview_window(crate::windows::MAIN).ok_or("janela principal não existe")?;
    if crate::fullscreen::is_fullscreen(app).unwrap_or(false) {
        return Ok(());
    }
    let handle = window.hwnd().map_err(|e| e.to_string())?;
    native::follow_pointer(handle.0 as isize)
}

/// Where the pointer holds the window, as fractions of its size: a monitor with another scale resizes the
/// window on the way, and the hand stays on the same part of her.
#[cfg(any(target_os = "windows", test))]
#[derive(Clone, Copy)]
struct Grip {
    x: f64,
    y: f64,
}

#[cfg(any(target_os = "windows", test))]
impl Grip {
    fn new(pointer: (i32, i32), corner: (i32, i32), size: (i32, i32)) -> Self {
        let part = |pointer: i32, corner: i32, size: i32| f64::from(pointer - corner) / f64::from(size.max(1));
        Self { x: part(pointer.0, corner.0, size.0), y: part(pointer.1, corner.1, size.1) }
    }

    /// The top left corner of the window for the pointer to be where it holds it.
    fn corner(self, pointer: (i32, i32), size: (i32, i32)) -> (i32, i32) {
        let side = |pointer: i32, part: f64, size: i32| pointer - (part * f64::from(size)).round() as i32;
        (side(pointer.0, self.x, size.0), side(pointer.1, self.y, size.1))
    }
}

#[cfg(target_os = "windows")]
mod native {
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::time::Duration;

    use windows::Win32::Foundation::{HWND, POINT, RECT};
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON, VK_RBUTTON};
    use windows::Win32::UI::WindowsAndMessaging::{
        GetCursorPos, GetSystemMetrics, GetWindowRect, SetWindowPos, SM_SWAPBUTTON, SWP_NOACTIVATE, SWP_NOOWNERZORDER, SWP_NOSIZE, SWP_NOZORDER,
    };

    use super::Grip;

    /// Faster than a 120 Hz screen.
    const STEP: Duration = Duration::from_millis(7);
    static HELD: AtomicBool = AtomicBool::new(false);

    /// The state of the physical button, which the owner may have swapped.
    fn button_is_down() -> bool {
        // SAFETY: both only read the state of the system.
        unsafe {
            let button = if GetSystemMetrics(SM_SWAPBUTTON) != 0 { VK_RBUTTON } else { VK_LBUTTON };
            GetAsyncKeyState(i32::from(button.0)) < 0
        }
    }

    fn pointer() -> windows::core::Result<(i32, i32)> {
        let mut at = POINT::default();
        // SAFETY: `at` outlives the call.
        unsafe { GetCursorPos(&mut at) }?;
        Ok((at.x, at.y))
    }

    fn bounds(window: HWND) -> windows::core::Result<((i32, i32), (i32, i32))> {
        let mut rect = RECT::default();
        // SAFETY: `rect` outlives the call; a closed window only makes it fail.
        unsafe { GetWindowRect(window, &mut rect) }?;
        Ok(((rect.left, rect.top), (rect.right - rect.left, rect.bottom - rect.top)))
    }

    fn follow(window: HWND) -> windows::core::Result<()> {
        let mut last = pointer()?;
        let (corner, size) = bounds(window)?;
        let grip = Grip::new(last, corner, size);
        while button_is_down() {
            std::thread::sleep(STEP);
            let now = pointer()?;
            if now == last {
                continue;
            }
            last = now;
            let (x, y) = grip.corner(now, bounds(window)?.1);
            // SAFETY: a closed window only makes it fail, and that ends the drag.
            unsafe { SetWindowPos(window, None, x, y, 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOOWNERZORDER | SWP_NOACTIVATE) }?;
        }
        Ok(())
    }

    /// Off the main thread, which has to answer each move.
    pub(super) fn follow_pointer(window: isize) -> Result<(), String> {
        if HELD.swap(true, Ordering::AcqRel) {
            return Ok(());
        }
        let run = move || {
            if let Err(error) = follow(HWND(window as *mut _)) {
                log::warn!("the drag of the avatar window ended early: {error}");
            }
            HELD.store(false, Ordering::Release);
        };
        std::thread::Builder::new().name("window-drag".into()).spawn(run).map(drop).map_err(|error| {
            HELD.store(false, Ordering::Release);
            error.to_string()
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SIZE: (i32, i32) = (880, 960);

    #[test]
    fn she_goes_with_the_hand_past_the_top_of_the_screen() {
        let grip = Grip::new((960, 484), (520, 36), SIZE);
        assert_eq!(grip.corner((960, 484), SIZE), (520, 36), "nothing jumps when the drag starts");
        assert_eq!(grip.corner((960, 300), SIZE), (520, -148));
        assert_eq!(grip.corner((-300, 300), SIZE), (-740, -148), "a monitor to the left");
    }

    #[test]
    fn a_monitor_with_another_scale_keeps_the_hand_on_the_same_part_of_her() {
        let grip = Grip::new((960, 516), (520, 36), SIZE);
        assert_eq!(grip.corner((2000, 1000), (1320, 1440)), (1340, 280));
    }
}
