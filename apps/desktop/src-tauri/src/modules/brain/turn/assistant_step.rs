//! The model's own round, as it goes back in the next request. A reasoning model that calls a tool is
//! in the middle of a thought: without that thought it starts over from the tool result, and some
//! providers refuse the request (DeepSeek wants `reasoning_content`, Anthropic the signed `thinking`,
//! Gemini 3 the signature of each call).

use rig_core::completion::{CompletionResponse, Message};
use rig_core::message::AssistantContent;

/// `spoken`: the round's text without the narration the filter dropped. `calls`: each one answered.
/// `continued` keeps the provider's own item (ids, signatures) only for blocks that did not change.
pub(super) fn message(response: &CompletionResponse, spoken: String, calls: Vec<AssistantContent>) -> Message {
    let mut spoken = Some(spoken).filter(|text| !text.trim().is_empty());
    let mut content: Vec<AssistantContent> = Vec::new();
    for block in &response.choice {
        match block {
            AssistantContent::Reasoning(_) => content.push(block.clone()),
            AssistantContent::Text(original) => content.extend(spoken.take().map(|text| if text == original.text { block.clone() } else { AssistantContent::text(text) })),
            AssistantContent::ToolCall(_) if calls.contains(block) => content.push(block.clone()),
            _ => {}
        }
    }
    content.extend(spoken.map(AssistantContent::text));
    let missing: Vec<AssistantContent> = calls.into_iter().filter(|call| !content.contains(call)).collect();
    content.extend(missing);
    Message::Assistant(response.continued(content))
}

#[cfg(test)]
mod tests {
    use rig_core::message::{Origin, Reasoning, ToolCall, ToolFunction, ToolName};
    use serde_json::json;

    use super::*;

    fn call() -> AssistantContent {
        let function = ToolFunction::new(ToolName::new("clock").unwrap(), json!({ "zone": "utc" }));
        AssistantContent::ToolCall(ToolCall::from_wire("c1", function)).with_native(json!({ "thoughtSignature": "signed-call" }))
    }

    fn response() -> CompletionResponse {
        let thought = AssistantContent::Reasoning(Reasoning::new("Preciso ver as horas.")).with_native(json!({ "signature": "signed-thought" }));
        let text = AssistantContent::text("Deixa eu ver.").with_native(json!({ "id": "msg_1" }));
        let origin: Origin = serde_json::from_value(json!({ "api": "messages", "provider": "anthropic", "model": "m" })).unwrap();
        CompletionResponse::new(vec![thought, text, call()], Default::default(), origin, json!({}))
    }

    fn sent(spoken: &str, calls: Vec<AssistantContent>) -> serde_json::Value {
        serde_json::to_value(message(&response(), spoken.into(), calls)).unwrap()
    }

    /// Without its signature a thought is refused by the provider that signed it.
    #[test]
    fn an_untouched_round_goes_back_with_what_the_provider_signed() {
        let round = sent("Deixa eu ver.", vec![call()]).to_string();
        for kept in ["signed-thought", "msg_1", "signed-call", "\"provider\":\"anthropic\""] {
            assert!(round.contains(kept), "{kept} is missing: {round}");
        }
    }

    /// The filter dropped part of the text: the item still holds the whole of it and would bring it back.
    #[test]
    fn an_edited_text_loses_its_item_and_the_rest_keeps_theirs() {
        let round = sent("Deixa.", vec![call()]).to_string();
        assert!(round.contains("Deixa.") && !round.contains("msg_1"), "{round}");
        assert!(round.contains("signed-thought") && round.contains("signed-call"), "{round}");
    }
}
