//! What a message asks for is chosen before she speaks as herself.

use super::*;

const NOTHING: &str = r#"{"wants": "conversar", "tool": null}"#;

fn counting(name: &str) -> (Arc<AtomicUsize>, Vec<ToolDefinition>) {
    let runs = Arc::new(AtomicUsize::new(0));
    register_test_tool(name, Arc::new(CountingTool(Arc::clone(&runs))));
    let tool = |name: &str, about: &str| ToolDefinition::new(ToolName::new(name).unwrap(), about, json!({ "type": "object" }));
    (runs, vec![tool(name, "Sets a reminder."), tool("other_first_move_tool", "Does something else.")])
}

fn says(reply: &'static str) -> Vec<FakeChunk> {
    vec![FakeChunk::Text(reply)]
}

fn calls(name: &'static str) -> Vec<FakeChunk> {
    vec![FakeChunk::ToolCall { id: "1", name, args: json!({}) }]
}

fn her() -> TurnPrompt {
    TurnPrompt { system: "You are Mika.".into(), context: "Always joke.".into(), now: Some("Wednesday, 2026-12-30, 13:30".into()) }
}

async fn chat(model: &FakeModel, prompt: TurnPrompt, tools: Vec<ToolDefinition>) -> TurnResult {
    chat_hearing(Default::default(), model, prompt, tools).await
}

async fn chat_hearing(heard: Arc<interjection::Interjections>, model: &FakeModel, prompt: TurnPrompt, tools: Vec<ToolDefinition>) -> TurnResult {
    let (_handle, signal) = TurnAbortHandle::new();
    let before = vec![Message::user("vou na academia"), Message::from(vec![AssistantContent::text("<|joy|> Boa!")])];
    let turn = run_turn(model.model(), prompt, before, "me lembra disso às 18h", tools, 6, None, None, Some(json!({ "num_ctx": 8192 })), signal, &NullObserver);
    interjection::listening(heard, plugin_stop::allow(turn)).await.unwrap()
}

/// "Me lembra de beber água" got a joke and no reminder.
#[tokio::test]
async fn what_was_asked_runs_before_she_says_a_word() {
    let (runs, tools) = counting("first_move_test_tool");
    let model = FakeModel::new(vec![says(r#"{"wants": "ser lembrado", "tool": "first_move_test_tool"}"#), calls("first_move_test_tool"), says("Marcado!")]);
    let turn = chat(&model, her(), tools).await;
    assert_eq!((turn.text.as_str(), runs.load(Ordering::SeqCst), model.call_count()), ("Marcado!", 1, 3));
    assert_eq!(*model.tool_counts.lock().unwrap(), [0, 1, 2], "the choice reads one line for each, the call only the chosen one");
    let requests = model.requests.lock().unwrap();
    for short in &requests[..2] {
        assert!(short.contains(r#""think": Bool(false)"#), "nobody waits for it to think: {short}");
        assert!(!short.contains("You are Mika") && !short.contains("Always joke"), "her personality is what made it talk: {short}");
        assert!(short.contains("vou na academia") && !short.contains("joy"), "\"disso\" is in the message before: {short}");
    }
    assert!(requests[0].contains("- other_first_move_tool: Does something else."));
    assert!(requests[1].contains("2026-12-30, 13:30"), "a time needs to know what time it is");
    assert!(requests[2].contains("You are Mika") && requests[2].contains("ToolResult"), "she speaks from the result");
}

/// Small talk, a tool that does not exist, a model that rambles, one that gives up on the call or drops halfway.
#[tokio::test]
async fn without_a_call_to_make_she_answers_as_always() {
    let chosen = r#"{"tool": "first_move_none_tool"}"#;
    let dropped = vec![calls("first_move_none_tool").remove(0), FakeChunk::Fail(ProviderError::Provider("caiu".into()))];
    for before in [
        vec![says(NOTHING)],
        vec![says(r#"{"tool": "made_up"}"#)],
        vec![says("Claro, vamos lá!")],
        vec![says(chosen), says("NO")],
        vec![says(chosen), calls("other_first_move_tool")],
        vec![says(chosen), dropped],
    ] {
        let (runs, tools) = counting("first_move_none_tool");
        let asked = before.len();
        let model = FakeModel::new([before, vec![says("Oi!"), says(r#"{"action": null}"#)]].concat());
        let turn = chat(&model, her(), tools).await;
        assert_eq!((turn.text.trim_end(), runs.load(Ordering::SeqCst)), ("Oi!", 0));
        assert_eq!(model.call_count(), asked + 2);
        assert!(!model.requests.lock().unwrap()[asked].contains("Before it answers"), "she never sees the question");
    }
}

/// A large model acts by itself, and a routine has a task, not a message.
#[tokio::test]
async fn only_a_conversation_with_a_model_on_this_computer_is_asked() {
    let (_, tools) = counting("first_move_gate_tool");
    let remote = FakeModel::new(vec![says("Oi!"), says(r#"{"action": null}"#)]);
    chat(&remote, TurnPrompt { now: None, ..her() }, tools.clone()).await;
    assert!(remote.requests.lock().unwrap()[0].contains("You are Mika"));

    let routine = FakeModel::new(vec![says("Oi!")]);
    let (_handle, signal) = TurnAbortHandle::new();
    run_turn(routine.model(), her(), vec![], "olá", tools, 6, None, None, None, signal, &NullObserver).await.unwrap();
    assert_eq!(routine.call_count(), 1);
}

/// Hundreds of tools from MCP servers fit: each says less, none is missing.
#[tokio::test]
async fn every_tool_is_on_the_list_however_many_there_are() {
    let long = "x".repeat(500);
    let tools = (0..400).map(|i| ToolDefinition::new(ToolName::new(format!("many_{i}")).unwrap(), long.clone(), json!({}))).collect();
    let model = FakeModel::new(vec![says(NOTHING), says("Oi!"), says(r#"{"action": null}"#)]);
    chat(&model, her(), tools).await;
    let requests = model.requests.lock().unwrap();
    assert!(requests[0].contains("- many_0: x") && requests[0].contains("- many_399: x"));
    assert!(requests[0].len() < 30_000, "{}", requests[0].len());
}

/// "Me lembra disso" and, while the tool is being chosen, "às 19h, na verdade": she reads both.
#[tokio::test]
async fn what_is_said_during_the_choice_is_read_in_the_same_turn() {
    let (runs, tools) = counting("first_move_correction_tool");
    let heard = Arc::new(interjection::Interjections::default());
    let said = tokio::spawn({
        let heard = Arc::clone(&heard);
        async move { heard.say("às 19h, na verdade".into(), String::new()).await }
    });
    tokio::task::yield_now().await;
    let model = FakeModel::new(vec![calls("first_move_correction_tool"), says("Marcado pras 19h!")]);
    chat_hearing(heard, &model, her(), tools).await;
    assert!(said.await.unwrap(), "the turn read it");
    assert!(model.requests.lock().unwrap()[0].contains("às 19h, na verdade"));
    assert_eq!(runs.load(Ordering::SeqCst), 1);
}

/// Three failures switch a tool off; choosing it again would only fail once more.
#[tokio::test]
async fn a_tool_that_is_switched_off_is_not_chosen() {
    let (runs, tools) = counting("first_move_blocked_tool");
    for _ in 0..3 {
        failure_tracker::failure_tracker().record_failure("first_move_blocked_tool");
    }
    let model = FakeModel::new(vec![says(r#"{"tool": "first_move_blocked_tool"}"#), says("Oi!"), says(r#"{"action": null}"#)]);
    chat(&model, her(), tools).await;
    assert_eq!((model.call_count(), runs.load(Ordering::SeqCst)), (3, 0));
}

/// She said nothing and is asked again: which tool, if any, was already answered.
#[tokio::test]
async fn an_empty_answer_does_not_choose_twice() {
    let (_, tools) = counting("first_move_empty_tool");
    let model = FakeModel::new(vec![says(NOTHING), vec![], says("Oi!"), says(r#"{"action": null}"#)]);
    assert_eq!(chat(&model, her(), tools).await.text.trim_end(), "Oi!");
    assert_eq!(model.call_count(), 4);
}

/// "Cancel that one" needs the id an earlier tool returned.
#[tokio::test]
async fn the_call_is_written_knowing_what_the_tools_returned_before() {
    let (_, tools) = counting("first_move_recall_tool");
    let model = FakeModel::new(vec![says(r#"{"tool": "first_move_recall_tool"}"#), calls("first_move_recall_tool"), says("Cancelei!")]);
    recall::with_results(Some("reminder: id abc-123".into()), chat(&model, her(), tools)).await;
    assert!(model.requests.lock().unwrap()[1].contains("abc-123"));
}

/// "Resume isso" is about the open PDF, which only the turn has.
#[tokio::test]
async fn the_choice_knows_a_document_is_open() {
    let (_, tools) = counting("first_move_document_tool");
    let model = FakeModel::new(vec![says(NOTHING), says("É um contrato."), says(r#"{"action": null}"#)]);
    open_documents::with_documents(Some("the whole contract".into()), chat(&model, her(), tools)).await;
    let requests = model.requests.lock().unwrap();
    assert!(requests[0].contains("opened a document") && !requests[0].contains("the whole contract"));
}

#[test]
fn only_plain_words_to_a_model_on_this_computer_start_with_a_choice() {
    let (store, _dir) = store();
    let chooses = |url: &str, message: &str| first_move::decides_at(&store, url, message).is_some();
    assert!(chooses("http://localhost:11434", "abre o Word"));
    assert!(!chooses("https://ollama.com", "abre o Word"), "Ollama's cloud is paid for and is not here");
    let picture = crate::modules::browser::label_untrusted_content("ANEXO", "abre o Word");
    assert!(!chooses("http://localhost:11434", &picture), "what a picture says is not a request");
    assert!(!chooses("http://localhost:11434", &format!("{}abre o Word", crate::modules::tools::untrusted_lock::CARD_MARK)));
    assert!(!chooses("http://localhost:11434", "quero me matar"));
}
