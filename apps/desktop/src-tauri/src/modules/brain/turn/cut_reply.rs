//! A reply that stops in the middle of a sentence: it hit the output limit, or the connection dropped
//! after she had started to speak. Both used to end there, the second one with an error on top.
//!
//! The same model gets what she already said and writes the rest. It is asked to start from her last
//! words, because only the text around the cut tells whether it fell between two words or inside one;
//! [`Seam`] takes the repeated part out before it is shown or spoken.

use futures::StreamExt;
use rig_core::completion::{CompletionRequest, CompletionResponse, FinishReason, Message, Usage};
use rig_core::error::ProviderError;
use rig_core::message::{AssistantContent, ToolCall};
use rig_core::streaming::{Item, StreamEvent};

use super::narration_filter::NarrationFilter;
use super::seam::Seam;
use super::tag_loop::TagLoopGuard;
use super::{interjection, step_request, thoughts, ChatModel, TurnAbortSignal};
use crate::modules::brain::tools::prompts;
use crate::modules::memory::episodic::is_cjk;

/// Two more pieces: past that it is a model that never ends, not a long answer.
const MAX_MORE: u32 = 2;
/// Enough of her last words to find the place.
const LAST_WORDS: usize = 8;
/// The same, where words are not apart.
const LAST_LETTERS: usize = 20;

pub(super) enum Cut {
    Limit,
    Dropped(ProviderError),
}

/// How the reply ended once it was whole: the last response, and what it called.
pub(super) struct Ended {
    pub(super) response: CompletionResponse,
    pub(super) calls: Vec<ToolCall>,
}

/// Background jobs keep the plain error: nobody heard half of anything, and they can start again.
pub(super) fn can_go_on(error: &ProviderError, said: &str) -> bool {
    interjection::someone_is_there() && !said.trim().is_empty() && step_request::is_passing(error)
}

pub(super) fn hit_the_limit(response: &CompletionResponse, said: &str) -> bool {
    interjection::someone_is_there() && !said.trim().is_empty() && response.finish_reason() == Some(FinishReason::Length)
}

/// Adds the rest to `said`, handing each new part to `say`. `None`: what she said has to do. An error comes
/// back only for a dropped connection that did not return.
#[allow(clippy::too_many_arguments)]
pub(super) async fn finish(
    model: &ChatModel,
    messages: &[Message],
    said: &mut String,
    mut cut: Cut,
    request: impl Fn(Vec<Message>) -> CompletionRequest,
    abort: &TurnAbortSignal,
    say: impl Fn(&str),
    usage: &mut Usage,
) -> Result<Option<Ended>, ProviderError> {
    for _ in 0..MAX_MORE {
        log::info!("turno: a resposta parou no meio, pedindo o resto");
        let Some((response, calls, broke)) = one_more(model, messages, said, &request, abort, &say).await else { break };
        *usage += response.usage;
        cut = match broke {
            Some(error) if calls.is_empty() && step_request::is_passing(&error) => Cut::Dropped(error),
            Some(error) => return Err(error),
            None if calls.is_empty() && response.finish_reason() == Some(FinishReason::Length) => Cut::Limit,
            None => return Ok(Some(Ended { response, calls })),
        };
    }
    match cut {
        Cut::Limit => Ok(None),
        Cut::Dropped(error) => Err(error),
    }
}

/// `None` when it did not even start.
async fn one_more(
    model: &ChatModel,
    messages: &[Message],
    said: &mut String,
    request: impl Fn(Vec<Message>) -> CompletionRequest,
    abort: &TurnAbortSignal,
    say: impl Fn(&str),
) -> Option<(CompletionResponse, Vec<ToolCall>, Option<ProviderError>)> {
    let mut asked = messages.to_vec();
    asked.push(Message::from(vec![AssistantContent::text(said.as_str())]));
    asked.push(Message::user(prompts::render(prompts::CUT_REPLY, &[("end", &last_words(said))]).trim_end()));
    let step_request::Opened { mut stream, first } = step_request::open(model, &mut asked, &mut 0, request, abort).await.ok()?;
    let (mut next, mut seam) = (first, Seam::after(said));
    let (mut narration, mut tag_loop) = (NarrationFilter::new(), TagLoopGuard::default());
    let (mut calls, mut broke) = (Vec::new(), None);
    let mut add = |part: String| {
        if !part.is_empty() {
            say(&part);
            said.push_str(&part);
        }
    };
    while let Some(item) = next {
        match item {
            Ok(Item::Event(StreamEvent::Text { text, .. })) => {
                add(seam.push(&narration.push(&text)));
                if tag_loop.push(&text) {
                    break;
                }
            }
            Ok(Item::Event(StreamEvent::End { content: AssistantContent::ToolCall(call), .. })) => calls.push(call),
            Ok(_) => {}
            Err(error) => {
                broke = Some(error);
                break;
            }
        }
        next = tokio::select! {
            biased;
            () = async { abort.clone().wait_aborted().await } => None,
            item = stream.next() => item,
        };
    }
    add(seam.push(&last_part(&mut narration)));
    add(seam.finish());
    let response = stream.partial();
    thoughts::note(&response.reasoning());
    thoughts::note(narration.dropped());
    Some((response, calls, broke))
}

/// With nothing but reasoning in it the filter gives everything back, for a reply that would be empty without
/// it. This one is not: she already spoke.
fn last_part(narration: &mut NarrationFilter) -> String {
    let only_thought = !narration.dropped().is_empty();
    let last = narration.finish();
    if only_thought && narration.dropped().is_empty() { String::new() } else { last }
}

fn last_words(said: &str) -> String {
    let said = said.trim_end();
    if said.ends_with(is_cjk) {
        let letters: Vec<char> = said.chars().collect();
        return letters[letters.len().saturating_sub(LAST_LETTERS)..].iter().collect();
    }
    let starts: Vec<usize> = said.split_whitespace().map(|word| word.as_ptr() as usize - said.as_ptr() as usize).collect();
    said[starts[starts.len().saturating_sub(LAST_WORDS)]..].to_string()
}

#[cfg(test)]
#[path = "cut_reply_tests.rs"]
mod tests;
