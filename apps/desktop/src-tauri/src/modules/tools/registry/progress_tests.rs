//! What a widget can trust about `EventKey::ActionProgress`: who is reported and in which order.

use std::sync::Arc;

use async_trait::async_trait;
use serde_json::{json, Value};

use super::{ToolDefinition, ToolHandler, ToolOrigin, ToolRegistry};
use crate::events::{bus, EventKey, EventSubscription};
use crate::modules::tools::approval::{ApprovalDecision, ApprovalHandler, ApprovalRequest, ApprovalScope};

struct Replies(Value);

#[async_trait]
impl ToolHandler for Replies {
    async fn call(&self, _args: Value) -> Result<Value, String> {
        Ok(self.0.clone())
    }
}

struct Hangs;

#[async_trait]
impl ToolHandler for Hangs {
    async fn call(&self, _args: Value) -> Result<Value, String> {
        std::future::pending().await
    }
}

struct Answers(bool);

#[async_trait]
impl ApprovalHandler for Answers {
    async fn decide(&self, _request: ApprovalRequest) -> Result<ApprovalDecision, String> {
        Ok(ApprovalDecision { approved: self.0, scope: ApprovalScope::Once })
    }
}

fn definition(name: &str) -> ToolDefinition {
    ToolDefinition { name: name.into(), description: None, input_schema: json!({ "type": "object" }), plugin_id: "test".into(), requires_window: false }
}

/// The bus is one per process and tests run side by side: each test uses a tool name of its own.
async fn phases(events: &mut EventSubscription, tool: &str) -> Vec<(String, Value)> {
    let mut seen = Vec::new();
    while let Ok(Some(event)) = tokio::time::timeout(std::time::Duration::from_millis(100), events.recv()).await {
        if event.key == EventKey::ActionProgress && event.payload["tool"] == tool {
            seen.push((event.payload["phase"].as_str().unwrap().to_string(), event.payload["result"]["success"].clone()));
        }
    }
    seen
}

fn phase(name: &str, success: Value) -> (String, Value) {
    (name.into(), success)
}

#[tokio::test]
async fn a_call_of_the_model_starts_and_finishes_with_what_really_happened() {
    let registry = ToolRegistry::new();
    registry.register(definition("progress_ok"), Arc::new(Replies(json!({ "success": true }))));
    registry.register(definition("progress_fail"), Arc::new(Replies(json!({ "success": false, "error": "x" }))));
    let (mut ok, mut fail) = (bus().subscribe(), bus().subscribe());
    for tool in ["progress_ok", "progress_fail"] {
        registry.execute_as(ToolOrigin::Llm, tool, json!({})).await.unwrap();
    }
    assert_eq!(phases(&mut ok, "progress_ok").await, [phase("running", Value::Null), phase("finished", json!(true))]);
    assert_eq!(phases(&mut fail, "progress_fail").await, [phase("running", Value::Null), phase("finished", json!(false))]);
}

/// With the dialog open nothing is being opened yet: the card must not say it is.
#[tokio::test]
async fn an_action_that_asks_first_says_it_is_waiting() {
    for (approved, end) in [(true, vec![phase("running", Value::Null), phase("finished", json!(true))]), (false, vec![phase("running", Value::Null), phase("finished", json!(false))])] {
        let tool = format!("progress_ask_{approved}");
        let registry = ToolRegistry::new();
        registry.register_destructive(definition(&tool), Arc::new(Replies(json!({ "success": true }))));
        registry.set_approval_handler(Arc::new(Answers(approved)));
        let mut events = bus().subscribe();
        registry.execute_as(ToolOrigin::Llm, &tool, json!({})).await.unwrap();
        let expected: Vec<_> = [phase("running", Value::Null), phase("waiting", Value::Null)].into_iter().chain(end).collect();
        assert_eq!(phases(&mut events, &tool).await, expected);
    }
}

/// "Stop" drops the call halfway; a card left "running" would stay on the desktop for ever.
#[tokio::test]
async fn a_call_dropped_halfway_still_finishes() {
    let registry = ToolRegistry::new();
    registry.register(definition("progress_hang"), Arc::new(Hangs));
    let mut events = bus().subscribe();
    let call = registry.execute_as(ToolOrigin::Llm, "progress_hang", json!({}));
    assert!(tokio::time::timeout(std::time::Duration::from_millis(20), call).await.is_err());
    assert_eq!(phases(&mut events, "progress_hang").await.last(), Some(&phase("finished", json!(false))));
}

#[tokio::test]
async fn what_the_owner_or_the_app_runs_is_not_reported() {
    let registry = ToolRegistry::new();
    registry.register(definition("progress_silent"), Arc::new(Replies(json!({ "success": true }))));
    let mut events = bus().subscribe();
    for origin in [ToolOrigin::User, ToolOrigin::System] {
        registry.execute_as(origin, "progress_silent", json!({})).await.unwrap();
    }
    assert_eq!(phases(&mut events, "progress_silent").await, []);
}
