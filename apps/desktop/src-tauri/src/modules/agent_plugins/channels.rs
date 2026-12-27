//! Canais `mika:agent-plugins-*` da seção "Agent Plugins" (Ferramentas › MCP).
//!
//! Instalar grava código que vira processo, então toda rota é da superfície do dono, e o usuário vê cada
//! comando antes: `inspect` prepara a cópia e devolve um bilhete, `install` promove aquela mesma cópia.

use std::sync::Mutex;

use async_trait::async_trait;
use serde_json::{json, Value};
use tauri::AppHandle;

use super::fetch::{self, Origin};
use super::manifest::is_valid_name;
use super::package;
use super::store::{describe, Store};
use crate::modules::mcp::{self, config as mcp_config, editor, env_secrets, lifecycle};
use crate::native::NativeModule;
use crate::protocol::InvokeContext;
use crate::shell_actions::is_owner_surface;

pub const CH_INSPECT: &str = "mika:agent-plugins-inspect";
pub const CH_INSTALL: &str = "mika:agent-plugins-install";
pub const CH_LIST: &str = "mika:agent-plugins-list";
pub const CH_TOGGLE: &str = "mika:agent-plugins-toggle";
pub const CH_REMOVE: &str = "mika:agent-plugins-remove";
const CHANNELS: &[&str] = &[CH_INSPECT, CH_INSTALL, CH_LIST, CH_TOGGLE, CH_REMOVE];
const MAX_TEXT: usize = 1024;

/// O último pacote que a tela mostrou; inspecionar outro descarta este.
struct Pending {
    ticket: String,
    name: String,
    origin: Origin,
}

static PENDING: Mutex<Option<Pending>> = Mutex::new(None);

struct AgentPluginsModule;

#[async_trait]
impl NativeModule for AgentPluginsModule {
    fn name(&self) -> &'static str {
        "agent-plugins"
    }

    fn channels(&self) -> &'static [&'static str] {
        CHANNELS
    }

    async fn invoke(&self, app: &AppHandle, ctx: &InvokeContext, channel: &str, payload: Value) -> Result<Value, String> {
        if !is_owner_surface(ctx.window_type) {
            return Err(format!("{channel} recusado para {:?}", ctx.window_type));
        }
        let store = Store::new(&crate::state::app_data_dir(app).map_err(|e| e.to_string())?);
        let outcome = match channel {
            CH_LIST => list(app, &store),
            CH_INSPECT => inspect(app, &store, &payload).await,
            CH_INSTALL => install(app, &store, &payload).await,
            CH_TOGGLE => toggle(app, &store, &payload).await,
            CH_REMOVE => remove(app, &store, &payload).await,
            other => return Err(format!("canal '{other}' declarado em `agent-plugins` mas não tratado")),
        };
        Ok(outcome.unwrap_or_else(|error| json!({ "ok": false, "error": error })))
    }
}

fn text<'a>(payload: &'a Value, key: &str) -> Result<&'a str, String> {
    payload.get(key).and_then(Value::as_str).filter(|s| !s.trim().is_empty() && s.len() <= MAX_TEXT).ok_or_else(|| format!("{key} ausente"))
}

fn plugin_name(payload: &Value) -> Result<&str, String> {
    text(payload, "name").and_then(|name| if is_valid_name(name) { Ok(name) } else { Err("nome de plugin inválido".into()) })
}

fn take_pending() -> Option<Pending> {
    PENDING.lock().unwrap_or_else(|e| e.into_inner()).take()
}

async fn inspect(app: &AppHandle, store: &Store, payload: &Value) -> Result<Value, String> {
    let config = crate::state::config_store(app)?;
    if let Some(old) = take_pending() {
        let _ = std::fs::remove_dir_all(store.staging().join(old.ticket));
    }
    let ticket = uuid::Uuid::new_v4().to_string();
    let staged = store.staging().join(&ticket);
    let described = async {
        let origin = fetch::stage(&config, text(payload, "source")?, &staged).await?;
        // `PLUGIN_DATA` de mentira, dentro do preparo: olhar um pacote não cria a pasta de dados dele.
        let scratch = store.staging().join(format!("{ticket}-data"));
        let package = package::load(&staged, &scratch);
        let _ = std::fs::remove_dir_all(&scratch);
        package.map(|package| (origin, package))
    }
    .await;
    let (origin, package) = match described {
        Ok(found) => found,
        Err(error) => {
            let _ = std::fs::remove_dir_all(&staged);
            return Err(error);
        }
    };
    let name = package.manifest.name.clone();
    let installed = store.records()?.contains_key(&name);
    let response = json!({ "ok": true, "ticket": ticket, "source": origin.label, "sha": origin.sha, "installed": installed, "plugin": describe(&package) });
    *PENDING.lock().unwrap_or_else(|e| e.into_inner()) = Some(Pending { ticket, name, origin });
    Ok(response)
}

async fn stop_servers(servers: &[String]) {
    for server in servers {
        mcp::invalidate_server(server);
        lifecycle::stop_server(server).await;
    }
}

/// Deixa o plugin parado antes de mexer na pasta dele. Primeiro grava o desligado: assim nada volta a ligá-lo
/// no meio, nem uma conexão que já ia começar, nem o próximo início do app. No Windows, um arquivo em uso
/// também não pode ser trocado.
async fn disarm(app: &AppHandle, store: &Store, name: &str) -> Result<(), String> {
    if !store.records()?.contains_key(name) {
        return Ok(());
    }
    let (servers, _) = edit(app, |doc| store.set_enabled(name, false, doc))?;
    super::reload(store);
    stop_servers(&servers).await;
    Ok(())
}

/// Lê o `mcp.json`, deixa `change` mexer nele e no registro, e só grava se deu certo.
fn edit<T>(app: &AppHandle, change: impl FnOnce(&mut Value) -> Result<T, String>) -> Result<(T, Value), String> {
    let config = crate::state::config_store(app)?;
    let dir = mcp_config::mcp_data_dir(app)?;
    let mut doc = env_secrets::load_plain_document(&dir, &config)?;
    let changed = change(&mut doc)?;
    env_secrets::write_sealed_document(&dir, &doc, &config)?;
    Ok((changed, doc))
}

async fn install(app: &AppHandle, store: &Store, payload: &Value) -> Result<Value, String> {
    let wanted = text(payload, "ticket")?;
    let pending = take_pending().filter(|pending| pending.ticket == wanted).ok_or("esta prévia expirou; veja o plugin de novo")?;
    let _edit = mcp::servers::edit_lock().lock().await;
    disarm(app, store, &pending.name).await?;
    let staged = store.staging().join(&pending.ticket);
    edit(app, |doc| store.install(&staged, &pending.name, &pending.origin, doc))?;
    super::reload(store);
    log::info!("agent-plugins: instalado (nome={}, origem={})", pending.name, pending.origin.label);
    lifecycle::notify_changed(app);
    Ok(json!({ "ok": true, "name": pending.name }))
}

async fn toggle(app: &AppHandle, store: &Store, payload: &Value) -> Result<Value, String> {
    let name = plugin_name(payload)?;
    let enabled = payload.get("enabled").and_then(Value::as_bool).ok_or("enabled ausente")?;
    let _edit = mcp::servers::edit_lock().lock().await;
    if enabled {
        store.load(name)?;
    }
    let (servers, doc) = edit(app, |doc| store.set_enabled(name, enabled, doc))?;
    super::reload(store);
    stop_servers(&servers).await;
    log::info!("agent-plugins: {} (nome={name})", if enabled { "ligado" } else { "desligado" });
    lifecycle::notify_changed(app);
    // Servidor que não sobe não prende a tela: o estado dele aparece na lista quando a conexão termina.
    let specs = editor::entries(&doc).into_iter().filter(|(entry, _)| enabled && servers.contains(entry));
    for (entry, spec) in specs.filter_map(|(entry, spec)| Some((entry, spec.ok()?))) {
        let app = app.clone();
        tauri::async_runtime::spawn(async move {
            let _ = lifecycle::start_server(&app, &entry, &spec).await;
            lifecycle::notify_changed(&app);
        });
    }
    Ok(json!({ "ok": true }))
}

async fn remove(app: &AppHandle, store: &Store, payload: &Value) -> Result<Value, String> {
    let name = plugin_name(payload)?;
    let _edit = mcp::servers::edit_lock().lock().await;
    disarm(app, store, name).await?;
    edit(app, |doc| store.uninstall(name, doc))?;
    super::reload(store);
    log::info!("agent-plugins: removido (nome={name})");
    lifecycle::notify_changed(app);
    Ok(json!({ "ok": true }))
}

fn row(store: &Store, name: &str, record: &super::store::Record, failure: Option<Value>) -> Value {
    let base = json!({ "name": name, "enabled": record.enabled, "source": record.source, "sha": record.sha, "failure": failure, "plugin": null, "error": null });
    let package = match store.load(name) {
        Ok(package) => package,
        Err(error) => return merge(base, json!({ "error": error })),
    };
    let mut plugin = describe(&package);
    for server in plugin["servers"].as_array_mut().into_iter().flatten() {
        let server_name = server["name"].as_str().unwrap_or_default().to_string();
        let live = match record.rejected.get(&server_name) {
            Some(reason) => json!({ "status": "error", "error": reason }),
            None => lifecycle::live_status(record.servers.get(&server_name).map_or("", String::as_str)),
        };
        *server = merge(server.take(), json!({ "status": live["status"], "error": live["error"] }));
    }
    merge(base, json!({ "plugin": plugin }))
}

fn merge(mut base: Value, extra: Value) -> Value {
    if let (Some(target), Value::Object(extra)) = (base.as_object_mut(), extra) {
        target.extend(extra);
    }
    base
}

fn list(app: &AppHandle, store: &Store) -> Result<Value, String> {
    let config = crate::state::config_store(app)?;
    let failures = super::live().engine.failures();
    let rows: Vec<Value> = store.records()?.iter().map(|(name, record)| row(store, name, record, failures.get(name).map(|failure| json!(failure)))).collect();
    let mcp_enabled = config.get("mcp.enabled").and_then(|value| value.as_bool()).unwrap_or(false);
    Ok(json!({ "ok": true, "plugins": rows, "mcpEnabled": mcp_enabled, "offlineMode": crate::modules::privacy::is_offline_mode_enabled(&config) }))
}

pub fn modules() -> Vec<Box<dyn NativeModule>> {
    vec![Box::new(AgentPluginsModule)]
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
