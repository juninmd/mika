//! Showing the cards without taking the keyboard from the app in front.

use tauri::WebviewWindow;

/// `keyboard`: a card has a field to type in, so a click may bring the window to the front.
#[cfg(not(target_os = "windows"))]
pub(super) fn show(window: &WebviewWindow, keyboard: bool, arrange: impl FnOnce()) {
    if !window.is_visible().unwrap_or(false) {
        let _ = window.set_focusable(false);
        arrange();
        let _ = window.show();
    }
    let _ = window.set_focusable(keyboard);
}

#[cfg(not(target_os = "windows"))]
pub(super) fn hide(window: &WebviewWindow) {
    let _ = window.hide();
}

#[cfg(target_os = "windows")]
pub(super) use native::{hide, show};

/// tao ends both `show` and `set_focusable` with `ShowWindow(SW_SHOW)`, which activates the window. It
/// also skips a `hide` when it did not do the showing, so all three are done here.
#[cfg(target_os = "windows")]
mod native {
    use super::WebviewWindow;
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{
        GetWindowLongPtrW, SetWindowLongPtrW, ShowWindow, GWL_EXSTYLE, SW_HIDE, SW_SHOWNOACTIVATE, WS_EX_NOACTIVATE,
    };

    fn handle(window: &WebviewWindow) -> Option<HWND> {
        window.hwnd().ok().map(|handle| HWND(handle.0))
    }

    pub(in crate::modules::widgets) fn show(window: &WebviewWindow, keyboard: bool, arrange: impl FnOnce()) {
        let Some(hwnd) = handle(window) else { return };
        let never_active = WS_EX_NOACTIVATE.0 as isize;
        // SAFETY: the handle belongs to a live window of this process; a closed one only makes these fail.
        unsafe {
            let style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            let wanted = if keyboard { style & !never_active } else { style | never_active };
            if wanted != style {
                SetWindowLongPtrW(hwnd, GWL_EXSTYLE, wanted);
            }
        }
        if !window.is_visible().unwrap_or(false) {
            arrange();
            // SAFETY: as above.
            let _ = unsafe { ShowWindow(hwnd, SW_SHOWNOACTIVATE) };
        }
    }

    pub(in crate::modules::widgets) fn hide(window: &WebviewWindow) {
        if let Some(hwnd) = handle(window) {
            // SAFETY: as in `show`.
            let _ = unsafe { ShowWindow(hwnd, SW_HIDE) };
        }
    }
}
