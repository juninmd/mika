//! Win32 half of [`super`]: listing the top-level windows, waiting for one that is still opening,
//! and bringing it to the front.

use std::time::{Duration, Instant};

use serde_json::{json, Value};
use windows::core::BOOL;
use windows::Win32::Foundation::{HWND, LPARAM, POINT};
use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED};
use windows::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GetAncestor, GetClassNameW, GetForegroundWindow, GetWindowLongPtrW, GetWindowTextW, GetWindowThreadProcessId,
    IsIconic, IsWindowVisible, SetForegroundWindow, ShowWindow, WindowFromPoint, GA_ROOT, GWL_EXSTYLE, SW_RESTORE, WS_EX_NOACTIVATE,
    WS_EX_TOOLWINDOW, WS_EX_TRANSPARENT,
};

use super::{listed_titles, pick_default, pick_window, OpenWindow};

/// "Abre a calculadora e clica no 7": the store Calculator takes a second or two to show up.
const WINDOW_TIMEOUT: Duration = Duration::from_millis(3000);
const POLL: Duration = Duration::from_millis(150);

pub struct Target {
    pub hwnd: HWND,
    pub title: String,
}

fn window_pid(hwnd: HWND) -> u32 {
    let mut pid = 0u32;
    unsafe { GetWindowThreadProcessId(hwnd, Some(&mut pid)) };
    pid
}

fn window_title(hwnd: HWND) -> String {
    let mut buffer = [0u16; 512];
    let length = unsafe { GetWindowTextW(hwnd, &mut buffer) }.max(0) as usize;
    String::from_utf16_lossy(&buffer[..length])
}

fn is_cloaked(hwnd: HWND) -> bool {
    let mut cloaked = 0u32;
    let size = std::mem::size_of::<u32>() as u32;
    unsafe { DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, &mut cloaked as *mut u32 as *mut _, size) }.is_ok() && cloaked != 0
}

fn is_desktop(hwnd: HWND) -> bool {
    let mut buffer = [0u16; 32];
    let length = unsafe { GetClassNameW(hwnd, &mut buffer) }.max(0) as usize;
    matches!(String::from_utf16_lossy(&buffer[..length]).as_str(), "Progman" | "WorkerW")
}

fn is_on_screen(hwnd: HWND) -> bool {
    let style = unsafe { GetWindowLongPtrW(hwnd, GWL_EXSTYLE) } as u32;
    let overlay = style & (WS_EX_TOOLWINDOW.0 | WS_EX_NOACTIVATE.0 | WS_EX_TRANSPARENT.0) != 0;
    !overlay && !unsafe { IsIconic(hwnd) }.as_bool() && !is_cloaked(hwnd) && !is_desktop(hwnd)
}

unsafe extern "system" fn collect(hwnd: HWND, lparam: LPARAM) -> BOOL {
    let found = unsafe { &mut *(lparam.0 as *mut Vec<HWND>) };
    if unsafe { IsWindowVisible(hwnd) }.as_bool() {
        found.push(hwnd);
    }
    BOOL(1)
}

fn windows_front_to_back() -> (Vec<HWND>, Vec<OpenWindow>) {
    let mut handles: Vec<HWND> = Vec::new();
    let _ = unsafe { EnumWindows(Some(collect), LPARAM(&mut handles as *mut _ as isize)) };
    let windows = handles
        .iter()
        .map(|&hwnd| OpenWindow { title: window_title(hwnd), pid: window_pid(hwnd), on_screen: is_on_screen(hwnd) })
        .collect();
    (handles, windows)
}

pub fn titled_windows() -> Vec<OpenWindow> {
    windows_front_to_back().1
}

/// The open window whose title matches, waiting for an app that was just launched.
pub fn target(query: &str) -> Result<Target, Value> {
    let started = Instant::now();
    loop {
        let (handles, windows) = windows_front_to_back();
        if let Some(index) = pick_window(&windows, query, std::process::id()) {
            return Ok(Target { hwnd: handles[index], title: windows[index].title.clone() });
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
    let foreground = unsafe { GetForegroundWindow() };
    if !foreground.0.is_null() && window_pid(foreground) != std::process::id() {
        return Ok(Target { hwnd: foreground, title: window_title(foreground) });
    }
    let (handles, windows) = windows_front_to_back();
    pick_default(&windows, std::process::id())
        .map(|index| Target { hwnd: handles[index], title: windows[index].title.clone() })
        .ok_or_else(|| json!({ "success": false, "errorCode": "not_found", "error": "no window is open besides Mika herself" }))
}

/// Whether a real click at this point would land on `hwnd`, and not on something covering it.
pub fn belongs_to_window(x: i32, y: i32, hwnd: HWND) -> bool {
    let at_point = unsafe { WindowFromPoint(POINT { x, y }) };
    !at_point.0.is_null() && unsafe { GetAncestor(at_point, GA_ROOT) } == hwnd
}

impl Target {
    /// Windows only lets a process take the foreground right after user input; a synthetic Alt
    /// tap counts as input, so the second attempt succeeds where the first is refused.
    pub fn bring_to_front(&self) -> bool {
        unsafe {
            if IsIconic(self.hwnd).as_bool() {
                let _ = ShowWindow(self.hwnd, SW_RESTORE);
            }
            if GetForegroundWindow() == self.hwnd {
                return true;
            }
            if !SetForegroundWindow(self.hwnd).as_bool() {
                use enigo::{Direction, Enigo, Key, Keyboard, Settings};
                if let Ok(mut enigo) = Enigo::new(&Settings::default()) {
                    let _ = enigo.key(Key::Alt, Direction::Click);
                }
                let _ = SetForegroundWindow(self.hwnd);
            }
            GetForegroundWindow() == self.hwnd
        }
    }
}
