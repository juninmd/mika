//! Ponta a ponta com um servidor MCP de mentira em processo (`tokio::io::duplex`, sem spawn):
//! `prompts/list` vira skills e `prompts/get` devolve o texto, como o `client.rs` já faz com tools.

use rmcp::model::{GetPromptRequestParams, GetPromptResult, ListPromptsResult, PaginatedRequestParams, Prompt, PromptArgument, PromptMessage, Role};
use rmcp::service::{RequestContext, RoleServer};
use rmcp::{ErrorData as McpError, ServiceExt};
use serde_json::json;

use super::*;

#[derive(Clone)]
struct PromptServer;

impl rmcp::ServerHandler for PromptServer {
    async fn list_prompts(&self, _request: Option<PaginatedRequestParams>, _context: RequestContext<RoleServer>) -> Result<ListPromptsResult, McpError> {
        let arg = PromptArgument::new("topic").with_required(true);
        Ok(ListPromptsResult::with_all_items(vec![Prompt::new("review", Some("Reviews a change"), Some(vec![arg]))]))
    }

    async fn get_prompt(&self, request: GetPromptRequestParams, _context: RequestContext<RoleServer>) -> Result<rmcp::model::GetPromptResponse, McpError> {
        if request.name != "review" {
            return Err(McpError::invalid_params("unknown prompt", None));
        }
        let topic = request.arguments.and_then(|a| a.get("topic").and_then(|v| v.as_str().map(String::from))).unwrap_or_default();
        Ok(GetPromptResult::new(vec![PromptMessage::new_text(Role::User, format!("Review {topic} carefully"))]).into())
    }
}

async fn peer() -> (rmcp::service::RunningService<rmcp::RoleClient, ()>, Peer) {
    let (client_io, server_io) = tokio::io::duplex(64 * 1024);
    tokio::spawn(async move {
        let _ = PromptServer.serve(server_io).await.expect("fake server handshake").waiting().await;
    });
    let service = ().serve(client_io).await.expect("client handshake");
    let peer = service.peer().clone();
    (service, peer)
}

#[tokio::test]
async fn a_servers_prompts_become_namespaced_skills() {
    let (_service, peer) = peer().await;
    let entries = entries_of("docs".into(), peer).await.expect("server lists prompts");
    assert_eq!(entries.len(), 1);
    assert_eq!(entries[0].id, "mcp:docs/review");
    assert_eq!(entries[0].description, "Reviews a change");
    assert_eq!(entries[0].source, Source::Mcp { server: "docs".into() });
}

#[tokio::test]
async fn loading_returns_the_prompt_text_with_the_arguments_applied() {
    let (_service, peer) = peer().await;
    let args = json!({ "topic": "the diff" }).as_object().cloned();
    let text = fetch(&peer, "docs", "review", args).await.unwrap();
    assert_eq!(text, "[User] Review the diff carefully");
}

#[tokio::test]
async fn an_unknown_prompt_is_a_named_error_not_a_hang() {
    let (_service, peer) = peer().await;
    let error = fetch(&peer, "docs", "missing", None).await.unwrap_err();
    assert!(error.contains("refused the skill"), "{error}");
}
