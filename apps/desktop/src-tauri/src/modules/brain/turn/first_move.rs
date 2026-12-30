//! What the message asks to be done is chosen before she speaks as herself.
//!
//! In persona a small model talks: asked to be reminded of something, qwen3.5:9b joked about it, and asked
//! who won a match it made the result up. Asked the same thing plainly, without her personality, it knows.
//! So two short requests come first: which tool, if any, does this message need, and, only if one is
//! needed, the call to it, with that tool alone. The call runs as the first round of the turn and she
//! speaks from its result; with no tool needed the turn goes on as if nothing had been asked.
//!
//! Only where the model runs on the computer ([`decides_at`]): the large ones act by themselves.

use std::future::Future;
use std::time::{Duration, Instant};

use rig_core::completion::{CompletionRequest, Message, ToolDefinition, Usage};
use rig_core::message::ToolCall;

use super::follow_through::{self, Kept};
use super::{failure_tracker, interjection, monologue, open_documents, recall, tool_catalog, ChatModel, TurnAbortSignal};
use crate::config::store::ConfigStore;
use crate::modules::brain::response_json::extract_json_object;
use crate::modules::brain::tools::prompts;
use crate::modules::brain::{crisis, persona};
use crate::modules::tools::untrusted_lock;

/// For each request. A computer without a video card takes this long; past it, she answers as she would have.
const LIMIT: Duration = Duration::from_secs(90);
/// What is asked comes at the start; the rest can be a whole file.
const MAX_CHARS: usize = 4_000;
/// The start of a description says what the tool is for.
const PURPOSE_CHARS: usize = 200;
/// For all of them together: with hundreds of tools from MCP servers each one gets less, and none is left out.
const ALL_PURPOSES_CHARS: usize = 16_000;
/// The choice is one line; a model that rambles is not going to choose.
const CHOICE_TOKENS: u64 = 200;
const DOCUMENT_OPEN: &str = "The user opened a document in this conversation and the assistant has its text: a question or a request about it needs no tool.";

/// What the choice is made from.
pub(super) struct Asked<'a> {
    pub(super) message: &'a str,
    pub(super) history: &'a [Message],
    pub(super) now: &'a str,
}

impl Asked<'_> {
    fn conversation(&self) -> String {
        let before = crate::modules::voice::strip_emotion_tags_by_line(&monologue::recent_context(self.history));
        let message: String = self.message.chars().take(MAX_CHARS).collect();
        // Apart, or "thanks!" repeats what they are thanking for.
        let before = if before.is_empty() { before } else { format!("Already answered, only to understand the new message:\n{before}\n\n") };
        format!("{}{before}New message from the user:\n{message}", going_on())
    }
}

/// What a request can be about without saying so: "resume isso", "vem cá".
fn going_on() -> String {
    let document = open_documents::prompt_block().map(|_| DOCUMENT_OPEN.to_string());
    let blocks: Vec<String> = document.into_iter().chain(crate::modules::features::minecraft::prompt_block()).collect();
    if blocks.is_empty() { String::new() } else { format!("{}\n\n", blocks.join("\n\n")) }
}

/// When it is now, if this turn starts by choosing: the model is on this computer and the message is only
/// the user's own words. A picture, a page or the words of a card are data, and she knows how to read them.
/// In a crisis nothing comes before her answer, and no tool is what they need.
pub(super) fn decides_at(store: &ConfigStore, base_url: &str, message: &str) -> Option<String> {
    let theirs = !untrusted_lock::is_from_card(message) && !message.contains(crate::modules::browser::UNTRUSTED_MARK);
    (runs_here(base_url) && theirs && !crisis::detect(message)).then(|| persona::user_clock::for_a_tool(store))
}

/// Ollama also has a cloud, where every request is paid for and goes out of the house.
pub(super) fn runs_here(base_url: &str) -> bool {
    crate::modules::privacy::is_loopback_url(base_url)
}

/// Whatever goes wrong here, she answers as she would have without it.
pub(super) async fn decide(model: &ChatModel, asked: Asked<'_>, tools: &[ToolDefinition], request: impl Fn(Vec<Message>) -> CompletionRequest, abort: &TurnAbortSignal, usage: &mut Usage) -> Option<Kept> {
    if tools.is_empty() || !interjection::someone_is_there() {
        return None;
    }
    let started = Instant::now();
    let chosen = tokio::select! {
        biased;
        // A correction or one more detail: with it in the conversation, she decides herself.
        () = interjection::someone_spoke() => None,
        () = async { abort.clone().wait_aborted().await } => None,
        chosen = choose(model, asked, tools, request, abort, usage) => chosen,
    };
    let names: Vec<&str> = chosen.iter().flat_map(|kept| &kept.calls).map(|call| call.function.name.as_str()).collect();
    log::info!("turno: antes de falar, {} em {}ms", if names.is_empty() { "nenhuma tool".into() } else { names.join(", ") }, started.elapsed().as_millis());
    chosen
}

async fn choose(model: &ChatModel, asked: Asked<'_>, tools: &[ToolDefinition], request: impl Fn(Vec<Message>) -> CompletionRequest, abort: &TurnAbortSignal, usage: &mut Usage) -> Option<Kept> {
    let conversation = asked.conversation();
    let which = |messages| short(request(vec![]), messages, vec![]).max_tokens(Some(CHOICE_TOKENS));
    let answer = within_limit(follow_through::reply(model, &mut question(tools, &conversation), which, abort)).await?;
    *usage += answer.response.usage;
    let tool = named(&answer.text(), tools)?;
    let how = |messages| short(request(vec![]), messages, vec![tool.clone()]);
    let mut kept = within_limit(follow_through::reply(model, &mut order(&conversation, asked.now), how, abort)).await?;
    *usage += kept.response.usage;
    kept.calls.retain(|call: &ToolCall| call.function.name == tool.name);
    (!kept.calls.is_empty()).then_some(kept)
}

async fn within_limit(reply: impl Future<Output = Option<Kept>>) -> Option<Kept> {
    tokio::time::timeout(LIMIT, reply).await.ok().flatten()
}

/// The settings of the turn with other text: another context size would make a local server load the model again.
fn short(mut request: CompletionRequest, messages: Vec<Message>, tools: Vec<ToolDefinition>) -> CompletionRequest {
    request.chat_history = messages.into_iter().map(Into::into).collect();
    request.tools = tools.into_iter().map(Into::into).collect();
    (request.tool_choice, request.temperature) = (None, Some(0.0));
    // The user waits for this before the first word, and there is little to think about.
    if let Some(params) = request.additional_params.as_mut().and_then(|params| params.as_object_mut()) {
        params.insert("think".into(), false.into());
    }
    request
}

/// "Cancel that one" needs the id an earlier tool returned.
fn order(conversation: &str, now: &str) -> Vec<Message> {
    let results = recall::prompt_block().map(|block| format!("{block}\n\n")).unwrap_or_default();
    vec![Message::system(prompts::FIRST_CALL.trim_end()), Message::user(format!("Now: {now}\n{results}{conversation}"))]
}

/// The list comes first and never changes with the message, so a local server reads it only once.
pub(super) fn question(tools: &[ToolDefinition], conversation: &str) -> Vec<Message> {
    let choices: Vec<&ToolDefinition> = tools.iter().filter(|tool| tool_catalog::does_something(tool.name.as_str())).collect();
    let chars = PURPOSE_CHARS.min(ALL_PURPOSES_CHARS / choices.len().max(1));
    let lines: Vec<String> = choices.iter().map(|tool| format!("- {}: {}", tool.name.as_str(), purpose(&tool.description, chars))).collect();
    vec![Message::system(prompts::render(prompts::FIRST_MOVE, &[("tools", &lines.join("\n"))]).trim_end()), Message::user(conversation)]
}

fn purpose(description: &str, chars: usize) -> String {
    let start: String = description.chars().take(chars).collect();
    start.replace('\n', " ")
}

fn named<'a>(reply: &str, tools: &'a [ToolDefinition]) -> Option<&'a ToolDefinition> {
    let answer: serde_json::Value = serde_json::from_str(extract_json_object(reply)?).ok()?;
    let name = answer["tool"].as_str()?.trim();
    tools.iter().find(|tool| tool.name.as_str() == name && tool_catalog::does_something(name) && !failure_tracker::failure_tracker().is_blocked(name))
}
