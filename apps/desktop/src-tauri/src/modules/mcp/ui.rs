//! A2UI over MCP: a server sends a card with the result of a tool, and the widgets window draws it.
//! This file knows the wire: where the specification lets a server put the layout and the data, and what
//! of it the model still gets to read. Who may see and call each tool is in [`visible_to`].
//!
//! <https://a2ui.org/specification/v1.0-mcp-extension-specification/>

use std::time::Duration;

use rmcp::model::{CallToolResult, ClientConfig, ContentBlock, EmbeddedResource, ReadResourceRequestParams, ResourceContents, Role, Tool};
use rmcp::service::Peer;
use rmcp::RoleClient;
use serde_json::{json, Map, Value};

use super::client::with_deadline;
use crate::modules::widgets::connector::{self, Delivery};
use crate::modules::widgets::protocol::SERVER_CATALOGS;

const EXTENSION: &str = "org.a2ui/ui";
const MIME: &str = "application/a2ui+json";
const SCHEME: &str = "a2ui://";
pub(super) const ACTION_TOOL: &str = "a2ui_action";
/// Between the card and its server only: the model may never call one, whatever the server declares.
const RESERVED: [&str; 4] = [ACTION_TOOL, "a2ui_error", "a2ui_call_function", "a2ui_function_response"];
const MAX_TEMPLATES: usize = 4;
const MAX_TEXT: usize = 256 * 1024;

/// What Mika tells a server when it connects. `extensions` is for MCP 2026-07-28, `a2ui` for older ones.
/// The MCP catalog of A2UI is not offered: of it only `callMcpTool` is here, and it works if sent.
pub(super) fn client_config() -> ClientConfig {
    let settings = json!({ "rendererCapabilities": { "1.0": { "supportedCatalogIds": SERVER_CATALOGS } } });
    let mut config = ClientConfig::default();
    config.capabilities.extensions.get_or_insert_default().insert(EXTENSION.into(), object(settings.clone()));
    config.capabilities.extra.insert("a2ui".into(), settings);
    config
}

fn object(value: Value) -> Map<String, Value> {
    match value {
        Value::Object(fields) => fields,
        _ => Map::new(),
    }
}

fn meta(meta: Option<&rmcp::model::MetaObject>) -> Value {
    meta.map(|meta| Value::Object(meta.0.clone())).unwrap_or_default()
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Caller {
    Model,
    Card,
}

pub(super) fn is_reserved(tool: &str) -> bool {
    RESERVED.contains(&tool)
}

pub(super) fn visible_to(caller: Caller, tool: &Tool) -> bool {
    if is_reserved(&tool.name) {
        return false;
    }
    let meta = meta(tool.meta.as_ref());
    let declared = [&meta[EXTENSION]["visibility"], &meta["ui"]["visibility"]].into_iter().find_map(Value::as_array);
    let name = if caller == Caller::Model { "model" } else { "app" };
    declared.is_none_or(|list| list.iter().any(|who| who == name))
}

/// The card part of one tool result, taken out of it.
#[derive(Debug, Default, PartialEq)]
pub(super) struct Card {
    templates: Vec<String>,
    messages: Vec<Value>,
    data: Option<(Option<String>, Value)>,
    /// The blocks it came in, for the model if the card does not show.
    blocks: Vec<ContentBlock>,
}

/// `None`: this result has no card. `Err`: it has one that does not read.
pub(super) fn take(result: &mut CallToolResult, tool: Option<&rmcp::model::MetaObject>) -> Result<Option<Card>, String> {
    if result.is_error == Some(true) {
        return Ok(None);
    }
    let (own, tool) = (meta(result.meta.as_ref()), meta(tool));
    let templates = templates(&own).or_else(|| templates(&tool)).unwrap_or_default();
    let mut messages = own[EXTENSION]["messages"].as_array().cloned().unwrap_or_default();
    let (blocks, rest) = std::mem::take(&mut result.content).into_iter().partition(is_for_the_card);
    result.content = rest;
    let mut card = Card { templates, blocks, ..Card::default() };
    let texts: Vec<Vec<Value>> = card.blocks.iter().filter_map(text_of).map(messages_in).collect::<Result<_, _>>().inspect_err(|_| result.content.append(&mut card.blocks))?;
    messages.extend(texts.into_iter().flatten());
    card.messages = messages;
    let named = [&own, &tool].into_iter().find_map(|meta| meta[EXTENSION]["structuredContentSurfaceId"].as_str()).map(str::to_string);
    if card.templates.is_empty() && card.messages.is_empty() && named.is_none() {
        return Ok(None);
    }
    card.data = result.structured_content.clone().map(|value| (named, value));
    if card.templates.is_empty() && card.messages.is_empty() && card.data.is_none() {
        return Ok(None);
    }
    Ok(Some(card))
}

/// The layouts one `_meta` points to; `Some(empty)` is a server saying "no card this time".
fn templates(meta: &Value) -> Option<Vec<String>> {
    let ours = &meta[EXTENSION];
    if !ours["resourceUri"].is_null() {
        let other_type = ours["mimeType"].as_str().is_some_and(|mime| !is_a2ui(mime));
        return Some(if other_type { Vec::new() } else { uris(&ours["resourceUri"]) });
    }
    Some(uris(&meta["ui"]["resourceUri"])).filter(|uris| !uris.is_empty())
}

fn uris(value: &Value) -> Vec<String> {
    let listed: Vec<&str> = value.as_str().into_iter().chain(value.as_array().into_iter().flatten().filter_map(Value::as_str)).collect();
    let mut uris: Vec<String> = Vec::new();
    for uri in listed.into_iter().filter(|uri| uri.starts_with(SCHEME)) {
        if !uris.iter().any(|known| known == uri) {
            uris.push(uri.into());
        }
    }
    uris
}

fn is_a2ui(mime: &str) -> bool {
    mime.split(';').next().is_some_and(|essence| essence.trim().eq_ignore_ascii_case(MIME))
}

/// A block marked for the assistant alone stays where the model reads it.
fn is_for_the_card(block: &ContentBlock) -> bool {
    let ContentBlock::Resource(EmbeddedResource { resource: ResourceContents::TextResourceContents { mime_type: Some(mime), .. }, annotations, .. }) = block else { return false };
    let audience = annotations.as_ref().and_then(|annotations| annotations.audience.as_ref());
    is_a2ui(mime) && audience.is_none_or(|audience| audience.contains(&Role::User))
}

fn text_of(block: &ContentBlock) -> Option<&str> {
    match block {
        ContentBlock::Resource(EmbeddedResource { resource: ResourceContents::TextResourceContents { text, .. }, .. }) => Some(text),
        _ => None,
    }
}

fn messages_in(text: &str) -> Result<Vec<Value>, String> {
    if text.len() > MAX_TEXT {
        return Err(format!("the card is too big (limit {MAX_TEXT} bytes)"));
    }
    match serde_json::from_str(text) {
        Ok(Value::Array(messages)) => Ok(messages),
        Ok(message @ Value::Object(_)) => Ok(vec![message]),
        Ok(_) => Err("the card is not a list of A2UI messages".into()),
        Err(error) => Err(format!("the card is not valid JSON: {error}")),
    }
}

/// Reads the layouts from the same server and puts the card up.
pub(super) async fn show(peer: &Peer<RoleClient>, server: &str, card: &Card, timeout: Duration) -> Result<(), String> {
    if card.templates.len() > MAX_TEMPLATES {
        return Err(format!("{} layouts for one card, the limit is {MAX_TEMPLATES}", card.templates.len()));
    }
    let mut templates = Vec::new();
    for uri in &card.templates {
        let read = async { peer.read_resource(ReadResourceRequestParams::new(uri.clone())).await.map_err(|error| format!("{uri}: {error}")) };
        for contents in with_deadline(read, timeout).await?.contents {
            if let ResourceContents::TextResourceContents { text, mime_type, .. } = contents {
                if mime_type.as_deref().is_none_or(is_a2ui) {
                    templates.extend(messages_in(&text).map_err(|error| format!("{uri}: {error}"))?);
                }
            }
        }
    }
    connector::deliver(Delivery { server: server.into(), templates, messages: card.messages.clone(), data: card.data.clone() })
}

/// What the model reads about the card, in the result it already gets. The drawing itself only costs
/// tokens, unless it is all the server said.
pub(super) fn tell_model(result: &mut CallToolResult, card: Option<Card>, shown: &Result<(), String>) {
    let said_nothing = result.content.is_empty() && result.structured_content.is_none();
    if shown.is_err() || said_nothing {
        result.content.extend(card.into_iter().flat_map(|card| card.blocks));
    }
    result.content.push(ContentBlock::text(match shown {
        Ok(()) => "[A card with this result is already on the user's desktop. Do not draw another; say what matters in a sentence.]".to_string(),
        Err(reason) => format!("[The server sent a card that could not be shown: {reason}. Answer with the result itself.]"),
    }));
}

#[cfg(test)]
#[path = "ui_tests.rs"]
mod tests;
