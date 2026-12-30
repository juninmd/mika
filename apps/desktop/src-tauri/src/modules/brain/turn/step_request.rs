//! One request of the turn loop, up to the first thing the user would notice: a word or a tool call.
//! Until then nothing of this request was shown or run, so a failure can be fixed and the SAME request
//! sent again. Tools of earlier steps are not at risk: their results are already in `messages`.
//!
//! Two failures are worth another try (specs/03-resilience.md):
//! - a passing one (429, 5xx, cut connection): wait a little, at most [`MAX_WAIT`] in all;
//! - a conversation larger than the model's window: cut the largest part that is not the user's words.
//!
//! Anything else goes up at once, and the backup provider answers.

use std::time::{Duration, SystemTime};

use futures::StreamExt;
use rig_core::completion::{CompletionRequest, Message};
use rig_core::error::{ErrorReport, ProviderError};
use rig_core::message::{AssistantContent, ToolResultContent, UserContent};
use rig_core::operation::Completion;
use rig_core::streaming::{Item, StreamEvent, Streamed};
use tokio::time::Instant;

use super::{open_documents, provider_error_text, recall, ChatModel, TurnAbortSignal};
use crate::modules::llm::provider_health::is_context_overflow;
use crate::modules::tools::long_text;

const MAX_RETRIES: u32 = 2;
const FIRST_WAIT: Duration = Duration::from_millis(500);
/// The user is waiting in silence: past this, the backup provider answers sooner.
const MAX_WAIT: Duration = Duration::from_secs(3);
/// What stays of each tool result when the conversation does not fit.
const SHORT_RESULT_CHARS: usize = 1_250;
const CUT_MARK: &str = "\n[cut: the rest did not fit the conversation";
/// Counting the failed tries too: a model can think for a minute before the connection drops.
const MAX_ELAPSED: Duration = Duration::from_secs(20);
/// Previous messages kept when shortening results is not enough.
const SHORT_HISTORY: usize = 4;

type Event = Result<Item<StreamEvent>, ProviderError>;

pub(super) struct Opened {
    pub(super) stream: Streamed<Completion>,
    /// The first item that matters, already read; `None` when the stream ended without one.
    pub(super) first: Option<Event>,
}

pub(super) enum OpenError {
    Aborted,
    Provider(ProviderError),
}

/// Opens the next step. `history`: how many of the first `messages` are from previous turns.
pub(super) async fn open(
    model: &ChatModel,
    messages: &mut Vec<Message>,
    history: &mut usize,
    request: impl Fn(Vec<Message>) -> CompletionRequest,
    abort: &TurnAbortSignal,
) -> Result<Opened, OpenError> {
    let mut retries = Retries { count: 0, waited: Duration::ZERO, since: Instant::now() };
    loop {
        let error = match first_item(model, request(messages.clone()), abort).await {
            Err(OpenError::Provider(error)) => error,
            done => return done,
        };
        if is_context_overflow(&provider_error_text(&error)) {
            if !shorten(messages, history) {
                return Err(OpenError::Provider(error));
            }
            crate::human_log!(log::Level::Warn, "mika: a conversa não coube no modelo, encurtei a parte antiga e tentei de novo");
            continue;
        }
        let Some(wait) = retries.next_wait(&error) else { return Err(OpenError::Provider(error)) };
        crate::human_log!(log::Level::Warn, "mika: o provedor falhou, vou tentar de novo em {}ms", wait.as_millis());
        tokio::select! {
            _ = tokio::time::sleep(wait) => {}
            _ = aborted(abort) => return Err(OpenError::Aborted),
        }
    }
}

async fn aborted(abort: &TurnAbortSignal) {
    abort.clone().wait_aborted().await;
}

async fn first_item(model: &ChatModel, request: CompletionRequest, abort: &TurnAbortSignal) -> Result<Opened, OpenError> {
    let mut stream = model.stream(request).map_err(OpenError::Provider)?;
    loop {
        let item = tokio::select! {
            biased;
            _ = aborted(abort) => return Err(OpenError::Aborted),
            item = stream.next() => item,
        };
        match item {
            Some(Err(error)) => return Err(OpenError::Provider(error)),
            // Part starts and reasoning change nothing for the user; the stream keeps them for `partial()`.
            Some(Ok(item)) if !is_noticeable(&item) => {}
            first => return Ok(Opened { stream, first }),
        }
    }
}

fn is_noticeable(item: &Item<StreamEvent>) -> bool {
    matches!(item, Item::Event(StreamEvent::Text { .. } | StreamEvent::End { content: AssistantContent::ToolCall(_), .. }))
}

struct Retries {
    count: u32,
    waited: Duration,
    since: Instant,
}

impl Retries {
    /// How long to wait before trying again, or `None` when another try is not worth the silence.
    fn next_wait(&mut self, error: &ProviderError) -> Option<Duration> {
        if self.count == MAX_RETRIES || !is_passing(error) {
            return None;
        }
        let asked = ErrorReport::from(error).retry_after(SystemTime::now());
        let wait = asked.unwrap_or(FIRST_WAIT * 2u32.pow(self.count));
        if self.waited + wait > MAX_WAIT || self.since.elapsed() + wait > MAX_ELAPSED {
            return None;
        }
        self.count += 1;
        self.waited += wait;
        Some(wait)
    }
}

/// A server that is off or took minutes without answering will most likely do the same again.
pub(super) fn is_passing(error: &ProviderError) -> bool {
    error.is_retryable() && !matches!(error, ProviderError::Stalled(_)) && !is_unreachable(error)
}

fn is_unreachable(error: &ProviderError) -> bool {
    let ProviderError::Http(transport) = error else { return false };
    let transport: &(dyn std::error::Error + 'static) = transport.as_ref();
    std::iter::successors(Some(transport), |cause| cause.source())
        .filter_map(|cause| cause.downcast_ref::<reqwest::Error>())
        .any(|cause| cause.is_connect() || cause.is_timeout())
}

/// Makes the conversation smaller without another model call, a step per try: the long tool results, the
/// older messages, what the tools of past replies returned, what she thought before her last call, the whole previous conversation, and at last the user's PDF.
/// `false` when nothing is left to cut. A failed turn is not stored, so stopping halfway would make every
/// next message fail the same way.
fn shorten(messages: &mut Vec<Message>, history: &mut usize) -> bool {
    shorten_results(messages) || drop_older(messages, history, SHORT_HISTORY) || drop_recall(messages, *history) || drop_old_thoughts(messages, *history) || drop_older(messages, history, 0) || drop_documents(messages, *history)
}

fn drop_recall(messages: &mut [Message], history: usize) -> bool {
    recall::prompt_block().is_some_and(|block| replace_block(messages, history, &block, ""))
}

fn drop_documents(messages: &mut [Message], history: usize) -> bool {
    open_documents::prompt_block().is_some_and(|block| replace_block(messages, history, &block, open_documents::DID_NOT_FIT))
}

fn replace_block(messages: &mut [Message], history: usize, block: &str, with: &str) -> bool {
    let Some(Message::User { content, .. }) = messages.get_mut(history) else { return false };
    let mut changed = false;
    for part in content.iter_mut() {
        let UserContent::Text(text) = part else { continue };
        if text.text.contains(block) {
            text.text = text.text.replace(block, with);
            changed = true;
        }
    }
    changed
}

/// Only the last round of this turn is still a thought in progress; the others already led somewhere.
fn drop_old_thoughts(messages: &mut [Message], history: usize) -> bool {
    let mut rounds: Vec<_> = messages.iter_mut().skip(history).filter_map(|message| if let Message::Assistant(round) = message { Some(round) } else { None }).collect();
    rounds.pop();
    let mut changed = false;
    for round in rounds {
        let before = round.content.len();
        round.content.retain(|block| !matches!(block, AssistantContent::Reasoning(_)));
        changed |= round.content.len() < before;
    }
    changed
}

fn shorten_results(messages: &mut [Message]) -> bool {
    let mut changed = false;
    for message in messages {
        let Message::User { content, .. } = message else { continue };
        for part in content.iter_mut() {
            let UserContent::ToolResult(result) = part else { continue };
            for item in &mut result.content {
                if let Some(short) = shortened(item) {
                    *item = short;
                    changed = true;
                }
            }
        }
    }
    changed
}

/// The start is kept: it carries the label that marks text from outside as data.
fn shortened(content: &ToolResultContent) -> Option<ToolResultContent> {
    let text = match content {
        ToolResultContent::Text(text) => text.text.clone(),
        ToolResultContent::Json { value } => value.to_string(),
        _ => return None,
    };
    if text.contains(CUT_MARK) {
        return None;
    }
    let (cut, _) = text.char_indices().nth(SHORT_RESULT_CHARS)?;
    let again = match content {
        ToolResultContent::Json { value } => long_text::again(value).map(|again| format!("; to read it: {again}")).unwrap_or_default(),
        _ => String::new(),
    };
    Some(ToolResultContent::text(format!("{}{CUT_MARK}{again}]", &text[..cut])))
}

fn drop_older(messages: &mut Vec<Message>, history: &mut usize, keep: usize) -> bool {
    let summary = usize::from(matches!(messages.first(), Some(Message::System { .. })) && *history > 0);
    let excess = history.saturating_sub(summary + keep);
    messages.drain(summary..summary + excess);
    *history -= excess;
    excess > 0
}
