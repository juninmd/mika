//! As tools da Mika servidas ao agente por MCP em `127.0.0.1` (Streamable HTTP).
//!
//! Uma `tools/call` não executa nada aqui: vira [`ToolCall`] e fica suspensa até o laço de turno
//! (`brain::turn`) rodar a tool pelo caminho de sempre (aprovação, guarda de efeito, limites) e
//! devolver o resultado. O agente nunca ganha um atalho para fora desses portões.
//!
//! Cada sessão ACP tem o próprio token, que só enxerga as tools oferecidas naquela sessão e deixa de
//! valer quando ela termina.

use std::collections::HashMap;
use std::convert::Infallible;
use std::sync::{Arc, LazyLock, Mutex};

use bytes::Bytes;
use http_body_util::combinators::BoxBody;
use http_body_util::{BodyExt, Full};
use hyper::body::Incoming;
use hyper::service::service_fn;
use hyper::{Request, Response, StatusCode};
use hyper_util::rt::TokioIo;
use rmcp::model::{
    CallToolRequestParams, CallToolResponse, CallToolResult, ContentBlock, ListToolsResult, PaginatedRequestParams, ServerCapabilities, ServerConfig, Tool,
};
use rmcp::service::RequestContext;
use rmcp::transport::streamable_http_server::session::local::LocalSessionManager;
use rmcp::transport::{StreamableHttpServerConfig, StreamableHttpService};
use rmcp::{ErrorData, RoleServer, ServerHandler};
use serde_json::{json, Value};
use tokio::sync::{mpsc, oneshot, OnceCell};

use super::connection::AgentEvent;

/// Nome com que o agente vê o servidor: prefixo das tools (`mika_…`) e base da regra de permissão.
pub const SERVER_NAME: &str = "mika";

#[derive(Debug)]
pub struct ToolCall {
    pub id: String,
    pub name: String,
    pub arguments: Value,
    pub reply: oneshot::Sender<Vec<ContentBlock>>,
}

type HttpService = StreamableHttpService<ToolServer, LocalSessionManager>;

static SESSIONS: LazyLock<Mutex<HashMap<String, HttpService>>> = LazyLock::new(Mutex::default);
static PORT: OnceCell<u16> = OnceCell::const_new();

#[derive(Clone)]
struct ToolServer {
    tools: Arc<Vec<Tool>>,
    events: mpsc::UnboundedSender<AgentEvent>,
}

impl ServerHandler for ToolServer {
    fn get_info(&self) -> ServerConfig {
        ServerConfig::new(ServerCapabilities::builder().enable_tools().build())
    }

    async fn list_tools(&self, _request: Option<PaginatedRequestParams>, _context: RequestContext<RoleServer>) -> Result<ListToolsResult, ErrorData> {
        Ok(ListToolsResult::with_all_items(self.tools.as_ref().clone()))
    }

    async fn call_tool(&self, request: CallToolRequestParams, _context: RequestContext<RoleServer>) -> Result<CallToolResponse, ErrorData> {
        if !self.tools.iter().any(|tool| tool.name == request.name) {
            return Err(ErrorData::invalid_params(format!("unknown tool: {}", request.name), None));
        }
        let (reply, result) = oneshot::channel();
        let call = ToolCall {
            id: format!("call_{}", uuid::Uuid::new_v4().simple()),
            name: request.name.to_string(),
            arguments: request.arguments.map_or_else(|| json!({}), Value::Object),
            reply,
        };
        let ended = || CallToolResult::error(vec![ContentBlock::text("the turn that offered this tool has ended")]);
        if self.events.send(AgentEvent::Tool(call)).is_err() {
            return Ok(ended().into());
        }
        Ok(result.await.map_or_else(|_| ended(), CallToolResult::success).into())
    }
}

/// Acesso de uma sessão ACP às tools dela. Largar isto revoga o token.
#[derive(Debug)]
pub struct ToolAccess {
    token: String,
    url: String,
}

impl ToolAccess {
    /// Item de `mcpServers` do `session/new`.
    pub fn mcp_server(&self) -> Value {
        json!({
            "type": "http",
            "name": SERVER_NAME,
            "url": self.url,
            "headers": [{ "name": "Authorization", "value": format!("Bearer {}", self.token) }],
        })
    }
}

impl Drop for ToolAccess {
    fn drop(&mut self) {
        SESSIONS.lock().unwrap_or_else(|e| e.into_inner()).remove(&self.token);
    }
}

pub async fn open(tools: Vec<Tool>, events: mpsc::UnboundedSender<AgentEvent>) -> Result<ToolAccess, String> {
    let port = *PORT.get_or_try_init(listen).await?;
    let server = ToolServer { tools: Arc::new(tools), events };
    // Sem sessão MCP: o ciclo de vida é o do token, e uma chamada suspensa não disputa com prazo de sessão ociosa.
    let mut config = StreamableHttpServerConfig::default();
    config.legacy_session_mode = false;
    let service = StreamableHttpService::new(move || Ok(server.clone()), Arc::new(LocalSessionManager::default()), config);
    let token = crate::modules::integrations::settings::random_secret();
    SESSIONS.lock().unwrap_or_else(|e| e.into_inner()).insert(token.clone(), service);
    Ok(ToolAccess { token, url: format!("http://127.0.0.1:{port}/mcp") })
}

async fn listen() -> Result<u16, String> {
    let listener = tokio::net::TcpListener::bind(("127.0.0.1", 0)).await.map_err(|e| format!("tools locais indisponíveis: {e}"))?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    tauri::async_runtime::spawn(async move {
        let mut shutdown_rx = crate::shutdown::subscribe();
        loop {
            let accepted = tokio::select! {
                _ = crate::shutdown::until_triggered(&mut shutdown_rx) => break,
                accepted = listener.accept() => accepted,
            };
            match accepted {
                Ok((socket, _)) => {
                    tauri::async_runtime::spawn(async move {
                        let _ = hyper::server::conn::http1::Builder::new().serve_connection(TokioIo::new(socket), service_fn(route)).await;
                    });
                }
                Err(error) => {
                    log::warn!("tools locais: conexão recusada pelo sistema: {error}");
                    tokio::time::sleep(std::time::Duration::from_millis(200)).await;
                }
            }
        }
    });
    Ok(port)
}

/// Token desconhecido e página de navegador (`Origin`) param aqui; o `Host` de loopback é exigido pelo `rmcp`.
fn session_for(headers: &hyper::HeaderMap) -> Option<HttpService> {
    if headers.contains_key("origin") {
        return None;
    }
    let token = headers.get("authorization")?.to_str().ok()?.strip_prefix("Bearer ")?;
    SESSIONS.lock().unwrap_or_else(|e| e.into_inner()).get(token).cloned()
}

async fn route(request: Request<Incoming>) -> Result<Response<BoxBody<Bytes, Infallible>>, Infallible> {
    match session_for(request.headers()) {
        Some(service) => Ok(service.handle(request).await),
        None => {
            let mut refused = Response::new(Full::new(Bytes::from_static(b"unauthorized")).boxed());
            *refused.status_mut() = StatusCode::UNAUTHORIZED;
            Ok(refused)
        }
    }
}
