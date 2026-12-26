//! `resolveLaunchTarget`/`isBlockedExecutable` — port 1:1 de
//! `apps/desktop/src/main/infrastructure/os/app-launch-target.ts`. Puro: nenhuma das duas funções
//! toca disco, rede ou processo.
//!
//! **Chamador real desde esta rodada** — `super::launch::run_launch` usa as duas como as duas
//! primeiras barreiras de `action=launch` (formato + denylist de interpretador), antes do
//! chokepoint de modo offline (`crate::modules::privacy`, terceira barreira — ver `launch.rs`).

use crate::modules::memory::text::strip_diacritics;

#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum LaunchTarget {
    App(String),
    Url(String),
}

const WINDOWS_ALIASES: &[(&str, &str)] = &[
    ("calculadora", "calc.exe"),
    ("calculador", "calc.exe"),
    ("calculator", "calc.exe"),
    ("calc", "calc.exe"),
    ("bloco de notas", "notepad.exe"),
    ("notepad", "notepad.exe"),
    ("editor de texto", "notepad.exe"),
    ("paint", "mspaint.exe"),
    ("explorador", "explorer.exe"),
    ("explorer", "explorer.exe"),
    ("gerenciador de arquivos", "explorer.exe"),
    ("cmd", "cmd.exe"),
    ("powershell", "powershell.exe"),
    ("chrome", "chrome.exe"),
    ("edge", "msedge.exe"),
    ("firefox", "firefox.exe"),
    ("spotify", "spotify.exe"),
    ("discord", "discord.exe"),
    ("steam", "steam.exe"),
    ("vs code", "code"),
    ("vscode", "code"),
    ("code", "code"),
];

/// On macOS the command is the application's name, opened with `open -a`.
const MACOS_ALIASES: &[(&str, &str)] = &[
    ("calculadora", "Calculator"),
    ("calculator", "Calculator"),
    ("calc", "Calculator"),
    ("bloco de notas", "TextEdit"),
    ("notepad", "TextEdit"),
    ("editor de texto", "TextEdit"),
    ("explorador", "Finder"),
    ("explorer", "Finder"),
    ("finder", "Finder"),
    ("gerenciador de arquivos", "Finder"),
    ("chrome", "Google Chrome"),
    ("edge", "Microsoft Edge"),
    ("firefox", "Firefox"),
    ("spotify", "Spotify"),
    ("discord", "Discord"),
    ("steam", "Steam"),
    ("vs code", "Visual Studio Code"),
    ("vscode", "Visual Studio Code"),
    ("code", "Visual Studio Code"),
];

const LINUX_ALIASES: &[(&str, &str)] = &[
    ("calculadora", "gnome-calculator"),
    ("calculator", "gnome-calculator"),
    ("calc", "gnome-calculator"),
    ("bloco de notas", "gedit"),
    ("notepad", "gedit"),
    ("editor de texto", "gedit"),
    ("explorador", "nautilus"),
    ("explorer", "nautilus"),
    ("gerenciador de arquivos", "nautilus"),
    ("chrome", "google-chrome"),
    ("edge", "microsoft-edge"),
    ("firefox", "firefox"),
    ("spotify", "spotify"),
    ("discord", "discord"),
    ("steam", "steam"),
    ("vs code", "code"),
    ("vscode", "code"),
    ("code", "code"),
];

/// Other names the same Linux app goes by: the equivalent of another desktop, the distro's package
/// name, the Flatpak id. Tried in order when the first is not installed.
const LINUX_ALTERNATIVES: &[(&str, &[&str])] = &[
    ("gnome-calculator", &["kcalc", "mate-calc", "galculator", "qalculate-gtk", "org.gnome.Calculator"]),
    ("gedit", &["gnome-text-editor", "kate", "kwrite", "xed", "mousepad", "pluma", "org.gnome.TextEditor"]),
    ("nautilus", &["dolphin", "nemo", "thunar", "pcmanfm", "caja"]),
    ("google-chrome", &["google-chrome-stable", "chromium", "chromium-browser", "com.google.Chrome", "org.chromium.Chromium"]),
    ("microsoft-edge", &["microsoft-edge-stable", "com.microsoft.Edge"]),
    ("firefox", &["org.mozilla.firefox"]),
    ("spotify", &["com.spotify.Client"]),
    ("discord", &["Discord", "com.discordapp.Discord"]),
    ("steam", &["com.valvesoftware.Steam"]),
    ("code", &["codium", "com.visualstudio.code"]),
];

/// What the Windows shell opens when the executable is not on `PATH`, which is the normal case for
/// every installed app: the registered name (App Paths) or the app's own link scheme.
const WINDOWS_SHELL_TARGETS: &[(&str, &str)] = &[
    ("chrome.exe", "chrome.exe"),
    ("msedge.exe", "msedge.exe"),
    ("firefox.exe", "firefox.exe"),
    ("spotify.exe", "spotify:"),
    ("discord.exe", "discord:"),
    ("steam.exe", "steam://open/main"),
    ("code", "vscode:"),
];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Platform {
    Windows,
    MacOs,
    Linux,
}

impl Platform {
    pub(super) const fn current() -> Self {
        if cfg!(target_os = "windows") {
            Self::Windows
        } else if cfg!(target_os = "macos") {
            Self::MacOs
        } else {
            Self::Linux
        }
    }

    fn aliases(self) -> &'static [(&'static str, &'static str)] {
        match self {
            Self::Windows => WINDOWS_ALIASES,
            Self::MacOs => MACOS_ALIASES,
            Self::Linux => LINUX_ALIASES,
        }
    }
}

fn lookup<T: Copy>(table: &[(&str, T)], key: &str) -> Option<T> {
    table.iter().find(|(name, _)| *name == key).map(|(_, value)| *value)
}

/// Names to try for `command` on Linux, the preferred one first.
pub(super) fn linux_candidates(command: &str) -> Vec<&str> {
    std::iter::once(command).chain(lookup(LINUX_ALTERNATIVES, command).unwrap_or_default().iter().copied()).collect()
}

/// See [`WINDOWS_SHELL_TARGETS`].
pub(super) fn windows_shell_target(command: &str) -> Option<&'static str> {
    lookup(WINDOWS_SHELL_TARGETS, command)
}

const SITE_ALIASES: &[(&str, &str)] = &[
    ("youtube", "https://www.youtube.com"),
    ("you tube", "https://www.youtube.com"),
    ("google", "https://www.google.com"),
    ("github", "https://github.com"),
    ("duolingo", "https://www.duolingo.com"),
    ("gmail", "https://mail.google.com"),
    ("twitch", "https://www.twitch.tv"),
    ("netflix", "https://www.netflix.com"),
];

const BLOCKED_EXECUTABLES: &[&str] = &[
    "cmd", "cmd.exe", "powershell", "powershell.exe", "pwsh", "pwsh.exe", "powershell_ise",
    "powershell_ise.exe", "wt", "wt.exe", "regedit", "regedit.exe", "wsl", "wsl.exe", "certutil",
    "certutil.exe", "mshta", "mshta.exe", "rundll32", "rundll32.exe", "regsvr32", "regsvr32.exe",
    "bitsadmin", "bitsadmin.exe", "cscript", "cscript.exe", "wscript", "wscript.exe", "msiexec",
    "msiexec.exe", "forfiles", "forfiles.exe", "installutil", "installutil.exe", "regasm",
    "regasm.exe", "regsvcs", "regsvcs.exe", "msbuild", "msbuild.exe", "csc", "csc.exe",
];

pub(super) fn is_blocked_executable(command: &str) -> bool {
    let lower = command.to_ascii_lowercase();
    BLOCKED_EXECUTABLES.contains(&lower.as_str())
}

fn normalize(value: &str) -> String {
    let stripped = strip_diacritics(value).to_lowercase();
    let mut normalized = String::with_capacity(stripped.len());
    let mut last_was_space = false;
    for ch in stripped.trim().chars() {
        if ch.is_whitespace() {
            if !last_was_space {
                normalized.push(' ');
            }
            last_was_space = true;
        } else {
            normalized.push(ch);
            last_was_space = false;
        }
    }
    normalized.trim().to_string()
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

/// ALLOWLIST: só um executável que algum apelido conhecido da plataforma já resolve (`calc.exe`,
/// `notepad.exe`, `code`...) é aceito como nome "cru". Antes, qualquer `[A-Za-z0-9._-]{1,64}` passava
/// e só uma denylist curta barrava — `bash`, `sh`, `python`, `node`, `perl`, `osascript` e
/// `x-terminal-emulator` abriam. Devolve a forma canônica da tabela, nunca a string do modelo.
fn known_app(candidate: &str, platform: Platform) -> Option<&'static str> {
    platform.aliases().iter().map(|(_, command)| *command).find(|command| command.eq_ignore_ascii_case(candidate))
}

/// Port de `resolveLaunchTarget`.
pub(super) fn resolve_launch_target(raw: &str, platform: Platform) -> Option<LaunchTarget> {
    if let Some(url) = as_url(raw) {
        return Some(LaunchTarget::Url(url));
    }

    let key = normalize(raw);
    if key.is_empty() {
        return None;
    }

    if let Some(site) = lookup(SITE_ALIASES, &key) {
        return Some(LaunchTarget::Url(site.to_string()));
    }

    if let Some(command) = lookup(platform.aliases(), &key) {
        return Some(LaunchTarget::App(command.to_string()));
    }

    known_app(raw.trim(), platform).map(|command| LaunchTarget::App(command.to_string()))
}

/// Identidade estável de um alvo de `launch` para a chave de permissão: o executável resolvido ou
/// `site:` + host do site. O prefixo separa os dois mundos ("sempre" para o app `steam` não libera
/// `http://steam/`), e esquema fora de https e porta entram na chave: `http://x:8080` não herda a
/// concessão de `https://x`. `None` quando o alvo não resolve — o `launch` também o recusaria.
pub(crate) fn launch_grant_target(raw: &str) -> Option<String> {
    match resolve_launch_target(raw, Platform::current())? {
        LaunchTarget::App(command) => Some(command.to_ascii_lowercase()),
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

/// The target is an allowlisted app, opened with no argument, or the exact home page of a listed
/// site: nothing in it was chosen by whoever wrote the text the model read.
pub(crate) fn opens_known_destination(raw: &str) -> bool {
    match resolve_launch_target(raw, Platform::current()) {
        Some(LaunchTarget::App(command)) => !is_blocked_executable(&command),
        Some(LaunchTarget::Url(url)) => SITE_ALIASES.iter().any(|(_, home)| *home == url.trim_end_matches('/')),
        None => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_http_and_https_as_url_targets() {
        assert_eq!(
            resolve_launch_target("https://example.com/path", Platform::Windows),
            Some(LaunchTarget::Url("https://example.com/path".into()))
        );
        assert_eq!(resolve_launch_target("HTTP://EXAMPLE.COM", Platform::Windows), Some(LaunchTarget::Url("http://example.com/".into())));
    }

    #[test]
    fn resolves_site_aliases_regardless_of_platform() {
        assert_eq!(resolve_launch_target("youtube", Platform::Windows), Some(LaunchTarget::Url("https://www.youtube.com".into())));
        assert_eq!(resolve_launch_target("YouTube", Platform::Linux), Some(LaunchTarget::Url("https://www.youtube.com".into())));
    }

    #[test]
    fn resolves_platform_specific_app_aliases() {
        assert_eq!(resolve_launch_target("calculadora", Platform::Windows), Some(LaunchTarget::App("calc.exe".into())));
        assert_eq!(resolve_launch_target("calculadora", Platform::Linux), Some(LaunchTarget::App("gnome-calculator".into())));
    }

    // The tool offers "steam" as its own example, and it opened on Windows only.
    #[test]
    fn the_everyday_apps_resolve_on_every_platform() {
        for platform in [Platform::Windows, Platform::MacOs, Platform::Linux] {
            for app in ["calculadora", "bloco de notas", "gerenciador de arquivos", "chrome", "edge", "firefox", "spotify", "discord", "steam", "vs code"] {
                assert!(matches!(resolve_launch_target(app, platform), Some(LaunchTarget::App(_))), "{app} on {platform:?}");
            }
        }
        assert_eq!(resolve_launch_target("chrome", Platform::MacOs), Some(LaunchTarget::App("Google Chrome".into())));
    }

    /// An installed app is almost never on the Windows PATH: each one needs a way in through the shell.
    #[test]
    fn every_windows_app_that_does_not_ship_with_the_system_has_a_shell_target() {
        let system = ["calc.exe", "notepad.exe", "mspaint.exe", "explorer.exe", "cmd.exe", "powershell.exe"];
        for (_, command) in WINDOWS_ALIASES.iter().filter(|(_, command)| !system.contains(command)) {
            assert!(windows_shell_target(command).is_some(), "{command}");
        }
    }

    #[test]
    fn no_linux_alternative_is_a_blocked_interpreter() {
        for (command, _) in LINUX_ALTERNATIVES {
            for candidate in linux_candidates(command) {
                assert!(!is_blocked_executable(candidate), "{candidate}");
            }
        }
    }

    #[test]
    fn accepts_the_executable_of_a_known_alias_as_an_app_target() {
        assert_eq!(resolve_launch_target("notepad.exe", Platform::Windows), Some(LaunchTarget::App("notepad.exe".into())));
        assert_eq!(resolve_launch_target("NOTEPAD.EXE", Platform::Windows), Some(LaunchTarget::App("notepad.exe".into())));
        assert_eq!(resolve_launch_target("gnome-calculator", Platform::Linux), Some(LaunchTarget::App("gnome-calculator".into())));
    }

    /// NEGATIVO — a denylist deixava interpretadores e utilitários passarem; a allowlist não
    /// reconhece nada que não seja o executável de um apelido conhecido DA PLATAFORMA.
    #[test]
    fn rejects_interpreters_and_unknown_binaries_that_the_old_denylist_let_through() {
        for command in [
            "bash", "sh", "zsh", "python", "python3", "node", "perl", "ruby", "osascript", "x-terminal-emulator",
            "terminal", "xterm", "curl", "npm", "explorer.exe.bat", "malware.exe", "open", "xdg-open",
        ] {
            for platform in [Platform::Windows, Platform::MacOs, Platform::Linux] {
                assert_eq!(resolve_launch_target(command, platform), None, "{command} ({platform:?}) não pode virar alvo");
            }
        }
        // Executável de OUTRA plataforma não vale: `notepad.exe` não existe no alias do Linux.
        assert_eq!(resolve_launch_target("notepad.exe", Platform::Linux), None);
        assert_eq!(resolve_launch_target("gnome-calculator", Platform::Windows), None);
    }

    /// NEGATIVO — comando com metacaracteres de shell não vira alvo nenhum.
    #[test]
    fn rejects_unsafe_command_candidates() {
        assert_eq!(resolve_launch_target("calc.exe & del *", Platform::Windows), None);
        assert_eq!(resolve_launch_target("../../etc/passwd", Platform::Windows), None);
        assert_eq!(resolve_launch_target("", Platform::Windows), None);
        assert_eq!(resolve_launch_target("   ", Platform::Windows), None);
    }

    #[test]
    fn blocks_the_documented_shell_tools_case_insensitively() {
        for blocked in ["cmd.exe", "PowerShell.EXE", "regedit", "wsl"] {
            assert!(is_blocked_executable(blocked), "{blocked} deveria estar bloqueado");
        }
    }

    #[test]
    fn does_not_block_ordinary_applications() {
        for allowed in ["notepad.exe", "code", "spotify.exe"] {
            assert!(!is_blocked_executable(allowed), "{allowed} não deveria estar bloqueado");
        }
    }

    #[test]
    fn normalize_strips_accents_case_and_collapses_whitespace() {
        assert_eq!(normalize("  Calculadora  "), "calculadora");
        assert_eq!(normalize("é    um    teste"), "e um teste");
    }

    // --- pin de segurança (`app-launch-target.ts` foi removido — backend Node deletado na
    // migração para Tauri) ---------------------------------------------------------------------
    //
    // O invariante que importava era o SENTIDO "não falta": nenhum interpretador que o TS
    // bloqueava podia faltar aqui, porque cada um que faltasse era um shell que o modelo
    // conseguia abrir pelo backend Rust e não conseguia no Electron. `BLOCKED_EXECUTABLES` e
    // `SITE_ALIASES` já são a única fonte de verdade em produção; o snapshot abaixo é a lista que
    // `app-launch-target.ts` tinha no momento da deleção, congelada em Rust — um item removido de
    // `BLOCKED_EXECUTABLES` sem querer ainda reprova aqui, só que contra um literal em vez de um
    // `include_str!`.
    const FROZEN_BLOCKED_EXECUTABLES: &[&str] = &[
        "cmd", "cmd.exe", "powershell", "powershell.exe", "pwsh", "pwsh.exe", "powershell_ise",
        "powershell_ise.exe", "wt", "wt.exe", "regedit", "regedit.exe", "wsl", "wsl.exe", "certutil",
        "certutil.exe", "mshta", "mshta.exe", "rundll32", "rundll32.exe", "regsvr32", "regsvr32.exe",
        "bitsadmin", "bitsadmin.exe", "cscript", "cscript.exe", "wscript", "wscript.exe", "msiexec",
        "msiexec.exe", "forfiles", "forfiles.exe", "installutil", "installutil.exe", "regasm",
        "regasm.exe", "regsvcs", "regsvcs.exe", "msbuild", "msbuild.exe", "csc", "csc.exe",
    ];

    const FROZEN_SITE_ALIASES: &[(&str, &str)] = &[
        ("youtube", "https://www.youtube.com"),
        ("you tube", "https://www.youtube.com"),
        ("google", "https://www.google.com"),
        ("github", "https://github.com"),
        ("duolingo", "https://www.duolingo.com"),
        ("gmail", "https://mail.google.com"),
        ("twitch", "https://www.twitch.tv"),
        ("netflix", "https://www.netflix.com"),
    ];

    #[test]
    fn no_frozen_blocked_executable_is_missing_from_production() {
        for command in FROZEN_BLOCKED_EXECUTABLES {
            assert!(
                is_blocked_executable(command),
                "'{command}' estava bloqueado antes da deleção do TS e NÃO está mais aqui — o modelo abriria esse interpretador pelo backend Rust"
            );
        }
        assert_eq!(BLOCKED_EXECUTABLES.len(), FROZEN_BLOCKED_EXECUTABLES.len(), "BLOCKED_EXECUTABLES mudou de tamanho — releia antes de ajustar o pin");
    }

    #[test]
    fn no_frozen_site_alias_is_missing_from_production() {
        for (alias, url) in FROZEN_SITE_ALIASES {
            assert!(
                SITE_ALIASES.iter().any(|(a, u)| a == alias && u == url),
                "alias de site '{alias}' estava presente antes da deleção do TS e sumiu daqui"
            );
        }
        assert_eq!(SITE_ALIASES.len(), FROZEN_SITE_ALIASES.len(), "SITE_ALIASES mudou de tamanho — releia antes de ajustar o pin");
    }
}
