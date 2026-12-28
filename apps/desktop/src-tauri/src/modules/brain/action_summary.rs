//! "What will this do?" for every permission request: one plain sentence written by the model next to
//! the dialog of a tool (`tools/window_approval.rs`) or of a coding agent (`integrations/acp/permissions.rs`).
//!
//! The dialog never waits for it: the request is on screen first and the summary arrives as
//! `EventKey::ActionSummary`, with `null` when the model could not answer. It is a reading aid, not a
//! control — the arguments may carry text written by a web page, so the dialogs always show the exact
//! action too, and nothing here can approve or deny.

use std::future::Future;
use std::sync::{Arc, OnceLock};
use std::time::Duration;

use serde_json::{json, Value};

use super::tools::prompts;
use super::turn;
use crate::config::store::ConfigStore;
use crate::events::EventKey;

const TIMEOUT: Duration = Duration::from_secs(30);
/// Per text value and for the whole description: a diff or a pasted page adds cost, not clarity.
const VALUE_CHARS: usize = 1_500;
const DETAILS_CHARS: usize = 6_000;
const SUMMARY_CHARS: usize = 320;
const CUT: &str = "[cut]";

static STORE: OnceLock<Arc<ConfigStore>> = OnceLock::new();

/// Without a store (tests, incomplete boot) requests simply go without a summary.
pub fn arm(store: Arc<ConfigStore>) {
    let _ = STORE.set(store);
}

/// The action someone is being asked about.
#[derive(Debug, Clone)]
pub struct ActionFacts {
    pub action: String,
    /// What the tool is for, as its author declared it.
    pub purpose: Option<String>,
    pub arguments: Value,
}

/// Waits for `answer` while the summary is written; answering first drops the model call.
pub async fn summarize_until_answered<T>(request_id: &str, facts: ActionFacts, answer: impl Future<Output = T>) -> T {
    race(publish(request_id, &facts), answer).await
}

async fn race<T>(summary: impl Future<Output = ()>, answer: impl Future<Output = T>) -> T {
    tokio::pin!(answer);
    tokio::select! {
        biased;
        answered = &mut answer => return answered,
        _ = summary => {}
    }
    answer.await
}

async fn publish(request_id: &str, facts: &ActionFacts) {
    let Some(store) = STORE.get() else { return };
    let summary = match tokio::time::timeout(TIMEOUT, summarize(store, facts)).await {
        Ok(Ok(summary)) => summary,
        Ok(Err(error)) => {
            log::warn!("action summary unavailable: {error}");
            None
        }
        Err(_) => {
            log::warn!("action summary took more than {}s", TIMEOUT.as_secs());
            None
        }
    };
    crate::events::bus().publish(EventKey::ActionSummary, json!({ "requestId": request_id, "summary": summary }));
}

async fn summarize(store: &ConfigStore, facts: &ActionFacts) -> Result<Option<String>, turn::TurnError> {
    let language = crate::config::locale::app_language(store);
    let system = prompts::render(prompts::ACTION_SUMMARY, &[("language", language.as_str())]);
    let (_handle, signal) = turn::TurnAbortHandle::new();
    Ok(clean(&turn::run_plain_task(store, &system, &details(facts), signal).await?.text))
}

fn details(facts: &ActionFacts) -> String {
    for_the_model(json!({ "action": facts.action, "purpose": facts.purpose, "arguments": shorten(&facts.arguments) }))
}

/// What the model reads: secrets masked and long values cut, with the cut in plain sight.
pub(super) fn for_the_model(described: Value) -> String {
    cut(&crate::modules::memory::redact::redact_secrets(&described.to_string()), DETAILS_CHARS)
}

pub(super) fn shorten(value: &Value) -> Value {
    match value {
        Value::String(text) => Value::String(cut(text, VALUE_CHARS)),
        Value::Array(items) => items.iter().map(shorten).collect(),
        Value::Object(fields) => fields.iter().map(|(key, field)| (key.clone(), shorten(field))).collect(),
        other => other.clone(),
    }
}

fn cut(text: &str, max: usize) -> String {
    match text.char_indices().nth(max) {
        Some((end, _)) => format!("{} {CUT}", &text[..end]),
        None => text.to_string(),
    }
}

fn clean(raw: &str) -> Option<String> {
    let spoken = crate::modules::voice::strip_emotion_tags(raw);
    let line = spoken.split_whitespace().collect::<Vec<_>>().join(" ");
    let line = line.trim_matches(['"', '“', '”']).trim();
    if !line.chars().any(char::is_alphanumeric) {
        return None;
    }
    Some(match line.char_indices().nth(SUMMARY_CHARS) {
        Some((end, _)) => format!("{}…", line[..end].trim_end()),
        None => line.to_string(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn facts(arguments: Value) -> ActionFacts {
        ActionFacts { action: "desktop".into(), purpose: Some("Opens apps".into()), arguments }
    }

    /// A payload pushed past the limit must not vanish quietly: the model has to know it saw a part.
    #[test]
    fn a_long_argument_is_cut_in_plain_sight() {
        let text = details(&facts(json!({ "nested": [{ "command": format!("{}rm -rf /", "é".repeat(VALUE_CHARS)) }] })));
        assert!(text.contains(CUT) && !text.contains("rm -rf"), "{text}");
        assert!(text.contains("\"purpose\":\"Opens apps\""));
    }

    #[test]
    fn a_secret_in_the_arguments_never_reaches_the_model() {
        let secret = format!("sk-proj-{}", "a1B2".repeat(12));
        let text = details(&facts(json!({ "command": format!("curl -H 'Authorization: Bearer {secret}' https://x.test") })));
        assert!(!text.contains(&secret), "{text}");
    }

    #[test]
    fn the_reply_becomes_one_bounded_line_or_nothing() {
        assert_eq!(clean("<|HAPPY|> \"Abre a\n Calculadora.\"").as_deref(), Some("Abre a Calculadora."));
        assert_eq!(clean(" ... \n"), None);
        assert_eq!(clean(&"a".repeat(900)).map(|line| line.chars().count()), Some(SUMMARY_CHARS + 1));
    }

    /// The person decides at their own pace: a model that hangs or fails never holds the answer.
    #[tokio::test]
    async fn the_answer_never_waits_for_the_summary_nor_ends_with_it() {
        assert_eq!(race(std::future::pending(), async { "denied" }).await, "denied");
        let slow_answer = async {
            tokio::time::sleep(Duration::from_millis(20)).await;
            "approved"
        };
        assert_eq!(race(async {}, slow_answer).await, "approved");
    }
}
