//! macOS half of [`super`]. Titles and focus come from the Accessibility API; the order of the apps
//! on screen from the window server, which tells it to anyone.

use std::sync::mpsc;
use std::time::{Duration, Instant};

use dispatch2::DispatchQueue;
use objc2::MainThreadMarker;
use objc2_app_kit::{NSApplicationActivationPolicy, NSRunningApplication, NSWindow, NSWorkspace};
use objc2_core_foundation::{CFDictionary, CFNumber, CFRetained, CFString, CFType};
use objc2_core_graphics::{kCGWindowLayer, kCGWindowOwnerPID, CGDisplayBounds, CGMainDisplayID, CGWindowListCopyWindowInfo, CGWindowListOption};
use objc2_foundation::NSPoint;
use serde_json::Value;

use super::super::ax::{self, Element};
use super::{OpenWindow, Target};

pub type Handle = Element;

const FOCUS_TIMEOUT: Duration = Duration::from_millis(1000);
const FOCUS_POLL: Duration = Duration::from_millis(20);
const HIT_TIMEOUT: Duration = Duration::from_millis(1000);

fn pid_of(app: &NSRunningApplication) -> u32 {
    u32::try_from(app.processIdentifier()).unwrap_or(0)
}

type WindowInfo = CFDictionary<CFString, CFType>;

fn window_infos(options: CGWindowListOption, relative_to: u32) -> Vec<CFRetained<WindowInfo>> {
    let Some(windows) = CGWindowListCopyWindowInfo(options, relative_to) else { return Vec::new() };
    // SAFETY: documented as an array of dictionaries keyed by strings.
    unsafe { windows.cast_unchecked::<WindowInfo>() }.iter().collect()
}

fn number(window: &WindowInfo, key: &CFString) -> Option<i64> {
    window.get(key)?.downcast_ref::<CFNumber>()?.as_i64()
}

fn owner(window: &WindowInfo) -> Option<u32> {
    // SAFETY: constant of the framework.
    u32::try_from(number(window, unsafe { kCGWindowOwnerPID })?).ok()
}

/// Owners of the normal windows on screen, front to back.
fn stacking() -> Vec<u32> {
    let options = CGWindowListOption::OptionOnScreenOnly | CGWindowListOption::ExcludeDesktopElements;
    // SAFETY: constant of the framework.
    let layer = unsafe { kCGWindowLayer };
    window_infos(options, 0).iter().filter(|window| number(window, layer) == Some(0)).filter_map(|window| owner(window)).collect()
}

/// Number of the window a click at this point would reach. AppKit only answers on the main thread, and
/// counts the height from the bottom of the main screen.
fn window_number_at(x: i32, y: i32) -> Option<u32> {
    let (answer, number) = mpsc::channel();
    DispatchQueue::main().exec_async(move || {
        let Some(main_thread) = MainThreadMarker::new() else { return };
        let height = CGDisplayBounds(CGMainDisplayID()).size.height;
        let point = NSPoint::new(f64::from(x), height - f64::from(y));
        let _ = answer.send(NSWindow::windowNumberAtPoint_belowWindowWithWindowNumber(point, 0, main_thread));
    });
    u32::try_from(number.recv_timeout(HIT_TIMEOUT).ok()?).ok().filter(|number| *number != 0)
}

fn windows_of(app: &NSRunningApplication) -> Vec<(Handle, OpenWindow)> {
    let (pid, hidden) = (pid_of(app), app.isHidden());
    let name = app.localizedName().map(|name| name.to_string()).unwrap_or_default();
    let describe = |window: Element| {
        let on_screen = !hidden && !window.flag("AXMinimized");
        let title = Some(window.text("AXTitle")).filter(|title| !title.trim().is_empty()).unwrap_or_else(|| name.clone());
        (window, OpenWindow { title, app: name.clone(), pid, on_screen })
    };
    Element::app(pid).elements("AXWindows").into_iter().map(describe).collect()
}

pub fn windows_front_to_back() -> Result<(Vec<Handle>, Vec<OpenWindow>), Value> {
    ax::allowed()?;
    let order = stacking();
    let own = std::process::id();
    let mut apps: Vec<_> = NSWorkspace::sharedWorkspace()
        .runningApplications()
        .iter()
        // Asking Mika about her own windows from inside a call of hers would wait on herself.
        .filter(|app| app.activationPolicy() == NSApplicationActivationPolicy::Regular && pid_of(app) != own)
        .collect();
    apps.sort_by_key(|app| order.iter().position(|pid| *pid == pid_of(app)).unwrap_or(usize::MAX));
    Ok(apps.iter().flat_map(|app| windows_of(app)).unzip())
}

pub fn foreground_pid() -> Option<u32> {
    NSWorkspace::sharedWorkspace().frontmostApplication().map(|app| pid_of(&app)).filter(|pid| *pid != 0)
}

pub fn foreground() -> Option<Target> {
    let pid = foreground_pid().filter(|pid| *pid != std::process::id())?;
    let window = Element::app(pid).element("AXFocusedWindow")?;
    Some(Target { title: window.text("AXTitle"), handle: window, pid })
}

/// The window server decides who gets a click. Accessibility says nothing about a window of Mika's own, and
/// silence reads as "not hers": the click landed on her and was reported as done.
pub fn pid_at(x: i32, y: i32) -> Option<u32> {
    let hit = window_number_at(x, y).and_then(|number| owner(window_infos(CGWindowListOption::OptionIncludingWindow, number).first()?));
    hit.or_else(|| Element::at_point(x, y)?.pid())
}

pub fn belongs_to_window(x: i32, y: i32, target: &Target) -> bool {
    pid_at(x, y) == Some(target.pid)
}

pub fn cannot_focus() -> Option<&'static str> {
    None
}

/// The app may have another window in front, and the keys would go there. A dialog attached to the
/// window counts as the window.
fn has_the_keys(app: &Element, window: &Element) -> bool {
    let focused = app.element("AXFocusedWindow");
    app.flag("AXFrontmost") && focused.is_none_or(|focused| focused == *window || focused.element("AXParent").as_ref() == Some(window))
}

pub fn bring_to_front(target: &Target) -> bool {
    let app = Element::app(target.pid);
    if target.handle.flag("AXMinimized") {
        target.handle.set_flag("AXMinimized", false);
    }
    target.handle.perform("AXRaise");
    target.handle.set_flag("AXMain", true);
    app.set_flag("AXFrontmost", true);
    let started = Instant::now();
    while started.elapsed() < FOCUS_TIMEOUT {
        if has_the_keys(&app, &target.handle) {
            return true;
        }
        std::thread::sleep(FOCUS_POLL);
    }
    false
}
