//! Calls that a card on the desktop makes to the MCP server that drew it (`modules/widgets`).

use std::time::Duration;

use rmcp::model::{CallToolRequestParams, CallToolResponse, CallToolResult, ContentBlock, MetaObject, RequestMetaObject};
use rmcp::service::Peer;
use rmcp::RoleClient;
use serde_json::{json, Value};

use super::client::with_deadline;
use super::ui::{self, Caller};
use super::{connections, lifecycle};
use crate::config::store::ConfigStore;
use crate::modules::tools::registry;

pub(crate) struct CardAnswer {
    pub(crate) text: String,
    /// What `callMcpTool` writes at its `targetDataPath`.
    pub(crate) payload: Value,
}

#[derive(Debug, PartialEq)]
pub(crate) enum CardError {
    /// The server is stopped, removed, or offline mode is on.
    Offline,
    /// The owner said no.
    Denied,
    /// The server ran it and it failed; its own words.
    Refused(String),
    Broken(String),
}

struct Target {
    peer: Peer<RoleClient>,
    /// Name in the tool registry, which permissions are kept by.
    key: String,
    allowed: bool,
    /// Its description: a tool only for cards is not in the registry, and who weighs the risk needs it.
    purpose: Option<String>,
    meta: Option<MetaObject>,
}

/// `None` inside: the server is there and has no such tool.
fn find(server: &str, tool: &str) -> Result<Option<Target>, CardError> {
    let live = connections().lock().unwrap_or_else(|e| e.into_inner());
    let connected = live.iter().find(|connected| connected.name == server).ok_or(CardError::Offline)?;
    Ok(connected.tools.iter().find(|known| known.upstream_name == tool).map(|known| Target {
        peer: connected.service.peer().clone(),
        key: known.key.clone(),
        allowed: ui::visible_to(Caller::Card, &known.tool),
        purpose: known.tool.description.as_ref().map(ToString::to_string),
        meta: known.tool.meta.clone(),
    }))
}

/// The click itself, to the server that drew the button. `None`: it has nobody to receive clicks.
///
/// No permission dialog: all that leaves is what the card already had and what the owner put in it.
pub(crate) async fn send_action(store: &ConfigStore, server: &str, action: &Value) -> Result<Option<CardAnswer>, CardError> {
    let Some(target) = find(server, ui::ACTION_TOOL)? else { return Ok(None) };
    run(&target, server, ui::ACTION_TOOL, action.clone(), lifecycle::timeout_from(store)).await.map(Some)
}

/// `callMcpTool`: a tool like any other of this server, so the owner's permissions decide.
pub(crate) async fn call_tool(store: &ConfigStore, server: &str, tool: &str, args: Value) -> Result<CardAnswer, CardError> {
    let target = find(server, tool)?.filter(|target| target.allowed);
    let target = target.ok_or_else(|| CardError::Broken(format!("no tool \"{tool}\" that a card of {server} may call")))?;
    if registry().denies_card_call(&target.key, &args, target.purpose.clone()).await {
        return Err(CardError::Denied);
    }
    run(&target, server, tool, args, lifecycle::timeout_from(store)).await
}

async fn run(target: &Target, server: &str, tool: &str, args: Value, timeout: Duration) -> Result<CardAnswer, CardError> {
    let mut result = dispatch(&target.peer, server, tool, args.clone(), timeout).await.map_err(|error| {
        log::warn!("mcp: a card of {server} could not call {tool}: {error}");
        CardError::Broken(error)
    })?;
    if result.is_error == Some(true) {
        return Err(CardError::Refused(text_of(&result)));
    }
    let raw = serde_json::to_value(&result).unwrap_or_default();
    let shown = match ui::take(&mut result, target.meta.as_ref()) {
        Ok(Some(card)) => ui::show(&target.peer, server, &card, timeout).await,
        Ok(None) => Ok(()),
        Err(error) => Err(error),
    };
    shown.map_err(CardError::Broken)?;
    let text = text_of(&result);
    let payload = payload(tool, args, raw, &text);
    Ok(CardAnswer { text, payload })
}

/// The shape the MCP catalog of A2UI gives the answer of `callMcpTool`.
fn payload(tool: &str, args: Value, raw: Value, text: &str) -> Value {
    let mut payload = json!({ "toolName": tool, "toolInput": args, "text": text });
    if let Some(structured) = raw.get("structuredContent") {
        payload["structuredContent"] = structured.clone();
    }
    if let Some(json) = serde_json::from_str::<Value>(text).ok().filter(|json| json.is_object() || json.is_array()) {
        payload["json"] = json;
    }
    payload["toolResult"] = raw;
    payload
}

fn text_of(result: &CallToolResult) -> String {
    let texts: Vec<&str> = result.content.iter().filter_map(ContentBlock::as_text).map(|text| text.text.as_str()).collect();
    texts.join("\n")
}

/// One `tools/call`, with what the owner filled in on the cards of this server when it asked for that.
pub(super) async fn dispatch(peer: &Peer<RoleClient>, server: &str, tool: &str, args: Value, timeout: Duration) -> Result<CallToolResult, String> {
    let mut params = CallToolRequestParams::new(tool.to_string());
    if let Value::Object(args) = args {
        if !args.is_empty() {
            params = params.with_arguments(args);
        }
    }
    if let Some(data) = crate::modules::widgets::connector::shared_data(server) {
        let mut meta = MetaObject::new();
        meta.0.insert("a2ui".into(), json!({ "rendererDataModel": data }));
        meta.0.insert("org.a2ui/rendererDataModel".into(), data);
        params.meta = Some(RequestMetaObject(meta));
    }
    match with_deadline(async move { peer.call_tool_once(params).await.map_err(|error| error.to_string()) }, timeout).await? {
        CallToolResponse::Complete(result) => Ok(result),
        other => Err(format!("servidor pediu interação do cliente no meio da chamada (MRTR), não suportado: {other:?}")),
    }
}
