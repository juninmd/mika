//! Canais `mika:extensions-*` da seção "Extensões da comunidade" (Ferramentas › MCP).
//!
//! Toda rota é da superfície do dono: instalar grava código que vira processo. Erro de negócio
//! (repo sem manifesto, checksum que não confere) volta como `{ ok: false, error }`.

use std::collections::BTreeMap;
use std::path::PathBuf;

use async_trait::async_trait;
use serde_json::{json, Value};
use tauri::AppHandle;

use super::{manifest, source, store};
use crate::config::store::ConfigStore;
use crate::modules::mcp::{config as mcp_config, env_secrets, lifecycle};
use crate::native::NativeModule;
use crate::protocol::InvokeContext;
use crate::shell_actions::is_owner_surface;

pub const CH_INSPECT: &str = "mika:extensions-inspect";
pub const CH_INSTALL: &str = "mika:extensions-install";
pub const CH_LIST: &str = "mika:extensions-list";
pub const CH_REMOVE: &str = "mika:extensions-remove";
const CHANNELS: &[&str] = &[CH_INSPECT, CH_INSTALL, CH_LIST, CH_REMOVE];

struct ExtensionsModule;

#[async_trait]
impl NativeModule for ExtensionsModule {
    fn name(&self) -> &'static str {
        "extensions"
    }

    fn channels(&self) -> &'static [&'static str] {
        CHANNELS
    }

    async fn invoke(&self, app: &AppHandle, ctx: &InvokeContext, channel: &str, payload: Value) -> Result<Value, String> {
        if !is_owner_surface(ctx.window_type) {
            return Err(format!("{channel} recusado para {:?}", ctx.window_type));
        }
        let root = crate::state::app_data_dir(app).map_err(|e| e.to_string())?.join("extensions");
        let outcome = match channel {
            CH_LIST => return Ok(json!({ "dir": root, "extensions": store::list(&root) })),
            CH_INSPECT => inspect(app, &payload).await,
            CH_INSTALL => install(app, &root, &payload).await,
            CH_REMOVE => remove(app, &root, &payload).await,
            other => return Err(format!("canal '{other}' declarado em `extensions` mas não tratado")),
        };
        Ok(outcome.unwrap_or_else(|error| json!({ "ok": false, "error": error })))
    }
}

fn text<'a>(payload: &'a Value, key: &str) -> Result<&'a str, String> {
    payload.get(key).and_then(Value::as_str).filter(|s| s.len() <= 512).ok_or_else(|| format!("{key} ausente"))
}

async fn fetch_manifest(store: &ConfigStore, src: &source::Source, sha: &str) -> Result<manifest::Manifest, String> {
    let bytes = source::fetch_file(store, src, sha, manifest::MANIFEST_FILE).await.map_err(|e| format!("sem {}: {e}", manifest::MANIFEST_FILE))?;
    manifest::parse(&bytes)
}

async fn inspect(app: &AppHandle, payload: &Value) -> Result<Value, String> {
    let store = crate::state::config_store(app)?;
    let src = source::parse_source(text(payload, "source")?)?;
    let sha = source::resolve_sha(&store, &src).await?;
    let parsed = fetch_manifest(&store, &src, &sha).await?;
    Ok(json!({ "ok": true, "source": src.label(), "sha": sha, "manifest": manifest::describe(&parsed) }))
}

async fn install(app: &AppHandle, root: &std::path::Path, payload: &Value) -> Result<Value, String> {
    let store = crate::state::config_store(app)?;
    let src = source::parse_source(text(payload, "source")?)?;
    let sha = text(payload, "sha")?.to_string();
    if !source::is_commit_sha(&sha) {
        return Err("sha precisa ser o commit que a tela mostrou".into());
    }
    let wanted: Vec<String> = serde_json::from_value(payload.get("contributions").cloned().unwrap_or_default()).map_err(|_| "contributions inválido")?;
    let parsed = fetch_manifest(&store, &src, &sha).await?;
    let chosen: Vec<&manifest::Contribution> = parsed.contributions.iter().filter(|c| wanted.contains(&c.id) && manifest::INSTALLABLE.contains(&c.kind.as_str())).collect();
    if chosen.is_empty() {
        return Err("escolha ao menos uma contribuição que a Mika já instala".into());
    }
    let files = download(&store, &src, &sha).await?;

    let mcp_dir = mcp_config::mcp_data_dir(app)?;
    let _edit = crate::modules::mcp::servers::edit_lock().lock().await;
    let mut doc = env_secrets::load_plain_document(&mcp_dir, &store)?;
    std::fs::create_dir_all(root).map_err(|e| e.to_string())?;
    let plan = store::Install { manifest: &parsed, source: src.label(), sha, chosen };
    let servers = store::install(root, &mut doc, &plan, &files)?;
    env_secrets::write_sealed_document(&mcp_dir, &doc, &store)?;
    log::info!("extensions: instalada (id={}, servers={servers:?})", parsed.id);
    lifecycle::notify_changed(app);
    Ok(json!({ "ok": true, "id": parsed.id, "servers": servers }))
}

async fn download(store: &ConfigStore, src: &source::Source, sha: &str) -> Result<BTreeMap<String, Vec<u8>>, String> {
    let mut files = BTreeMap::new();
    for entry in source::list_entries(store, src, sha).await? {
        let bytes = source::fetch_file(store, src, sha, &entry.path).await?;
        files.insert(entry.path, bytes);
    }
    Ok(files)
}

async fn remove(app: &AppHandle, root: &std::path::Path, payload: &Value) -> Result<Value, String> {
    let store = crate::state::config_store(app)?;
    let id = text(payload, "id")?;
    let mcp_dir: PathBuf = mcp_config::mcp_data_dir(app)?;
    let _edit = crate::modules::mcp::servers::edit_lock().lock().await;
    let mut doc = env_secrets::load_plain_document(&mcp_dir, &store)?;
    let removed = store::uninstall(root, id, &mut doc)?;
    env_secrets::write_sealed_document(&mcp_dir, &doc, &store)?;
    for name in &removed {
        crate::modules::mcp::invalidate_server(name);
        lifecycle::stop_server(name).await;
    }
    log::info!("extensions: removida (id={id})");
    lifecycle::notify_changed(app);
    Ok(json!({ "ok": true }))
}

pub fn modules() -> Vec<Box<dyn NativeModule>> {
    vec![Box::new(ExtensionsModule)]
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Contrato cross-language: cada canal existe no contrato TS — senão a UI nunca o manda.
    #[test]
    fn every_channel_is_declared_in_the_typescript_contract() {
        let contract = include_str!("../../../../../../packages/sdk/src/contracts/desktop-ipc-channels.ts");
        for channel in CHANNELS {
            assert!(contract.contains(&format!("'{channel}'")), "canal {channel} não existe em desktop-ipc-channels.ts");
        }
    }
}
