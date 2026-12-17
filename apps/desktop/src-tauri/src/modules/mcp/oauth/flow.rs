//! Partes puras do login OAuth 2.1 de um servidor MCP remoto: PKCE (S256), `state`, a URL de
//! autorização e o retorno no loopback (`http://127.0.0.1:<porta>/callback`, RFC 8252).

use std::time::Duration;

use base64::Engine;
use sha2::{Digest, Sha256};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::TcpListener;

use super::discovery::AuthServer;

/// Quanto o navegador tem para voltar com o código antes do login desistir.
pub const CALLBACK_TIMEOUT: Duration = Duration::from_secs(300);
pub const CALLBACK_PATH: &str = "/callback";

fn random_token() -> String {
    let bytes: [u8; 32] = rand::random();
    base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(bytes)
}

/// `code_verifier` (43 chars, alfabeto URL-safe) e o `state` anti-CSRF.
pub fn new_verifier_and_state() -> (String, String) {
    (random_token(), random_token())
}

pub fn challenge(verifier: &str) -> String {
    base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()))
}

pub struct AuthorizeRequest<'a> {
    pub server: &'a AuthServer,
    pub client_id: &'a str,
    pub redirect_uri: &'a str,
    pub verifier: &'a str,
    pub state: &'a str,
    pub resource: &'a str,
}

pub fn authorize_url(req: &AuthorizeRequest) -> Result<String, String> {
    let mut url = url::Url::parse(&req.server.authorization_endpoint).map_err(|e| format!("authorization_endpoint inválido: {e}"))?;
    {
        let mut query = url.query_pairs_mut();
        query
            .append_pair("response_type", "code")
            .append_pair("client_id", req.client_id)
            .append_pair("redirect_uri", req.redirect_uri)
            .append_pair("code_challenge", &challenge(req.verifier))
            .append_pair("code_challenge_method", "S256")
            .append_pair("state", req.state)
            .append_pair("resource", req.resource);
        if !req.server.scopes.is_empty() {
            query.append_pair("scope", &req.server.scopes.join(" "));
        }
    }
    Ok(url.to_string())
}

/// Lê `code` da primeira linha do pedido (`GET /callback?code=..&state=.. HTTP/1.1`). `state`
/// diferente, `error=` do servidor ou caminho errado: erro, e o código nunca é usado.
pub fn parse_callback(request_line: &str, expected_state: &str) -> Result<String, String> {
    let target = request_line.split_whitespace().nth(1).ok_or("pedido de retorno malformado")?;
    let url = url::Url::parse(&format!("http://127.0.0.1{target}")).map_err(|e| e.to_string())?;
    if url.path() != CALLBACK_PATH {
        return Err(format!("caminho de retorno inesperado: {}", url.path()));
    }
    let param = |key: &str| url.query_pairs().find(|(k, _)| k == key).map(|(_, v)| v.into_owned());
    if let Some(error) = param("error") {
        return Err(format!("o servidor recusou o login: {error}"));
    }
    if param("state").as_deref() != Some(expected_state) {
        return Err("state do retorno não confere; login descartado".into());
    }
    param("code").filter(|code| !code.is_empty()).ok_or_else(|| "retorno sem code".into())
}

/// Porta efêmera no loopback; devolve o listener e a `redirect_uri` que o registro usa.
pub async fn bind_loopback() -> Result<(TcpListener, String), String> {
    let listener = TcpListener::bind("127.0.0.1:0").await.map_err(|e| format!("loopback indisponível: {e}"))?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    Ok((listener, format!("http://127.0.0.1:{port}{CALLBACK_PATH}")))
}

const PAGE_OK: &str = "<!doctype html><meta charset=utf-8><title>Mika</title><p>Login feito. Pode fechar esta aba e voltar para a Mika.</p>";
const PAGE_FAIL: &str = "<!doctype html><meta charset=utf-8><title>Mika</title><p>O login não terminou. Volte para a Mika e tente de novo.</p>";

/// Espera UM retorno válido do navegador. Pedidos que não são o retorno (favicon) são ignorados.
pub async fn await_code(listener: TcpListener, expected_state: &str) -> Result<String, String> {
    let wait = async {
        loop {
            let (mut stream, _) = listener.accept().await.map_err(|e| e.to_string())?;
            let mut line = String::new();
            BufReader::new(&mut stream).read_line(&mut line).await.map_err(|e| e.to_string())?;
            if !line.contains(CALLBACK_PATH) {
                let _ = stream.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").await;
                continue;
            }
            let outcome = parse_callback(&line, expected_state);
            let page = if outcome.is_ok() { PAGE_OK } else { PAGE_FAIL };
            let head = format!("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", page.len());
            let _ = stream.write_all(format!("{head}{page}").as_bytes()).await;
            return outcome;
        }
    };
    tokio::time::timeout(CALLBACK_TIMEOUT, wait).await.map_err(|_| "o navegador não voltou com o login a tempo".to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    /// RFC 7636, apêndice B: o par verifier/challenge de referência.
    #[test]
    fn the_challenge_matches_the_rfc_7636_vector() {
        assert_eq!(challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
        let (verifier, state) = new_verifier_and_state();
        assert_eq!(verifier.len(), 43);
        assert_ne!(verifier, state);
    }

    #[test]
    fn the_authorize_url_carries_pkce_state_and_resource() {
        let server = AuthServer { authorization_endpoint: "https://auth.example/authorize".into(), scopes: vec!["mcp".into()], ..AuthServer::default() };
        let req = AuthorizeRequest { server: &server, client_id: "c1", redirect_uri: "http://127.0.0.1:5000/callback", verifier: "v", state: "s", resource: "https://mcp.example/mcp" };
        let url = url::Url::parse(&authorize_url(&req).unwrap()).unwrap();
        let pairs: std::collections::HashMap<_, _> = url.query_pairs().into_owned().collect();
        assert_eq!(pairs["code_challenge_method"], "S256");
        assert_eq!(pairs["code_challenge"], challenge("v"));
        assert_eq!(pairs["resource"], "https://mcp.example/mcp");
        assert_eq!(pairs["scope"], "mcp");
    }

    /// Sem `state` igual, um site qualquer que abra o loopback não injeta um código.
    #[test]
    fn a_callback_is_accepted_only_with_the_matching_state() {
        assert_eq!(parse_callback("GET /callback?code=abc&state=s1 HTTP/1.1", "s1").unwrap(), "abc");
        assert!(parse_callback("GET /callback?code=abc&state=other HTTP/1.1", "s1").is_err());
        assert!(parse_callback("GET /callback?error=access_denied&state=s1 HTTP/1.1", "s1").is_err());
        assert!(parse_callback("GET /other?code=abc&state=s1 HTTP/1.1", "s1").is_err());
    }

    #[tokio::test]
    async fn the_loopback_listener_returns_the_code_from_a_real_request() {
        let (listener, redirect) = bind_loopback().await.unwrap();
        let addr = redirect.trim_start_matches("http://").trim_end_matches(CALLBACK_PATH).to_string();
        let browser = tokio::spawn(async move {
            let mut favicon = tokio::net::TcpStream::connect(&addr).await.unwrap();
            favicon.write_all(b"GET /favicon.ico HTTP/1.1\r\n\r\n").await.unwrap();
            let mut stream = tokio::net::TcpStream::connect(&addr).await.unwrap();
            stream.write_all(b"GET /callback?code=xyz&state=st HTTP/1.1\r\nHost: x\r\n\r\n").await.unwrap();
        });
        assert_eq!(await_code(listener, "st").await.unwrap(), "xyz");
        browser.await.unwrap();
    }
}
