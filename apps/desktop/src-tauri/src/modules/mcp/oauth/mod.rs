//! Login OAuth para servidor MCP remoto (`"url"` no `mcp.json`): o usuário clica em Entrar, o
//! navegador abre o login do provedor, e o token volta para o loopback. Depois disso a conexão
//! manda `Authorization: Bearer` sozinha e renova o token antes de vencer. Um `Authorization`
//! escrito à mão no `mcp.json` continua vencendo: o OAuth só preenche o que falta.

mod discovery;
mod flow;
mod tokens;

use std::collections::BTreeMap;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};

use serde_json::{json, Value};
use tauri::AppHandle;

use super::config::ServerSpec;
use crate::config::store::ConfigStore;

pub use tokens::signed_in;

static LOGIN_RUNNING: AtomicBool = AtomicBool::new(false);

fn now_ms() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

fn has_authorization(spec: &ServerSpec) -> bool {
    spec.headers.keys().any(|key| key.eq_ignore_ascii_case("authorization"))
}

/// Token válido de `name`, renovado se está para vencer. Renovação recusada apaga o grant.
async fn bearer(data_dir: &Path, store: &ConfigStore, name: &str, grant: tokens::Grant) -> Option<String> {
    if !tokens::needs_refresh(&grant, now_ms()) {
        return Some(grant.access_token);
    }
    crate::modules::privacy::assert_network_allowed(store, &grant.token_endpoint, "mcp-oauth").ok()?;
    match tokens::refresh(crate::modules::privacy::fixed_endpoint_client(), &grant, now_ms()).await {
        Ok(next) => {
            if let Err(error) = tokens::store_grant(data_dir, store, name, Some(&next)) {
                log::warn!("mcp oauth: token renovado não gravado (server={name}): {error}");
            }
            Some(next.access_token)
        }
        Err(error) => {
            log::warn!("mcp oauth: renovação falhou, login necessário (server={name}): {error}");
            let _ = tokens::store_grant(data_dir, store, name, None);
            None
        }
    }
}

/// Põe `Authorization: Bearer` nos servidores remotos que têm login e nenhum cabeçalho próprio.
pub async fn attach(servers: &mut BTreeMap<String, ServerSpec>, data_dir: &Path, store: &ConfigStore) {
    let mut grants = tokens::load(data_dir, store);
    for (name, spec) in servers.iter_mut() {
        let Some(grant) = grants.remove(name).filter(|_| spec.url.is_some() && !has_authorization(spec)) else { continue };
        if let Some(token) = bearer(data_dir, store, name, grant).await {
            spec.headers.insert("Authorization".into(), format!("Bearer {token}"));
        }
    }
}

pub async fn attach_one(name: &str, spec: &ServerSpec, data_dir: &Path, store: &ConfigStore) -> ServerSpec {
    let mut one = BTreeMap::from([(name.to_string(), spec.clone())]);
    attach(&mut one, data_dir, store).await;
    one.remove(name).unwrap_or_else(|| spec.clone())
}

fn remote_url(data_dir: &Path, store: &ConfigStore, name: &str) -> Result<(String, ServerSpec), String> {
    let doc = super::env_secrets::load_plain_document(data_dir, store)?;
    let spec = super::editor::entries(&doc).into_iter().find(|(n, _)| n == name).ok_or("servidor não existe no mcp.json")?.1?;
    let url = spec.url.clone().ok_or("login OAuth só vale para servidor remoto (url)")?;
    Ok((url, spec))
}

async fn sign_in(data_dir: &Path, store: &ConfigStore, name: &str, url: &str) -> Result<(), String> {
    crate::modules::privacy::assert_network_allowed(store, url, "mcp-oauth")?;
    let client = crate::modules::privacy::fixed_endpoint_client();
    let server = discovery::discover(client, url).await?;
    let (listener, redirect_uri) = flow::bind_loopback().await?;
    let client_id = discovery::register(client, &server, &redirect_uri).await?;
    let (verifier, state) = flow::new_verifier_and_state();
    let request = flow::AuthorizeRequest { server: &server, client_id: &client_id, redirect_uri: &redirect_uri, verifier: &verifier, state: &state, resource: url };
    #[allow(deprecated)] // mesma escolha de `mcp/servers.rs::open_dir`
    tauri_plugin_shell::open::open(None, flow::authorize_url(&request)?, None).map_err(|e| format!("navegador não abriu: {e}"))?;
    let code = flow::await_code(listener, &state).await?;
    let form = [("grant_type", "authorization_code"), ("code", code.as_str()), ("redirect_uri", redirect_uri.as_str()), ("client_id", client_id.as_str()), ("code_verifier", verifier.as_str()), ("resource", url)];
    let base = tokens::Grant { client_id: client_id.clone(), token_endpoint: server.token_endpoint.clone(), resource: url.to_string(), access_token: String::new(), refresh_token: None, expires_at_ms: None };
    let grant = tokens::apply_token_response(&base, &tokens::token_request(client, &server.token_endpoint, &form).await?, now_ms())?;
    tokens::store_grant(data_dir, store, name, Some(&grant))
}

async fn restart(app: &AppHandle, name: &str, spec: &ServerSpec) -> Result<(), String> {
    super::invalidate_server(name);
    super::lifecycle::stop_server(name).await;
    super::lifecycle::start_server(app, name, spec).await?;
    super::lifecycle::notify_changed(app);
    Ok(())
}

/// `login`: abre o navegador e espera o retorno (até 5 min). `logout`: apaga o token local.
pub async fn handle(app: &AppHandle, data_dir: &Path, payload: &Value) -> Result<Value, String> {
    let name = super::editor::parse_name(payload.get("name").unwrap_or(&Value::Null))?;
    let store = crate::state::config_store(app)?;
    let (url, spec) = remote_url(data_dir, &store, &name)?;
    match payload.get("action").and_then(Value::as_str) {
        Some("login") => {
            if LOGIN_RUNNING.swap(true, Ordering::SeqCst) {
                return Err("já há um login OAuth em andamento".into());
            }
            let outcome = sign_in(data_dir, &store, &name, &url).await;
            LOGIN_RUNNING.store(false, Ordering::SeqCst);
            outcome?;
            log::info!("mcp oauth: login feito (server={name})");
        }
        Some("logout") => tokens::store_grant(data_dir, &store, &name, None)?,
        other => return Err(format!("ação OAuth desconhecida: {other:?}")),
    }
    restart(app, &name, &spec).await?;
    Ok(json!({ "ok": true }))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Cabeçalho escrito pelo usuário é a escolha dele; o OAuth não o sobrescreve.
    #[test]
    fn a_hand_written_authorization_header_is_detected_in_any_case() {
        let mut spec = ServerSpec { url: Some("https://m/mcp".into()), ..Default::default() };
        assert!(!has_authorization(&spec));
        spec.headers.insert("authorization".into(), "Bearer x".into());
        assert!(has_authorization(&spec));
    }
}
