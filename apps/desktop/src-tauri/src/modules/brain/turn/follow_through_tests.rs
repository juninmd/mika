//! She said she would and did not: the turn looks once at what she said before it ends.

use super::*;

const PROMISE: &str = "Vou puxar as imagens de novo.";

fn counting(name: &str) -> (Arc<AtomicUsize>, Vec<ToolDefinition>) {
    let runs = Arc::new(AtomicUsize::new(0));
    register_test_tool(name, Arc::new(CountingTool(Arc::clone(&runs))));
    (runs, vec![ToolDefinition::new(ToolName::new(name).unwrap(), "", json!({ "type": "object" }))])
}

/// What the short question gets for an answer.
fn action(reply: &'static str) -> Vec<FakeChunk> {
    vec![FakeChunk::Text(reply)]
}

const PICTURES: &str = r#"{"action": "puxar as imagens"}"#;
const NOTHING: &str = r#"{"action": null}"#;

fn promises() -> Vec<FakeChunk> {
    vec![FakeChunk::Text(PROMISE)]
}

fn calls(name: &'static str) -> Vec<FakeChunk> {
    vec![FakeChunk::ToolCall { id: "1", name, args: json!({}) }]
}

async fn chat(model: &FakeModel, tools: Vec<ToolDefinition>, observer: &CollectingObserver, signal: TurnAbortSignal) -> Result<TurnResult, TurnError> {
    chat_hearing(Default::default(), model, tools, observer, signal).await
}

async fn chat_hearing(heard: Arc<interjection::Interjections>, model: &FakeModel, tools: Vec<ToolDefinition>, observer: &CollectingObserver, signal: TurnAbortSignal) -> Result<TurnResult, TurnError> {
    let turn = run_turn(model.model(), "system".into(), vec![], "não apareceu", tools, 6, None, None, None, signal, observer);
    interjection::listening(heard, plugin_stop::allow(turn)).await
}

/// Said while she works, before anything else happens in the turn.
async fn already_said(text: &'static str) -> (Arc<interjection::Interjections>, tokio::task::JoinHandle<bool>) {
    let heard = Arc::new(interjection::Interjections::default());
    let said = tokio::spawn({
        let heard = Arc::clone(&heard);
        async move { heard.say(text.into(), String::new()).await }
    });
    tokio::task::yield_now().await;
    (heard, said)
}

fn shown(observer: &CollectingObserver) -> String {
    observer.events().iter().filter_map(|event| if let TurnEvent::TextChunk(text) = event { Some(text.as_str()) } else { None }).collect()
}

/// Antonio's print: "vou puxar de novo as imagens" and nothing else happened.
#[tokio::test]
async fn what_she_promised_is_done_in_the_same_turn() {
    let (runs, tools) = counting("kept_word_test_turn");
    let model = FakeModel::new(vec![promises(), action(PICTURES), calls("kept_word_test_turn"), vec![FakeChunk::Text("Prontinho!")]]);
    let observer = CollectingObserver::new();
    let (_handle, signal) = TurnAbortHandle::new();
    let turn = chat(&model, tools, &observer, signal).await.unwrap();
    assert_eq!(runs.load(Ordering::SeqCst), 1);
    assert_eq!(model.call_count(), 4, "once a tool worked there is nothing left to ask");
    assert_eq!(turn.text, format!("{PROMISE}\n\nProntinho!"), "what she said before is part of the answer that is stored");
    let requests = model.requests.lock().unwrap();
    assert!(!requests[1].contains("role: System") && requests[1].contains(PROMISE), "the question goes without the conversation: {}", requests[1]);
    let worker = "You carry out, with tools";
    assert!(requests[2].contains(worker) && !requests[3].contains(worker), "she acts as a worker and speaks as herself");
    assert!(shown(&observer).starts_with(PROMISE), "what she says is heard at once, not after the check");
}

#[tokio::test]
async fn small_talk_ends_as_it_was_said_and_the_check_is_never_seen() {
    let (runs, tools) = counting("small_talk_test_turn");
    let model = FakeModel::new(vec![vec![FakeChunk::Text("Boa noite!")], action(NOTHING)]);
    let observer = CollectingObserver::new();
    let (_handle, signal) = TurnAbortHandle::new();
    assert_eq!(chat(&model, tools, &observer, signal).await.unwrap().text.trim_end(), "Boa noite!");
    assert_eq!((shown(&observer).trim_end(), runs.load(Ordering::SeqCst)), ("Boa noite!", 0));
    assert_eq!(*model.tool_counts.lock().unwrap(), [1, 0], "the question is short: no tools, no conversation");
}

/// The answer is already on the screen: a provider that fails now, or drops halfway, must not turn it into an error.
#[tokio::test]
async fn a_check_that_fails_leaves_the_answer_as_it_was() {
    let half = vec![FakeChunk::ToolCall { id: "1", name: "failed_check_test_turn", args: json!({}) }, FakeChunk::Fail(ProviderError::Provider("caiu".into()))];
    let refused = FakeModel::new(vec![promises()]).failing_stream_at(1);
    for model in [refused, FakeModel::new(vec![promises(), action(PICTURES), half])] {
        let (runs, tools) = counting("failed_check_test_turn");
        let (_handle, signal) = TurnAbortHandle::new();
        assert_eq!(chat(&model, tools, &CollectingObserver::new(), signal).await.unwrap().text.trim_end(), PROMISE);
        assert_eq!(runs.load(Ordering::SeqCst), 0);
    }
}

/// The tool ran and then the provider went away: what she had said was read already, so it is kept.
#[tokio::test]
async fn an_error_after_the_check_keeps_what_was_said() {
    let (runs, tools) = counting("error_after_check_test_turn");
    let model = FakeModel::new(vec![promises(), action(PICTURES), calls("error_after_check_test_turn")]).failing_stream_at(3);
    let (_handle, signal) = TurnAbortHandle::new();
    assert_eq!(chat(&model, tools, &CollectingObserver::new(), signal).await.unwrap().text, PROMISE);
    assert_eq!((runs.load(Ordering::SeqCst), model.call_count()), (1, 4));
}

/// "And say hi", said while the calculator opened: being told that nothing ran, she would open another one.
#[tokio::test]
async fn a_tool_that_worked_counts_even_after_the_user_added_something() {
    let (runs, tools) = counting("added_something_test_turn");
    let model = FakeModel::new(vec![calls("added_something_test_turn"), vec![FakeChunk::Text("Abri, oi!")]]);
    let (heard, said) = already_said("e fala oi").await;
    let (_handle, signal) = TurnAbortHandle::new();
    chat_hearing(heard, &model, tools, &CollectingObserver::new(), signal).await.unwrap();
    assert!(said.await.unwrap(), "the turn read it");
    assert_eq!((runs.load(Ordering::SeqCst), model.call_count()), (1, 2));
}

#[tokio::test]
async fn whoever_speaks_during_the_check_does_not_wait_for_it() {
    let (_, tools) = counting("spoke_during_check_test_turn");
    let model = FakeModel::new(vec![promises()]);
    let (heard, _said) = already_said("deixa pra lá").await;
    let (_handle, signal) = TurnAbortHandle::new();
    assert_eq!(chat_hearing(heard, &model, tools, &CollectingObserver::new(), signal).await.unwrap().text, PROMISE);
    assert_eq!(model.call_count(), 1);
}

#[tokio::test]
async fn she_is_asked_only_once_per_turn() {
    let (runs, tools) = counting("asked_once_test_turn");
    let unknown = calls("not_offered_test_turn");
    let model = FakeModel::new(vec![promises(), action(PICTURES), unknown, promises(), calls("asked_once_test_turn")]);
    let (_handle, signal) = TurnAbortHandle::new();
    chat(&model, tools, &CollectingObserver::new(), signal).await.unwrap();
    assert_eq!((model.call_count(), runs.load(Ordering::SeqCst)), (4, 0));
}

/// A routine or a subagent has nobody waiting for what was promised.
#[tokio::test]
async fn background_work_is_not_asked() {
    let (_, tools) = counting("background_check_test_turn");
    let model = FakeModel::new(vec![promises()]);
    let (_handle, signal) = TurnAbortHandle::new();
    run_turn(model.model(), "system".into(), vec![], "olá", tools, 6, None, None, None, signal, &NullObserver).await.unwrap();
    assert_eq!(model.call_count(), 1);
}
