//! Nome da conversa dado pelo agente. Alguns, como o OpenCode, só o contam no `session/list`, nunca
//! por `session_info_update`; sem perguntar, uma conversa aberta com "continue" ficava com esse nome.

use std::time::Duration;

use serde_json::{json, Value};

use super::client::AcpClient;
use super::metadata::AcpSessionMetadata;

/// O agente costuma escolher o nome logo no início, em paralelo com a resposta.
const NAMED_AFTER: Duration = Duration::from_secs(8);
const LIST_TIMEOUT: Duration = Duration::from_secs(5);

/// Enquanto não escolhe um nome, o agente mostra a hora de abertura ("New session - 2026-12-26T…").
fn is_placeholder(title: &str) -> bool {
    title.split_whitespace().any(|word| chrono::DateTime::parse_from_rfc3339(word).is_ok())
}

fn title_in(listed: &Value, acp_session_id: &str) -> Option<String> {
    let sessions = listed["sessions"].as_array()?;
    let title = sessions.iter().find(|item| item["sessionId"] == acp_session_id)?["title"].as_str()?.trim();
    (!title.is_empty() && !is_placeholder(title)).then(|| title.to_string())
}

/// O nome novo como `session/update`, no formato de quem avisa por conta própria.
pub(super) async fn announced_title(client: &AcpClient, meta: &AcpSessionMetadata) -> Option<Value> {
    if meta.renamed || !meta.capabilities["sessionCapabilities"]["list"].is_object() {
        return None;
    }
    let listed = client.request("session/list", json!({ "cwd": meta.cwd }), LIST_TIMEOUT).await.ok()?;
    let title = title_in(&listed, &meta.acp_session_id).filter(|title| Some(title) != meta.title.as_ref())?;
    Some(json!({
        "sessionId": meta.acp_session_id,
        "update": { "sessionUpdate": "session_info_update", "title": title },
    }))
}

/// Um pedido longo não espera terminar para ganhar nome. Nunca retorna: corre ao lado do pedido.
pub(super) async fn name_while_running(client: &AcpClient, meta: &AcpSessionMetadata, on_update: &(dyn Fn(&Value) + Send + Sync)) {
    tokio::time::sleep(NAMED_AFTER).await;
    if let Some(update) = announced_title(client, meta).await {
        on_update(&update);
    }
    std::future::pending().await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_name_the_agent_chose_for_this_conversation_counts() {
        let listed = json!({ "sessions": [
            { "sessionId": "a", "title": "Corrigir o frete" },
            { "sessionId": "b", "title": "New session - 2026-12-26T00:30:10.231Z" },
            { "sessionId": "c", "title": null },
        ]});
        assert_eq!(title_in(&listed, "a").as_deref(), Some("Corrigir o frete"));
        for id in ["b", "c", "outra"] {
            assert_eq!(title_in(&listed, id), None, "{id}");
        }
    }
}
