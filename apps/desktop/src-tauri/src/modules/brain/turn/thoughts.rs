//! What Mika thought before each chat reply, for the Memory screen. The turn loop used to drop it on
//! the floor: provider reasoning was an ignored stream item, the inner monologue lived only inside the
//! prompt and `narration_filter` deleted the reasoning a model leaks into the text.
//!
//! In RAM only, never on disk: it shares the conversation's lifetime ([`clear`] runs with the chat
//! history) and nothing is kept while memory recording is off (passenger mode).
//!
//! Only a chat turn opens a [`capture`]; subagents and background work run the same loop without one.

use std::collections::VecDeque;
use std::future::Future;
use std::sync::{LazyLock, Mutex};

use regex::Regex;
use serde::Serialize;

/// Turns kept, newest first when read.
const KEEP: usize = 20;
/// A reasoning model can write tens of thousands of characters per turn.
const MAX_CHARS: usize = 12_000;
/// Emotion tags anywhere, and the `[thinking]` label a model puts at the start of a leaked paragraph.
static STAGE_MARKS: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?mi)<\|[^|>\n]*\|>[ \t]*(?:\[thinking\][ \t]*)?|^\[thinking\][ \t]*").expect("valid regex"));

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Thought {
    pub at: u64,
    pub user_content: String,
    pub text: String,
}

static LOG: Mutex<VecDeque<Thought>> = Mutex::new(VecDeque::new());

tokio::task_local! {
    static TURN: Mutex<Vec<String>>;
}

fn lock<T>(mutex: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|e| e.into_inner())
}

/// Runs a chat turn and keeps whatever [`note`] heard, however the turn ended.
pub(super) async fn capture<T>(user_content: &str, turn: impl Future<Output = T>) -> T {
    TURN.scope(Mutex::default(), async {
        let output = turn.await;
        let parts = TURN.with(|parts| std::mem::take(&mut *lock(parts)));
        if !parts.is_empty() && crate::modules::memory::recording_allowed_cached() {
            push(&mut lock(&LOG), Thought { at: super::llm_gate::now_ms(), user_content: user_content.to_string(), text: truncate(&parts.join("\n\n")) });
        }
        output
    })
    .await
}

/// One piece of reasoning from the running turn; ignored outside a [`capture`].
pub(super) fn note(raw: &str) {
    let text = clean(raw);
    if !text.is_empty() {
        let _ = TURN.try_with(|parts| lock(parts).push(text));
    }
}

pub(crate) fn recent() -> Vec<Thought> {
    lock(&LOG).iter().rev().cloned().collect()
}

pub(crate) fn clear() {
    lock(&LOG).clear();
}

fn push(log: &mut VecDeque<Thought>, thought: Thought) {
    if log.len() == KEEP {
        log.pop_front();
    }
    log.push_back(thought);
}

/// Not `voice::strip_emotion_tags`: that one is for speech and flattens lists, brackets and line breaks.
fn clean(raw: &str) -> String {
    STAGE_MARKS.replace_all(raw.trim(), "").trim().to_string()
}

fn truncate(text: &str) -> String {
    match text.char_indices().nth(MAX_CHARS) {
        Some((end, _)) => format!("{}…", &text[..end]),
        None => text.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn thought(n: usize) -> Thought {
        Thought { at: n as u64, user_content: String::new(), text: n.to_string() }
    }

    #[test]
    fn a_long_conversation_keeps_only_the_latest_turns() {
        let mut log = VecDeque::new();
        (0..KEEP + 3).for_each(|n| push(&mut log, thought(n)));
        assert_eq!((log.len(), log.front().unwrap().at, log.back().unwrap().at), (KEEP, 3, KEEP as u64 + 2));
    }

    #[test]
    fn a_huge_reasoning_is_cut_on_a_character_boundary() {
        let cut = truncate(&"ã".repeat(MAX_CHARS + 5));
        assert_eq!(cut.chars().count(), MAX_CHARS + 1);
        assert!(cut.ends_with('…'));
    }

    #[test]
    fn stage_marks_are_not_part_of_the_thought() {
        assert_eq!(clean("<|THINKING|> [THINKING] O usuário quer ajuda."), "O usuário quer ajuda.");
        assert_eq!(clean("<|SMUG|> [thinking] Um.\n\n<|SMUG|> [thinking] Dois."), "Um.\n\nDois.");
        assert_eq!(clean("1. Ver [a hora]\n2. Falar *isso*\n   - e isso"), "1. Ver [a hora]\n2. Falar *isso*\n   - e isso");
        assert_eq!(clean("é só [thinking] no meio"), "é só [thinking] no meio");
        assert_eq!(clean("<|SMUG|> "), "");
    }
}
