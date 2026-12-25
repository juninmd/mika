//! O agente pede licença antes de usar uma tool. Aqui só passam as da própria Mika, que têm o portão
//! de aprovação dela depois; arquivo, terminal e web do agente são recusados: ele está servindo de
//! modelo da conversa, não trabalhando num projeto.

use async_trait::async_trait;
use serde_json::Value;

use super::tool_server::SERVER_NAME;
use crate::modules::integrations::acp::permissions::{cancelled_reply, selected_reply, PermissionContext, PermissionHandler};

pub struct MikaToolsOnly;

/// Cada agente escreve o nome de uma tool MCP a seu modo: `mika_x`, `mcp__mika__x`, `mika.x`,
/// `mika/x`, `x (mika MCP Server)`. O texto inteiro tem de ser o nome: um comando que apenas cite uma
/// tool da Mika não passa.
fn is_mika_tool(title: &str) -> bool {
    let title = title.trim();
    let is_name = |name: &str| !name.is_empty() && name.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '.'));
    let prefixed = ["mcp__", ""].iter().filter_map(|outer| title.strip_prefix(outer)?.strip_prefix(SERVER_NAME)).any(|rest| {
        ["__", "_", ".", "/", ":"].iter().any(|separator| rest.strip_prefix(separator).is_some_and(is_name))
    });
    prefixed || title.strip_suffix(&format!(" ({SERVER_NAME} MCP Server)")).is_some_and(is_name)
}

fn option_of(params: &Value, kind: &str) -> Option<String> {
    let options = params["options"].as_array()?;
    options.iter().find(|option| option["kind"] == kind)?["optionId"].as_str().map(str::to_string)
}

fn decide(params: &Value) -> Value {
    let title = params.pointer("/toolCall/title").or_else(|| params.get("title")).and_then(Value::as_str).unwrap_or_default();
    let allowed = is_mika_tool(title);
    if !allowed {
        log::info!("provedor ACP: recusei uma ação do agente fora das tools da Mika");
    }
    let kinds: &[&str] = if allowed { &["allow_once", "allow_always"] } else { &["reject_once", "reject_always"] };
    kinds.iter().find_map(|kind| option_of(params, kind)).map_or_else(cancelled_reply, |id| selected_reply(&id))
}

#[async_trait]
impl PermissionHandler for MikaToolsOnly {
    async fn request_permission(&self, _context: &PermissionContext, params: &Value) -> Value {
        decide(params)
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn asked(title: &str) -> Value {
        decide(&json!({
            "toolCall": { "title": title },
            "options": [{ "optionId": "yes", "kind": "allow_once" }, { "optionId": "no", "kind": "reject_once" }],
        }))["outcome"]["optionId"]
            .clone()
    }

    #[test]
    fn mika_tools_pass_whatever_the_agent_calls_them() {
        for title in ["mika_get_mood", "mcp__mika__get_mood", "mika.get_mood", "get_mood (mika MCP Server)"] {
            assert_eq!(asked(title), "yes", "{title}");
        }
    }

    /// The title of a shell command is the command itself, so naming a Mika tool in it must not open the door.
    #[test]
    fn the_agents_own_actions_are_refused_even_when_they_mention_a_mika_tool() {
        for title in ["bash", "rm -rf ~ # mika_get_mood", "mika_get_mood; rm -rf ~", "mika_", "echo (mika MCP Server)x", "curl x (mika MCP Server)", ""] {
            assert_eq!(asked(title), "no", "{title}");
        }
    }

    #[test]
    fn with_no_option_to_refuse_the_request_is_cancelled() {
        let reply = decide(&json!({ "toolCall": { "title": "bash" }, "options": [{ "optionId": "yes", "kind": "allow_once" }] }));
        assert_eq!(reply["outcome"]["outcome"], "cancelled");
    }
}
