//! Um processo novo por chamada de hook: um objeto JSON no stdin, no máximo um objeto JSON no stdout.
//! O código é de terceiro, então roda com a mesma lista curta de variáveis dos servidores MCP, com teto de
//! tempo e de saída, e o processo e os filhos dele morrem no estouro.

use std::process::Stdio;
use std::time::Duration;

use serde_json::Value;
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWriteExt};
use tokio::process::{Child, Command};

use super::hooks_config::Handler;
use super::mcp_config::plugin_env;
use super::paths::Roots;
use crate::modules::integrations::acp::locate;
use crate::modules::mcp::client::{child_env, utf8_vars};

pub const TIMEOUT: Duration = Duration::from_secs(10);
const MAX_STDOUT: usize = 1024 * 1024;
const MAX_STDERR: usize = 16 * 1024;
/// Quanto esperar pelo que já está no pipe depois que o hook terminou.
const DRAIN: Duration = Duration::from_millis(250);
const MAX_REASON_CHARS: usize = 300;

fn build(handler: &Handler, roots: &Roots) -> Result<Command, String> {
    let path = locate::search_path();
    let mut declared = plugin_env(roots);
    declared.insert("PATH".into(), path.to_string_lossy().into_owned());
    let mut cmd = Command::new(locate::find_command(&handler.command, &path)?);
    cmd.args(&handler.args)
        .env_clear()
        .envs(child_env(utf8_vars(std::env::vars_os()), &declared))
        .current_dir(&roots.root)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    // Grupo próprio: o estouro de tempo derruba também o que o hook abriu.
    #[cfg(unix)]
    cmd.process_group(0);
    #[cfg(windows)]
    cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    Ok(cmd)
}

/// Mata o processo e os descendentes ao sair de cena: no estouro de tempo e também quando o usuário para o
/// turno, que só larga a future. Só o pai morrendo, um `node` aberto por um `.cmd` ficaria vivo.
struct Tree(Option<u32>);

impl Drop for Tree {
    fn drop(&mut self) {
        let Some(pid) = self.0 else { return };
        #[cfg(unix)]
        let mut killer = {
            let mut cmd = std::process::Command::new("kill");
            cmd.args(["-KILL", "--", &format!("-{pid}")]);
            cmd
        };
        #[cfg(windows)]
        let mut killer = {
            use std::os::windows::process::CommandExt;
            let mut cmd = std::process::Command::new("taskkill");
            cmd.args(["/T", "/F", "/PID", &pid.to_string()]).creation_flags(0x0800_0000);
            cmd
        };
        // Espera terminar: o `taskkill` acha os filhos pelo pai, que o `kill_on_drop` mata logo depois.
        let _ = killer.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).status();
    }
}

/// O começo de uma saída do hook. O resto é lido e descartado, para o filho nunca travar num pipe cheio.
struct Kept {
    bytes: Vec<u8>,
    limit: usize,
    overflow: bool,
}

impl Kept {
    fn new(limit: usize) -> Self {
        Self { bytes: Vec::new(), limit, overflow: false }
    }

    async fn fill(&mut self, reader: Option<impl AsyncRead + Unpin>) {
        let Some(mut reader) = reader else { return };
        let mut chunk = [0u8; 8192];
        while let Ok(read @ 1..) = reader.read(&mut chunk).await {
            let room = read.min(self.limit - self.bytes.len());
            self.bytes.extend_from_slice(&chunk[..room]);
            self.overflow |= room < read;
        }
    }
}

struct Output {
    status: std::process::ExitStatus,
    stdout: Kept,
    stderr: Kept,
}

/// Quem decide o fim é o processo, não o pipe: um filho que ele deixou rodando segura a saída aberta.
async fn communicate(child: &mut Child, input: &[u8]) -> std::io::Result<Output> {
    let (stdin, out, err) = (child.stdin.take(), child.stdout.take(), child.stderr.take());
    let (mut stdout, mut stderr) = (Kept::new(MAX_STDOUT), Kept::new(MAX_STDERR));
    let status = {
        let feed = async move {
            if let Some(mut stdin) = stdin {
                // Hook que não lê o stdin fecha o pipe antes: não é falha dele.
                let _ = stdin.write_all(input).await;
                let _ = stdin.shutdown().await;
            }
        };
        let mut pipes = std::pin::pin!(async { tokio::join!(feed, stdout.fill(out), stderr.fill(err)) });
        tokio::select! {
            status = child.wait() => {
                let _ = tokio::time::timeout(DRAIN, &mut pipes).await;
                status
            }
            _ = &mut pipes => child.wait().await,
        }?
    };
    Ok(Output { status, stdout, stderr })
}

/// `None` = sem opinião (stdout vazio). `{}`, texto solto ou dois objetos são saída inválida.
fn parse_stdout(bytes: &[u8]) -> Result<Option<Value>, String> {
    let text = std::str::from_utf8(bytes).map_err(|_| "a saída não é UTF-8")?;
    if text.trim_matches([' ', '\t', '\r', '\n']).is_empty() {
        return Ok(None);
    }
    serde_json::from_str(text).map(Some).map_err(|e| format!("a saída não é um objeto JSON: {e}"))
}

fn tail(stderr: &[u8]) -> String {
    let text = String::from_utf8_lossy(stderr);
    let line = text.lines().rev().map(str::trim).find(|line| !line.is_empty()).unwrap_or_default();
    crate::modules::system::log_redact::redact(&line.chars().take(MAX_REASON_CHARS).collect::<String>())
}

pub async fn run(handler: &Handler, roots: &Roots, input: &[u8], limit: Duration) -> Result<Option<Value>, String> {
    let mut child = build(handler, roots)?.spawn().map_err(|e| format!("não abriu {}: {e}", handler.command))?;
    // Depois de `child`: cai antes dele, com o pai ainda vivo.
    let mut tree = Tree(child.id());
    let finished = tokio::time::timeout(limit, communicate(&mut child, input)).await;
    let output = match finished {
        Ok(output) => output.map_err(|e| format!("perdeu a conexão com o processo: {e}"))?,
        Err(_) => return Err(format!("passou de {}s e foi encerrado", limit.as_secs_f32())),
    };
    tree.0 = None;
    if !output.status.success() {
        return Err(format!("terminou com erro ({}) {}", output.status, tail(&output.stderr.bytes)).trim_end().to_string());
    }
    if output.stdout.overflow {
        return Err("escreveu mais de 1 MB na saída".into());
    }
    parse_stdout(&output.stdout.bytes)
}

#[cfg(test)]
#[path = "runner_tests.rs"]
mod tests;
