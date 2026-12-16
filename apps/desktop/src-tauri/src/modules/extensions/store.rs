//! Extensão instalada = `<app_data>/extensions/<id>/` com os arquivos do commit aprovado e um
//! `.mika-install.json` (origem, SHA, servidores MCP criados). Cada `mcp-server` escolhido vira uma
//! entrada `ext.<id>.<contribuição>` no `mcp.json`, DESLIGADA: o usuário liga na lista de servidores
//! depois de ver o comando. Puro sobre caminhos e documentos — quem fala com rede e IPC é `channels`.

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use super::manifest::{is_safe_relative, is_valid_id, Contribution, Manifest, MANIFEST_FILE};
use crate::modules::mcp::editor::{self, ServerInput};

pub const RECORD_FILE: &str = ".mika-install.json";

/// Confere cada arquivo listado em `checksums`; um arquivo listado que não veio também falha.
pub fn verify(manifest: &Manifest, files: &BTreeMap<String, Vec<u8>>) -> Result<(), String> {
    let Some(checksums) = &manifest.checksums else { return Ok(()) };
    for (path, expected) in &checksums.files {
        let bytes = files.get(path).ok_or_else(|| format!("{path} está no checksum mas não no pacote"))?;
        if !hex::encode(Sha256::digest(bytes)).eq_ignore_ascii_case(expected) {
            return Err(format!("checksum de {path} não confere: o arquivo mudou depois de assinado"));
        }
    }
    Ok(())
}

pub fn server_name(manifest: &Manifest, contribution: &Contribution) -> Result<String, String> {
    editor::parse_name(&json!(format!("ext.{}.{}", manifest.id, contribution.id)))
}

fn server_input(contribution: &Contribution, folder: &Path) -> ServerInput {
    let http = contribution.transport.as_deref() == Some("http");
    ServerInput {
        command: contribution.command.clone().unwrap_or_default(),
        args: contribution.args.clone(),
        env: contribution.env.iter().map(|(k, v)| (k.clone(), Some(v.clone()))).collect(),
        cwd: (!http).then(|| folder.to_string_lossy().into_owned()),
        url: if http { contribution.url.clone() } else { None },
        headers: BTreeMap::new(),
        enabled: false,
    }
}

/// Grava a pasta inteira num temporário e só então troca: reinstalar nunca deixa meia extensão.
fn write_folder(root: &Path, id: &str, files: &BTreeMap<String, Vec<u8>>) -> Result<PathBuf, String> {
    let target = root.join(id);
    let staging = root.join(format!(".{id}.{}.tmp", std::process::id()));
    let _ = fs::remove_dir_all(&staging);
    for (path, bytes) in files {
        if !is_safe_relative(path) {
            return Err(format!("caminho fora da extensão: {path}"));
        }
        let file = staging.join(path);
        fs::create_dir_all(file.parent().unwrap_or(&staging)).map_err(|e| e.to_string())?;
        fs::write(&file, bytes).map_err(|e| format!("não gravou {path}: {e}"))?;
    }
    let _ = fs::remove_dir_all(&target);
    fs::rename(&staging, &target).map_err(|e| format!("não moveu a extensão para {}: {e}", target.display()))?;
    Ok(target)
}

pub struct Install<'a> {
    pub manifest: &'a Manifest,
    pub source: String,
    pub sha: String,
    pub chosen: Vec<&'a Contribution>,
}

/// Grava os arquivos, registra a instalação e põe os servidores em `mcp_doc`. Devolve os nomes criados.
pub fn install(root: &Path, mcp_doc: &mut Value, plan: &Install, files: &BTreeMap<String, Vec<u8>>) -> Result<Vec<String>, String> {
    verify(plan.manifest, files)?;
    forget_servers(root, &plan.manifest.id, mcp_doc);
    let folder = write_folder(root, &plan.manifest.id, files)?;
    let mut servers = Vec::new();
    for contribution in &plan.chosen {
        let name = server_name(plan.manifest, contribution)?;
        editor::upsert(mcp_doc, &name, server_input(contribution, &folder), None)?;
        servers.push(name);
    }
    let record = json!({ "source": plan.source, "sha": plan.sha, "servers": servers, "installedAt": chrono::Utc::now().to_rfc3339() });
    fs::write(folder.join(RECORD_FILE), serde_json::to_vec_pretty(&record).unwrap_or_default()).map_err(|e| e.to_string())?;
    Ok(servers)
}

fn read_record(folder: &Path) -> Option<Value> {
    serde_json::from_slice(&fs::read(folder.join(RECORD_FILE)).ok()?).ok()
}

/// Tira do `mcp_doc` os servidores que a instalação anterior criou. Devolve os nomes removidos.
fn forget_servers(root: &Path, id: &str, mcp_doc: &mut Value) -> Vec<String> {
    let names: Vec<String> = read_record(&root.join(id))
        .and_then(|r| r.get("servers").cloned())
        .and_then(|s| serde_json::from_value(s).ok())
        .unwrap_or_default();
    names.into_iter().filter(|name| editor::remove(mcp_doc, name).is_ok()).collect()
}

pub fn uninstall(root: &Path, id: &str, mcp_doc: &mut Value) -> Result<Vec<String>, String> {
    if !is_valid_id(id) || !root.join(id).join(RECORD_FILE).is_file() {
        return Err(format!("extensão '{id}' não está instalada"));
    }
    let removed = forget_servers(root, id, mcp_doc);
    fs::remove_dir_all(root.join(id)).map_err(|e| format!("não apagou a pasta da extensão: {e}"))?;
    Ok(removed)
}

/// Uma linha por pasta com manifesto e registro; pasta sem registro (cópia manual) fica de fora.
pub fn list(root: &Path) -> Vec<Value> {
    let Ok(dir) = fs::read_dir(root) else { return Vec::new() };
    let mut rows: Vec<Value> = dir
        .flatten()
        .filter_map(|entry| {
            let folder = entry.path();
            let record = read_record(&folder)?;
            let manifest = super::manifest::parse(&fs::read(folder.join(MANIFEST_FILE)).ok()?).ok()?;
            Some(json!({
                "id": manifest.id, "name": manifest.name, "version": manifest.version,
                "description": manifest.description, "source": record["source"], "sha": record["sha"],
                "servers": record["servers"], "installedAt": record["installedAt"],
            }))
        })
        .collect();
    rows.sort_by(|a, b| a["name"].as_str().cmp(&b["name"].as_str()));
    rows
}

#[cfg(test)]
#[path = "store_tests.rs"]
mod tests;
