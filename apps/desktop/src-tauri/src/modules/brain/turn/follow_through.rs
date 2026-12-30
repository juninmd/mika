//! "Vou puxar as imagens de novo", and the turn ends there: nothing was called, so nothing will come.
//!
//! When she answers without a single tool having done anything, a short question goes to the same model,
//! with only the message and her answer: which action does it say was, or will be, done? None ends the
//! turn. Otherwise the conversation goes back once, without her personality, to call the tool for it. The
//! model reads its own words, so no list of verbs is needed and it works in every language. Asked in one
//! step, as herself, qwen3.5:9b went on chatting instead of answering or calling anything.

use rig_core::completion::{CompletionRequest, CompletionResponse, Message, Usage};
use rig_core::message::{AssistantContent, ToolCall};
use futures::StreamExt;

use super::{interjection, step_request, ChatModel, TurnAbortSignal};
use crate::modules::brain::response_json::extract_json_object;
use crate::modules::brain::tools::prompts;

/// Longer than this and it is not a call to a tool: the answer she gave is good enough to end on.
const LIMIT: std::time::Duration = std::time::Duration::from_secs(60);
/// Of the message and of the answer: a promise is short, and what comes with it can be a whole file.
const MAX_CHARS: usize = 4_000;

/// The message of the user and what she answered.
#[derive(Clone, Copy)]
pub(super) struct Exchange<'a> {
    pub(super) asked: &'a str,
    pub(super) said: &'a str,
}

/// What she had left to do.
pub(super) struct Kept {
    pub(super) response: CompletionResponse,
    pub(super) calls: Vec<ToolCall>,
}

impl Kept {
    pub(super) fn text(&self) -> String {
        self.response.choice.iter().filter_map(|part| if let AssistantContent::Text(text) = part { Some(text.text.as_str()) } else { None }).collect()
    }
}

/// Background jobs have nobody waiting for what was promised.
pub(super) fn applies(acted: bool, has_tools: bool) -> bool {
    !acted && has_tools && interjection::someone_is_there()
}

/// `messages`: the turn up to her answer. It grows by that answer and the question only when there is
/// something to do. Whatever goes wrong here, the answer she already gave stands.
pub(super) async fn check(
    model: &ChatModel,
    messages: &mut Vec<Message>,
    exchange: Exchange<'_>,
    request: impl Fn(Vec<Message>) -> CompletionRequest,
    abort: &TurnAbortSignal,
    usage: &mut Usage,
) -> Option<Kept> {
    tokio::select! {
        biased;
        // Their new words are worth more than hers: the turn ends and answers them.
        () = interjection::someone_spoke() => None,
        () = async { abort.clone().wait_aborted().await } => None,
        kept = tokio::time::timeout(LIMIT, keep(model, messages, exchange, request, abort, usage)) => kept.ok().flatten(),
    }
}

async fn keep(model: &ChatModel, messages: &mut Vec<Message>, exchange: Exchange<'_>, request: impl Fn(Vec<Message>) -> CompletionRequest, abort: &TurnAbortSignal, usage: &mut Usage) -> Option<Kept> {
    if !promised(model, exchange, &request, abort, usage).await? {
        return None;
    }
    log::info!("turno: ela disse que fez ou faria algo e nenhuma tool rodou");
    let mut asked = messages.clone();
    asked.push(Message::from(vec![AssistantContent::text(exchange.said)]));
    asked.push(Message::user(prompts::KEPT_WORD.trim_end()));
    let as_a_worker = |messages: Vec<Message>| {
        let mut request = request(messages);
        // Hers comes first; a summary of the conversation may come after it, and stays.
        request.chat_history[0] = Message::system(prompts::KEEP_WORD_SYSTEM.trim_end()).into();
        request
    };
    let kept = reply(model, &mut asked, as_a_worker, abort).await?;
    *usage += kept.response.usage;
    if kept.calls.is_empty() {
        return None;
    }
    *messages = asked;
    Some(kept)
}

/// Whether she says she did or will do something. The same model and settings as the turn: another context size
/// would make a local server load the model again.
async fn promised(model: &ChatModel, exchange: Exchange<'_>, request: impl Fn(Vec<Message>) -> CompletionRequest, abort: &TurnAbortSignal, usage: &mut Usage) -> Option<bool> {
    let said = crate::modules::voice::strip_emotion_tags(exchange.said);
    let asked: String = exchange.asked.chars().take(MAX_CHARS).collect();
    // The end of a long answer is where "and I'll save it for you" comes.
    let end: String = said.chars().skip(said.chars().count().saturating_sub(MAX_CHARS)).collect();
    let question = prompts::render(prompts::PROMISED_ACTION, &[("asked", &asked), ("said", &end)]);
    let alone = |messages: Vec<Message>| {
        let mut request = request(vec![]);
        request.chat_history = messages.into_iter().map(Into::into).collect();
        request.tools.clear();
        (request.tool_choice, request.temperature) = (None, Some(0.0));
        request
    };
    let answer = reply(model, &mut vec![Message::user(question.trim_end())], alone, abort).await?;
    *usage += answer.response.usage;
    Some(names_an_action(&answer.text()))
}

/// Written out, because a small model answers a plain yes or no with "no" every time.
fn names_an_action(reply: &str) -> bool {
    let answer = extract_json_object(reply).and_then(|json| serde_json::from_str::<serde_json::Value>(json).ok());
    answer.is_some_and(|answer| answer["action"].as_str().is_some_and(|action| !matches!(action.trim(), "" | "null")))
}

pub(super) async fn reply(model: &ChatModel, asked: &mut Vec<Message>, request: impl Fn(Vec<Message>) -> CompletionRequest, abort: &TurnAbortSignal) -> Option<Kept> {
    // Never shortened: a conversation that just fit is not worth cutting for this.
    let mut history = 0;
    let step_request::Opened { mut stream, first } = step_request::open(model, asked, &mut history, request, abort).await.ok()?;
    let mut items: Vec<_> = first.into_iter().collect();
    while let Some(item) = stream.next().await {
        items.push(item);
    }
    let failed = items.into_iter().any(|item| item.is_err());
    let response = stream.partial();
    let calls = response.choice.iter().filter_map(|part| if let AssistantContent::ToolCall(call) = part { Some(call.clone()) } else { None }).collect();
    (!failed).then_some(Kept { response, calls })
}
