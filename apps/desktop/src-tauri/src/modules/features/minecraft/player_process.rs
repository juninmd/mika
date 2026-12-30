//! The Node program that is her body: one JSON object per line each way (`packages/minecraft-player/src/protocol.ts`).

use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::Deserialize;
use serde_json::{json, Value};
use tauri::path::BaseDirectory;
use tauri::{AppHandle, Manager};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::{Child, ChildStderr, ChildStdin, ChildStdout, Command};
use tokio::sync::{mpsc, oneshot, Mutex as AsyncMutex};

use crate::modules::integrations::acp::locate::{find_command, search_path};
use crate::modules::mcp::client::{child_env, utf8_vars};

/// What `mineflayer` asks for.
const OLDEST_NODE: u32 = 22;
const VERSION_LIMIT: Duration = Duration::from_secs(10);
const MAX_LOG_CHARS: usize = 300;

/// Something the model and the settings screen can act on.
#[derive(Debug, Clone, PartialEq)]
pub(super) struct Failure {
    pub(super) code: String,
    pub(super) message: String,
}

impl Failure {
    pub(super) fn new(code: &str, message: impl Into<String>) -> Self {
        Self { code: code.into(), message: message.into() }
    }

    fn gone() -> Self {
        Self::new("player_stopped", "her player program stopped: join again")
    }
}

#[derive(Debug, Deserialize)]
struct Answer {
    id: u64,
    ok: bool,
    #[serde(default)]
    data: Value,
    #[serde(default)]
    code: String,
    #[serde(default)]
    error: String,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(tag = "event", rename_all = "snake_case")]
pub(super) enum PlayerEvent {
    Chat { text: String },
    TaskDone { task: String, ok: bool, detail: String },
    Died { detail: String },
    Left { code: String, detail: String },
}

type Questions = HashMap<u64, oneshot::Sender<Result<Value, Failure>>>;
/// `None` once the program ended: nobody is left to answer.
type Waiting = Arc<Mutex<Option<Questions>>>;

pub(super) struct PlayerProcess {
    stdin: AsyncMutex<ChildStdin>,
    waiting: Waiting,
    last_id: AtomicU64,
    /// Dies with this value (`kill_on_drop`).
    _child: Child,
}

impl PlayerProcess {
    /// Every event goes to `events`, which closes when the program ends.
    pub(super) fn start(node: &Path, script: &Path, events: mpsc::UnboundedSender<PlayerEvent>) -> Result<Self, Failure> {
        let mut command = quiet_command(node);
        command.arg(script).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
        let mut child = command.spawn().map_err(|error| Failure::new("player_failed", format!("her player program did not start: {error}")))?;
        let (Some(stdin), Some(stdout)) = (child.stdin.take(), child.stdout.take()) else { return Err(Failure::gone()) };
        let waiting: Waiting = Arc::new(Mutex::new(Some(Questions::new())));
        tokio::spawn(read_lines(stdout, Arc::clone(&waiting), events));
        if let Some(stderr) = child.stderr.take() {
            tokio::spawn(log_errors(stderr));
        }
        Ok(Self { stdin: AsyncMutex::new(stdin), waiting, last_id: AtomicU64::new(0), _child: child })
    }

    pub(super) async fn ask(&self, command: &str, args: Value, limit: Duration) -> Result<Value, Failure> {
        let id = self.last_id.fetch_add(1, Ordering::Relaxed) + 1;
        let (tell, answer) = oneshot::channel();
        lock(&self.waiting).as_mut().ok_or_else(Failure::gone)?.insert(id, tell);
        let line = format!("{}\n", json!({ "id": id, "command": command, "args": args }));
        let sent = self.stdin.lock().await.write_all(line.as_bytes()).await;
        let result = match sent {
            Err(_) => Err(Failure::gone()),
            Ok(()) => match tokio::time::timeout(limit, answer).await {
                Ok(answer) => answer.unwrap_or_else(|_| Err(Failure::gone())),
                Err(_) => Err(Failure::new("timeout", format!("she did not answer to \"{command}\" in {} s", limit.as_secs()))),
            },
        };
        if let Some(questions) = lock(&self.waiting).as_mut() {
            questions.remove(&id);
        }
        result
    }
}

fn lock(waiting: &Waiting) -> std::sync::MutexGuard<'_, Option<Questions>> {
    waiting.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

async fn read_lines(stdout: ChildStdout, waiting: Waiting, events: mpsc::UnboundedSender<PlayerEvent>) {
    let mut lines = BufReader::new(stdout).lines();
    while let Ok(Some(line)) = lines.next_line().await {
        if let Ok(answer) = serde_json::from_str::<Answer>(&line) {
            if let Some(tell) = lock(&waiting).as_mut().and_then(|questions| questions.remove(&answer.id)) {
                let _ = tell.send(if answer.ok { Ok(answer.data) } else { Err(Failure { code: answer.code, message: answer.error }) });
            }
        } else if let Ok(event) = serde_json::from_str::<PlayerEvent>(&line) {
            let _ = events.send(event);
        } else {
            log::warn!("minecraft: line out of the protocol ({} bytes)", line.len());
        }
    }
    *lock(&waiting) = None;
}

async fn log_errors(stderr: ChildStderr) {
    let mut lines = BufReader::new(stderr).lines();
    while let Ok(Some(line)) = lines.next_line().await {
        log::debug!("minecraft: {}", line.chars().take(MAX_LOG_CHARS).collect::<String>());
    }
}

/// No console on Windows, none of the app's keys in its environment, and never alive without the app.
fn quiet_command(program: &Path) -> Command {
    let path = search_path().to_string_lossy().into_owned();
    let inherited = utf8_vars(std::env::vars_os()).filter(|(name, _)| !name.eq_ignore_ascii_case("PATH"));
    let mut command = Command::new(program);
    command.env_clear().envs(child_env(inherited.chain([("PATH".into(), path)]), &BTreeMap::new())).kill_on_drop(true);
    #[cfg(windows)]
    command.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    command
}

/// The Node of the user's computer and its version.
pub(super) async fn node() -> Result<(PathBuf, String), Failure> {
    let missing = || Failure::new("node_missing", format!("playing needs Node.js {OLDEST_NODE} or newer on this computer: the user installs it from nodejs.org"));
    let program = find_command("node", &search_path()).map_err(|_| missing())?;
    let output = tokio::time::timeout(VERSION_LIMIT, quiet_command(&program).arg("--version").output()).await;
    let Ok(Ok(output)) = output else { return Err(missing()) };
    let version = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if major(&version).is_none_or(|major| major < OLDEST_NODE) {
        return Err(Failure::new("node_old", format!("playing needs Node.js {OLDEST_NODE} or newer and this computer has {version}: the user updates it at nodejs.org")));
    }
    Ok((program, version))
}

fn major(version: &str) -> Option<u32> {
    version.trim_start_matches('v').split('.').next()?.parse().ok()
}

/// `None` when the app was put together without it.
pub(super) fn script(app: &AppHandle) -> Option<PathBuf> {
    let packaged = app.path().resolve("minecraft/player.cjs", BaseDirectory::Resource).ok().filter(|path| path.is_file());
    // Node does not open a path with the `\\?\` prefix that Windows gives resources.
    packaged.or_else(built_here).map(|path| dunce::simplified(&path).to_path_buf())
}

pub(super) fn built_here() -> Option<PathBuf> {
    let path = Path::new(env!("CARGO_MANIFEST_DIR")).parent()?.join("out/minecraft/player.cjs");
    path.is_file().then_some(path)
}

#[cfg(test)]
#[path = "player_process_tests.rs"]
mod tests;
