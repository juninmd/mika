//! The apps installed on this computer, read from the system itself: `.desktop` files on Linux, the
//! Start menu on Windows, the Applications folders on macOS. `action=launch` opens only what is here,
//! so a name the model made up never reaches a process.
//!
//! Left out of the list, so Mika cannot open them: command interpreters and terminals (by what the app
//! declares, plus [`super::launch_target::is_blocked_executable`]) and, on Windows, uninstallers.

#[cfg(any(target_os = "linux", test))]
mod linux;
#[cfg(target_os = "macos")]
mod macos;
mod matching;
#[cfg(any(target_os = "windows", test))]
mod start_menu;
#[cfg(target_os = "windows")]
mod windows;

pub(super) use matching::{find, is_named_in, Found};

/// How the system opens an app. Nothing in it comes from the model.
#[derive(Debug, Clone, PartialEq, Eq)]
#[cfg_attr(not(any(target_os = "linux", test)), allow(dead_code))]
pub(super) enum OpenWith {
    /// Program and the arguments its own menu entry declares.
    Command(Vec<String>),
    /// Name the Windows shell resolves, or an application bundle on macOS.
    #[cfg_attr(target_os = "linux", allow(dead_code))]
    System(String),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct InstalledApp {
    /// The first is the one the menu shows; the others are the translations, the generic name, the
    /// program and the id, so the app is found in any language.
    pub names: Vec<String>,
    /// File name of the program, without folder.
    pub program: String,
    pub open: OpenWith,
}

impl InstalledApp {
    pub(super) fn label(&self) -> &str {
        self.names.first().map(String::as_str).unwrap_or(&self.program)
    }
}

/// Reading the menu can take seconds. A task woken by the turn just before (the card that says the app is
/// opening) waits in this very worker, where no other can take it, so the worker is handed over first.
fn off_the_worker<T>(read: impl FnOnce() -> T) -> T {
    use tokio::runtime::{Handle, RuntimeFlavor};
    match Handle::try_current() {
        Ok(runtime) if runtime.runtime_flavor() == RuntimeFlavor::MultiThread => tokio::task::block_in_place(read),
        _ => read(),
    }
}

/// Reading the menu again on every question of the same turn would be waste; a minute is short enough
/// to see an app the user has just installed.
#[cfg(not(test))]
pub(super) fn installed() -> std::sync::Arc<Vec<InstalledApp>> {
    use std::sync::{Arc, Mutex};
    use std::time::{Duration, Instant};
    static CACHE: Mutex<Option<(Instant, Arc<Vec<InstalledApp>>)>> = Mutex::new(None);
    const FRESH: Duration = Duration::from_secs(60);

    let mut cache = CACHE.lock().unwrap_or_else(|e| e.into_inner());
    if let Some((_, apps)) = cache.as_ref().filter(|(read_at, _)| read_at.elapsed() < FRESH) {
        return Arc::clone(apps);
    }
    let started = Instant::now();
    let apps = Arc::new(keep_openable(off_the_worker(system_apps)));
    log::info!("desktop: {} apps instalados, lidos em {} ms", apps.len(), started.elapsed().as_millis());
    *cache = Some((Instant::now(), Arc::clone(&apps)));
    apps
}

#[cfg(all(target_os = "linux", not(test)))]
use linux::system_apps;
#[cfg(all(target_os = "macos", not(test)))]
use macos::system_apps;
#[cfg(all(target_os = "windows", not(test)))]
use windows::system_apps;

fn keep_openable(apps: Vec<InstalledApp>) -> Vec<InstalledApp> {
    apps.into_iter().filter(|app| !app.names.is_empty() && !runs_commands(app)).collect()
}

/// By the program or by a word of a name: "Git Bash" is a window that starts `bash`.
fn runs_commands(app: &InstalledApp) -> bool {
    use super::launch_target::is_blocked_executable;
    is_blocked_executable(&app.program) || app.names.iter().flat_map(|name| matching::words(name)).any(|word| is_blocked_executable(&word))
}

/// What the tests see as installed, the same on every machine.
#[cfg(test)]
pub(super) fn installed() -> std::sync::Arc<Vec<InstalledApp>> {
    let app = |names: &[&str], program: &str| InstalledApp {
        names: names.iter().map(|name| name.to_string()).collect(),
        program: program.into(),
        open: OpenWith::Command(vec![program.into()]),
    };
    std::sync::Arc::new(keep_openable(vec![
        app(&["Calculadora", "Calculator", "gnome-calculator"], "gnome-calculator"),
        app(&["Bloco de Notas", "Microsoft Windows Notepad"], "notepad.exe"),
        app(&["Google Chrome", "google-chrome"], "google-chrome"),
        app(&["Área de Trabalho Remota do Chrome", "Chrome Remote Desktop"], "remote-desktop"),
        app(&["Firefox"], "firefox"),
        app(&["Spotify"], "spotify"),
        app(&["Hollow Knight"], "hollow-knight"),
        app(&["Desinstalar Hollow Knight"], "remove-hollow-knight"),
        app(&["Prompt de Comando"], "cmd.exe"),
        app(&["Git Bash"], "git-bash.exe"),
        app(&["PowerShell"], "launcher"),
    ]))
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn who_was_woken_before_the_menu_is_read_does_not_wait_for_it() {
        let (wake, woken) = tokio::sync::oneshot::channel::<()>();
        let (done, seen) = std::sync::mpsc::channel();
        let turn = tokio::spawn(async move {
            tokio::spawn(async move {
                let _ = woken.await;
                let _ = done.send(());
            });
            tokio::task::yield_now().await;
            let _ = wake.send(());
            super::off_the_worker(|| seen.recv_timeout(Duration::from_secs(5)).is_ok())
        });
        assert!(turn.await.unwrap(), "the card only showed after the menu was read");
    }
}
