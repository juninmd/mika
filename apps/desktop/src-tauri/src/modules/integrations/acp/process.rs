//! Processo filho ACP com as mesmas garantias do cliente MCP (`modules/mcp/client.rs`):
//! allowlist de ambiente (nunca herda `MIKA_*`, chaves de API ou tokens do app), `locate`
//! para resolver shims `.cmd`/`.bat` no Windows, `CREATE_NO_WINDOW`, stderr capturado e logado,
//! `kill_on_drop(true)`, limite de processos simultâneos e registro global para encerrar todos no
//! shutdown do app.

use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, LazyLock, Mutex};
use std::time::Duration;

use tokio::io::{AsyncBufReadExt, AsyncRead, BufReader};
use tokio::process::{Child, ChildStderr, ChildStdin, ChildStdout, Command};
use tokio::sync::{Mutex as AsyncMutex, OwnedSemaphorePermit, Semaphore};

use super::locate::{find_command, search_path};
use crate::modules::integrations::settings::{AcpAgent, AcpPreset};

/// Limite de processos ACP vivos ao mesmo tempo no processo inteiro (sessões persistentes +
/// tarefas avulsas + probes). Mais que isso no mesmo workspace costuma ser abuso de recurso, não
/// caso de uso; o limite evita enxurrada de harnesses. Uma vaga é do agente que serve de provedor da
/// conversa (`features/acp_provider`), que fica vivo entre os turnos.
pub const MAX_CONCURRENT_PROCESSES: usize = 5;

const INHERITED_ENV: &[&str] = &[
    "PATH", "HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "TEMP", "TMP", "TMPDIR", "SYSTEMROOT", "WINDIR",
    "COMSPEC", "PATHEXT", "LANG", "LANGUAGE", "LC_ALL", "NODE_PATH", "PROGRAMDATA", "PROGRAMFILES",
    "DISPLAY", "WAYLAND_DISPLAY", "XAUTHORITY", "DBUS_SESSION_BUS_ADDRESS", "USER", "LOGNAME", "SHELL",
    "SSL_CERT_FILE", "SSL_CERT_DIR", "REQUESTS_CA_BUNDLE", "NODE_EXTRA_CA_CERTS", "CURL_CA_BUNDLE",
    "SYSTEMDRIVE", "HOMEDRIVE", "HOMEPATH", "PROCESSOR_ARCHITECTURE", "PROCESSOR_ARCHITEW6432", "NUMBER_OF_PROCESSORS",
    "USERNAME", "ALLUSERSPROFILE", "PROGRAMW6432", "COMMONPROGRAMFILES", "COMMONPROGRAMFILES(X86)",
    "COMMONPROGRAMW6432", "PROGRAMFILES(X86)",
];
const INHERITED_ENV_PREFIXES: &[&str] = &["xdg_", "lc_", "npm_config_"];
const SECRET_HINTS: &[&str] = &["token", "auth", "password", "secret", "key", "cert_pass"];

fn secret_like(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    lower.starts_with("mika_") || SECRET_HINTS.iter().any(|hint| lower.contains(hint))
}

fn inherits(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    if INHERITED_ENV.iter().any(|allowed| allowed.eq_ignore_ascii_case(&lower)) {
        return true;
    }
    INHERITED_ENV_PREFIXES.iter().any(|prefix| lower.starts_with(prefix)) && !secret_like(name)
}

/// O ambiente do filho: allowlist base + allowlist adicional do agente (exceto `MIKA_*`/nomes com
/// cara de segredo), e por cima o `env` declarado pelo usuário (agente + preset). Variáveis
/// declaradas vencem a herança sem diferenciar caixa (no Windows `Path` e `PATH` são a mesma).
pub(crate) fn child_env(
    parent: impl IntoIterator<Item = (String, String)>,
    declared: &BTreeMap<String, String>,
    allowlist: Option<&[String]>,
) -> BTreeMap<String, String> {
    let extra = allowlist.unwrap_or(&[]);
    let mut env: BTreeMap<String, String> = parent
        .into_iter()
        .filter(|(name, _)| {
            !secret_like(name)
                && (inherits(name) || extra.iter().any(|allowed| allowed.eq_ignore_ascii_case(name)))
                && !declared.keys().any(|own| own.eq_ignore_ascii_case(name))
        })
        .collect();
    env.extend(declared.iter().map(|(name, value)| (name.clone(), value.clone())));
    env
}

fn utf8_vars(vars: impl IntoIterator<Item = (std::ffi::OsString, std::ffi::OsString)>) -> impl Iterator<Item = (String, String)> {
    vars.into_iter().filter_map(|(name, value)| Some((name.into_string().ok()?, value.into_string().ok()?)))
}

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[cfg(windows)]
fn hide_window_flags() -> Option<u32> {
    Some(CREATE_NO_WINDOW)
}

#[cfg(not(windows))]
#[cfg_attr(not(test), allow(dead_code))]
fn hide_window_flags() -> Option<u32> {
    None
}

/// Junta os argumentos do agente com os extras do preset; o preset entra depois para poder
/// sobrescrever defaults que o agente declara antes.
pub(crate) fn combined_args(agent: &AcpAgent, preset: Option<&AcpPreset>) -> Vec<String> {
    let mut args = agent.args.clone();
    if let Some(preset) = preset {
        args.extend(preset.args.iter().cloned());
    }
    args
}

pub(crate) fn combined_env(agent: &AcpAgent, preset: Option<&AcpPreset>) -> BTreeMap<String, String> {
    let mut env = agent.env.clone();
    if let Some(preset) = preset {
        env.extend(preset.env.iter().map(|(k, v)| (k.clone(), v.clone())));
    }
    env
}

/// Resolve o comando pelo PATH ampliado de `locate` (inclui `.cmd`/`.bat` no Windows) e aplica args/env/cwd/stdio.
/// Nunca loga o ambiente. `stderr` é `piped` para ser drenado ao log.
pub(crate) fn build_command(
    agent: &AcpAgent,
    preset: Option<&AcpPreset>,
    cwd: &Path,
) -> Result<Command, String> {
    let args = combined_args(agent, preset);
    let declared = combined_env(agent, preset);
    let mut env = child_env(utf8_vars(std::env::vars_os()), &declared, agent.env_allowlist.as_deref());
    let path = search_path();
    let mut cmd = Command::new(find_command(&agent.command, &path)?);
    if !declared.keys().any(|name| name.eq_ignore_ascii_case("PATH")) {
        env.retain(|name, _| !name.eq_ignore_ascii_case("PATH"));
        env.insert("PATH".into(), path.to_string_lossy().into_owned());
    }
    cmd.args(&args);
    cmd.env_clear();
    cmd.envs(&env);
    cmd.current_dir(cwd);
    cmd.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    cmd.kill_on_drop(true);
    #[cfg(windows)]
    if let Some(flags) = hide_window_flags() {
        cmd.creation_flags(flags);
    }
    Ok(cmd)
}

/// Valida e canoniza a pasta de trabalho. O caminho precisa ser absoluto, existir, ser diretório
/// e seu canônico precisa continuar sendo um diretório (rejeita symlink quebrado/arquivo).
pub fn validate_cwd(raw: &str) -> Result<PathBuf, String> {
    validate_cwd_path(Path::new(raw))
}

pub fn validate_cwd_path(path: &Path) -> Result<PathBuf, String> {
    if !path.is_absolute() {
        return Err(format!("cwd precisa ser uma pasta absoluta, recebido '{}'", path.display()));
    }
    let canonical = std::fs::canonicalize(path).map_err(|_| format!("cwd não existe ou não pode ser acessada: '{}'", path.display()))?;
    if !canonical.is_dir() {
        return Err(format!("cwd precisa ser uma pasta, não um arquivo: '{}'", canonical.display()));
    }
    Ok(canonical)
}

type ChildSlot = std::sync::Arc<AsyncMutex<Option<Child>>>;
static LIVE_CHILDREN: LazyLock<Mutex<HashMap<u64, ChildSlot>>> = LazyLock::new(|| Mutex::new(HashMap::new()));
static NEXT_CHILD_ID: AtomicU64 = AtomicU64::new(1);
static PROCESS_SEMAPHORE: LazyLock<Arc<Semaphore>> = LazyLock::new(|| Arc::new(Semaphore::new(MAX_CONCURRENT_PROCESSES)));

struct ProcessSlot {
    id: u64,
    child: std::sync::Arc<AsyncMutex<Option<Child>>>,
    _permit: OwnedSemaphorePermit,
}

impl Drop for ProcessSlot {
    fn drop(&mut self) {
        if let Ok(mut map) = LIVE_CHILDREN.lock() {
            map.remove(&self.id);
        }
        // Se ninguém matou explicitamente, o `Child` guardado no slot morre aqui via `kill_on_drop`.
    }
}

/// Handle de um processo ACP vivo. O `Drop` retira o processo do registro global; `kill` o mata e
/// espera; `shutdown_all_children` percorre o registro no encerramento do app.
pub struct SpawnedProcess {
    slot: ProcessSlot,
}

impl SpawnedProcess {
    #[cfg(test)]
    pub fn id(&self) -> u64 {
        self.slot.id
    }

    /// Mata o filho e espera o encerramento. Idempotente: uma segunda chamada não faz nada.
    pub async fn kill(&self) {
        let mut guard = self.slot.child.lock().await;
        if let Some(mut child) = guard.take() {
            let _ = child.kill().await;
            let _ = child.wait().await;
        }
        if let Ok(mut map) = LIVE_CHILDREN.lock() {
            map.remove(&self.slot.id);
        }
    }
}

fn register_spawned(child: Child, permit: OwnedSemaphorePermit) -> SpawnedProcess {
    let id = NEXT_CHILD_ID.fetch_add(1, Ordering::Relaxed);
    let slot_child = std::sync::Arc::new(AsyncMutex::new(Some(child)));
    LIVE_CHILDREN.lock().unwrap_or_else(|e| e.into_inner()).insert(id, slot_child.clone());
    SpawnedProcess { slot: ProcessSlot { id, child: slot_child, _permit: permit } }
}

/// Sobe o processo ACP sob o limite de concorrência global. `spawn` em si é síncrono; a espera é
/// pelo slot do semáforo.
pub async fn spawn_process(
    agent: &AcpAgent,
    preset: Option<&AcpPreset>,
    cwd: &Path,
) -> Result<(SpawnedProcess, ChildStdin, ChildStdout, Option<ChildStderr>), String> {
    let permit = PROCESS_SEMAPHORE
        .clone()
        .acquire_owned()
        .await
        .map_err(|_| "limite de processos ACP indisponível".to_string())?;
    let mut cmd = build_command(agent, preset, cwd)?;
    let mut child = cmd.spawn().map_err(|error| format!("não abriu o agente '{}': {error}", agent.command))?;
    let stdin = child.stdin.take().ok_or("o agente não abriu stdin")?;
    let stdout = child.stdout.take().ok_or("o agente não abriu stdout")?;
    let stderr = child.stderr.take();
    Ok((register_spawned(child, permit), stdin, stdout, stderr))
}

/// Última linha não vazia do stderr, para explicar uma queda no handshake.
pub(crate) type LastStderr = Arc<Mutex<String>>;
pub(crate) type StderrObserver = Arc<dyn Fn(&str) + Send + Sync>;
const MAX_REASON_CHARS: usize = 300;

const MAX_STDERR_LINE_CHARS: usize = 2000;

fn truncate_stderr_line(line: &str) -> &str {
    match line.char_indices().nth(MAX_STDERR_LINE_CHARS) {
        Some((end, _)) => &line[..end],
        None => line,
    }
}

async fn read_stderr_lines<R>(reader: R, mut sink: impl FnMut(&str)) -> std::io::Result<()>
where
    R: AsyncRead + Unpin,
{
    let mut lines = BufReader::new(reader).lines();
    while let Some(line) = lines.next_line().await? {
        sink(truncate_stderr_line(&line));
    }
    Ok(())
}

/// Drena o stderr do agente em segundo plano até o EOF, logando truncado. Retorna handle para o
/// cliente abortar no drop.
pub(crate) fn spawn_stderr_logger(
    agent_id: String,
    stderr: ChildStderr,
    last: LastStderr,
    observer: Option<StderrObserver>,
) -> tokio::task::JoinHandle<()> {
    tokio::spawn(async move {
        let result = read_stderr_lines(stderr, |line| {
            if let Some(observer) = &observer {
                observer(line);
            }
            if !line.trim().is_empty() {
                *last.lock().unwrap_or_else(|e| e.into_inner()) = line.trim().chars().take(MAX_REASON_CHARS).collect();
            }
            let lower = line.to_ascii_lowercase();
            if lower.contains("error") || lower.contains("warn") {
                log::warn!("ACP agent stderr (agent={agent_id}): {line}");
            } else {
                log::debug!("ACP agent stderr (agent={agent_id}): {line}");
            }
        })
        .await;
        if let Err(error) = result {
            log::debug!("ACP agent stderr read failed (agent={agent_id}): {error}");
        }
    })
}

/// Encerra todos os processos ACP vivos — registry global, usado no shutdown do app ao lado do
/// `mcp::disconnect_all`. Não espera para sempre: cada filho recebe kill + wait.
pub async fn shutdown_all_children() {
    let entries: Vec<(u64, std::sync::Arc<AsyncMutex<Option<Child>>>)> = {
        let mut map = LIVE_CHILDREN.lock().unwrap_or_else(|e| e.into_inner());
        map.drain().collect()
    };
    for (_, slot) in entries {
        let mut guard = slot.lock().await;
        if let Some(mut child) = guard.take() {
            let _ = child.kill().await;
            let _ = child.wait().await;
        }
    }
}

/// Se um id específico ainda está no registro global (testes de kill/shutdown sem depender do
/// total global, que outros testes em paralelo também mexem).
#[cfg(test)]
pub(crate) fn is_child_live(id: u64) -> bool {
    LIVE_CHILDREN.lock().unwrap_or_else(|e| e.into_inner()).contains_key(&id)
}

/// Prazo padrão para abrir e configurar uma sessão; o trabalho em si usa [`work_timeout`]. Agentes
/// podem sobrescrever com `timeoutSeconds`.
pub const DEFAULT_SETUP_TIMEOUT: Duration = Duration::from_secs(180);

pub const MAX_TIMEOUT: Duration = Duration::from_secs(86_400);

/// `npx` e afins baixam o pacote antes de responder ao `initialize`.
const RUNNER_START: Duration = Duration::from_secs(300);

fn downloads_first(agent: &AcpAgent) -> bool {
    let stem = Path::new(&agent.command).file_stem().map(|s| s.to_string_lossy().to_ascii_lowercase());
    matches!(stem.as_deref(), Some("npx" | "pnpx" | "bunx" | "uvx"))
}

/// Teto da partida do processo: curto para um executável local, longo quando há download.
pub fn start_limit(agent: &AcpAgent, local: Duration) -> Duration {
    if downloads_first(agent) { RUNNER_START } else { local }
}

pub fn effective_timeout(agent: &AcpAgent) -> Duration {
    let seconds = agent.timeout_seconds.unwrap_or(DEFAULT_SETUP_TIMEOUT.as_secs()).clamp(1, MAX_TIMEOUT.as_secs());
    Duration::from_secs(seconds)
}

/// Prazo do trabalho, pedido na tela ou delegado em segundo plano: ninguém fica preso esperando e o
/// usuário pode parar, então só o prazo configurado no agente encurta o teto. O tempo esperando uma
/// permissão também conta aqui.
pub fn work_timeout(agent: Option<&AcpAgent>) -> Duration {
    match agent {
        Some(agent) if agent.timeout_seconds.is_some() => effective_timeout(agent),
        _ => MAX_TIMEOUT,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pair(name: &str, value: &str) -> (String, String) {
        (name.to_string(), value.to_string())
    }

    #[test]
    fn hide_flags_match_the_platform() {
        #[cfg(windows)]
        assert_eq!(hide_window_flags(), Some(CREATE_NO_WINDOW));
        #[cfg(not(windows))]
        assert_eq!(hide_window_flags(), None);
    }

    #[test]
    fn child_env_never_leaks_mika_master_key_or_api_keys_even_if_allowlisted() {
        let parent = vec![
            pair("PATH", "/usr/bin"),
            pair("MIKA_MASTER_KEY", "deadbeef"),
            pair("MIKA_TEST_ACP_MASTER_KEY", "also-secret"),
            pair("OPENAI_API_KEY", "sk-1"),
            pair("HTTP_PROXY", "http://user:pass@proxy"),
            pair("CUSTOM_HARNESS_VAR", "from-parent"),
        ];
        let declared = BTreeMap::from([("OPENAI_API_KEY".to_string(), "sk-mine".to_string())]);
        let allowlist = vec!["MIKA_MASTER_KEY".to_string(), "CUSTOM_HARNESS_VAR".to_string()];
        let env = child_env(parent, &declared, Some(&allowlist));
        assert_eq!(env.get("PATH").map(String::as_str), Some("/usr/bin"));
        assert_eq!(env.get("CUSTOM_HARNESS_VAR").map(String::as_str), Some("from-parent"));
        assert!(!env.contains_key("MIKA_MASTER_KEY"), "MIKA_MASTER_KEY vazou: {env:?}");
        assert!(!env.contains_key("MIKA_TEST_ACP_MASTER_KEY"));
        assert!(!env.contains_key("HTTP_PROXY"));
        assert_eq!(env.get("OPENAI_API_KEY").map(String::as_str), Some("sk-mine"), "env declarado vence");
    }

    #[test]
    fn validate_cwd_canonicalizes_existing_directories_and_rejects_invalid_paths() {
        let dir = std::env::temp_dir();
        let canonical = validate_cwd(&dir.to_string_lossy()).unwrap();
        assert!(canonical.is_absolute() && canonical.is_dir());
        assert!(validate_cwd("relative/path").is_err());
        assert!(validate_cwd("/definitely/not/here/mika-acp").is_err());
        let file = std::env::temp_dir().join(format!("mika-acp-file-{}.txt", uuid::Uuid::new_v4()));
        std::fs::write(&file, "x").unwrap();
        assert!(validate_cwd(&file.to_string_lossy()).unwrap_err().contains("pasta"));
        let _ = std::fs::remove_file(file);
    }

    #[test]
    fn a_package_runner_gets_time_to_download_before_the_handshake() {
        let local = Duration::from_secs(30);
        let with = |command: &str| start_limit(&AcpAgent { command: command.into(), ..Default::default() }, local);
        assert_eq!(with("gemini"), local);
        assert!(with("npx") > local && with("C:/node/npx.cmd") > local);
    }

    #[test]
    fn timeout_is_configurable_and_clamped() {
        let mut agent = AcpAgent::default();
        assert_eq!(effective_timeout(&agent), DEFAULT_SETUP_TIMEOUT);
        agent.timeout_seconds = Some(300);
        assert_eq!(effective_timeout(&agent), Duration::from_secs(300));
        agent.timeout_seconds = Some(0);
        assert_eq!(effective_timeout(&agent), Duration::from_secs(1));
    }

    #[test]
    fn work_outlives_the_setup_deadline_unless_configured() {
        let mut agent = AcpAgent::default();
        assert!(work_timeout(Some(&agent)) >= Duration::from_secs(3600));
        agent.timeout_seconds = Some(300);
        assert_eq!(work_timeout(Some(&agent)), Duration::from_secs(300));
    }
}
