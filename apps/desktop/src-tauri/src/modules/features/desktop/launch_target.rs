//! What `action=launch` may open: an http(s) address, or an app installed on this computer
//! ([`super::apps`]). Nothing here starts a process or touches the network.

use super::apps::{find, installed, is_named_in, Found, InstalledApp};

/// Names offered back when the target is not found, enough for the model to choose the right one.
const MAX_SUGGESTIONS: usize = 80;

#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum LaunchTarget {
    App(InstalledApp),
    Url(String),
}

const BLOCKED_EXECUTABLES: &[&str] = &[
    "cmd", "cmd.exe", "powershell", "powershell.exe", "pwsh", "pwsh.exe", "powershell_ise",
    "powershell_ise.exe", "wt", "wt.exe", "regedit", "regedit.exe", "wsl", "wsl.exe", "certutil",
    "certutil.exe", "mshta", "mshta.exe", "rundll32", "rundll32.exe", "regsvr32", "regsvr32.exe",
    "bitsadmin", "bitsadmin.exe", "cscript", "cscript.exe", "wscript", "wscript.exe", "msiexec",
    "msiexec.exe", "forfiles", "forfiles.exe", "installutil", "installutil.exe", "regasm",
    "regasm.exe", "regsvcs", "regsvcs.exe", "msbuild", "msbuild.exe", "csc", "csc.exe",
    "windowsterminal", "windowsterminal.exe", "rundialog", "terminal", "bash", "zsh", "mintty",
];

pub(super) fn is_blocked_executable(command: &str) -> bool {
    let lower = command.to_ascii_lowercase();
    BLOCKED_EXECUTABLES.contains(&lower.as_str())
}

fn as_url(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    let lower = trimmed.to_ascii_lowercase();
    if !(lower.starts_with("http://") || lower.starts_with("https://")) {
        return None;
    }
    let parsed = url::Url::parse(trimmed).ok()?;
    matches!(parsed.scheme(), "http" | "https").then(|| parsed.to_string())
}

/// `Err` tells the model what to do instead: choose between equally good names, or pick a real one.
pub(super) fn resolve_launch_target(raw: &str) -> Result<LaunchTarget, String> {
    if let Some(url) = as_url(raw) {
        return Ok(LaunchTarget::Url(url));
    }
    let apps = installed();
    match find(&apps, raw) {
        Found::One(app) => Ok(LaunchTarget::App(app.clone())),
        Found::Many(options) => Err(format!("\"{raw}\" matches more than one app: {}. Use one of these names.", labels(options))),
        Found::None => Err(format!("\"{raw}\" is not an app installed here. Installed: {}. For a website, use its full https:// address.", labels(&*apps))),
    }
}

fn labels<'a>(apps: impl IntoIterator<Item = &'a InstalledApp>) -> String {
    let mut labels: Vec<&str> = apps.into_iter().map(InstalledApp::label).collect();
    labels.sort_unstable();
    labels.dedup();
    labels.truncate(MAX_SUGGESTIONS);
    labels.join(", ")
}

/// Launching `raw` cannot do anything the user did not ask for: it is an app they named in `request`,
/// whatever name the model used, or nothing that `launch` would open.
pub(crate) fn launch_was_asked_for(raw: &str, request: &str) -> bool {
    match resolve_launch_target(raw) {
        Ok(LaunchTarget::App(app)) => is_named_in(&installed(), &app, request),
        Ok(LaunchTarget::Url(_)) => false,
        Err(_) => true,
    }
}

/// Identidade estável de um alvo de `launch` para a chave de permissão: o nome do app no menu ou
/// `site:` + host do site. O prefixo separa os dois mundos ("sempre" para o app `steam` não libera
/// `http://steam/`), e esquema fora de https e porta entram na chave: `http://x:8080` não herda a
/// concessão de `https://x`. `None` quando o alvo não resolve — o `launch` também o recusaria.
pub(crate) fn launch_grant_target(raw: &str) -> Option<String> {
    match resolve_launch_target(raw).ok()? {
        LaunchTarget::App(app) => Some(app.label().to_lowercase()),
        LaunchTarget::Url(url) => {
            let url = url::Url::parse(&url).ok()?;
            let host = url.host_str()?.to_ascii_lowercase();
            let host = host.strip_prefix("www.").unwrap_or(&host);
            let scheme = if url.scheme() == "https" { String::new() } else { format!("{}://", url.scheme()) };
            let port = url.port().map(|port| format!(":{port}")).unwrap_or_default();
            Some(format!("site:{scheme}{host}{port}"))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_address_is_a_link_and_a_name_is_an_installed_app() {
        assert_eq!(resolve_launch_target("HTTP://EXAMPLE.COM"), Ok(LaunchTarget::Url("http://example.com/".into())));
        assert!(matches!(resolve_launch_target("calc"), Ok(LaunchTarget::App(app)) if app.label() == "Calculadora"));
    }

    #[test]
    fn a_miss_tells_the_model_what_is_installed_and_never_an_interpreter() {
        let error = resolve_launch_target("photoshop").unwrap_err();
        assert!(error.contains("Calculadora, Desinstalar Hollow Knight, Firefox"), "{error}");
        assert!(!error.contains("Prompt de Comando"), "{error}");
    }

    #[test]
    fn interpreters_scripts_and_paths_are_never_a_target() {
        for target in ["cmd", "prompt de comando", "bash", "python", "osascript", "calc.exe & del *", "../../etc/passwd", "file:///etc/passwd", "javascript:alert(1)", "", "  "] {
            assert!(resolve_launch_target(target).is_err(), "{target}");
        }
    }

    /// A decision saved by an older version (`calc.exe`, `google-chrome`) still finds its app.
    #[test]
    fn the_grant_target_is_the_same_for_every_name_of_the_app() {
        for name in ["calculadora", "Calculator", "calc.exe"] {
            assert_eq!(launch_grant_target(name).as_deref(), Some("calculadora"), "{name}");
        }
    }

    #[test]
    fn blocks_the_documented_shell_tools_case_insensitively() {
        for blocked in ["cmd.exe", "PowerShell.EXE", "regedit", "wsl", "WindowsTerminal"] {
            assert!(is_blocked_executable(blocked), "{blocked} deveria estar bloqueado");
        }
        for allowed in ["notepad.exe", "code", "spotify.exe"] {
            assert!(!is_blocked_executable(allowed), "{allowed} não deveria estar bloqueado");
        }
    }

    /// The list `app-launch-target.ts` had when it was deleted: none of these may go missing.
    const FROZEN_BLOCKED_EXECUTABLES: &[&str] = &[
        "cmd", "cmd.exe", "powershell", "powershell.exe", "pwsh", "pwsh.exe", "powershell_ise",
        "powershell_ise.exe", "wt", "wt.exe", "regedit", "regedit.exe", "wsl", "wsl.exe", "certutil",
        "certutil.exe", "mshta", "mshta.exe", "rundll32", "rundll32.exe", "regsvr32", "regsvr32.exe",
        "bitsadmin", "bitsadmin.exe", "cscript", "cscript.exe", "wscript", "wscript.exe", "msiexec",
        "msiexec.exe", "forfiles", "forfiles.exe", "installutil", "installutil.exe", "regasm",
        "regasm.exe", "regsvcs", "regsvcs.exe", "msbuild", "msbuild.exe", "csc", "csc.exe",
    ];

    #[test]
    fn no_frozen_blocked_executable_is_missing_from_production() {
        for command in FROZEN_BLOCKED_EXECUTABLES {
            assert!(
                is_blocked_executable(command),
                "'{command}' estava bloqueado antes da deleção do TS e NÃO está mais aqui — o modelo abriria esse interpretador pelo backend Rust"
            );
        }
        
    }
}
