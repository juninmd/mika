//! Descoberta do servidor de autorização de um MCP remoto (spec MCP de autorização):
//! metadados do recurso protegido (RFC 9728) → metadados do servidor de autorização (RFC 8414,
//! com o `openid-configuration` como alternativa) → registro dinâmico do cliente (RFC 7591).
//! Servidor antigo sem metadados cai nos caminhos padrão `/authorize`, `/token`, `/register`.

use serde_json::{json, Value};

#[derive(Debug, Clone, Default, PartialEq)]
pub struct AuthServer {
    pub authorization_endpoint: String,
    pub token_endpoint: String,
    pub registration_endpoint: Option<String>,
    pub scopes: Vec<String>,
}

/// `https://host/a/b` + `oauth-protected-resource` → `[https://host/.well-known/x/a/b, https://host/.well-known/x]`.
pub fn well_known_urls(base: &str, suffix: &str) -> Result<Vec<String>, String> {
    let url = url::Url::parse(base).map_err(|e| format!("URL inválida: {e}"))?;
    let origin = url.origin().ascii_serialization();
    let path = url.path().trim_end_matches('/');
    let mut urls = Vec::new();
    if !path.is_empty() {
        urls.push(format!("{origin}/.well-known/{suffix}{path}"));
    }
    urls.push(format!("{origin}/.well-known/{suffix}"));
    Ok(urls)
}

fn strings(value: &Value) -> Vec<String> {
    value.as_array().map(|items| items.iter().filter_map(Value::as_str).map(String::from).collect()).unwrap_or_default()
}

/// Lê os metadados RFC 8414. Exige os dois endpoints e PKCE S256 quando o servidor declara métodos.
pub fn parse_metadata(doc: &Value) -> Result<AuthServer, String> {
    let field = |key: &str| doc.get(key).and_then(Value::as_str).filter(|v| v.starts_with("https://") || v.starts_with("http://"));
    let methods = strings(&doc["code_challenge_methods_supported"]);
    if !methods.is_empty() && !methods.iter().any(|m| m == "S256") {
        return Err("o servidor de autorização não aceita PKCE S256".into());
    }
    Ok(AuthServer {
        authorization_endpoint: field("authorization_endpoint").ok_or("metadados sem authorization_endpoint")?.to_string(),
        token_endpoint: field("token_endpoint").ok_or("metadados sem token_endpoint")?.to_string(),
        registration_endpoint: field("registration_endpoint").map(String::from),
        scopes: strings(&doc["scopes_supported"]),
    })
}

/// Caminhos padrão no host do servidor MCP, para quem ainda não publica metadados.
pub fn default_endpoints(mcp_url: &str) -> Result<AuthServer, String> {
    let origin = url::Url::parse(mcp_url).map_err(|e| e.to_string())?.origin().ascii_serialization();
    Ok(AuthServer {
        authorization_endpoint: format!("{origin}/authorize"),
        token_endpoint: format!("{origin}/token"),
        registration_endpoint: Some(format!("{origin}/register")),
        scopes: Vec::new(),
    })
}

async fn get_json(client: &reqwest::Client, url: &str) -> Option<Value> {
    let response = client.get(url).header("Accept", "application/json").send().await.ok()?;
    if !response.status().is_success() {
        return None;
    }
    response.json().await.ok()
}

async fn first_json(client: &reqwest::Client, urls: &[String]) -> Option<Value> {
    for url in urls {
        if let Some(doc) = get_json(client, url).await {
            return Some(doc);
        }
    }
    None
}

/// Resolve o servidor de autorização de `mcp_url` (recurso → emissor → metadados).
pub async fn discover(client: &reqwest::Client, mcp_url: &str) -> Result<AuthServer, String> {
    let resource = first_json(client, &well_known_urls(mcp_url, "oauth-protected-resource")?).await;
    let issuer = resource
        .as_ref()
        .and_then(|doc| strings(&doc["authorization_servers"]).into_iter().next())
        .unwrap_or_else(|| mcp_url.to_string());
    let mut candidates = well_known_urls(&issuer, "oauth-authorization-server")?;
    candidates.extend(well_known_urls(&issuer, "openid-configuration")?);
    match first_json(client, &candidates).await {
        Some(doc) => parse_metadata(&doc),
        None if resource.is_none() => default_endpoints(mcp_url),
        None => Err(format!("o servidor de autorização {issuer} não publica metadados")),
    }
}

/// Registro dinâmico como cliente público (sem segredo, PKCE obrigatório). Devolve o `client_id`.
pub async fn register(client: &reqwest::Client, server: &AuthServer, redirect_uri: &str) -> Result<String, String> {
    let endpoint = server.registration_endpoint.as_deref().ok_or("o servidor não aceita registro dinâmico de cliente")?;
    let body = json!({
        "client_name": "Mika",
        "redirect_uris": [redirect_uri],
        "grant_types": ["authorization_code", "refresh_token"],
        "response_types": ["code"],
        "token_endpoint_auth_method": "none",
    });
    let response = client.post(endpoint).json(&body).send().await.map_err(|e| format!("registro do cliente falhou: {e}"))?;
    let status = response.status();
    let doc: Value = response.json().await.map_err(|e| format!("registro do cliente sem JSON: {e}"))?;
    doc.get("client_id")
        .and_then(Value::as_str)
        .filter(|_| status.is_success())
        .map(String::from)
        .ok_or_else(|| format!("registro do cliente recusado (HTTP {status})"))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// RFC 9728/8414: o sufixo vai entre o host e o caminho, com a raiz como segunda tentativa.
    #[test]
    fn well_known_urls_insert_the_suffix_before_the_path() {
        assert_eq!(
            well_known_urls("https://mcp.example.com/v1/mcp", "oauth-protected-resource").unwrap(),
            vec!["https://mcp.example.com/.well-known/oauth-protected-resource/v1/mcp", "https://mcp.example.com/.well-known/oauth-protected-resource"]
        );
        assert_eq!(well_known_urls("https://auth.example.com", "openid-configuration").unwrap(), vec!["https://auth.example.com/.well-known/openid-configuration"]);
    }

    #[test]
    fn metadata_needs_both_endpoints_and_s256_when_methods_are_listed() {
        let ok = json!({"authorization_endpoint": "https://a/auth", "token_endpoint": "https://a/token", "code_challenge_methods_supported": ["S256"], "scopes_supported": ["mcp"]});
        let server = parse_metadata(&ok).unwrap();
        assert_eq!(server.scopes, vec!["mcp"]);
        assert_eq!(server.registration_endpoint, None);
        assert!(parse_metadata(&json!({"authorization_endpoint": "https://a/auth"})).is_err());
        let plain_only = json!({"authorization_endpoint": "https://a/auth", "token_endpoint": "https://a/token", "code_challenge_methods_supported": ["plain"]});
        assert!(parse_metadata(&plain_only).is_err());
    }

    #[test]
    fn servers_without_metadata_fall_back_to_the_default_paths_on_their_origin() {
        let server = default_endpoints("https://mcp.example.com/sse").unwrap();
        assert_eq!(server.authorization_endpoint, "https://mcp.example.com/authorize");
        assert_eq!(server.registration_endpoint.as_deref(), Some("https://mcp.example.com/register"));
    }

    /// Servidor HTTP mínimo em loopback: responde por caminho, 404 no resto.
    async fn serve(routes: Vec<(&'static str, Value)>) -> String {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        tokio::spawn(async move {
            // Poucas conexões por teste; um laço sem fim viraria loop de fundo sem desligamento.
            for _ in 0..8 {
                let Ok((mut stream, _)) = listener.accept().await else { break };
                let mut buf = vec![0u8; 4096];
                let n = stream.read(&mut buf).await.unwrap_or(0);
                let request = String::from_utf8_lossy(&buf[..n]).to_string();
                let path = request.split_whitespace().nth(1).unwrap_or("").to_string();
                let reply = match routes.iter().find(|(p, _)| *p == path) {
                    Some((_, body)) => {
                        let body = body.to_string();
                        format!("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len())
                    }
                    None => "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".to_string(),
                };
                let _ = stream.write_all(reply.as_bytes()).await;
            }
        });
        base
    }

    /// Caminho completo da spec: recurso aponta o emissor, e os metadados do emissor dão os endpoints.
    #[tokio::test]
    async fn discovery_follows_the_protected_resource_to_the_authorization_server() {
        let issuer = serve(vec![(
            "/.well-known/oauth-authorization-server",
            json!({"authorization_endpoint": "https://idp/authorize", "token_endpoint": "https://idp/token", "registration_endpoint": "https://idp/register"}),
        )])
        .await;
        let mcp = serve(vec![("/.well-known/oauth-protected-resource/mcp", json!({"authorization_servers": [issuer]}))]).await;
        let server = discover(crate::modules::privacy::fixed_endpoint_client(), &format!("{mcp}/mcp")).await.unwrap();
        assert_eq!(server.token_endpoint, "https://idp/token");
        assert_eq!(server.registration_endpoint.as_deref(), Some("https://idp/register"));
    }
}
