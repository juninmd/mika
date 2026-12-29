//! What the user says while she is still working: a correction ("no, in Chrome"), one more detail, or the
//! answer to a question she asked. It joins the running turn at the next round of its tool loop, instead of
//! waiting for the wrong thing to be finished.
//!
//! Nothing accepted here is ever lost: [`Interjections::say`] resolves to `false` when the turn ends
//! without reading the message, and the window sends it as a turn of its own.

use std::future::Future;
use std::sync::{Arc, Mutex, MutexGuard};

use serde_json::json;
use tokio::sync::{oneshot, Notify};

use crate::events::{bus, EventKey};
use crate::modules::tools::untrusted_lock;

const NOTICE: &str = "[The user said this while you were working. It is their newest word: it may correct, add to or cancel what they asked. Follow it from here on, and do not repeat what is already done.]";

struct Waiting {
    text: String,
    /// What the app adds for the model: context from plugins, the crisis notice.
    notes: String,
    read: oneshot::Sender<()>,
}

/// What was said to a question, and what the app adds to it for the model.
pub(crate) struct Answer {
    pub(crate) text: String,
    pub(crate) notes: String,
}

struct Question {
    /// What a click on each of its own buttons sends. A click on any other card is not an answer to it.
    clicks: Vec<String>,
    answer: oneshot::Sender<Answer>,
}

impl Question {
    fn is_answered_by(&self, text: &str) -> bool {
        !self.answer.is_closed() && (!untrusted_lock::is_from_card(text) || self.clicks.iter().any(|click| click == text))
    }
}

#[derive(Default)]
struct State {
    closed: bool,
    waiting: Vec<Waiting>,
    question: Option<Question>,
    joined: Vec<String>,
}

/// The messages of one running turn.
#[derive(Default)]
pub(crate) struct Interjections(Mutex<State>, Notify);

tokio::task_local! {
    static TURN: Arc<Interjections>;
    /// The same turn, seen from a tool: it may ask, but a subagent's loop must not read what was said to her.
    static ASKER: Arc<Interjections>;
}

/// Runs a turn that listens while it works.
pub(crate) async fn listening<F: Future>(heard: Arc<Interjections>, turn: F) -> F::Output {
    TURN.scope(heard, turn).await
}

/// For the task a tool runs in.
pub(super) fn carried<F: Future>(work: F) -> impl Future<Output = F::Output> {
    let turn = TURN.try_with(Arc::clone).ok();
    async move {
        match turn {
            Some(turn) => ASKER.scope(turn, work).await,
            None => work.await,
        }
    }
}

/// The user is in this conversation now, so there is someone to ask and to show a plan to.
pub(super) fn someone_is_there() -> bool {
    TURN.try_with(|_| ()).is_ok()
}

/// What was said since the last round, as the message the model reads next.
pub(super) fn read() -> Option<String> {
    TURN.try_with(|turn| turn.read()).ok().flatten()
}

/// Resolves when something said to this turn waits to be read; never where nobody can speak to it.
pub(super) async fn someone_spoke() {
    let Ok(turn) = TURN.try_with(Arc::clone) else { return std::future::pending().await };
    while turn.lock().waiting.is_empty() {
        turn.1.notified().await;
    }
}

/// What became part of this turn so far.
pub(crate) fn joined_so_far() -> Vec<String> {
    TURN.try_with(|turn| turn.joined()).unwrap_or_default()
}

#[derive(Debug, PartialEq, Eq)]
pub(crate) enum CannotAsk {
    /// A background task, a subagent of one, or a line she started herself.
    NobodyThere,
    /// They wrote before the question was up: it may already be the answer.
    JustSpoke,
}

/// The next thing the user says answers the question, for as long as the receiver is alive.
pub(crate) fn ask(clicks: Vec<String>) -> Result<oneshot::Receiver<Answer>, CannotAsk> {
    ASKER.try_with(|turn| turn.ask(clicks)).unwrap_or(Err(CannotAsk::NobodyThere))
}

impl Interjections {
    fn lock(&self) -> MutexGuard<'_, State> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// `true` once she read it. `false`: the turn ended first, so it still needs an answer.
    pub(crate) async fn say(&self, text: String, notes: String) -> bool {
        let Some(read) = self.deliver(text, notes) else { return false };
        read.await.is_ok()
    }

    fn deliver(&self, text: String, notes: String) -> Option<oneshot::Receiver<()>> {
        let (read, was_read) = oneshot::channel();
        let mut state = self.lock();
        if state.closed {
            return None;
        }
        if let Some(question) = state.question.take_if(|question| question.is_answered_by(&text)) {
            state.joined.push(text.clone());
            drop(state);
            joined(&text, false);
            let _ = question.answer.send(Answer { text, notes });
            let _ = read.send(());
            return Some(was_read);
        }
        state.waiting.push(Waiting { text, notes, read });
        self.1.notify_one();
        Some(was_read)
    }

    fn read(&self) -> Option<String> {
        let waiting = std::mem::take(&mut self.lock().waiting);
        if waiting.is_empty() {
            return None;
        }
        let mut message = NOTICE.to_string();
        for Waiting { text, notes, read } in waiting {
            joined(&text, true);
            message.push_str(&format!("\n{text}{notes}"));
            self.lock().joined.push(text);
            let _ = read.send(());
        }
        Some(message)
    }

    pub(crate) fn ask(&self, clicks: Vec<String>) -> Result<oneshot::Receiver<Answer>, CannotAsk> {
        let mut state = self.lock();
        if state.closed {
            return Err(CannotAsk::NobodyThere);
        }
        if !state.waiting.is_empty() {
            return Err(CannotAsk::JustSpoke);
        }
        let (send, answer) = oneshot::channel();
        state.question = Some(Question { clicks, answer: send });
        Ok(answer)
    }

    pub(crate) fn has_open_question(&self) -> bool {
        self.lock().question.as_ref().is_some_and(|question| !question.answer.is_closed())
    }

    /// The turn is over: whoever still waits is told that it was not read.
    pub(crate) fn close(&self) {
        let mut state = self.lock();
        state.closed = true;
        state.waiting.clear();
        state.question = None;
    }

    pub(super) fn joined(&self) -> Vec<String> {
        self.lock().joined.clone()
    }
}

/// `free`: said on their own, not the answer to a question of hers, whose options were her words.
fn joined(text: &str, free: bool) {
    untrusted_lock::add_to_user_request(text, free);
    bus().publish(EventKey::UserJoinedTurn, json!({ "text": text }));
}

#[cfg(test)]
#[path = "interjection_tests.rs"]
mod tests;
