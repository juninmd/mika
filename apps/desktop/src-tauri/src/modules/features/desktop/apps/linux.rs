//! `.desktop` files of the XDG menu (freedesktop.org Desktop Entry Specification).

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};

use super::{InstalledApp, OpenWith};

const SYSTEM_DATA_DIRS: &str = "/usr/local/share:/usr/share";
/// Often missing from `XDG_DATA_DIRS` of an app that did not start from the menu.
const PACKAGE_DATA_DIRS: [&str; 2] = ["/var/lib/flatpak/exports/share", "/var/lib/snapd/desktop"];
/// Programs that only start another one: their name says nothing about the app.
const WRAPPERS: [&str; 4] = ["env", "sh", "flatpak", "snap"];

#[cfg_attr(test, allow(dead_code))]
pub(super) fn system_apps() -> Vec<InstalledApp> {
    let locale = sys_locale::get_locale().unwrap_or_default().replace('-', "_");
    read_menu(&data_dirs(), &locale)
}

#[cfg_attr(test, allow(dead_code))]
fn data_dirs() -> Vec<PathBuf> {
    let var = |name: &str| std::env::var(name).ok().filter(|value| !value.is_empty());
    let home = std::env::var_os("HOME").map(PathBuf::from).unwrap_or_default();
    let own = var("XDG_DATA_HOME").map_or_else(|| home.join(".local/share"), PathBuf::from);
    let shared = var("XDG_DATA_DIRS").unwrap_or_else(|| SYSTEM_DATA_DIRS.into());
    let mut dirs = vec![own.clone(), own.join("flatpak/exports/share")];
    dirs.extend(std::env::split_paths(&shared));
    dirs.extend(PACKAGE_DATA_DIRS.map(PathBuf::from));
    dirs
}

/// The first folder that has an id wins, also when its entry hides the app.
fn read_menu(data_dirs: &[PathBuf], locale: &str) -> Vec<InstalledApp> {
    let mut seen = HashSet::new();
    let mut apps = Vec::new();
    for root in data_dirs.iter().map(|dir| dir.join("applications")) {
        let mut files = Vec::new();
        desktop_files(&root, 0, &mut files);
        files.sort();
        for file in files {
            let id = file.strip_prefix(&root).unwrap_or(&file).with_extension("").to_string_lossy().replace('/', "-");
            if seen.insert(id.clone()) {
                apps.extend(std::fs::read_to_string(&file).ok().and_then(|text| parse_entry(&text, &id, locale)));
            }
        }
    }
    apps
}

fn desktop_files(dir: &Path, depth: u8, files: &mut Vec<PathBuf>) {
    for path in std::fs::read_dir(dir).into_iter().flatten().flatten().map(|entry| entry.path()) {
        if path.is_dir() && depth < 2 {
            desktop_files(&path, depth + 1, files);
        } else if path.extension().is_some_and(|ext| ext == "desktop") {
            files.push(path);
        }
    }
}

fn parse_entry(text: &str, id: &str, locale: &str) -> Option<InstalledApp> {
    let keys: HashMap<&str, &str> = text
        .lines()
        .skip_while(|line| line.trim() != "[Desktop Entry]")
        .skip(1)
        .take_while(|line| !line.starts_with('['))
        .filter_map(|line| line.split_once('='))
        .map(|(key, value)| (key.trim(), value.trim()))
        .collect();
    let is = |key: &str| keys.get(key) == Some(&"true");
    let terminal = is("Terminal") || keys.get("Categories").is_some_and(|all| all.split(';').any(|one| one == "TerminalEmulator"));
    if keys.get("Type") != Some(&"Application") || is("NoDisplay") || is("Hidden") || terminal {
        return None;
    }
    let command = parse_exec(keys.get("Exec")?);
    let program = program_of(&command)?;
    Some(InstalledApp { names: names(&keys, id, &program, locale), program, open: OpenWith::Command(command) })
}

fn names(keys: &HashMap<&str, &str>, id: &str, program: &str, locale: &str) -> Vec<String> {
    let language = locale.split('_').next().unwrap_or_default();
    let shown = [format!("Name[{locale}]"), format!("Name[{language}]"), "Name".into()].iter().find_map(|key| keys.get(key.as_str()).copied());
    let mut others: Vec<&str> = keys.iter().filter(|(key, _)| key.starts_with("Name") || key.starts_with("GenericName")).map(|(_, value)| *value).collect();
    others.sort_unstable();
    let program = Some(program).filter(|name| !WRAPPERS.contains(name));
    let mut names: Vec<String> = Vec::new();
    for name in shown.into_iter().chain(others).chain(program).chain([id]) {
        if !name.is_empty() && !names.iter().any(|known| known == name) {
            names.push(name.into());
        }
    }
    names
}

/// `Exec` into program and arguments: quotes and escapes resolved, field codes (`%U`, `%f`…) dropped,
/// since Mika opens the app with no file.
fn parse_exec(exec: &str) -> Vec<String> {
    let mut args = Vec::new();
    let (mut current, mut started, mut quoted) = (String::new(), false, false);
    let mut chars = exec.chars();
    while let Some(c) = chars.next() {
        match c {
            '"' => (quoted, started) = (!quoted, true),
            '\\' if quoted => current.extend(chars.next()),
            '%' if !quoted => match chars.next() {
                Some('%') => current.push('%'),
                _ => continue,
            },
            c if c.is_whitespace() && !quoted => {
                if started || !current.is_empty() {
                    args.push(std::mem::take(&mut current));
                }
                started = false;
            }
            c => current.push(c),
        }
    }
    if started || !current.is_empty() {
        args.push(current);
    }
    args
}

/// The real program, past `env NAME=value`.
fn program_of(command: &[String]) -> Option<String> {
    let base = |arg: &String| arg.rsplit('/').next().unwrap_or(arg).to_string();
    let first = base(command.first()?);
    if first != "env" {
        return Some(first);
    }
    command.iter().skip(1).find(|arg| !arg.contains('=') && !arg.starts_with('-')).map(base)
}

#[cfg(test)]
#[path = "linux_tests.rs"]
mod tests;
