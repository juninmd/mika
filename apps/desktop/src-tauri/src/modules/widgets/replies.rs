//! What the owner did on a card. The kind of the card comes from the board, never from the message:
//! a card the model composed cannot pass for a message draft.

use std::sync::atomic::Ordering;

use serde_json::{json, Value};
use tauri::Emitter;

use super::board::Kind;
use super::draft::{self, Channel};
use super::Widgets;
use crate::modules::tools::CARD_MARK;

const REPLY_EVENT: &str = "mika:event:widgets:reply";
const MAX_REPLY_CHARS: usize = 200;
const MAX_CONTEXT_CHARS: usize = 1000;

impl Widgets {
    pub(super) fn on_action(&'static self, action: &Value, filled: Option<Value>) -> Result<(), String> {
        let id = action["surfaceId"].as_str().unwrap_or_default();
        let kind = self.lock().board.kind(id);
        match kind {
            Some(Kind::Draft) if action["name"] == draft::OPEN_EVENT => {
                self.open_draft(id, &action["context"]);
                Ok(())
            }
            Some(Kind::Question) if !self.question_open.swap(false, Ordering::SeqCst) => Ok(()),
            Some(Kind::Widget | Kind::Question) => self.reply(action, &self.translate("widgets.reply")),
            Some(Kind::Own) => self.press(id, action),
            Some(Kind::Connector) => self.send_event(id, action, filled),
            _ => Err(format!("no card takes this action: {id}")),
        }
    }

    fn open_draft(&self, id: &str, context: &Value) {
        let Some(channel) = Channel::parse(id) else { return };
        let field = |key: &str| context[key].as_str().unwrap_or_default();
        let status = match draft::url(channel, field("to"), field("subject"), field("body")) {
            Err(key) => self.translate(key),
            Ok(url) => match self.open_url(&url) {
                Ok(()) => self.translate(&format!("widgets.message.{}.opened", channel.name())),
                Err(error) => error,
            },
        };
        self.change(|state| state.board.set_key(id, "status", json!(status)));
    }

    /// Goes to the main window as something the owner said, so the whole conversation sees it. The
    /// words are the model's (or came from an e-mail it read), hence `CARD_MARK`.
    pub(super) fn reply(&self, action: &Value, template: &str) -> Result<(), String> {
        let text = reply_text(action, template).ok_or("the action has no name")?;
        self.app.emit_to(crate::windows::MAIN, REPLY_EVENT, json!({ "text": text })).map_err(|error| error.to_string())
    }

    /// The message a button with this label sends.
    pub(super) fn click_on(&self, label: &str) -> String {
        reply_text(&json!({ "userMessage": label }), &self.translate("widgets.reply")).unwrap_or_default()
    }

    /// Only after a click of the owner on a card.
    pub(super) fn open_url(&self, url: &str) -> Result<(), String> {
        let parsed = url::Url::parse(url).map_err(|error| error.to_string())?;
        match parsed.scheme() {
            "http" | "https" if parsed.username().is_empty() && parsed.password().is_none() => {
                crate::modules::privacy::assert_network_allowed(&self.store, url, "widgets")?;
            }
            "mailto" | "tel" => {}
            _ => return Err(self.translate("widgets.linkRefused")),
        }
        let opened = crate::modules::features::desktop::open_url(parsed.as_str());
        match opened["error"].as_str() {
            Some(error) => Err(error.to_string()),
            None => Ok(()),
        }
    }
}

fn clip(text: &str, max: usize) -> String {
    text.chars().filter(|c| !c.is_control() || *c == '\n').take(max).collect()
}

/// "▣ [card] Reply to Ana", and what the owner filled in on the next line.
fn reply_text(action: &Value, template: &str) -> Option<String> {
    let label = action["userMessage"].as_str().or(action["name"].as_str()).map(str::trim).filter(|label| !label.is_empty())?;
    let mut text = format!("{CARD_MARK}{}", template.replace("{{action}}", &clip(label, MAX_REPLY_CHARS)));
    if let Some(context) = action["context"].as_object().filter(|context| !context.is_empty()) {
        text.push('\n');
        text.push_str(&clip(&Value::Object(context.clone()).to_string(), MAX_CONTEXT_CHARS));
    }
    Some(text.trim().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_reply_says_what_was_clicked_and_what_was_filled_in() {
        let action = json!({ "name": "choose", "userMessage": "Reply to Ana", "context": { "tone": "formal" } });
        assert_eq!(reply_text(&action, "[card] {{action}}").unwrap(), "▣ [card] Reply to Ana\n{\"tone\":\"formal\"}");
        assert_eq!(reply_text(&json!({ "name": "choose", "context": {} }), "[card] {{action}}").unwrap(), "▣ [card] choose");
        assert_eq!(reply_text(&json!({ "name": " " }), "[card] {{action}}"), None);
    }

    /// A card can carry a whole e-mail in a button; the chat must not.
    #[test]
    fn a_reply_is_short_whatever_the_card_carries() {
        let action = json!({ "name": "x", "userMessage": "a".repeat(5000), "context": { "mail": "b".repeat(5000) } });
        assert!(reply_text(&action, "{{action}}").unwrap().chars().count() <= MAX_REPLY_CHARS + MAX_CONTEXT_CHARS + 1 + CARD_MARK.chars().count());
    }
}
