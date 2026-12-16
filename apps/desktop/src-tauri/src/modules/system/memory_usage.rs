//! `mika:get-memory-usage`: onde a RAM da Mika está, separada por processo e por modelo.
//!
//! O Gerenciador de Tarefas agrupa tudo sob "Mika"; aqui a árvore de processos do app é aberta em
//! backend, WebViews (renderer, GPU, utilitários) e filhos de terceiros (servidores MCP, `npx`).
//! Só nome do executável sai daqui: a linha de comando de um MCP pode carregar token.

use std::collections::HashSet;

use serde_json::{json, Value};
use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};

const MIB: u64 = 1024 * 1024;

/// Um processo como o SO o vê, já sem a linha de comando inteira.
struct Proc {
    pid: u32,
    parent: Option<u32>,
    name: String,
    /// Valor de `--type=` do Chromium/WebView2, quando houver.
    chromium_type: Option<String>,
    bytes: u64,
}

fn kind(proc: &Proc, own_pid: u32) -> &'static str {
    if proc.pid == own_pid {
        return "backend";
    }
    webview2_kind(proc).or_else(|| webkit_kind(&proc.name)).unwrap_or("child")
}

/// Windows: todo processo do WebView2 é `msedgewebview2.exe`; o papel vem do `--type=`.
fn webview2_kind(proc: &Proc) -> Option<&'static str> {
    if !proc.name.to_ascii_lowercase().contains("webview2") {
        return None;
    }
    Some(match proc.chromium_type.as_deref() {
        Some("renderer") => "webview-renderer",
        Some("gpu-process") => "webview-gpu",
        Some("utility") => "webview-utility",
        Some(_) => "webview-other",
        None => "webview-manager",
    })
}

/// Linux (WebKitGTK): o papel está no nome. No macOS os processos do WKWebView são serviços XPC
/// filhos do launchd, fora desta árvore.
fn webkit_kind(name: &str) -> Option<&'static str> {
    let kind = match name {
        n if n.starts_with("WebKitWebProces") => "webview-renderer",
        n if n.starts_with("WebKitGPUProces") => "webview-gpu",
        n if n.starts_with("WebKitNetworkPr") => "webview-utility",
        n if n.starts_with("WebKit") => "webview-other",
        _ => return None,
    };
    Some(kind)
}

fn chromium_type(cmd: &[std::ffi::OsString]) -> Option<String> {
    cmd.iter().find_map(|arg| arg.to_str()?.strip_prefix("--type=").map(str::to_owned))
}

/// `own_pid` e todos os seus descendentes, do maior consumo para o menor.
fn own_tree(procs: Vec<Proc>, own_pid: u32) -> Vec<Proc> {
    let mut members: HashSet<u32> = HashSet::from([own_pid]);
    loop {
        let before = members.len();
        for proc in &procs {
            if proc.parent.is_some_and(|parent| members.contains(&parent)) {
                members.insert(proc.pid);
            }
        }
        if members.len() == before {
            break;
        }
    }
    let mut tree: Vec<Proc> = procs.into_iter().filter(|proc| members.contains(&proc.pid)).collect();
    tree.sort_by(|a, b| b.bytes.cmp(&a.bytes));
    tree
}

fn processes_json(tree: &[Proc], own_pid: u32) -> Vec<Value> {
    tree.iter()
        .map(|proc| json!({ "pid": proc.pid, "name": proc.name, "kind": kind(proc, own_pid), "memoryMB": proc.bytes / MIB }))
        .collect()
}

fn read_processes(system: &mut System) -> Vec<Proc> {
    let refresh = ProcessRefreshKind::nothing().with_memory().with_cmd(UpdateKind::OnlyIfNotSet);
    system.refresh_processes_specifics(ProcessesToUpdate::All, true, refresh);
    system
        .processes()
        .iter()
        // Linux lists each thread as a task with the whole process's RSS: summing them multiplies it.
        .filter(|(_, process)| process.thread_kind().is_none())
        .map(|(pid, process)| Proc {
            pid: pid.as_u32(),
            parent: process.parent().map(Pid::as_u32),
            name: process.name().to_string_lossy().into_owned(),
            chromium_type: chromium_type(process.cmd()),
            bytes: process.memory(),
        })
        .collect()
}

fn models_json() -> Vec<Value> {
    super::super::inference::model_statuses()
        .into_iter()
        .map(|m| json!({ "id": m.id, "loaded": m.loaded, "idleSeconds": m.idle_secs }))
        .collect()
}

/// Bloqueante: enumera todos os processos. Rode em `spawn_blocking`.
pub(super) fn snapshot() -> Result<Value, String> {
    let mut system = System::new().map_err(|error| error.to_string())?;
    system.refresh_memory();
    let own_pid = sysinfo::get_current_pid().map_err(|error| error.to_string())?.as_u32();
    let tree = own_tree(read_processes(&mut system), own_pid);
    let total: u64 = tree.iter().map(|proc| proc.bytes).sum();
    Ok(json!({
        "machine": { "totalMB": system.total_memory() / MIB, "usedMB": system.used_memory() / MIB },
        "totalMB": total / MIB,
        "processes": processes_json(&tree, own_pid),
        "models": models_json(),
        "unloadAfterSeconds": super::governor::budget().model_idle_unload.map(|d| d.as_secs()),
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn proc(pid: u32, parent: Option<u32>, name: &str, ty: Option<&str>, mb: u64) -> Proc {
        Proc { pid, parent, name: name.into(), chromium_type: ty.map(Into::into), bytes: mb * MIB }
    }

    /// O Gerenciador de Tarefas soma a árvore inteira; um processo de fora (outro app) jamais entra.
    #[test]
    fn the_tree_holds_the_app_and_all_descendants_but_nothing_else() {
        let procs = vec![
            proc(1, None, "explorer.exe", None, 900),
            proc(10, Some(1), "mika-desktop.exe", None, 1200),
            proc(11, Some(10), "msedgewebview2.exe", Some("renderer"), 220),
            proc(12, Some(11), "node.exe", None, 49),
            proc(99, Some(1), "game.exe", None, 4000),
        ];
        let tree = own_tree(procs, 10);
        let pids: Vec<u32> = tree.iter().map(|p| p.pid).collect();
        assert_eq!(pids, vec![10, 11, 12], "ordem do maior para o menor, sem o jogo nem o explorer");
    }

    #[test]
    fn webview_processes_are_split_by_chromium_type_and_mcp_children_stay_apart() {
        let cases = [
            (proc(10, None, "mika-desktop.exe", None, 1), "backend"),
            (proc(11, Some(10), "msedgewebview2.exe", Some("renderer"), 1), "webview-renderer"),
            (proc(12, Some(10), "msedgewebview2.exe", Some("gpu-process"), 1), "webview-gpu"),
            (proc(13, Some(10), "msedgewebview2.exe", Some("utility"), 1), "webview-utility"),
            (proc(14, Some(10), "msedgewebview2.exe", None, 1), "webview-manager"),
            (proc(15, Some(10), "node.exe", None, 1), "child"),
            (proc(16, Some(10), "WebKitWebProcess", None, 1), "webview-renderer"),
            (proc(17, Some(10), "WebKitNetworkProcess", None, 1), "webview-utility"),
        ];
        for (proc, expected) in cases {
            assert_eq!(kind(&proc, 10), expected, "{}", proc.name);
        }
    }

    #[test]
    fn only_the_chromium_type_is_taken_from_the_command_line() {
        let cmd: Vec<std::ffi::OsString> = ["msedgewebview2.exe", "--token=segredo", "--type=gpu-process"].map(Into::into).into();
        assert_eq!(chromium_type(&cmd).as_deref(), Some("gpu-process"));
        assert!(chromium_type(&[]).is_none());
    }
}
