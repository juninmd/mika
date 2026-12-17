//! API local em `http://127.0.0.1:<porta>` (só loopback), para scripts, atalhos e a linha de comando.
//!
//! - `GET /v1/health`: sem token, diz se a Mika está de pé.
//! - `POST /v1/chat` `{"message": "..."}`: turno de chat completo, devolve `{"reply": "..."}`.
//!
//! Toda rota além de `health` exige `Authorization: Bearer <token>` (comparação em tempo constante).
//! Pedido com `Origin` é recusado e o `Host` tem de ser loopback: uma página aberta no navegador não
//! fala com a API nem por DNS rebinding. Corpo até 64 KiB.

use std::convert::Infallible;
use std::future::Future;
use std::net::SocketAddr;
use std::pin::Pin;
use std::sync::{Arc, Mutex};

use bytes::Bytes;
use http_body_util::{BodyExt, Full, Limited};
use hyper::body::Incoming;
use hyper::service::service_fn;
use hyper::{HeaderMap, Method, Request, Response, StatusCode};
use hyper_util::rt::TokioIo;
use serde_json::{json, Value};

const MAX_BODY: usize = 64 * 1024;
const MAX_MESSAGE_CHARS: usize = 8_000;

pub type Ask = Arc<dyn Fn(String) -> Pin<Box<dyn Future<Output = Result<String, String>> + Send>> + Send + Sync>;

static SERVER: Mutex<Option<tauri::async_runtime::JoinHandle<()>>> = Mutex::new(None);

fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    a.len() == b.len() && a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

/// Portão de cada pedido: sem `Origin`, `Host` loopback e, fora do `health`, o token certo.
pub(crate) fn gate(headers: &HeaderMap, path: &str, token: &str) -> Result<(), StatusCode> {
    if headers.contains_key("origin") {
        return Err(StatusCode::FORBIDDEN);
    }
    let host = headers.get("host").and_then(|v| v.to_str().ok()).unwrap_or("");
    let host_name = host.rsplit_once(':').map_or(host, |(name, _)| name);
    if !matches!(host_name, "127.0.0.1" | "localhost" | "[::1]") {
        return Err(StatusCode::FORBIDDEN);
    }
    if path == "/v1/health" {
        return Ok(());
    }
    let given = headers.get("authorization").and_then(|v| v.to_str().ok()).and_then(|v| v.strip_prefix("Bearer ")).unwrap_or("");
    if token.is_empty() || !constant_time_eq(given.as_bytes(), token.as_bytes()) {
        return Err(StatusCode::UNAUTHORIZED);
    }
    Ok(())
}

fn reply(status: StatusCode, body: Value) -> Response<Full<Bytes>> {
    Response::builder()
        .status(status)
        .header("content-type", "application/json")
        .header("cache-control", "no-store")
        .body(Full::new(Bytes::from(body.to_string())))
        .unwrap_or_else(|_| Response::new(Full::new(Bytes::new())))
}

fn error(status: StatusCode, message: &str) -> Response<Full<Bytes>> {
    reply(status, json!({ "error": message }))
}

fn chat_message(body: &[u8]) -> Result<String, &'static str> {
    let doc: Value = serde_json::from_slice(body).map_err(|_| "corpo não é JSON")?;
    let message = doc.get("message").and_then(Value::as_str).map(str::trim).unwrap_or_default();
    if message.is_empty() || message.chars().count() > MAX_MESSAGE_CHARS {
        return Err("message precisa ter de 1 a 8000 caracteres");
    }
    Ok(message.to_string())
}

pub(crate) async fn route(req: Request<Incoming>, token: Arc<String>, ask: Ask) -> Result<Response<Full<Bytes>>, Infallible> {
    let path = req.uri().path().to_string();
    if let Err(status) = gate(req.headers(), &path, &token) {
        return Ok(error(status, "recusado"));
    }
    Ok(match (req.method(), path.as_str()) {
        (&Method::GET, "/v1/health") => reply(StatusCode::OK, json!({ "ok": true, "app": "mika" })),
        (&Method::POST, "/v1/chat") => {
            let Ok(body) = Limited::new(req.into_body(), MAX_BODY).collect().await.map(|b| b.to_bytes()) else {
                return Ok(error(StatusCode::PAYLOAD_TOO_LARGE, "corpo grande demais"));
            };
            match chat_message(&body) {
                Ok(message) => match ask(message).await {
                    Ok(text) => reply(StatusCode::OK, json!({ "reply": text })),
                    Err(e) => error(StatusCode::BAD_GATEWAY, &e),
                },
                Err(e) => error(StatusCode::BAD_REQUEST, e),
            }
        }
        _ => error(StatusCode::NOT_FOUND, "rota inexistente"),
    })
}

/// Liga (ou religa) o servidor na porta dada; `None` desliga.
pub async fn restart(port: Option<u16>, token: String, ask: Ask) -> Result<(), String> {
    if let Some(old) = SERVER.lock().unwrap_or_else(|e| e.into_inner()).take() {
        old.abort();
    }
    let Some(port) = port else { return Ok(()) };
    let listener = tokio::net::TcpListener::bind(SocketAddr::from(([127, 0, 0, 1], port))).await.map_err(|e| format!("porta {port} indisponível: {e}"))?;
    let token = Arc::new(token);
    let task = tauri::async_runtime::spawn(async move {
        let mut shutdown_rx = crate::shutdown::subscribe();
        loop {
            let accepted = tokio::select! {
                _ = crate::shutdown::until_triggered(&mut shutdown_rx) => break,
                accepted = listener.accept() => accepted,
            };
            let socket = match accepted {
                Ok((socket, _)) => socket,
                Err(e) => {
                    log::warn!("API local parou de aceitar conexões: {e}");
                    break;
                }
            };
            let (token, ask) = (Arc::clone(&token), Arc::clone(&ask));
            tauri::async_runtime::spawn(async move {
                let service = service_fn(move |req| route(req, Arc::clone(&token), Arc::clone(&ask)));
                let _ = hyper::server::conn::http1::Builder::new().serve_connection(TokioIo::new(socket), service).await;
            });
        }
    });
    *SERVER.lock().unwrap_or_else(|e| e.into_inner()) = Some(task);
    log::info!("API local em http://127.0.0.1:{port}");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn headers(pairs: &[(&'static str, &str)]) -> HeaderMap {
        let mut map = HeaderMap::new();
        for (k, v) in pairs {
            map.insert(*k, v.parse().unwrap());
        }
        map
    }

    /// Página web (Origin), host estranho (rebinding) e token errado ou vazio ficam de fora.
    #[test]
    fn the_gate_refuses_browsers_foreign_hosts_and_bad_tokens() {
        let ok = headers(&[("host", "127.0.0.1:47615"), ("authorization", "Bearer t0k")]);
        assert_eq!(gate(&ok, "/v1/chat", "t0k"), Ok(()));
        assert_eq!(gate(&headers(&[("host", "localhost:1")]), "/v1/health", ""), Ok(()));
        let browser = headers(&[("host", "127.0.0.1:1"), ("origin", "https://evil.example"), ("authorization", "Bearer t0k")]);
        assert_eq!(gate(&browser, "/v1/chat", "t0k"), Err(StatusCode::FORBIDDEN));
        let rebinding = headers(&[("host", "evil.example:47615"), ("authorization", "Bearer t0k")]);
        assert_eq!(gate(&rebinding, "/v1/chat", "t0k"), Err(StatusCode::FORBIDDEN));
        assert_eq!(gate(&headers(&[("host", "127.0.0.1:1"), ("authorization", "Bearer nope")]), "/v1/chat", "t0k"), Err(StatusCode::UNAUTHORIZED));
        assert_eq!(gate(&headers(&[("host", "127.0.0.1:1"), ("authorization", "Bearer ")]), "/v1/chat", ""), Err(StatusCode::UNAUTHORIZED));
    }

    #[test]
    fn chat_needs_a_bounded_message() {
        assert_eq!(chat_message(br#"{"message": " oi "}"#), Ok("oi".into()));
        assert!(chat_message(b"{}").is_err());
        assert!(chat_message(b"nope").is_err());
        assert!(chat_message(format!(r#"{{"message": "{}"}}"#, "a".repeat(MAX_MESSAGE_CHARS + 1)).as_bytes()).is_err());
    }

    /// Servidor real em loopback: health aberto, chat com token passa pelo `ask`, sem token 401.
    #[tokio::test]
    async fn the_server_answers_over_real_http() {
        let probe = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = probe.local_addr().unwrap().port();
        drop(probe);
        let ask: Ask = Arc::new(|message| Box::pin(async move { Ok(format!("eco: {message}")) }));
        restart(Some(port), "tok".into(), ask).await.unwrap();
        let client = reqwest::Client::new();
        let base = format!("http://127.0.0.1:{port}");
        let health: Value = client.get(format!("{base}/v1/health")).send().await.unwrap().json().await.unwrap();
        assert_eq!(health["ok"], true);
        let chat = client.post(format!("{base}/v1/chat")).bearer_auth("tok").body(r#"{"message":"oi"}"#).send().await.unwrap();
        assert_eq!(chat.json::<Value>().await.unwrap()["reply"], "eco: oi");
        let denied = client.post(format!("{base}/v1/chat")).body(r#"{"message":"oi"}"#).send().await.unwrap();
        assert_eq!(denied.status(), reqwest::StatusCode::UNAUTHORIZED);
        restart(None, String::new(), Arc::new(|_| Box::pin(async { Ok(String::new()) }))).await.unwrap();
    }
}
