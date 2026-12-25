//! Detecta CLIs de agentes de código instalados e os configura sozinho. `claude` e `codex` não falam
//! ACP: precisam de um adaptador, que roda instalado ou via `npx` com versão fixada. Nada é baixado
//! nem executado aqui, só na primeira vez que o usuário testa ou usa o agente.

use std::path::{Path, PathBuf};

use serde::Serialize;

use super::locate::{find_command, search_path};
use crate::modules::integrations::settings::{AcpAgent, Settings};

pub const MAX_AGENTS: usize = 12;

struct Adapter {
    bin: &'static str,
    package: &'static str,
    version: &'static str,
}

struct Known {
    id: &'static str,
    name: &'static str,
    bins: &'static [&'static str],
    args: &'static [&'static str],
    adapter: Option<Adapter>,
    env: &'static [&'static str],
}

const fn native(id: &'static str, name: &'static str, bins: &'static [&'static str], args: &'static [&'static str]) -> Known {
    Known { id, name, bins, args, adapter: None, env: &[] }
}

/// Comandos e versões conferidos no registro oficial do ACP (cdn.agentclientprotocol.com/registry).
/// A ordem é a de prioridade: sem agente padrão escolhido, vale o primeiro da lista.
const CATALOG: &[Known] = &[
    Known {
        id: "claude",
        name: "Claude Code",
        bins: &["claude"],
        args: &[],
        adapter: Some(Adapter { bin: "claude-agent-acp", package: "@agentclientprotocol/claude-agent-acp", version: "0.119.2" }),
        env: &["CLAUDE_CONFIG_DIR"],
    },
    Known {
        id: "codex",
        name: "Codex",
        bins: &["codex"],
        args: &[],
        adapter: Some(Adapter { bin: "codex-acp", package: "@agentclientprotocol/codex-acp", version: "2.17.0" }),
        env: &["CODEX_HOME"],
    },
    native("gemini", "Gemini CLI", &["gemini"], &["--acp"]),
    native("opencode", "OpenCode", &["opencode"], &["acp"]),
    native("agy", "Antigravity", &["agy"], &["acp"]),
    Known {
        id: "grok",
        name: "Grok Build",
        bins: &["grok"],
        args: &["agent", "stdio"],
        adapter: None,
        env: &["GROK_HOME"],
    },
    native("copilot", "GitHub Copilot", &["copilot"], &["--acp"]),
    native("cursor", "Cursor", &["cursor-agent"], &["acp"]),
    native("qwen", "Qwen Code", &["qwen"], &["--acp"]),
    native("kimi", "Kimi", &["kimi"], &["acp"]),
    native("cline", "Cline", &["cline"], &["--acp"]),
    native("kilo", "Kilo", &["kilo", "kilocode"], &["acp"]),
    native("kiro", "Kiro CLI", &["kiro-cli"], &["acp"]),
    native("auggie", "Auggie CLI", &["auggie"], &["--acp"]),
    native("vibe", "Mistral Vibe", &["vibe-acp"], &[]),
];

/// Como o agente detectado conversa com a Mika.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Via {
    Native,
    Adapter,
    Npx,
    /// CLI instalado, mas falta o Node.js para rodar o adaptador.
    MissingNode,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Detected {
    pub id: &'static str,
    pub name: &'static str,
    pub path: String,
    pub command: String,
    pub args: Vec<String>,
    pub via: Via,
    /// Id do agente já configurado que corresponde a este CLI.
    pub agent_id: Option<String>,
    /// Variáveis do ambiente que este CLI usa para achar a própria configuração.
    pub env_allowlist: &'static [&'static str],
}

fn launch(known: &Known, find: &dyn Fn(&str) -> Option<PathBuf>) -> Option<Detected> {
    let cli = known.bins.iter().find_map(|bin| find(bin).map(|path| (*bin, path)));
    let own = |args: &[&str]| args.iter().map(|arg| arg.to_string()).collect::<Vec<_>>();
    let (path, command, args, via) = match &known.adapter {
        None => {
            let (bin, path) = cli?;
            (path, bin, own(known.args), Via::Native)
        }
        Some(adapter) => match (find(adapter.bin), cli) {
            (Some(path), _) => (path, adapter.bin, Vec::new(), Via::Adapter),
            (None, Some((_, path))) => {
                let via = if find("npx").is_some() { Via::Npx } else { Via::MissingNode };
                (path, "npx", vec!["-y".to_string(), format!("{}@{}", adapter.package, adapter.version)], via)
            }
            (None, None) => return None,
        },
    };
    let path = path.to_string_lossy().into_owned();
    Some(Detected { id: known.id, name: known.name, path, command: command.into(), args, via, agent_id: None, env_allowlist: known.env })
}

pub(crate) fn scan_with(find: &dyn Fn(&str) -> Option<PathBuf>) -> Vec<Detected> {
    CATALOG.iter().filter_map(|known| launch(known, find)).collect()
}

/// Só consulta o disco; pode demorar com PATH em rede, então chame fora da thread async.
pub fn scan() -> Vec<Detected> {
    let path = search_path();
    scan_with(&|bin| find_command(bin, &path).ok())
}

fn stem(command: &str) -> String {
    Path::new(command.trim()).file_stem().map(|s| s.to_string_lossy().to_ascii_lowercase()).unwrap_or_default()
}

fn known(id: &str) -> Option<&'static Known> {
    CATALOG.iter().find(|known| known.id == id)
}

fn corresponds(agent: &AcpAgent, known: &Known) -> bool {
    let command = stem(&agent.command);
    agent.id == known.id
        || known.bins.contains(&command.as_str())
        || known.adapter.as_ref().is_some_and(|adapter| {
            command == adapter.bin || agent.args.iter().any(|arg| arg.starts_with(adapter.package))
        })
}

/// Id de catálogo do CLI por trás de um agente configurado, qualquer que seja o id que o usuário deu.
pub(crate) fn catalog_id(agent: &AcpAgent) -> Option<&'static str> {
    CATALOG.iter().find(|known| corresponds(agent, known)).map(|known| known.id)
}

/// Liga cada CLI detectado ao agente configurado correspondente, se houver.
pub fn link(settings: &Settings, detected: &mut [Detected]) {
    for item in detected {
        let entry = known(item.id);
        let agent = settings.acp_agents.iter().find(|agent| entry.is_some_and(|entry| corresponds(agent, entry)));
        item.agent_id = agent.map(|agent| agent.id.clone());
    }
}

const ACP_FLAGS: &[&str] = &["--acp", "acp", "--experimental-acp", "--stdio"];

/// Configuração que nunca funcionaria: o CLI de um agente que exige adaptador (`claude --acp`) ou um
/// CLI nativo sem o argumento que liga o ACP — ou com a flag errada (`opencode --acp` quando o CLI
/// só aceita o subcomando `opencode acp`). Qualquer outro argumento é escolha do usuário: não toca.
fn cannot_speak_acp(agent: &AcpAgent, known: &Known) -> bool {
    if !known.bins.contains(&stem(&agent.command).as_str()) {
        return false;
    }
    match known.adapter {
        Some(_) => agent.args.iter().all(|arg| ACP_FLAGS.contains(&arg.as_str())),
        None => {
            !known.args.is_empty()
                && (agent.args.is_empty()
                    || (agent.args.len() == 1
                        && ACP_FLAGS.contains(&agent.args[0].as_str())
                        && agent.args != known.args))
        }
    }
}

fn configured(item: &Detected) -> AcpAgent {
    AcpAgent {
        id: item.id.into(),
        name: item.name.into(),
        command: item.command.clone(),
        args: item.args.clone(),
        env_allowlist: (!item.env_allowlist.is_empty()).then(|| item.env_allowlist.iter().map(|name| name.to_string()).collect()),
        ..Default::default()
    }
}

/// Adiciona os CLIs detectados que faltam e conserta os que não funcionariam, preservando modelo,
/// modo, prazo, ambiente e presets. Devolve se algo mudou.
pub fn configure(settings: &mut Settings, detected: &[Detected]) -> bool {
    if settings.acp_auto_detect_off {
        return false;
    }
    let before = settings.acp_agents.clone();
    for item in detected.iter().filter(|item| item.via != Via::MissingNode) {
        let Some(entry) = known(item.id) else { continue };
        if let Some(agent) = settings.acp_agents.iter_mut().find(|agent| corresponds(agent, entry)) {
            if cannot_speak_acp(agent, entry) {
                agent.command = item.command.clone();
                agent.args = item.args.clone();
            }
            continue;
        }
        let ignored = settings.acp_ignored.iter().any(|id| id == item.id);
        if !ignored && settings.acp_agents.len() < MAX_AGENTS {
            settings.acp_agents.push(configured(item));
        }
    }
    settings.acp_agents != before
}

/// Agente detectado que o usuário removeu não volta na próxima varredura; se ele o adicionar de
/// novo, deixa de ser ignorado.
pub fn remember_removed(settings: &mut Settings, previous: &[AcpAgent]) {
    let present = |agents: &[AcpAgent], known: &Known| agents.iter().any(|agent| corresponds(agent, known));
    for known in CATALOG {
        let now = present(&settings.acp_agents, known);
        if now {
            settings.acp_ignored.retain(|id| id != known.id);
        } else if present(previous, known) && !settings.acp_ignored.iter().any(|id| id == known.id) {
            settings.acp_ignored.push(known.id.into());
        }
    }
}

#[cfg(test)]
#[path = "detect_tests.rs"]
mod tests;
