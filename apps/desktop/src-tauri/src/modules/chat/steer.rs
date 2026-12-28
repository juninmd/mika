//! `mika:chat-steer`: a message the user sent while she is still working on the previous one goes to the
//! turn that is running in that window (`brain::turn::interjection`). The answer comes only when she read
//! it (`taken: true`) or when the turn ended without reading it (`false`), and then the window sends it as
//! a turn of its own.

use std::collections::HashMap;
use std::sync::{Arc, Mutex, MutexGuard, OnceLock};

use serde_json::{json, Value};
use tauri::AppHandle;

use crate::modules::agent_plugins::{self, Submission};
use crate::modules::brain::{crisis, turn::interjection::Interjections};
use crate::protocol::InvokeContext;
use crate::shell_actions::is_owner_surface;

pub(super) const CHANNEL: &str = "mika:chat-steer";
const MAX_CHARS: usize = 20_000;

type Listening = Mutex<HashMap<String, Vec<Arc<Interjections>>>>;

fn listening() -> MutexGuard<'static, HashMap<String, Vec<Arc<Interjections>>>> {
    static LISTENING: OnceLock<Listening> = OnceLock::new();
    LISTENING.get_or_init(Mutex::default).lock().unwrap_or_else(|e| e.into_inner())
}

/// One turn that can be spoken to. It stops listening when dropped, also if the turn panics.
pub(crate) struct Ear {
    window: String,
    pub(crate) heard: Arc<Interjections>,
}

impl Ear {
    pub(crate) fn open(window: &str) -> Self {
        let heard = Arc::new(Interjections::default());
        listening().entry(window.to_string()).or_default().push(Arc::clone(&heard));
        Self { window: window.to_string(), heard }
    }
}

impl Drop for Ear {
    fn drop(&mut self) {
        let mut windows = listening();
        if let Some(turns) = windows.get_mut(&self.window) {
            turns.retain(|turn| !Arc::ptr_eq(turn, &self.heard));
            if turns.is_empty() {
                windows.remove(&self.window);
            }
        }
        self.heard.close();
    }
}

fn newest(window: &str) -> Option<Arc<Interjections>> {
    listening().get(window)?.last().cloned()
}

/// She is waiting for an answer in this window: what is said now is that answer, not an interruption.
pub(crate) fn has_open_question(window: &str) -> bool {
    newest(window).is_some_and(|turn| turn.has_open_question())
}

fn parse(payload: &Value) -> Result<String, String> {
    let message = payload["message"].as_str().unwrap_or_default().trim();
    match message.chars().count() {
        0 => Err(format!("{CHANNEL}: empty message")),
        length if length > MAX_CHARS => Err(format!("{CHANNEL}: message too long")),
        _ => Ok(message.to_string()),
    }
}

pub(super) async fn handle(app: &AppHandle, ctx: &InvokeContext, payload: Value) -> Result<Value, String> {
    if !is_owner_surface(ctx.window_type) {
        return Err(format!("{CHANNEL} refused for {:?}", ctx.window_type));
    }
    let message = parse(&payload)?;
    let Some(turn) = newest(&ctx.window_label) else { return Ok(json!({ "taken": false })) };
    // Refused by a plugin: the turn of its own that follows is refused too, and says why.
    let Submission::Proceed(contexts) = agent_plugins::submit(&message).await else { return Ok(json!({ "taken": false })) };
    let locale = crate::config::locale::app_locale(crate::state::config_store(app)?.as_ref());
    let in_crisis = crisis::detect(&message);
    let mut notes = if contexts.is_empty() { String::new() } else { format!("\n{}", agent_plugins::context_notice(&contexts)) };
    if in_crisis {
        notes.push_str(&crisis::system_note(&locale));
    }
    let mut response = json!({ "taken": turn.say(message, notes).await });
    if in_crisis && response["taken"] == true {
        response["crisisRegion"] = json!(crisis::region(&locale));
    }
    Ok(response)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn a_message_reaches_the_turn_of_its_own_window_and_no_other() {
        let ear = Ear::open("steer-main-test");
        assert!(newest("steer-other-test").is_none());
        let said = tokio::spawn({
            let turn = newest("steer-main-test").unwrap();
            async move { turn.say("no Chrome".into(), String::new()).await }
        });
        tokio::task::yield_now().await;
        drop(ear);
        assert!(!said.await.unwrap(), "the turn ended without reading it");
        assert!(newest("steer-main-test").is_none(), "a finished turn does not listen");
    }

    #[test]
    fn an_open_question_is_seen_from_its_window_until_the_turn_ends() {
        let ear = Ear::open("steer-question-test");
        assert!(!has_open_question("steer-question-test"));
        let _answer = ear.heard.ask(vec![]).unwrap();
        assert!(has_open_question("steer-question-test"));
        drop(ear);
        assert!(!has_open_question("steer-question-test"));
    }

    #[test]
    fn only_a_message_with_words_of_a_sane_size_gets_through() {
        assert_eq!(parse(&json!({ "message": " oi " })).unwrap(), "oi");
        for payload in [json!({}), json!({ "message": "  " }), json!({ "message": 3 }), json!({ "message": "x".repeat(MAX_CHARS + 1) })] {
            assert!(parse(&payload).is_err());
        }
    }
}
