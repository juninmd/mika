//! Skills vindas de servidores MCP: cada `prompt` anunciado por um servidor conectado vira uma
//! skill `mcp:<servidor>/<prompt>`. A lista vem de `prompts/list`; o conteúdo, de `prompts/get`.
//!
//! O texto é de terceiros: volta ao modelo marcado como tal, e o que ele mandar fazer com tools
//! continua passando pelo gate de aprovação do MCP (`modules/mcp/register.rs`).

use std::sync::Mutex;
use std::time::Duration;

use rmcp::model::{ContentBlock, GetPromptRequestParams, PromptMessage};

use super::{Entry, Source};

const DEADLINE: Duration = Duration::from_secs(10);
pub const MAX_BODY_CHARS: usize = 20_000;
const MAX_ARGUMENTS: usize = 16;

/// Último catálogo conhecido, para o bloco do prompt do turno (síncrono) não esperar a rede.
static CACHE: Mutex<Vec<Entry>> = Mutex::new(Vec::new());

pub fn cached() -> Vec<Entry> {
    CACHE.lock().unwrap_or_else(|e| e.into_inner()).clone()
}

pub fn skill_id(server: &str, prompt: &str) -> String {
    format!("mcp:{server}/{prompt}")
}

/// `mcp:<servidor>/<prompt>` -> `(servidor, prompt)`. O nome do servidor nunca tem `/` (é
/// sanitizado em `mcp.json`); o do prompt pode ter, por isso o primeiro `/` separa.
pub fn parse_id(id: &str) -> Option<(&str, &str)> {
    let (server, prompt) = id.strip_prefix("mcp:")?.split_once('/')?;
    (!server.is_empty() && !prompt.is_empty()).then_some((server, prompt))
}

type Peer = rmcp::service::Peer<rmcp::RoleClient>;

/// Os prompts de UM servidor como skills. Servidor sem a capacidade de prompts (ou que demora)
/// devolve `None` e fica fora da lista sem derrubar os outros.
async fn entries_of(server: String, peer: Peer) -> Option<Vec<Entry>> {
    let prompts = tokio::time::timeout(DEADLINE, peer.list_all_prompts()).await.ok()?.ok()?;
    Some(
        prompts
            .into_iter()
            .map(|p| Entry {
                id: skill_id(&server, &p.name),
                description: p.description.or(p.title).unwrap_or_default(),
                name: p.name,
                source: Source::Mcp { server: server.clone() },
                error: None,
            })
            .collect(),
    )
}

/// Relê `prompts/list` de todo servidor conectado e guarda o resultado no cache do prompt do turno.
pub async fn refresh() -> Vec<Entry> {
    let peers = crate::modules::mcp::live_peers();
    let lists = futures::future::join_all(peers.into_iter().map(|(server, peer)| entries_of(server, peer))).await;
    let mut entries: Vec<Entry> = lists.into_iter().flatten().flatten().collect();
    entries.sort_by(|a, b| a.id.cmp(&b.id));
    *CACHE.lock().unwrap_or_else(|e| e.into_inner()) = entries.clone();
    entries
}

fn text_of(content: &ContentBlock) -> String {
    match content.as_text() {
        Some(text) => text.text.clone(),
        None => "[non-text content omitted]".into(),
    }
}

/// Junta as mensagens do prompt em um texto só, com o papel de cada uma.
fn flatten(messages: &[PromptMessage]) -> String {
    messages
        .iter()
        .map(|m| format!("[{:?}] {}", m.role, text_of(&m.content)))
        .collect::<Vec<_>>()
        .join("\n\n")
}

fn clip(text: String) -> String {
    match text.char_indices().nth(MAX_BODY_CHARS) {
        Some((end, _)) => format!("{}\n[truncated]", &text[..end]),
        None => text,
    }
}

async fn fetch(peer: &Peer, server: &str, prompt: &str, arguments: Option<serde_json::Map<String, serde_json::Value>>) -> Result<String, String> {
    let mut params = GetPromptRequestParams::new(prompt);
    if let Some(args) = arguments.filter(|a| !a.is_empty() && a.len() <= MAX_ARGUMENTS) {
        params.arguments = Some(args);
    }
    let result = tokio::time::timeout(DEADLINE, peer.get_prompt(params))
        .await
        .map_err(|_| format!("MCP server '{server}' did not answer in {}s", DEADLINE.as_secs()))?
        .map_err(|e| format!("MCP server '{server}' refused the skill: {e}"))?;
    Ok(clip(flatten(&result.messages)))
}

/// Pede o prompt ao servidor. `arguments` são só strings (contrato do MCP para prompts).
pub async fn load(id: &str, arguments: Option<serde_json::Map<String, serde_json::Value>>) -> Result<String, String> {
    let (server, prompt) = parse_id(id).ok_or_else(|| format!("unknown skill '{id}'"))?;
    let peer = crate::modules::mcp::live_peers()
        .into_iter()
        .find(|(name, _)| name == server)
        .map(|(_, peer)| peer)
        .ok_or_else(|| format!("MCP server '{server}' is not connected"))?;
    fetch(&peer, server, prompt, arguments).await
}

#[cfg(test)]
#[path = "mcp_source_tests.rs"]
mod fake_server_tests;

#[cfg(test)]
mod tests {
    use super::*;
    use rmcp::model::Role;

    #[test]
    fn id_round_trips_and_only_the_first_slash_splits() {
        assert_eq!(parse_id(&skill_id("docs", "review/pr")), Some(("docs", "review/pr")));
        for bad in ["alpha", "mcp:", "mcp:docs", "mcp:/x", "mcp:docs/"] {
            assert_eq!(parse_id(bad), None, "{bad}");
        }
    }

    #[test]
    fn flatten_labels_roles_and_marks_non_text() {
        let messages = vec![
            PromptMessage::new_text(Role::User, "review this"),
            PromptMessage::new(Role::Assistant, ContentBlock::image("AAAA", "image/png")),
        ];
        let text = flatten(&messages);
        assert!(text.contains("review this"));
        assert!(text.contains("[non-text content omitted]"));
    }

    #[test]
    fn clip_truncates_on_a_char_boundary() {
        let long = "é".repeat(MAX_BODY_CHARS + 5);
        let clipped = clip(long);
        assert!(clipped.ends_with("[truncated]"));
        assert!(clip("short".into()) == "short");
    }

    #[tokio::test]
    async fn load_of_a_disconnected_server_is_a_named_error() {
        let error = load("mcp:ghost/anything", None).await.unwrap_err();
        assert!(error.contains("not connected"), "{error}");
    }
}
