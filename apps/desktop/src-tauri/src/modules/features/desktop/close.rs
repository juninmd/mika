//! `action=close`: asks an open program to quit the way its own close button does, so one with unsaved
//! work still asks about it. Never by force, and only programs with a window: a service of the system is
//! not something the owner has "open". Windows and Linux are asked window by window (`close_by_window.rs`), macOS app by app (`close_macos.rs`).

use serde_json::{json, Value};
use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System};

#[cfg(target_os = "macos")]
#[path = "close_macos.rs"]
mod os;
#[cfg(not(target_os = "macos"))]
#[path = "close_by_window.rs"]
mod os;

/// They have windows, and closing one takes the desktop with it.
const THE_DESKTOP_ITSELF: &[&str] = &["explorer", "finder", "dock", "gnome-shell", "plasmashell", "kwin_x11", "kwin_wayland", "xfce4-panel", "cinnamon"];

/// A program with a window. The process says one name (`chrome.exe`) and its windows another ("Google
/// Chrome"): both are in the lists the model reads.
#[derive(Debug, Clone)]
struct OpenProgram {
    name: String,
    window_name: String,
    handles: Vec<os::Handle>,
}

impl OpenProgram {
    fn is_called(&self, name: &str) -> bool {
        let name = simple(name);
        !name.is_empty() && [&self.name, &self.window_name].iter().any(|known| simple(known) == name)
    }
}

fn simple(name: &str) -> String {
    let name = name.trim().to_lowercase();
    name.strip_suffix(".exe").or(name.strip_suffix(".app")).map(str::to_string).unwrap_or(name)
}

/// What an "always allow" is about: this program and no other.
pub(crate) fn grant_target(target: &str) -> Option<String> {
    Some(simple(target)).filter(|name| !name.is_empty())
}

fn process_names(pids: &[u32]) -> Result<std::collections::HashMap<u32, String>, String> {
    let mut system = System::new().map_err(|error| format!("could not list the processes: {error}"))?;
    let wanted: Vec<Pid> = pids.iter().copied().map(Pid::from_u32).collect();
    system.refresh_processes_specifics(ProcessesToUpdate::Some(&wanted), true, ProcessRefreshKind::nothing());
    Ok(pids.iter().filter_map(|pid| Some((*pid, system.process(Pid::from_u32(*pid))?.name().to_string_lossy().into_owned()))).collect())
}

fn open_programs() -> Result<Vec<OpenProgram>, String> {
    let is_the_desktop = |program: &OpenProgram| [&program.name, &program.window_name].iter().any(|name| THE_DESKTOP_ITSELF.contains(&simple(name).as_str()));
    Ok(os::programs(std::process::id())?.into_iter().filter(|program| !is_the_desktop(program)).collect())
}

fn matching(programs: Vec<OpenProgram>, target: &str) -> Vec<OpenProgram> {
    // "calculator" on a computer in Portuguese: the app menu knows it is "Calculadora".
    let wanted = if programs.iter().any(|program| program.is_called(target)) { target.to_string() } else { super::launch_grant_target(target).unwrap_or_default() };
    programs.into_iter().filter(|program| program.is_called(&wanted)).collect()
}

/// The first of `names` that [`close`] would take. Reads the windows: not for the async threads.
pub(crate) fn first_closable(names: &[String]) -> Option<String> {
    let programs = open_programs().inspect_err(|error| log::info!("desktop close: {error}")).ok()?;
    names.iter().find(|name| programs.iter().any(|program| program.is_called(name))).cloned()
}

/// Which of `targets` are open now, by the names [`close`] takes. Reads the windows: not for the async threads.
pub(crate) fn which_are_open(targets: &[String]) -> Result<Vec<bool>, String> {
    let programs = open_programs()?;
    Ok(targets.iter().map(|target| !matching(programs.clone(), target).is_empty()).collect())
}

pub(super) fn close(target: &str) -> Value {
    if target.trim().is_empty() {
        return json!({ "success": false, "error": "target is required for action=close: the name of an open program", "errorCode": "invalid_args" });
    }
    let found = match open_programs() {
        Ok(programs) => matching(programs, target),
        Err(error) => return json!({ "success": false, "error": error, "errorCode": "not_supported" }),
    };
    let Some(name) = found.first().map(|program| program.name.clone()) else {
        return json!({ "success": false, "error": format!("no open program is called \"{target}\"; use action=process or action=window for the names"), "errorCode": "not_found" });
    };
    let asked: Vec<Result<(), String>> = found.iter().flat_map(|program| program.handles.iter().map(os::ask_to_quit)).collect();
    if let Some(Err(error)) = asked.iter().find(|_| asked.iter().all(Result::is_err)) {
        return json!({ "success": false, "error": error, "errorCode": "internal" });
    }
    json!({ "success": true, "data": { "asked": name, "note": "The program was asked to quit. It may still be open, asking the user about unsaved work." } })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn program(name: &str, window_name: &str) -> OpenProgram {
        OpenProgram { name: name.into(), window_name: window_name.into(), handles: Vec::new() }
    }

    fn open(names: &[&str]) -> Vec<OpenProgram> {
        names.iter().map(|name| program(name, "")).collect()
    }

    #[test]
    fn a_program_is_found_by_its_whole_name_however_the_system_writes_it() {
        assert_eq!(matching(open(&["chrome.exe", "code.exe", "chromedriver"]), "Chrome").iter().map(|p| p.name.as_str()).collect::<Vec<_>>(), ["chrome.exe"]);
        assert!(matching(open(&["chrome.exe"]), "chro").is_empty(), "half a name would close the wrong program");
        assert_eq!(matching(vec![program("chrome.exe", "Google Chrome")], "google chrome").len(), 1, "the name of the list of windows");
    }

    #[test]
    fn nothing_is_closed_without_a_name() {
        assert_eq!(close("  ")["errorCode"], "invalid_args");
        assert_eq!(close("um-programa-que-nao-existe")["success"], false);
    }
}
