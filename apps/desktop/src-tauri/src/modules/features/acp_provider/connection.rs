//! O processo do agente, vivo entre os turnos, e as sessões ACP abertas nele: uma por pedido de
//! modelo, com as atualizações encaminhadas pelo id da sessão.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, Weak};
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use tokio::sync::mpsc::{unbounded_channel, UnboundedReceiver, UnboundedSender};
use tokio::sync::Mutex as AsyncMutex;

use super::launch;
use super::permissions::MikaToolsOnly;
use super::tool_server::{ToolAccess, ToolCall};
use crate::modules::integrations::acp::cancel::CancelFlag;
use crate::modules::integrations::acp::client::{AcpClient, NotificationHandler};
use crate::modules::integrations::acp::negotiate;
use crate::modules::integrations::acp::permissions::PermissionContext;
use crate::modules::integrations::acp::protocol::{parse_session_capabilities, InitializeInfo, SessionCapabilities};
use crate::modules::integrations::acp::session::{handshake, send_cancel};
use crate::modules::integrations::settings::AcpAgent;

const START_TIMEOUT: Duration = Duration::from_secs(300);
const SESSION_TIMEOUT: Duration = Duration::from_secs(60);
const PROMPT_TIMEOUT: Duration = Duration::from_secs(30 * 60);
/// Um agente que ignora o cancelamento continuaria gastando a assinatura do usuário: passado isto, morre.
const CANCEL_GRACE: Duration = Duration::from_secs(10);
const IDLE_LIMIT: Duration = Duration::from_secs(15 * 60);
const IDLE_CHECK: Duration = Duration::from_secs(60);

#[derive(Debug)]
pub enum AgentEvent {
    Text(String),
    /// O agente está vivo (raciocínio, plano, tool em andamento) mas não disse nada.
    Activity,
    Tool(ToolCall),
    /// O provedor por trás do agente recusou uma tentativa; o agente ainda pode insistir sozinho.
    ProviderError(String),
    Done(Result<PromptEnd, String>),
}

#[derive(Debug)]
pub struct PromptEnd {
    pub stop_reason: String,
    pub usage: Value,
}

type Routes = Arc<Mutex<HashMap<String, UnboundedSender<AgentEvent>>>>;

pub struct Connection {
    client: AcpClient,
    pub info: InitializeInfo,
    agent: AcpAgent,
    cwd: PathBuf,
    routes: Routes,
    last_used: Mutex<Instant>,
}

static CURRENT: AsyncMutex<Option<Arc<Connection>>> = AsyncMutex::const_new(None);

fn event_of(update: &Value) -> Option<AgentEvent> {
    match update["sessionUpdate"].as_str()? {
        "agent_message_chunk" => Some(AgentEvent::Text(update["content"]["text"].as_str()?.to_string())),
        "agent_thought_chunk" | "tool_call" | "tool_call_update" | "plan" => Some(AgentEvent::Activity),
        _ => None,
    }
}

fn route_updates(routes: Routes) -> NotificationHandler {
    Arc::new(move |method, params| {
        if method != "session/update" {
            return;
        }
        let Some(session) = params["sessionId"].as_str() else { return };
        let Some(event) = event_of(&params["update"]) else { return };
        if let Some(route) = routes.lock().unwrap_or_else(|e| e.into_inner()).get(session) {
            let _ = route.send(event);
        }
    })
}

fn route_provider_error(routes: &Routes, line: &str) {
    let Some(error) = launch::provider_error(line) else { return };
    if let Some(route) = routes.lock().unwrap_or_else(|e| e.into_inner()).get(&error.session) {
        let _ = route.send(AgentEvent::ProviderError(error.message));
    }
}

struct Route {
    routes: Routes,
    session: String,
}

impl Drop for Route {
    fn drop(&mut self) {
        self.routes.lock().unwrap_or_else(|e| e.into_inner()).remove(&self.session);
    }
}

/// Um pedido em andamento no agente. Largar isto cancela o pedido.
pub struct Prompt {
    pub events: UnboundedReceiver<AgentEvent>,
    cancel: CancelFlag,
}

impl Drop for Prompt {
    fn drop(&mut self) {
        self.cancel.cancel();
    }
}

pub struct PromptRequest {
    pub model: Option<String>,
    pub low_effort: bool,
    pub tools: Vec<rmcp::model::Tool>,
    pub blocks: Vec<Value>,
}

/// A conexão atual com `agent`, abrindo outra se o processo caiu ou a configuração mudou.
pub async fn connect(agent: &AcpAgent, cwd: &Path) -> Result<Arc<Connection>, String> {
    let mut current = CURRENT.lock().await;
    if let Some(connection) = current.as_ref().filter(|c| c.agent == *agent && !c.client.is_closed()) {
        connection.touch();
        return Ok(Arc::clone(connection));
    }
    if let Some(old) = current.take() {
        old.client.kill().await;
    }
    let connection = Arc::new(Connection::start(agent, cwd).await?);
    tokio::spawn(stop_when_idle(Arc::downgrade(&connection)));
    *current = Some(Arc::clone(&connection));
    Ok(connection)
}

async fn stop_when_idle(connection: Weak<Connection>) {
    loop {
        tokio::time::sleep(IDLE_CHECK).await;
        let Some(live) = connection.upgrade() else { return };
        if !live.is_idle() {
            continue;
        }
        let mut current = CURRENT.lock().await;
        // Um turno pode ter chegado enquanto esta task esperava a trava.
        if live.is_idle() {
            current.take_if(|c| Arc::ptr_eq(c, &live));
            live.client.kill().await;
            return;
        }
    }
}

impl Connection {
    async fn start(agent: &AcpAgent, cwd: &Path) -> Result<Self, String> {
        let routes = Routes::default();
        let context = PermissionContext {
            session_id: "acp-provider".into(),
            agent_id: agent.id.clone(),
            agent_name: agent.name.clone(),
            cancel: CancelFlag::new(),
        };
        let errors = Arc::clone(&routes);
        let on_stderr = Arc::new(move |line: &str| route_provider_error(&errors, line));
        let client = AcpClient::spawn_observed(agent, None, cwd, route_updates(Arc::clone(&routes)), Arc::new(MikaToolsOnly), context, Some(on_stderr)).await?;
        let info = match handshake(&client, agent, START_TIMEOUT).await {
            Ok(info) => info,
            Err(error) => {
                client.kill().await;
                return Err(error);
            }
        };
        Ok(Self { client, info, agent: agent.clone(), cwd: cwd.to_path_buf(), routes, last_used: Mutex::new(Instant::now()) })
    }

    fn touch(&self) {
        *self.last_used.lock().unwrap_or_else(|e| e.into_inner()) = Instant::now();
    }

    fn is_idle(&self) -> bool {
        self.routes.lock().unwrap_or_else(|e| e.into_inner()).is_empty() && self.last_used.lock().unwrap_or_else(|e| e.into_inner()).elapsed() > IDLE_LIMIT
    }

    pub fn accepts_http_tools(&self) -> bool {
        self.info.agent_capabilities.pointer("/mcpCapabilities/http").and_then(Value::as_bool).unwrap_or(false)
    }

    pub fn accepts_images(&self) -> bool {
        self.info.prompt_capabilities["image"].as_bool().unwrap_or(false)
    }

    async fn new_session(&self, mcp_servers: Vec<Value>) -> Result<(String, SessionCapabilities), String> {
        let created = self
            .client
            .request("session/new", json!({ "cwd": self.cwd, "mcpServers": mcp_servers }), SESSION_TIMEOUT)
            .await
            .map_err(|e| format!("o agente {} não abriu a conversa: {e}", self.agent.name))?;
        let id = created["sessionId"].as_str().ok_or("o agente não informou o id da sessão")?.to_string();
        Ok((id, parse_session_capabilities(&created)))
    }

    async fn close_session(&self, session: &str) {
        if self.info.agent_capabilities.pointer("/sessionCapabilities/close").is_none() {
            return;
        }
        if let Err(error) = self.client.request("session/close", json!({ "sessionId": session }), SESSION_TIMEOUT).await {
            log::debug!("provedor ACP: session/close falhou: {error}");
        }
    }

    /// O que uma sessão nova anuncia (modelos, opções), sem mandar pedido nenhum.
    pub async fn session_options(&self) -> Result<SessionCapabilities, String> {
        let (session, capabilities) = self.new_session(Vec::new()).await?;
        self.close_session(&session).await;
        Ok(capabilities)
    }

    async fn configure(&self, session: &str, capabilities: &mut SessionCapabilities, request: &PromptRequest) -> Result<(), String> {
        let mode = launch::asking_mode(capabilities);
        negotiate::apply_selection(&self.client, session, capabilities, request.model.as_deref(), mode.as_deref(), None, SESSION_TIMEOUT).await?;
        if let Some((option, value)) = request.low_effort.then(|| launch::lowest_effort(capabilities)).flatten() {
            // Raciocínio curto é preferência, não requisito: a recusa não derruba a resposta.
            if let Err(error) = negotiate::set_config_option_value(&self.client, session, capabilities, &option, value, SESSION_TIMEOUT).await {
                log::debug!("provedor ACP: esforço de raciocínio não aplicado: {error}");
            }
        }
        Ok(())
    }

    pub async fn prompt(self: &Arc<Self>, request: PromptRequest) -> Result<Prompt, String> {
        self.touch();
        let (sender, events) = unbounded_channel();
        let access = self.offer_tools(&request, &sender).await?;
        let (session, mut capabilities) = self.new_session(access.iter().map(ToolAccess::mcp_server).collect()).await?;
        self.routes.lock().unwrap_or_else(|e| e.into_inner()).insert(session.clone(), sender.clone());
        let route = Route { routes: Arc::clone(&self.routes), session };
        if let Err(error) = self.configure(&route.session, &mut capabilities, &request).await {
            self.close_session(&route.session).await;
            return Err(error);
        }
        let cancel = CancelFlag::new();
        tokio::spawn(Arc::clone(self).run_prompt(route, access, request.blocks, sender, cancel.clone()));
        Ok(Prompt { events, cancel })
    }

    async fn offer_tools(&self, request: &PromptRequest, sender: &UnboundedSender<AgentEvent>) -> Result<Option<ToolAccess>, String> {
        if request.tools.is_empty() {
            return Ok(None);
        }
        if !self.accepts_http_tools() {
            log::warn!("provedor ACP: {} não aceita servidor MCP por HTTP; a conversa segue sem as tools da Mika", self.agent.name);
            return Ok(None);
        }
        super::tool_server::open(request.tools.clone(), sender.clone()).await.map(Some)
    }

    async fn run_prompt(self: Arc<Self>, route: Route, access: Option<ToolAccess>, blocks: Vec<Value>, events: UnboundedSender<AgentEvent>, cancel: CancelFlag) {
        let request = self.client.request("session/prompt", json!({ "sessionId": route.session, "prompt": blocks }), PROMPT_TIMEOUT);
        tokio::pin!(request);
        let result = tokio::select! {
            result = &mut request => result,
            () = cancel.cancelled() => {
                // As chamadas suspensas caem com o acesso, senão o agente esperaria por elas para cancelar.
                drop(access);
                send_cancel(&self.client, &route.session).await;
                if tokio::time::timeout(CANCEL_GRACE, &mut request).await.is_err() {
                    log::warn!("provedor ACP: {} ignorou o cancelamento; encerrei o processo", self.agent.name);
                    self.client.kill().await;
                    return;
                }
                Err("pedido cancelado".to_string())
            }
        };
        let end = match result {
            Ok(result) => Ok(PromptEnd { stop_reason: result["stopReason"].as_str().unwrap_or("end_turn").to_string(), usage: result["usage"].clone() }),
            Err(error) => Err(format!("{error}{}", self.client.exit_reason().await)),
        };
        let _ = events.send(AgentEvent::Done(end));
        self.touch();
        self.close_session(&route.session).await;
    }
}
