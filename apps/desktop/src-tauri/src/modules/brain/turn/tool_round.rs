//! One round of tool calls of the turn, from the calls to what the next request reads: the model's own
//! round, the results, what plugins added, and what the user said meanwhile.

use rig_core::completion::{CompletionResponse, Message};
use rig_core::message::ToolCall;
use serde_json::Value;

use super::tool_catalog::LazyCatalog;
use super::{assistant_step, interjection, tool_step, TurnAbortSignal, TurnError, TurnObserver, TurnStep};

/// What the model wrote in this round: the calls, and what it said before them.
pub(super) struct Round<'a> {
    pub(super) response: &'a CompletionResponse,
    pub(super) calls: &'a [ToolCall],
    pub(super) said: String,
}

/// The turn so far.
pub(super) struct SoFar<'a> {
    pub(super) offered: &'a [String],
    pub(super) catalog: &'a LazyCatalog,
    pub(super) succeeded: &'a mut std::collections::HashMap<String, Value>,
    pub(super) messages: &'a mut Vec<Message>,
    pub(super) steps: &'a mut Vec<TurnStep>,
    pub(super) step_limit: u32,
}

/// Whether something was done, or may still be.
pub(super) async fn run(round: Round<'_>, turn: SoFar<'_>, abort: &TurnAbortSignal, observer: &dyn TurnObserver) -> Result<bool, TurnError> {
    let state = tool_step::TurnState { catalog: turn.catalog, succeeded: &mut *turn.succeeded };
    let executed = tool_step::run(round.calls, turn.offered, state, abort, observer, tool_step::TOOL_CALL_TIMEOUT).await?;
    turn.messages.push(assistant_step::message(round.response, round.said, executed.calls));
    turn.messages.push(Message::from(executed.results));
    if !executed.contexts.is_empty() {
        let notice = crate::modules::agent_plugins::context_notice(&executed.contexts);
        turn.messages.push(Message::user(format!("[INTERNAL SYSTEM NOTICE: this is not from the user]\n{notice}")));
    }
    // Read only while there is a round left to act on it; otherwise the turn ends and hands it back.
    let acts_again = turn.steps.len() as u32 + 1 < turn.step_limit;
    if let Some(said) = acts_again.then(interjection::read).flatten() {
        turn.messages.push(Message::user(said));
        // A new request may well be "again": only a call the model repeats by itself is a repetition.
        turn.succeeded.clear();
    }
    turn.steps.push(TurnStep { tool_calls: executed.executed });
    Ok(executed.acted)
}
