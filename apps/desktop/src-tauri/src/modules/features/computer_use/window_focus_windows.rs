//! Win32 half of [`super`]: listing the top-level windows and bringing one to the front.

use serde_json::Value;
use windows::core::BOOL;
use windows::Win32::Foundation::{HWND, LPARAM, POINT};
use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED};
use windows::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GetAncestor, GetForegroundWindow, GetShellWindow, GetWindowLongPtrW, GetWindowTextW, GetWindowThreadProcessId,
    IsIconic, IsWindowVisible, SetForegroundWindow, ShowWindow, WindowFromPoint, GA_ROOT, GWL_EXSTYLE, SW_RESTORE, WS_EX_NOACTIVATE,
    WS_EX_TOOLWINDOW, WS_EX_TRANSPARENT,
};

use super::{OpenWindow, Target};

pub type Handle = HWND;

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

fn is_on_screen(hwnd: HWND) -> bool {
    let style = unsafe { GetWindowLongPtrW(hwnd, GWL_EXSTYLE) } as u32;
    let overlay = style & (WS_EX_TOOLWINDOW.0 | WS_EX_NOACTIVATE.0 | WS_EX_TRANSPARENT.0) != 0;
    !overlay && !unsafe { IsIconic(hwnd) }.as_bool() && !is_cloaked(hwnd) && hwnd != unsafe { GetShellWindow() }
}

unsafe extern "system" fn collect(hwnd: HWND, lparam: LPARAM) -> BOOL {
    let found = unsafe { &mut *(lparam.0 as *mut Vec<HWND>) };
    if unsafe { IsWindowVisible(hwnd) }.as_bool() {
        found.push(hwnd);
    }
    BOOL(1)
}

pub fn windows_front_to_back() -> Result<(Vec<Handle>, Vec<OpenWindow>), Value> {
    let mut handles: Vec<HWND> = Vec::new();
    let _ = unsafe { EnumWindows(Some(collect), LPARAM(&mut handles as *mut _ as isize)) };
    let windows = handles
        .iter()
        .map(|&hwnd| OpenWindow { title: window_title(hwnd), app: String::new(), pid: window_pid(hwnd), on_screen: is_on_screen(hwnd) })
        .collect();
    Ok((handles, windows))
}

pub fn foreground() -> Option<Target> {
    let hwnd = unsafe { GetForegroundWindow() };
    (!hwnd.0.is_null()).then(|| Target { handle: hwnd, title: window_title(hwnd), pid: window_pid(hwnd) })
}

pub fn foreground_pid() -> Option<u32> {
    foreground().map(|front| front.pid).filter(|pid| *pid != 0)
}

pub fn pid_at(x: i32, y: i32) -> Option<u32> {
    let hwnd = unsafe { WindowFromPoint(POINT { x, y }) };
    (!hwnd.0.is_null()).then(|| window_pid(hwnd)).filter(|pid| *pid != 0)
}

pub fn belongs_to_window(x: i32, y: i32, target: &Target) -> bool {
    let at_point = unsafe { WindowFromPoint(POINT { x, y }) };
    !at_point.0.is_null() && unsafe { GetAncestor(at_point, GA_ROOT) } == target.handle
}

pub fn cannot_focus() -> Option<&'static str> {
    None
}

/// Windows only lets a process take the foreground right after user input; a synthetic Alt tap
/// counts as input, so the second attempt succeeds where the first is refused.
pub fn bring_to_front(target: &Target) -> bool {
    let hwnd = target.handle;
    unsafe {
        if IsIconic(hwnd).as_bool() {
            let _ = ShowWindow(hwnd, SW_RESTORE);
        }
        if GetForegroundWindow() == hwnd {
            return true;
        }
        if !SetForegroundWindow(hwnd).as_bool() {
            use enigo::{Direction, Enigo, Key, Keyboard, Settings};
            if let Ok(mut enigo) = Enigo::new(&Settings::default()) {
                let _ = enigo.key(Key::Alt, Direction::Click);
            }
            let _ = SetForegroundWindow(hwnd);
        }
        GetForegroundWindow() == hwnd
    }
}
