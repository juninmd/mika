//! O que está instalado: `packages/plugin-<nome>` (o pacote), `data/plugin-<nome>` (o `PLUGIN_DATA`, que
//! atravessa atualizações) e `installed.json`. O registro fica FORA do pacote para que nenhum plugin
//! chegue já "ligado". O prefixo `plugin-` evita nomes que o Windows reserva (`con`, `nul`).

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use super::fetch::Origin;
use super::manifest::is_valid_name;
use super::mcp_config::{Server, Transport};
use super::package::{self, Package};
use crate::modules::mcp::editor::{self, ServerInput};

const RECORDS_FILE: &str = "installed.json";
const MAX_SERVER_NAME: usize = 64;

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Record {
    pub enabled: bool,
    pub source: String,
    pub sha: Option<String>,
    pub installed_at: String,
    /// Nome do servidor no plugin → nome no `mcp.json` da Mika.
    pub servers: BTreeMap<String, String>,
    /// Servidor que não entrou no `mcp.json` → motivo, para a tela mostrar.
    pub rejected: BTreeMap<String, String>,
}

pub type Records = BTreeMap<String, Record>;

#[derive(Debug, Clone)]
pub struct Store {
    dir: PathBuf,
}

fn folder(name: &str) -> String {
    format!("plugin-{name}")
}

/// Nome da entrada no `mcp.json`: dentro do alfabeto e do teto do editor; longo demais ganha um hash.
fn mcp_name(plugin: &str, server: &str) -> String {
    let full = format!("plugin.{plugin}.{server}");
    let clean: String = full.chars().map(|c| if c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '.') { c } else { '_' }).collect();
    if clean == full && clean.len() <= MAX_SERVER_NAME {
        return clean;
    }
    let digest = hex::encode(Sha256::digest(full.as_bytes()));
    format!("{}-{}", clean.chars().take(MAX_SERVER_NAME - 9).collect::<String>(), &digest[..8])
}

fn server_input(server: &Server, enabled: bool) -> ServerInput {
    let secrets = |map: &BTreeMap<String, String>| map.iter().map(|(k, v)| (k.clone(), Some(v.clone()))).collect();
    let empty = ServerInput { command: String::new(), args: vec![], env: BTreeMap::new(), cwd: None, url: None, headers: BTreeMap::new(), enabled };
    match &server.transport {
        Transport::Stdio { command, args, env, cwd } => {
            ServerInput { command: command.clone(), args: args.clone(), env: secrets(env), cwd: Some(cwd.to_string_lossy().into_owned()), ..empty }
        }
        Transport::Http { url, headers } => ServerInput { url: Some(url.clone()), headers: secrets(headers), ..empty },
    }
}

impl Store {
    pub fn new(app_data: &Path) -> Self {
        Self { dir: app_data.join("agent-plugins") }
    }

    fn package_dir(&self, name: &str) -> PathBuf {
        self.dir.join("packages").join(folder(name))
    }

    fn data_dir(&self, name: &str) -> PathBuf {
        self.dir.join("data").join(folder(name))
    }

    pub fn staging(&self) -> PathBuf {
        self.dir.join("staging")
    }

    /// Lê o registro. Arquivo quebrado é erro, não lista vazia: a próxima escrita apagaria tudo.
    pub fn records(&self) -> Result<Records, String> {
        match std::fs::read(self.dir.join(RECORDS_FILE)) {
            Ok(bytes) => serde_json::from_slice(&bytes).map_err(|e| format!("{RECORDS_FILE} dos plugins está ilegível: {e}")),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(Records::new()),
            Err(error) => Err(format!("não leu {RECORDS_FILE}: {error}")),
        }
    }

    fn save(&self, records: &Records) -> Result<(), String> {
        std::fs::create_dir_all(&self.dir).map_err(|e| e.to_string())?;
        let staged = self.dir.join(format!("{RECORDS_FILE}.tmp"));
        let bytes = serde_json::to_vec_pretty(records).map_err(|e| e.to_string())?;
        std::fs::write(&staged, bytes).and_then(|()| std::fs::rename(&staged, self.dir.join(RECORDS_FILE))).map_err(|e| format!("não gravou o registro de plugins: {e}"))
    }

    pub fn load(&self, name: &str) -> Result<Package, String> {
        let package = package::load(&self.package_dir(name), &self.data_dir(name))?;
        if package.manifest.name != name {
            return Err(format!("a pasta de '{name}' tem o plugin '{}'", package.manifest.name));
        }
        Ok(package)
    }

    /// Troca a pasta por `staged` guardando a anterior até a nova estar no lugar.
    fn promote(&self, name: &str, staged: &Path) -> Result<(), String> {
        let target = self.package_dir(name);
        let backup = self.staging().join(format!("old-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(self.dir.join("packages")).map_err(|e| e.to_string())?;
        let replaced = target.exists();
        if replaced {
            std::fs::rename(&target, &backup).map_err(|e| format!("não substituiu a versão anterior (algum arquivo dela está em uso?): {e}"))?;
        }
        if let Err(error) = std::fs::rename(staged, &target) {
            if replaced {
                let _ = std::fs::rename(&backup, &target);
            }
            return Err(format!("não moveu o plugin para o lugar: {error}"));
        }
        let _ = std::fs::remove_dir_all(&backup);
        Ok(())
    }

    /// Instala ou atualiza, sempre DESLIGADO: código novo só roda depois que o usuário liga. Por isso a versão
    /// anterior já chega aqui desligada em disco: uma queda no meio não deixa a nova ligada. Servidor que não
    /// cabe no `mcp.json` (nome já usado) fica em `rejected`, sem derrubar o resto.
    pub fn install(&self, staged: &Path, name: &str, origin: &Origin, mcp_doc: &mut Value) -> Result<(), String> {
        if !is_valid_name(name) {
            return Err("nome de plugin inválido".into());
        }
        let mut records = self.records()?;
        if records.get(name).is_some_and(|record| record.enabled) {
            return Err(format!("desligue '{name}' antes de atualizar"));
        }
        self.promote(name, staged)?;
        let package = self.load(name)?;
        forget_servers(records.get(name), mcp_doc);
        let (mut servers, mut rejected) = (BTreeMap::new(), BTreeMap::new());
        for server in &package.servers {
            let entry = mcp_name(name, &server.name);
            match editor::upsert(mcp_doc, &entry, server_input(server, false), None) {
                Ok(_) => {
                    servers.insert(server.name.clone(), entry);
                }
                Err(error) => {
                    rejected.insert(server.name.clone(), error);
                }
            }
        }
        let record = Record { enabled: false, source: origin.label.clone(), sha: origin.sha.clone(), installed_at: chrono::Utc::now().to_rfc3339(), servers, rejected };
        records.insert(name.to_string(), record);
        self.save(&records)
    }

    /// Liga ou desliga o plugin e os servidores dele. Devolve os nomes no `mcp.json`.
    pub fn set_enabled(&self, name: &str, enabled: bool, mcp_doc: &mut Value) -> Result<Vec<String>, String> {
        let mut records = self.records()?;
        let record = records.get_mut(name).ok_or_else(|| format!("plugin '{name}' não está instalado"))?;
        record.enabled = enabled;
        let servers: Vec<String> = record.servers.values().cloned().collect();
        for server in &servers {
            editor::set_enabled(mcp_doc, server, enabled);
        }
        self.save(&records)?;
        Ok(servers)
    }

    pub fn uninstall(&self, name: &str, mcp_doc: &mut Value) -> Result<(), String> {
        let mut records = self.records()?;
        let record = records.remove(name).ok_or_else(|| format!("plugin '{name}' não está instalado"))?;
        forget_servers(Some(&record), mcp_doc);
        for dir in [self.package_dir(name), self.data_dir(name)] {
            match std::fs::remove_dir_all(&dir) {
                Err(error) if error.kind() != std::io::ErrorKind::NotFound => return Err(format!("não apagou {}: {error}", dir.display())),
                _ => {}
            }
        }
        self.save(&records)
    }
}

fn forget_servers(record: Option<&Record>, mcp_doc: &mut Value) {
    for server in record.into_iter().flat_map(|record| record.servers.values()) {
        // O usuário pode já ter apagado a linha na tela de MCP.
        let _ = editor::remove(mcp_doc, server);
    }
}

fn command_line(command: &str, args: &[String]) -> String {
    std::iter::once(command).chain(args.iter().map(String::as_str)).collect::<Vec<_>>().join(" ")
}

/// Tudo que o pacote faria, para a tela mostrar antes de instalar e depois na lista.
pub fn describe(package: &Package) -> Value {
    let short = |text: &str| text.replace(&*package.roots.root.to_string_lossy(), ".");
    let servers: Vec<Value> = package
        .servers
        .iter()
        .map(|server| match &server.transport {
            Transport::Stdio { command, args, .. } => json!({ "name": server.name, "runs": short(&command_line(command, args)) }),
            Transport::Http { url, .. } => json!({ "name": server.name, "runs": url }),
        })
        .collect();
    let hooks: Vec<Value> = package
        .hooks
        .iter()
        .flat_map(|(event, handlers)| handlers.iter().map(move |handler| (event, handler)))
        .map(|(event, handler)| json!({ "event": event.name(), "runs": short(&command_line(&handler.command, &handler.args)) }))
        .collect();
    let skills: Vec<Value> = package.skills.iter().map(|skill| json!({ "name": skill.name, "description": skill.description })).collect();
    let mut described = serde_json::to_value(&package.manifest).unwrap_or_default();
    described["title"] = json!(package.manifest.title());
    described["spec"] = json!(package.manifest.spec.label());
    described["icon"] = json!(package.icon());
    described["skills"] = json!(skills);
    described["servers"] = json!(servers);
    described["hooks"] = json!(hooks);
    described["issues"] = json!(package.issues);
    described
}

#[cfg(test)]
#[path = "store_tests.rs"]
mod tests;
