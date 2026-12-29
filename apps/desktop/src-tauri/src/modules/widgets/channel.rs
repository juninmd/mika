//! `mika:widgets`: what the widgets window may ask for. Only that window: it is not an owner surface,
//! so nothing else of the app answers it beyond theme and language.

use async_trait::async_trait;
use serde::Deserialize;
use serde_json::{json, Map, Value};
use tauri::AppHandle;

use crate::native::NativeModule;
use crate::protocol::{InvokeContext, WindowType};

const CH_WIDGETS: &str = "mika:widgets";
const CHANNELS: &[&str] = &[CH_WIDGETS];
const MAX_URL: usize = 4096;

#[derive(Debug, Deserialize, PartialEq)]
#[serde(tag = "op", rename_all = "kebab-case", rename_all_fields = "camelCase", deny_unknown_fields)]
enum Op {
    Snapshot,
    Resize { height: f64 },
    Dismiss { surface_id: String },
    /// The owner started (or stopped) reading a card.
    Hold { surface_id: String, held: bool },
    /// The owner pinned (or unpinned) a card so it does not leave on its own.
    Pin { surface_id: String, pinned: bool },
    /// An A2UI renderer-to-agent message. `data`: what is filled in on a card of an MCP server.
    Send { message: Value, data: Option<Value> },
    /// The owner changed something on a card of an MCP server.
    Filled { surface_id: String, data: Value },
    /// `callMcpTool` of a card of an MCP server.
    CallTool { surface_id: String, name: String, arguments: Map<String, Value>, target: Option<String>, data: Option<Value> },
    OpenUrl { url: String },
    /// The pixels behind a `mika-picture:` address.
    Picture { address: String },
}

fn parse(payload: Value) -> Result<Op, String> {
    let op: Op = serde_json::from_value(payload).map_err(|error| format!("{CH_WIDGETS}: {error}"))?;
    match &op {
        Op::Resize { height } if !(0.0..=20_000.0).contains(height) => Err(format!("{CH_WIDGETS}: height out of range")),
        Op::OpenUrl { url } if url.len() > MAX_URL => Err(format!("{CH_WIDGETS}: url too long")),
        _ => Ok(op),
    }
}

struct WidgetsModule;

#[async_trait]
impl NativeModule for WidgetsModule {
    fn name(&self) -> &'static str {
        "widgets"
    }

    fn channels(&self) -> &'static [&'static str] {
        CHANNELS
    }

    async fn invoke(&self, app: &AppHandle, ctx: &InvokeContext, channel: &str, payload: Value) -> Result<Value, String> {
        if ctx.window_type != WindowType::Widgets {
            return Err(format!("{channel} refused for {:?}", ctx.window_type));
        }
        let widgets = super::widgets()?;
        match parse(payload)? {
            Op::Snapshot => return Ok(widgets.snapshot()),
            Op::Picture { address } => return Ok(json!({ "picture": super::pictures::data_url(&address) })),
            Op::Resize { height } => super::window::resize(app, height),
            Op::Dismiss { surface_id } => widgets.dismiss(&surface_id),
            Op::Hold { surface_id, held } => widgets.hold(&surface_id, held),
            Op::Pin { surface_id, pinned } => widgets.pin(&surface_id, pinned),
            Op::Filled { surface_id, data } => widgets.keep_filled(&surface_id, data)?,
            Op::OpenUrl { url } => widgets.open_url(&url)?,
            Op::Send { message, data } => on_message(widgets, &message, data)?,
            Op::CallTool { surface_id, name, arguments, target, data } => widgets.call_tool(&surface_id, name, Value::Object(arguments), target, data)?,
        }
        Ok(json!({ "ok": true }))
    }
}

fn on_message(widgets: &'static super::Widgets, message: &Value, data: Option<Value>) -> Result<(), String> {
    if message["action"].is_object() {
        return widgets.on_action(&message["action"], data);
    }
    if let Some(surface) = message["error"]["surfaceId"].as_str() {
        // Drawn wrong or not at all: an empty card on the desktop is worse than none.
        log::warn!("widgets: the renderer refused \"{surface}\": {}", message["error"]["code"]);
        widgets.dismiss(surface);
        return Ok(());
    }
    Err(format!("{CH_WIDGETS}: message not supported"))
}

pub fn modules() -> Vec<Box<dyn NativeModule>> {
    vec![Box::new(WidgetsModule)]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_names_are_the_ones_of_the_typescript_contract() {
        let contract = include_str!("../../../../../../packages/sdk/src/contracts/desktop-ipc-channels.ts");
        for name in [CH_WIDGETS, super::super::MESSAGES_EVENT, "mika:event:widgets:reply"] {
            assert!(contract.contains(&format!("'{name}'")), "{name} is not in desktop-ipc-channels.ts");
        }
    }

    #[test]
    fn only_known_operations_with_sane_values_get_through() {
        assert_eq!(parse(json!({ "op": "dismiss", "surfaceId": "inbox" })), Ok(Op::Dismiss { surface_id: "inbox".into() }));
        assert_eq!(parse(json!({ "op": "pin", "surfaceId": "quote", "pinned": true })), Ok(Op::Pin { surface_id: "quote".into(), pinned: true }));
        for payload in [
            Value::Null,
            json!({ "op": "eval" }),
            json!({ "op": "dismiss" }),
            json!({ "op": "pin", "surfaceId": "quote" }),
            json!({ "op": "pin", "surfaceId": "quote", "pinned": "yes" }),
            json!({ "op": "pin", "surfaceId": "quote", "pinned": true, "extra": 1 }),
            json!({ "op": "resize", "height": -1 }),
            json!({ "op": "resize", "height": 1e9 }),
            json!({ "op": "resize", "height": 10, "width": 10 }),
            json!({ "op": "open-url", "url": "x".repeat(MAX_URL + 1) }),
        ] {
            assert!(parse(payload.clone()).is_err(), "{payload}");
        }
    }
}
