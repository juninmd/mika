//! Tokens OAuth dos servidores MCP remotos em `<mcp>/mcp-oauth.json` (0600). `access_token` e
//! `refresh_token` ficam cifrados com a mesma `master.key` dos segredos do `mcp.json`; nunca são
//! logados nem devolvidos à UI, que só vê se o servidor está "entrado".

use std::collections::BTreeMap;
use std::path::Path;

use serde_json::{json, Map, Value};

use crate::config::store::ConfigStore;

pub const TOKENS_FILE: &str = "mcp-oauth.json";
/// Renova um pouco antes de vencer: o handshake ainda tem de caber na validade.
const REFRESH_MARGIN_MS: u64 = 60_000;

#[derive(Debug, Clone, PartialEq)]
pub struct Grant {
    pub client_id: String,
    pub token_endpoint: String,
    pub resource: String,
    pub access_token: String,
    pub refresh_token: Option<String>,
    pub expires_at_ms: Option<u64>,
}

/// Resposta do token endpoint (RFC 6749 §5.1) aplicada sobre o que já se sabe do servidor.
pub fn apply_token_response(base: &Grant, doc: &Value, now_ms: u64) -> Result<Grant, String> {
    let access = doc.get("access_token").and_then(Value::as_str).filter(|t| !t.is_empty()).ok_or_else(|| {
        let reason = doc.get("error").and_then(Value::as_str).unwrap_or("resposta sem access_token");
        format!("o servidor não entregou o token: {reason}")
    })?;
    let expires_at_ms = doc.get("expires_in").and_then(Value::as_u64).map(|secs| now_ms + secs * 1000);
    // Sem refresh_token novo, o anterior continua valendo (rotação é opcional no servidor).
    let refresh_token = doc.get("refresh_token").and_then(Value::as_str).map(String::from).or_else(|| base.refresh_token.clone());
    Ok(Grant { access_token: access.to_string(), refresh_token, expires_at_ms, ..base.clone() })
}

pub fn needs_refresh(grant: &Grant, now_ms: u64) -> bool {
    grant.expires_at_ms.is_some_and(|at| now_ms + REFRESH_MARGIN_MS >= at)
}

fn read_document(data_dir: &Path) -> Map<String, Value> {
    std::fs::read_to_string(data_dir.join(TOKENS_FILE))
        .ok()
        .and_then(|text| serde_json::from_str::<Value>(&text).ok())
        .and_then(|doc| doc.get("servers").and_then(Value::as_object).cloned())
        .unwrap_or_default()
}

fn decode(entry: &Value, store: &ConfigStore) -> Option<Grant> {
    let text = |key: &str| entry.get(key).and_then(Value::as_str).map(String::from);
    Some(Grant {
        client_id: text("clientId")?,
        token_endpoint: text("tokenEndpoint")?,
        resource: text("resource")?,
        access_token: store.open_secret(&text("accessToken")?).ok()?,
        refresh_token: text("refreshToken").and_then(|t| store.open_secret(&t).ok()),
        expires_at_ms: entry.get("expiresAtMs").and_then(Value::as_u64),
    })
}

fn encode(grant: &Grant, store: &ConfigStore) -> Result<Value, String> {
    let refresh = grant.refresh_token.as_deref().map(|t| store.seal_secret(t)).transpose()?;
    Ok(json!({
        "clientId": grant.client_id,
        "tokenEndpoint": grant.token_endpoint,
        "resource": grant.resource,
        "accessToken": store.seal_secret(&grant.access_token)?,
        "refreshToken": refresh,
        "expiresAtMs": grant.expires_at_ms,
    }))
}

/// Grants legíveis por servidor. Um que não decifra (master.key trocada) some: pede login de novo.
pub fn load(data_dir: &Path, store: &ConfigStore) -> BTreeMap<String, Grant> {
    read_document(data_dir).iter().filter_map(|(name, entry)| decode(entry, store).map(|g| (name.clone(), g))).collect()
}

pub fn signed_in(data_dir: &Path) -> Vec<String> {
    read_document(data_dir).keys().cloned().collect()
}

/// Grava (`Some`) ou apaga (`None`) o grant de `name`, preservando os outros servidores.
pub fn store_grant(data_dir: &Path, store: &ConfigStore, name: &str, grant: Option<&Grant>) -> Result<(), String> {
    let mut servers = read_document(data_dir);
    match grant {
        Some(grant) => servers.insert(name.to_string(), encode(grant, store)?),
        None => servers.remove(name),
    };
    super::super::editor::write_atomic_named(data_dir, TOKENS_FILE, &json!({ "servers": servers }))
}

/// POST `application/x-www-form-urlencoded` no token endpoint.
pub async fn token_request(client: &reqwest::Client, endpoint: &str, form: &[(&str, &str)]) -> Result<Value, String> {
    let body = url::form_urlencoded::Serializer::new(String::new()).extend_pairs(form).finish();
    let response = client
        .post(endpoint)
        .header("Content-Type", "application/x-www-form-urlencoded")
        .header("Accept", "application/json")
        .body(body)
        .send()
        .await
        .map_err(|e| format!("token endpoint inacessível: {e}"))?;
    response.json().await.map_err(|e| format!("token endpoint sem JSON: {e}"))
}

/// Renova com o `refresh_token`. Sem ele, ou se o servidor recusar, devolve erro (login de novo).
pub async fn refresh(client: &reqwest::Client, grant: &Grant, now_ms: u64) -> Result<Grant, String> {
    let token = grant.refresh_token.as_deref().ok_or("token vencido e sem refresh_token")?;
    let form = [("grant_type", "refresh_token"), ("refresh_token", token), ("client_id", grant.client_id.as_str()), ("resource", grant.resource.as_str())];
    apply_token_response(grant, &token_request(client, &grant.token_endpoint, &form).await?, now_ms)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn grant() -> Grant {
        Grant { client_id: "c".into(), token_endpoint: "https://a/token".into(), resource: "https://m/mcp".into(), access_token: "old".into(), refresh_token: Some("r1".into()), expires_at_ms: Some(1_000_000) }
    }

    #[test]
    fn a_token_response_sets_expiry_and_keeps_the_old_refresh_token_when_not_rotated() {
        let next = apply_token_response(&grant(), &json!({"access_token": "new", "expires_in": 3600}), 1_000).unwrap();
        assert_eq!(next.access_token, "new");
        assert_eq!(next.expires_at_ms, Some(3_601_000));
        assert_eq!(next.refresh_token.as_deref(), Some("r1"));
        let rotated = apply_token_response(&grant(), &json!({"access_token": "n", "refresh_token": "r2"}), 0).unwrap();
        assert_eq!(rotated.refresh_token.as_deref(), Some("r2"));
        assert!(apply_token_response(&grant(), &json!({"error": "invalid_grant"}), 0).unwrap_err().contains("invalid_grant"));
    }

    #[test]
    fn refresh_happens_a_minute_before_expiry_and_never_for_tokens_without_expiry() {
        assert!(!needs_refresh(&grant(), 1_000_000 - REFRESH_MARGIN_MS - 1));
        assert!(needs_refresh(&grant(), 1_000_000 - REFRESH_MARGIN_MS));
        assert!(!needs_refresh(&Grant { expires_at_ms: None, ..grant() }, u64::MAX / 2));
    }

    /// Os tokens vão cifrados para o disco, voltam iguais, e apagar um servidor não mexe nos outros.
    #[test]
    fn grants_are_sealed_on_disk_and_round_trip() {
        let dir = std::env::temp_dir().join(format!("mika-mcp-oauth-{}", uuid::Uuid::new_v4()));
        let store = ConfigStore::open(&dir.join("cfg"), crate::config::registry::SchemaRegistry::new(vec![])).unwrap();
        store_grant(&dir, &store, "a", Some(&grant())).unwrap();
        store_grant(&dir, &store, "b", Some(&grant())).unwrap();
        let raw = std::fs::read_to_string(dir.join(TOKENS_FILE)).unwrap();
        let loaded = load(&dir, &store);
        store_grant(&dir, &store, "a", None).unwrap();
        let remaining = signed_in(&dir);
        let _ = std::fs::remove_dir_all(&dir);
        assert!(!raw.contains("\"old\"") && !raw.contains("\"r1\""), "{raw}");
        assert_eq!(loaded.get("a"), Some(&grant()));
        assert_eq!(remaining, vec!["b".to_string()]);
    }
}
