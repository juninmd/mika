//! `action=launch` — port de `runLaunch` (`apps/desktop/src/features/desktop/tools/index.ts`) +
//! `createShellAdapter().launchApp`/`openExternal`
//! (`apps/desktop/src/main/infrastructure/adapters/shell-adapter.ts`).
//!
//! **Fronteira de confiança, não conveniência: o MODELO escolhe o alvo.** Três barreiras, na MESMA
//! ordem do TS:
//! 1. [`super::launch_target::resolve_launch_target`] — allowlist (URL http(s), ou apelido
//!    / executável de apelido conhecido da plataforma — nada de nome de comando arbitrário). Caminho absoluto, pipe,
//!    redirecionamento, argumento solto: nenhum vira alvo.
//! 2. [`super::launch_target::is_blocked_executable`] — denylist de interpretador/execução
//!    indireta (`cmd`, `powershell`, `wsl`, `mshta`, `rundll32`...), mesmo que o alvo já tenha
//!    passado pela allowlist de formato.
//! 3. O chokepoint de modo offline (`crate::modules::privacy`) — URL passa por
//!    [`crate::modules::privacy::assert_network_allowed`]; comando de app passa por
//!    [`assert_shell_launch_allowed`] (abaixo), o par que fecha a MESMA lacuna que
//!    `assertShellNetworkAllowed` fecha no TS: sem ela, pedir para "abrir" `curl`/`wget`/`npm`
//!    atravessaria o modo offline por fora do `fetch`/`createLoggedFetch`.
//!
//! **Nunca monta comando por concatenação de string nem passa por shell.** `std::process::Command`
//! recebe o executável como argv\[0\] sozinho — a tool nunca recebe `args` do modelo, só `target` —
//! e a URL abre via [`tauri_plugin_shell::open::open`] (função LIVRE, sem `AppHandle`), que por
//! baixo chama `open::that_detached`: `ShellExecuteW` no Windows, `open` no macOS, `xdg-open` no
//! Linux — nunca `cmd /c`/`sh -c`.
//!
//! ## Por que `assert_shell_launch_allowed` mora aqui, não em `crate::modules::privacy`
//! Conceitualmente é o par de `assert_network_allowed` (mesmo arquivo fonte TS,
//! `offline-mode.ts::assertShellNetworkAllowed`), mas meu escopo nesta rodada é só
//! `modules/features/desktop/` — mover para `modules/privacy` fica para quem for dono daquele
//! arquivo (relatado, não feito aqui).
//!
//! ## Divergência de FORMA medida, não corrigida: `errorCode` do bloqueio por modo offline
//! No TS, `assertNetworkAllowed` (ramo URL) é pego por um `try/catch` PRÓPRIO dentro de `runLaunch`
//! que devolve `errorCode: 'not_configured'`. `assertShellNetworkAllowed` (ramo app, chamado DE
//! DENTRO de `shellAdapter.launchApp`) não tem esse catch local — o `throw` escapa para o `catch`
//! EXTERNO de `runLaunch`, que devolve `errorCode: 'internal'`. Mesma causa (modo offline ligado),
//! dois códigos — uma assimetria do TS, não um bug introduzido aqui: reproduzida tal como o fonte
//! mede, porque trocar o código de erro é uma decisão de contrato que não é minha para tomar nesta
//! rodada.

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::OnceLock;
use std::time::Duration;

use serde_json::{json, Value};

use crate::config::store::ConfigStore;

use super::launch_target::{is_blocked_executable, linux_candidates, resolve_launch_target, windows_shell_target, LaunchTarget, Platform};

/// Espelha o `setTimeout(..., 200)` de `launchApp` (`shell-adapter.ts`): tempo suficiente para um
/// binário inexistente sair com erro antes de reportarmos sucesso.
const SPAWN_SETTLE: Duration = Duration::from_millis(200);
/// `open -a` only exits after macOS answered whether the app exists.
const MACOS_OPEN_LIMIT: Duration = Duration::from_secs(5);
const EXIT_POLL: Duration = Duration::from_millis(50);

/// Espelha `NETWORK_EXECUTABLES` (`packages/sdk/src/http/offline-mode.ts`) — clientes de rede de
/// linha de comando; mesma lista, mesma ordem irrelevante (é um `HashSet` dos dois lados).
fn network_executables() -> &'static HashSet<&'static str> {
    static SET: OnceLock<HashSet<&'static str>> = OnceLock::new();
    SET.get_or_init(|| {
        [
            "curl", "wget", "nc", "ncat", "netcat", "telnet", "ssh", "scp", "sftp", "rsync", "ftp", "git", "npm",
            "npx", "pnpm", "yarn", "pip", "pip3", "aria2c", "youtube-dl", "yt-dlp", "edge-tts",
        ]
        .into_iter()
        .collect()
    })
}

/// Espelha `executableName` (`offline-mode.ts`): tira diretório e extensão de shell conhecida.
fn executable_name(command: &str) -> String {
    let base = command.rsplit(['/', '\\']).next().unwrap_or(command);
    let lower = base.to_ascii_lowercase();
    for ext in [".exe", ".cmd", ".bat", ".ps1"] {
        if let Some(stripped) = lower.strip_suffix(ext) {
            return stripped.to_string();
        }
    }
    lower
}

/// Espelha `assertShellNetworkAllowed`. Sem parâmetro `args`: a tool `desktop` nunca passa
/// argumento nenhum para `launch` (só `target`), então o filtro por `args` do TS (regex sobre
/// `invoke-webrequest`/`curl`/`wget` inline) nunca teria como disparar aqui — omitido em vez de
/// portado morto.
fn assert_shell_launch_allowed(config: &ConfigStore, command: &str) -> Result<(), String> {
    if !crate::modules::privacy::is_offline_mode_enabled(config) {
        return Ok(());
    }
    let executable = executable_name(command);
    if !network_executables().contains(executable.as_str()) {
        return Ok(());
    }
    log::warn!("modo offline: comando de rede bloqueado (command={executable})");
    Err(format!(
        "Offline mode is on: request to 'shell:{executable}' blocked ({})",
        crate::modules::privacy::OFFLINE_MODE_PATH
    ))
}

fn invalid_args(message: String) -> Value {
    json!({ "success": false, "error": message, "errorCode": "invalid_args" })
}

/// Porte de `runLaunch`. `config` vem do handler — só existe na segunda passada de registro (ver
/// `tool.rs`/`mod.rs`).
pub(super) async fn run_launch(target: Option<&str>, config: &ConfigStore) -> Value {
    let Some(target) = target.map(str::trim).filter(|t| !t.is_empty()) else {
        return invalid_args("target is required for action=launch.".into());
    };

    let Some(resolved) = resolve_launch_target(target, Platform::current()) else {
        return invalid_args(format!(
            "Cannot safely open \"{target}\" — give a program name (e.g. calc.exe) or a URL."
        ));
    };

    match resolved {
        LaunchTarget::App(command) => {
            if is_blocked_executable(&command) {
                return json!({
                    "success": false,
                    "error": format!("\"{command}\" is a shell/system tool and is always blocked for safety."),
                    "errorCode": "not_configured",
                });
            }
            if let Err(error) = assert_shell_launch_allowed(config, &command) {
                // Mesma assimetria de errorCode do TS — ver o cabeçalho do arquivo.
                return json!({ "success": false, "error": error, "errorCode": "internal" });
            }
            open_app(&command, Platform::current()).await
        }
        LaunchTarget::Url(url) => {
            if let Err(error) = crate::modules::privacy::assert_network_allowed(config, &url, "desktop") {
                return json!({ "success": false, "error": error, "errorCode": "not_configured" });
            }
            open_url(&url)
        }
    }
}

/// Opens an allowlisted app the way each system finds it: by name in `/Applications` on macOS, by the
/// first installed equivalent on Linux, and on Windows through the shell when it is not on `PATH`.
async fn open_app(command: &str, platform: Platform) -> Value {
    match platform {
        Platform::MacOs => {
            let mut open = std::process::Command::new("open");
            open.args(["-a", command]);
            without_pid(spawn(command, open, MACOS_OPEN_LIMIT).await)
        }
        Platform::Linux => match find_program(&linux_candidates(command), &program_dirs()) {
            Some(program) => spawn(command, std::process::Command::new(program), SPAWN_SETTLE).await,
            None => json!({ "success": false, "error": format!("{command} is not installed on this computer."), "errorCode": "internal" }),
        },
        Platform::Windows => {
            let spawned = spawn_app(command).await;
            match windows_shell_target(command) {
                Some(target) if spawned["success"] != json!(true) => with_kind(open_url(target), command),
                _ => spawned,
            }
        }
    }
}

/// The pid is of the `open` helper, not of the app.
fn without_pid(mut opened: Value) -> Value {
    if let Some(data) = opened["data"].as_object_mut() {
        data.remove("pid");
    }
    opened
}

/// The shell opened an app, not a page: answer with its name, like the other two paths.
fn with_kind(mut opened: Value, command: &str) -> Value {
    if opened["success"] == json!(true) {
        opened["data"] = json!({ "opened": command, "kind": "app" });
    }
    opened
}

/// `PATH` plus the folders where Flatpak and Snap put their launchers, often missing from the `PATH`
/// of an app started from the menu.
fn program_dirs() -> Vec<PathBuf> {
    let path = std::env::var_os("PATH").unwrap_or_default();
    let mut dirs: Vec<PathBuf> = std::env::split_paths(&path).collect();
    dirs.extend(["/var/lib/flatpak/exports/bin", "/snap/bin"].map(PathBuf::from));
    if let Some(home) = std::env::var_os("HOME") {
        dirs.push(PathBuf::from(home).join(".local/share/flatpak/exports/bin"));
    }
    dirs
}

fn find_program(names: &[&str], dirs: &[PathBuf]) -> Option<PathBuf> {
    names.iter().find_map(|name| dirs.iter().map(|dir| dir.join(name)).find(|path| is_program(path)))
}

#[cfg(unix)]
fn is_program(path: &Path) -> bool {
    use std::os::unix::fs::PermissionsExt;
    path.metadata().is_ok_and(|meta| meta.is_file() && meta.permissions().mode() & 0o111 != 0)
}

#[cfg(not(unix))]
fn is_program(path: &Path) -> bool {
    path.is_file()
}

/// `std::process::Command` com o executável como argv\[0\] e SEM argumentos. Nunca passa por
/// shell: `resolve_launch_target` já reduziu `target` a um executável de apelido conhecido (sem espaço,
/// pipe ou redirecionamento — `known_app` em `launch_target.rs`), e `Command::spawn` invoca o
/// executável diretamente (`CreateProcess`/`execvp`, nunca `cmd /c`/`sh -c`).
async fn spawn_app(command: &str) -> Value {
    spawn(command, std::process::Command::new(command), SPAWN_SETTLE).await
}

/// `settle` is how long an early exit is still told as a failure to open.
async fn spawn(command: &str, mut process: std::process::Command, settle: Duration) -> Value {
    let spawned = process
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn();

    let mut child = match spawned {
        Ok(child) => child,
        Err(error) => return json!({ "success": false, "error": format!("Failed to spawn: {error}"), "errorCode": "internal" }),
    };

    // Espelha o `setTimeout(200)` de `launchApp`: dá tempo de um binário que sai na hora (erro,
    // arg inválido) reportar isso, antes de assumirmos sucesso. `try_wait` é não bloqueante — não
    // precisa da feature `process` do tokio (fora do que posso declarar em Cargo.toml nesta frente).
    match exit_within(&mut child, settle).await {
        Ok(Some(status)) if status.success() => json!({ "success": true, "data": { "opened": command, "kind": "app" } }),
        Ok(Some(status)) => json!({
            "success": false,
            "error": format!("Exited immediately with code {}.", status.code().unwrap_or(-1)),
            "errorCode": "internal",
        }),
        Ok(None) => json!({ "success": true, "data": { "opened": command, "kind": "app", "pid": child.id() } }),
        Err(error) => json!({ "success": false, "error": error.to_string(), "errorCode": "internal" }),
    }
}

async fn exit_within(child: &mut std::process::Child, limit: Duration) -> std::io::Result<Option<std::process::ExitStatus>> {
    let deadline = tokio::time::Instant::now() + limit;
    loop {
        let exited = child.try_wait()?;
        if exited.is_some() || tokio::time::Instant::now() >= deadline {
            return Ok(exited);
        }
        tokio::time::sleep(EXIT_POLL).await;
    }
}

/// Abre a URL no navegador padrão do SO sem shell nenhum — `tauri_plugin_shell::open::open` é
/// função LIVRE (sem `AppHandle`) que chama `open::that_detached` por baixo: `ShellExecuteW` no
/// Windows, `open` no macOS, `xdg-open` no Linux. Depreciada desde tauri-plugin-shell 2.1 em favor
/// de `tauri-plugin-opener` — que NÃO está em `Cargo.toml` (fora do que posso adicionar nesta
/// frente) — então uso o que já está disponível em vez de um shell-out manual.
fn open_url(url: &str) -> Value {
    #[allow(deprecated)]
    let result = tauri_plugin_shell::open::open(None, url, None);
    match result {
        Ok(()) => json!({ "success": true, "data": { "opened": url, "kind": "url" } }),
        Err(error) => json!({ "success": false, "error": error.to_string(), "errorCode": "internal" }),
    }
}

// Suíte em arquivo separado só pela regra de 300 linhas do AGENTS.md — mesmo padrão de
// `privacy/tests.rs`. Continua sendo o mesmo módulo `launch::tests`.
#[cfg(test)]
#[path = "launch_tests.rs"]
mod tests;
