//! macOS half of [`super`]. It lists the apps and not their windows, whose names need the screen recording
//! permission and which leave out what is minimized or in another space.

use objc2_app_kit::{NSApplicationActivationPolicy, NSRunningApplication, NSWorkspace};

use super::OpenProgram;

pub(super) type Handle = u32;

pub(super) fn programs(own_pid: u32) -> Result<Vec<OpenProgram>, String> {
    let running = NSWorkspace::sharedWorkspace().runningApplications();
    let apps: Vec<(u32, String)> = running
        .iter()
        .filter(|app| app.activationPolicy() == NSApplicationActivationPolicy::Regular)
        .filter_map(|app| Some((u32::try_from(app.processIdentifier()).ok()?, app.localizedName().map(|name| name.to_string()).unwrap_or_default())))
        .filter(|(pid, _)| *pid != own_pid)
        .collect();
    let names = super::process_names(&apps.iter().map(|(pid, _)| *pid).collect::<Vec<_>>())?;
    Ok(apps.into_iter().map(|(pid, name)| OpenProgram { name: names.get(&pid).unwrap_or(&name).clone(), window_name: name, handles: vec![pid] }).collect())
}

pub(super) fn ask_to_quit(pid: &Handle) -> Result<(), String> {
    let pid = i32::try_from(*pid).map_err(|error| error.to_string())?;
    let app = NSRunningApplication::runningApplicationWithProcessIdentifier(pid).ok_or("it is not running any more")?;
    if app.terminate() { Ok(()) } else { Err("it refused to quit".into()) }
}
