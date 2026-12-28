//! Windows and X11 half of [`super`]: a program is the windows of one process.

use std::collections::BTreeMap;

use super::{simple, OpenProgram};
use crate::modules::features::computer_use::window_focus;

pub(super) type Handle = window_focus::Handle;

/// Owns the windows of every store app of Windows, the calculator among them: only the title tells them apart.
const SHARED_HOST: &str = "applicationframehost";

pub(super) fn programs(own_pid: u32) -> Result<Vec<OpenProgram>, String> {
    let windows: Vec<_> = window_focus::closable()?.into_iter().filter(|(_, window)| window.pid != own_pid).collect();
    let names = super::process_names(&windows.iter().map(|(_, window)| window.pid).collect::<Vec<_>>())?;
    let descriptions = descriptions();
    let mut programs: BTreeMap<(u32, String), OpenProgram> = BTreeMap::new();
    for (handle, window) in windows {
        let process = names.get(&window.pid).filter(|name| simple(name) != SHARED_HOST);
        let app = if window.app.is_empty() { descriptions.get(&window.pid).cloned().unwrap_or_default() } else { window.app };
        let (key, name, window_name) = match process {
            Some(process) => (String::new(), process.clone(), app),
            None => (window.title.clone(), window.title.clone(), window.title),
        };
        programs.entry((window.pid, key)).or_insert_with(|| OpenProgram { name, window_name, handles: Vec::new() }).handles.push(handle);
    }
    Ok(programs.into_values().collect())
}

/// "Google Chrome" for `chrome.exe`, as `action=window` shows it.
fn descriptions() -> BTreeMap<u32, String> {
    let windows = xcap::Window::all().unwrap_or_default();
    windows.iter().filter_map(|window| Some((window.pid().ok()?, window.app_name().ok()?))).collect()
}

pub(super) fn ask_to_quit(handle: &Handle) -> Result<(), String> {
    window_focus::close(handle)
}
