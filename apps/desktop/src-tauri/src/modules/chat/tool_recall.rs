//! What the tools of the last replies returned, so "abre o segundo" works right after a search. The
//! history gives the model only what was SAID; the results used to vanish with the turn.
//!
//! In RAM only: `turn_tools` keeps a one-line summary on disk, and a whole page or screen text is more
//! than the history should store. It dies with the conversation ([`super::history_store`] clears it).
//!
//! The text goes in the volatile half of the prompt (`brain::turn::recall`), not in the history: the
//! cached prefix, the message count and the rolling summary stay as they were.

use std::collections::VecDeque;
use std::sync::Mutex;

use serde_json::Value;

use crate::modules::brain::turn::{TurnEvent, CATALOG_TOOL};
use crate::modules::browser::{has_untrusted_label, label_untrusted_content};
use crate::modules::memory::redact::redact_secrets;
use crate::modules::system::log_redact::redact;
use crate::modules::tools::long_text;

/// Replies remembered, with or without tools: past that, what she said about the result is enough.
const TURNS: usize = 3;
const RESULT_CHARS: usize = 1_250;
/// What Mika knows about the user: read again when needed, so a fact deleted now is not in the next prompt.
const MEMORY_TOOLS: [&str; 4] = ["memory_console", "past_chats", "user_profile", "person_catalog"];
/// They return text from outside without the label: a subagent's report on a page, names seen in a window.
const UNLABELLED_FROM_OUTSIDE: [&str; 2] = ["delegate", "computer"];
/// All results together, about 1,000 tokens.
const TOTAL_CHARS: usize = 4_000;

#[derive(Clone, Debug)]
pub(super) struct Entry {
    line: String,
    from_outside: bool,
}

impl Entry {
    #[cfg(test)]
    pub(super) fn for_test(line: &str) -> Self {
        Self { line: line.to_string(), from_outside: false }
    }
}

/// Hears the events of one turn.
#[derive(Default)]
pub(super) struct Collector(Mutex<Vec<Entry>>);

impl Collector {
    pub(super) fn observe(&self, event: &TurnEvent) {
        let TurnEvent::ToolCallFinished { name, action, ok, result, .. } = event else { return };
        if name == CATALOG_TOOL || MEMORY_TOOLS.contains(&name.as_str()) {
            return;
        }
        let Ok(mut entries) = self.0.lock() else { return };
        entries.push(entry(name, action.as_deref(), *ok, result));
    }

    pub(super) fn into_entries(self) -> Vec<Entry> {
        self.0.into_inner().unwrap_or_default()
    }
}

fn entry(name: &str, action: Option<&str>, ok: bool, result: &Value) -> Entry {
    let text = without_secrets(result).to_string();
    let call = [Some(name), action].into_iter().flatten().collect::<Vec<_>>().join(" ");
    let outcome = if ok { "" } else { " (failed)" };
    // Outside the clipped text, and from its start: the pointer in the result begins after what is clipped here.
    let more = long_text::again(result).map(|again| format!(" (cut here; the whole text: {again})")).unwrap_or_default();
    Entry { from_outside: UNLABELLED_FROM_OUTSIDE.contains(&name) || has_untrusted_label(&text), line: format!("- {call}{outcome}{more}: {}", clip(&text)) }
}

/// Field by field: in JSON text the name and the value are apart, and the text patterns miss the pair.
fn without_secrets(value: &Value) -> Value {
    match value {
        Value::String(text) => redact_secrets(&redact(text)).into(),
        Value::Array(items) => items.iter().map(without_secrets).collect(),
        Value::Object(fields) => fields.iter().map(|(name, value)| (name.clone(), secret_field(name, value).unwrap_or_else(|| without_secrets(value)))).collect(),
        other => other.clone(),
    }
}

fn secret_field(name: &str, value: &Value) -> Option<Value> {
    let name = name.to_lowercase();
    let secret = ["token", "key", "secret", "password", "auth", "authorization", "senha"].iter().any(|end| name.ends_with(end));
    (secret && value.is_string()).then(|| "[KEY]".into())
}

fn clip(text: &str) -> String {
    match text.char_indices().nth(RESULT_CHARS) {
        Some((cut, _)) => format!("{}… [cut]", &text[..cut]),
        None => text.to_string(),
    }
}

#[derive(Default)]
pub(super) struct ToolRecall(VecDeque<Vec<Entry>>);

impl ToolRecall {
    pub(super) fn push(&mut self, turn: Vec<Entry>) {
        if self.0.len() == TURNS {
            self.0.pop_front();
        }
        self.0.push_back(turn);
    }

    pub(super) fn clear(&mut self) {
        self.0.clear();
    }

    /// The newest results that fit, oldest first. Text from outside is labelled again, which also closes
    /// the lock on consequential actions: by now the ten minutes of the first reading may be over.
    pub(super) fn text(&self) -> Option<String> {
        let mut left = TOTAL_CHARS;
        let mut kept: Vec<&Entry> = Vec::new();
        for entry in self.0.iter().rev().flat_map(|turn| turn.iter().rev()) {
            let size = entry.line.chars().count();
            if size > left {
                break;
            }
            left -= size;
            kept.push(entry);
        }
        kept.reverse();
        let text = kept.iter().map(|entry| entry.line.as_str()).collect::<Vec<_>>().join("\n");
        match kept.iter().any(|entry| entry.from_outside) {
            _ if kept.is_empty() => None,
            true => Some(label_untrusted_content("RESULTADOS_ANTERIORES", &format!("\n{text}"))),
            false => Some(text),
        }
    }
}

#[cfg(test)]
#[path = "tool_recall_tests.rs"]
mod tests;
