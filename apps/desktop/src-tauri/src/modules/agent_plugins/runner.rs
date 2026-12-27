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
const MAX_STDOUT: u64 = 1024 * 1024;
const MAX_STDERR: u64 = 16 * 1024;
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

/// Mata o processo e os descendentes. Só o pai morrendo, um `node` aberto por um `.cmd` ficaria vivo.
async fn kill_tree(child: &mut Child, pid: Option<u32>) {
    if let Some(pid) = pid {
        #[cfg(unix)]
        let mut killer = {
            let mut cmd = Command::new("kill");
            cmd.args(["-KILL", "--", &format!("-{pid}")]);
            cmd
        };
        #[cfg(windows)]
        let mut killer = {
            let mut cmd = Command::new("taskkill");
            cmd.args(["/T", "/F", "/PID", &pid.to_string()]).creation_flags(0x0800_0000);
            cmd
        };
        let _ = killer.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).status().await;
    }
    let _ = child.kill().await;
}

/// Lê até o fim (para o filho nunca travar num pipe cheio) guardando só os primeiros `keep` bytes.
async fn drain(reader: Option<impl AsyncRead + Unpin>, keep: u64) -> std::io::Result<(Vec<u8>, bool)> {
    let Some(mut reader) = reader else { return Ok((Vec::new(), false)) };
    let mut kept = Vec::new();
    (&mut reader).take(keep).read_to_end(&mut kept).await?;
    let extra = tokio::io::copy(&mut reader, &mut tokio::io::sink()).await?;
    Ok((kept, extra > 0))
}

struct Output {
    status: std::process::ExitStatus,
    stdout: Vec<u8>,
    overflow: bool,
    stderr: Vec<u8>,
}

async fn communicate(child: &mut Child, input: &[u8]) -> std::io::Result<Output> {
    let (stdin, stdout, stderr) = (child.stdin.take(), child.stdout.take(), child.stderr.take());
    let feed = async move {
        if let Some(mut stdin) = stdin {
            // Hook que não lê o stdin fecha o pipe antes: não é falha dele.
            let _ = stdin.write_all(input).await;
            let _ = stdin.shutdown().await;
        }
    };
    let ((), out, err, status) = tokio::join!(feed, drain(stdout, MAX_STDOUT), drain(stderr, MAX_STDERR), child.wait());
    let ((stdout, overflow), (stderr, _)) = (out?, err?);
    Ok(Output { status: status?, stdout, overflow, stderr })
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
    // Guardado já: um hook que termina e deixa filhos presos à saída perde o id quando é colhido.
    let pid = child.id();
    let finished = tokio::time::timeout(limit, communicate(&mut child, input)).await;
    let output = match finished {
        Ok(output) => output.map_err(|e| format!("perdeu a conexão com o processo: {e}"))?,
        Err(_) => {
            kill_tree(&mut child, pid).await;
            return Err(format!("passou de {}s e foi encerrado", limit.as_secs_f32()));
        }
    };
    if !output.status.success() {
        return Err(format!("terminou com erro ({}) {}", output.status, tail(&output.stderr)).trim_end().to_string());
    }
    if output.overflow {
        return Err("escreveu mais de 1 MB na saída".into());
    }
    parse_stdout(&output.stdout)
}

#[cfg(test)]
#[path = "runner_tests.rs"]
mod tests;
