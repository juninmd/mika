//! Tool `past_chats`: "what did we talk about yesterday?", "what was that film I told you about?". The dates
//! are the user's own days, and the answer is what was said, not what was remembered of it.

use std::path::PathBuf;
use std::sync::Arc;

use async_trait::async_trait;
use jiff::civil::{Date, DateTime};
use jiff::tz::TimeZone;
use jiff::{Timestamp, ToSpan};
use serde_json::{json, Value};

use super::web::clamped;
use crate::config::store::ConfigStore;
use crate::modules::brain::persona::user_clock::resolve_zone;
use crate::modules::chat::past_chats::{first_message_ms, search, Exchange, Search};
use crate::modules::memory::episodic::{normalize_memory_text, says_term, tokenize_query};
use crate::modules::memory::redact::redact_for_storage;
use crate::modules::tools::ToolHandler;
use crate::modules::voice::strip_emotion_tags;

pub(super) const DESCRIPTION: &str = "Past conversations with the user, word for word. Call it when they ask what you two talked about on some day, or about something they or you said before that is not in this conversation. `query`: one to three words that were likely said; leave it out to see everything from a period. `since` and `until`: days, both included (yesterday is the same day in both). Tell it in your own words.";

const LOCAL_TIME: &str = "%Y-%m-%d %H:%M:%S";
/// Says which moment it is even in the hour that happens twice, and between two messages of the same second.
const EXACT_TIME: &str = "%Y-%m-%dT%H:%M:%S%.3f%:z";
const MAX_LIMIT: i64 = 50;

/// Looking for a word needs the sentence around it; looking at a day needs the whole day.
fn sizes(by_word: bool) -> (i64, usize) {
    if by_word { (8, 500) } else { (30, 160) }
}

pub(super) struct PastChatsHandler {
    store: Arc<ConfigStore>,
    chat_db_path: Option<PathBuf>,
}

impl PastChatsHandler {
    pub(super) fn new(store: Arc<ConfigStore>, chat_db_path: Option<PathBuf>) -> Self {
        Self { store, chat_db_path }
    }
}

#[async_trait]
impl ToolHandler for PastChatsHandler {
    async fn call(&self, args: Value) -> Result<Value, String> {
        let Some(path) = self.chat_db_path.clone() else {
            return Ok(fail("the conversation history is unavailable", "unavailable"));
        };
        let zone = resolve_zone(self.store.get("user.timezone").as_ref().and_then(Value::as_str).unwrap_or_default());
        tauri::async_runtime::spawn_blocking(move || run(&path, &args, &zone)).await.map_err(|e| format!("past_chats: {e}"))
    }
}

fn fail(message: &str, code: &str) -> Value {
    json!({ "success": false, "error": message, "errorCode": code })
}

fn run(path: &std::path::Path, args: &Value, zone: &TimeZone) -> Value {
    let (since_ms, until_ms) = match period(args, zone) {
        Ok(period) => period,
        Err(message) => return fail(&message, "invalid_args"),
    };
    let query = args["query"].as_str().unwrap_or_default().trim();
    let terms = if query.is_empty() { Vec::new() } else { tokenize_query(query) };
    let (limit, chars) = sizes(!terms.is_empty());
    let asked = Search { terms: &terms, since_ms, until_ms, limit: clamped(args, "limit", 1, MAX_LIMIT, limit) };
    let found = match search(path, &asked) {
        Ok(found) => found,
        Err(error) => return fail(&error, "internal"),
    };
    let Some(oldest) = found.exchanges.first() else {
        return json!({ "success": true, "data": { "conversations": [], "note": nothing_found(first_message_ms(path).ok().flatten(), zone) } });
    };
    let mut data = json!({ "conversations": found.exchanges.iter().map(|one| shown(one, &terms, chars, zone)).collect::<Vec<_>>() });
    if found.more {
        data["note"] = format!("There is more before these: call again with until \"{}\".", written(oldest.at_ms, zone, EXACT_TIME)).into();
    }
    json!({ "success": true, "data": data })
}

fn nothing_found(first_ms: Option<i64>, zone: &TimeZone) -> String {
    match first_ms {
        Some(first) => format!("Nothing found. The history kept starts at {}: say so, do not make it up. Try one other word before giving up.", local(first, zone)),
        None => "No conversation is kept yet: say so, do not make it up.".into(),
    }
}

fn shown(exchange: &Exchange, terms: &[String], chars: usize, zone: &TimeZone) -> Value {
    let text = |said: &Option<String>| said.as_deref().map(|text| excerpt(&redact_for_storage(&strip_emotion_tags(text)), terms, chars));
    let mut shown = json!({ "when": local(exchange.at_ms, zone) });
    for (who, said) in [("user", text(&exchange.user)), ("you", text(&exchange.mika))] {
        if let Some(said) = said {
            shown[who] = said.into();
        }
    }
    shown
}

/// A long message is cut around the word asked for, not at its start.
fn excerpt(text: &str, terms: &[String], chars: usize) -> String {
    let letters: Vec<char> = text.trim().chars().collect();
    if letters.len() <= chars {
        return letters.into_iter().collect();
    }
    let starts_a_word = |at: &usize| *at == 0 || letters[at - 1].is_whitespace();
    let is_asked_for = |at: &usize| {
        let word: String = letters[*at..].iter().take_while(|letter| !letter.is_whitespace()).collect();
        let word = normalize_memory_text(&word);
        terms.iter().any(|term| says_term(&word, term))
    };
    let at = (0..letters.len()).filter(starts_a_word).find(is_asked_for).unwrap_or(0);
    let start = at.saturating_sub(chars / 3).min(letters.len() - chars);
    let kept: String = letters[start..start + chars].iter().collect();
    let (before, after) = (if start > 0 { "…" } else { "" }, if start + chars < letters.len() { "…" } else { "" });
    format!("{before}{}{after}", kept.trim())
}

fn local(at_ms: i64, zone: &TimeZone) -> String {
    written(at_ms, zone, LOCAL_TIME)
}

fn written(at_ms: i64, zone: &TimeZone, format: &str) -> String {
    Timestamp::from_millisecond(at_ms).map(|at| at.to_zoned_datetime(zone.clone()).strftime(format).to_string()).unwrap_or_default()
}

/// From the first moment of `since` to the last of `until`; with an hour, `until` ends right there.
fn period(args: &Value, zone: &TimeZone) -> Result<(i64, i64), String> {
    let since = moment(args, "since", zone, |day| Ok(day.at(0, 0, 0, 0)))?.unwrap_or(0);
    let until = moment(args, "until", zone, |day| day.checked_add(1.day()).map(|next| next.at(0, 0, 0, 0)))?.unwrap_or(i64::MAX);
    if since >= until {
        return Err("`since` has to come before `until`".into());
    }
    Ok((since, until))
}

fn moment(args: &Value, field: &str, zone: &TimeZone, whole_day: impl Fn(Date) -> Result<DateTime, jiff::Error>) -> Result<Option<i64>, String> {
    let Some(text) = args[field].as_str().map(str::trim).filter(|text| !text.is_empty()) else { return Ok(None) };
    if let Ok(exact) = text.parse::<Timestamp>() {
        return Ok(Some(exact.as_millisecond()));
    }
    let is_a_day = text.len() == "2026-12-28".len();
    let at = if is_a_day { text.parse::<Date>().and_then(whole_day) } else { text.parse::<DateTime>() };
    let today = local(Timestamp::now().as_millisecond(), zone);
    at.and_then(|at| zone.to_timestamp(at)).map(|at| Some(at.as_millisecond())).map_err(|_| format!("`{field}` has to be a day like 2026-12-28; now it is {today}"))
}

pub(super) fn schema() -> Value {
    json!({
        "type": "object",
        "properties": {
            "query": { "type": "string" },
            "since": { "type": "string", "description": "YYYY-MM-DD" },
            "until": { "type": "string", "description": "YYYY-MM-DD" },
            "limit": { "type": "number", "minimum": 1, "maximum": MAX_LIMIT },
        },
    })
}

#[cfg(test)]
#[path = "past_chats_tests.rs"]
mod tests;
