//! Reads old conversations word for word, by date or by what was said (the `past_chats` tool). The long-term
//! memory keeps facts and summaries, with no way to ask it for "yesterday" or for the exact words.

use std::path::Path;

use rusqlite::params;

use super::chat_db::ChatDb;
use super::turn_tools::UNANSWERED_ROLE;
use crate::modules::memory::episodic::{normalize_memory_text, says_term};

const ONLY_WHAT_WAS_SAID: &str = "SELECT session_id, role, content, created_at FROM messages
    WHERE role IN ('user', 'assistant', ?1) AND created_at >= ?2 AND created_at < ?3 ORDER BY created_at DESC, seq DESC";

/// What the user said and the answer. Either can be missing: she also speaks first, and a turn can fail.
#[derive(Debug, Default, PartialEq)]
pub(crate) struct Exchange {
    pub at_ms: i64,
    pub user: Option<String>,
    pub mika: Option<String>,
}

pub(crate) struct Search<'a> {
    /// Already normalized; none of them means everything said in the period.
    pub terms: &'a [String],
    pub since_ms: i64,
    pub until_ms: i64,
    pub limit: usize,
}

/// Oldest first.
#[derive(Debug, Default)]
pub(crate) struct Found {
    pub exchanges: Vec<Exchange>,
    /// There are older ones that match as well.
    pub more: bool,
}

pub(crate) fn search(db_path: &Path, search: &Search) -> Result<Found, String> {
    find(&ChatDb::open(db_path)?, search)
}

/// The day the history starts: "nothing there" and "erased by then" are different answers.
pub(crate) fn first_message_ms(db_path: &Path) -> Result<Option<i64>, String> {
    let db = ChatDb::open(db_path)?;
    let conn = db.lock()?;
    conn.query_row("SELECT MIN(created_at) FROM messages", [], |row| row.get(0)).map_err(|e| format!("past_chats: {e}"))
}

/// One row at a time, newest first, holding only the exchanges that go in the answer.
fn find(db: &ChatDb, search: &Search) -> Result<Found, String> {
    let conn = db.lock()?;
    let mut statement = conn.prepare(ONLY_WHAT_WAS_SAID).map_err(|e| format!("past_chats: {e}"))?;
    let mut rows = statement.query(params![UNANSWERED_ROLE, search.since_ms, search.until_ms]).map_err(|e| format!("past_chats: {e}"))?;
    let mut best = Best::new(search);
    let mut open: Option<(String, Exchange)> = None;
    while let Some(row) = rows.next().map_err(|e| format!("past_chats: {e}"))? {
        let read = || -> rusqlite::Result<(String, String, String, i64)> { Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)) };
        let (session, role, content, at_ms) = read().map_err(|e| format!("past_chats: {e}"))?;
        // One answer can be to several messages: what was said while she worked joins the turn.
        if let Some((_, answered)) = open.as_mut().filter(|(of, one)| role == "user" && *of == session && one.mika.is_some()) {
            answered.asked_before(content, at_ms);
            continue;
        }
        let exchange = if role == "assistant" { Exchange { at_ms, user: None, mika: Some(content) } } else { Exchange { at_ms, user: Some(content), mika: None } };
        if let Some((_, whole)) = open.replace((session, exchange)) {
            best.add(whole);
        }
        if best.is_full() {
            return Ok(best.into_found());
        }
    }
    if let Some((_, whole)) = open {
        best.add(whole);
    }
    Ok(best.into_found())
}

impl Exchange {
    fn asked_before(&mut self, content: String, at_ms: i64) {
        self.at_ms = at_ms;
        self.user = Some(self.user.take().map_or(content.clone(), |later| format!("{content}\n{later}")));
    }
}

/// The exchanges with the most of the words asked for: people rarely remember them all right.
struct Best<'a> {
    search: &'a Search<'a>,
    words: usize,
    exchanges: Vec<Exchange>,
    more: bool,
}

impl<'a> Best<'a> {
    fn new(search: &'a Search<'a>) -> Self {
        Self { search, words: search.terms.len().min(1), exchanges: Vec::new(), more: false }
    }

    fn add(&mut self, exchange: Exchange) {
        let words = self.words_in(&exchange);
        if words < self.words {
            return;
        }
        if words > self.words {
            self.words = words;
            self.exchanges.clear();
            self.more = false;
        }
        if self.exchanges.len() < self.search.limit {
            self.exchanges.push(exchange);
        } else {
            self.more = true;
        }
    }

    fn words_in(&self, exchange: &Exchange) -> usize {
        if self.search.terms.is_empty() {
            return 0;
        }
        let said = normalize_memory_text(&[&exchange.user, &exchange.mika].into_iter().flatten().cloned().collect::<Vec<_>>().join(" "));
        self.search.terms.iter().filter(|term| says_term(&said, term)).count()
    }

    fn is_full(&self) -> bool {
        self.more && self.words == self.search.terms.len()
    }

    fn into_found(mut self) -> Found {
        self.exchanges.reverse();
        Found { exchanges: self.exchanges, more: self.more }
    }
}

#[cfg(test)]
pub(crate) fn write_for_test(db_path: &Path, messages: &[(&str, &str, i64)]) {
    let db = ChatDb::open(db_path).unwrap();
    for (seq, (role, content, at_ms)) in messages.iter().enumerate() {
        let message = super::history::ChatMessage { id: seq.to_string(), role: role.to_string(), content: content.to_string(), timestamp_ms: *at_ms as u64, attachment_previews: Vec::new() };
        db.append("s1", seq as i64, &message).unwrap();
    }
}

#[cfg(test)]
#[path = "past_chats_tests.rs"]
mod tests;
