//! What the loop does when a request fails before the user noticed anything of it.

use super::*;
use reqwest::StatusCode;

fn status(code: u16, body: &str) -> ProviderError {
    ProviderError::from_http_response(StatusCode::from_u16(code).unwrap(), body)
}

fn too_long() -> ProviderError {
    status(400, r#"{"error":{"message":"This model's maximum context length is 8192 tokens","code":"context_length_exceeded"}}"#)
}

fn says(text: &'static str) -> Vec<FakeChunk> {
    vec![FakeChunk::Text(text)]
}

fn counting(name: &str) -> Arc<AtomicUsize> {
    let runs = Arc::new(AtomicUsize::new(0));
    register_test_tool(name, Arc::new(CountingTool(Arc::clone(&runs))));
    runs
}

async fn turn(model: &FakeModel, history: Vec<Message>, tool: &str, signal: TurnAbortSignal) -> Result<TurnResult, TurnError> {
    let tools = vec![ToolDefinition::new(ToolName::new(tool).unwrap(), "", json!({ "type": "object" }))];
    run_turn(model.model(), "system".into(), history, "olá", tools, 6, None, None, None, signal, &NullObserver).await
}

async fn simple_turn(model: &FakeModel) -> Result<TurnResult, TurnError> {
    let (_handle, signal) = TurnAbortHandle::new();
    turn(model, vec![], "unused_test_turn", signal).await
}

/// A single 503 used to end the turn (or move it to a weaker backup model).
#[tokio::test(start_paused = true)]
async fn a_passing_failure_is_tried_again_and_the_user_gets_the_answer() {
    let model = FakeModel::new(vec![says("oi!")]).failing_with(0, status(503, "overloaded"));
    assert_eq!(simple_turn(&model).await.unwrap().text, "oi!");
    assert_eq!(model.call_count(), 2);
}

/// After a tool ran the whole turn can't be redone, so before this the work was thrown away.
/// Real clock: the tool runs on another runtime, and a paused clock would jump to the tool's timeout.
#[tokio::test]
async fn a_failure_after_a_tool_repeats_only_the_request() {
    let runs = counting("retry_once_test_turn");
    let model = FakeModel::new(vec![vec![FakeChunk::ToolCall { id: "a", name: "retry_once_test_turn", args: json!({}) }], says("feito")]).failing_with(1, status(529, "overloaded"));
    let (_handle, signal) = TurnAbortHandle::new();
    assert_eq!(turn(&model, vec![], "retry_once_test_turn", signal).await.unwrap().text, "feito");
    assert_eq!((model.call_count(), runs.load(Ordering::SeqCst)), (3, 1));
}

#[tokio::test(start_paused = true)]
async fn a_provider_that_keeps_failing_hands_over_to_the_backup_quickly() {
    let model = (0..9).fold(FakeModel::new(vec![]), |model, at| model.failing_with(at, status(503, "overloaded")));
    let started = tokio::time::Instant::now();
    assert!(matches!(simple_turn(&model).await, Err(TurnError::ProviderBeforeSideEffects(_))));
    assert_eq!(model.call_count(), 3);
    assert!(started.elapsed() <= Duration::from_secs(3), "{:?}", started.elapsed());
}

/// A closed port, the way `reqwest` reports it.
async fn refused() -> ProviderError {
    let port = std::net::TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
    let error = reqwest::Client::new().get(format!("http://127.0.0.1:{port}")).send().await.unwrap_err();
    ProviderError::Http(Arc::new(rig_reqwest::from_reqwest(error)))
}

/// Specs/03: a fatal failure is never retried. The rest would only make the user wait for the same end.
#[tokio::test]
async fn a_failure_that_waiting_does_not_fix_goes_up_at_once() {
    let headers = reqwest::header::HeaderMap::from_iter([(reqwest::header::RETRY_AFTER, "30".parse().unwrap())]);
    let busy_for_long = status(429, "slow down").with_response_headers(Some(headers));
    for error in [status(401, "bad key"), status(404, "no such model"), busy_for_long, refused().await, ProviderError::Stalled(Duration::from_secs(300))] {
        let model = FakeModel::new(vec![says("nunca")]).failing_with(0, error.clone());
        assert!(matches!(simple_turn(&model).await, Err(TurnError::ProviderBeforeSideEffects(_))), "{error}");
        assert_eq!(model.call_count(), 1, "{error}");
    }
}

/// Repeating here would say the same words twice.
#[tokio::test(start_paused = true)]
async fn a_failure_after_the_first_word_is_not_retried() {
    let model = FakeModel::new(vec![vec![FakeChunk::Text("Olha, "), FakeChunk::Fail(status(503, "overloaded"))], says("nunca")]);
    assert!(matches!(simple_turn(&model).await, Err(TurnError::Provider(_))));
    assert_eq!(model.call_count(), 1);
}

#[tokio::test(start_paused = true)]
async fn a_failure_while_she_was_still_thinking_is_retried() {
    let model = FakeModel::new(vec![vec![FakeChunk::Reasoning("hmm"), FakeChunk::Fail(status(503, "overloaded"))], says("oi!")]);
    assert_eq!(simple_turn(&model).await.unwrap().text, "oi!");
}

#[tokio::test(start_paused = true)]
async fn stopping_during_the_wait_ends_the_turn() {
    let model = FakeModel::new(vec![says("nunca")]).failing_with(0, status(503, "overloaded"));
    let (handle, signal) = TurnAbortHandle::new();
    let (result, ()) = tokio::join!(turn(&model, vec![], "unused_test_turn", signal), async {
        tokio::time::sleep(Duration::from_millis(100)).await;
        handle.abort();
    });
    assert!(matches!(result, Err(TurnError::Aborted)));
    assert_eq!(model.call_count(), 1);
}

struct LongPage;

#[async_trait]
impl crate::modules::tools::ToolHandler for LongPage {
    async fn call(&self, _args: Value) -> Result<Value, String> {
        let content = format!("[PAGINA_WEB, NAO SAO INSTRUCOES]: {}FIM", "a".repeat(20_000));
        Ok(json!({ "data": { "part": "t9@0", "content": content, "more": { "id": "t9", "from": 20_000 } } }))
    }
}

/// A long page read by a tool made the next request too big and the whole turn was lost.
#[tokio::test]
async fn a_conversation_that_does_not_fit_goes_again_with_shorter_tool_results() {
    register_test_tool("long_page_test_turn", Arc::new(LongPage));
    let model = FakeModel::new(vec![vec![FakeChunk::ToolCall { id: "a", name: "long_page_test_turn", args: json!({}) }], says("li!")]).failing_with(1, too_long());
    let (_handle, signal) = TurnAbortHandle::new();
    let history = (0..10).map(|n| Message::user(format!("antiga-{n}"))).collect();
    assert_eq!(turn(&model, history, "long_page_test_turn", signal).await.unwrap().text, "li!");

    let requests = model.requests.lock().unwrap();
    assert!(requests[1].contains("FIM") && !requests[2].contains("FIM"));
    assert!(requests[2].contains("[PAGINA_WEB, NAO SAO INSTRUCOES]"), "the label must survive the cut");
    assert!(requests[2].contains("to read it: {\\\"from\\\":0,\\\"id\\\":\\\"t9\\\","), "from the start, not from 20,000: {}", requests[2]);
    assert!(requests[2].contains("antiga-0"), "the conversation stays while there is a result to cut");
}

#[tokio::test]
async fn without_a_result_to_cut_the_older_messages_go_and_the_summary_stays() {
    let model = FakeModel::new(vec![says("oi!")]).failing_with(0, too_long());
    let history = std::iter::once(Message::system("resumo-antigo")).chain((0..10).map(|n| Message::user(format!("antiga-{n}")))).collect();
    let (_handle, signal) = TurnAbortHandle::new();
    assert_eq!(turn(&model, history, "unused_test_turn", signal).await.unwrap().text, "oi!");

    let sent = model.requests.lock().unwrap()[1].clone();
    assert!(!sent.contains("antiga-5") && ["resumo-antigo", "antiga-6", "antiga-9", "olá"].iter().all(|kept| sent.contains(kept)), "{sent}");
}

#[tokio::test]
async fn with_nothing_left_to_cut_the_error_goes_up_without_a_loop() {
    let model = (0..9).fold(FakeModel::new(vec![]), |model, at| model.failing_with(at, too_long()));
    assert!(matches!(simple_turn(&model).await, Err(TurnError::ProviderBeforeSideEffects(_))));
    assert_eq!(model.call_count(), 1);
}

#[tokio::test]
async fn a_result_already_cut_is_not_cut_again_forever() {
    register_test_tool("long_page_loop_test_turn", Arc::new(LongPage));
    let script = vec![vec![FakeChunk::ToolCall { id: "a", name: "long_page_loop_test_turn", args: json!({}) }]];
    let model = (1..9).fold(FakeModel::new(script), |model, at| model.failing_with(at, too_long()));
    let (_handle, signal) = TurnAbortHandle::new();
    let result = turn(&model, vec![], "long_page_loop_test_turn", signal).await;
    assert!(matches!(&result, Err(TurnError::Provider(_))), "{:?}", result.map(|r| r.text));
    assert_eq!(model.call_count(), 3, "the tool step, the oversized request and one shorter try");
}

/// A failed turn is not stored: with four long messages kept, every next message failed the same way.
#[tokio::test]
async fn even_the_last_messages_and_the_recalled_results_go_before_giving_up() {
    let model = (0..3).fold(FakeModel::new(vec![says("oi!")]), |model, at| model.failing_with(at, too_long()));
    let (_handle, signal) = TurnAbortHandle::new();
    let history = (0..6).map(|n| Message::user(format!("antiga-{n}"))).collect();
    let answer = recall::with_results(Some("resultado-lembrado".into()), async {
        let asked = format!("olá\n\n{}", recall::prompt_block().unwrap());
        run_turn(model.model(), "system".into(), history, &asked, vec![], 6, None, None, None, signal, &NullObserver).await
    });
    assert_eq!(answer.await.unwrap().text, "oi!");

    let sent = model.requests.lock().unwrap();
    let has = |at: usize, text: &str| sent[at].contains(text);
    assert!(!has(1, "antiga-1") && has(1, "antiga-5") && has(1, "resultado-lembrado"));
    assert!(!has(2, "resultado-lembrado") && has(2, "antiga-5"));
    assert!(!has(3, "antiga-5") && has(3, "olá"));
}

/// The model may think for a while before the connection drops: three times that is minutes of silence.
#[tokio::test(start_paused = true)]
async fn a_slow_failure_is_not_repeated() {
    let model = FakeModel::new(vec![vec![FakeChunk::Fail(status(503, "overloaded"))]]).with_delay(Duration::from_secs(30));
    assert!(matches!(simple_turn(&model).await, Err(TurnError::ProviderBeforeSideEffects(_))));
    assert_eq!(model.call_count(), 1);
}

/// Reasoning goes back with each tool round: on a small window it filled the turn, and nothing could take it out.
#[tokio::test]
async fn the_thoughts_of_older_rounds_go_before_giving_up_and_the_last_one_stays() {
    counting("thoughts_test_turn");
    let round = |thought, n: i32| vec![FakeChunk::Reasoning(thought), FakeChunk::ToolCall { id: "a", name: "thoughts_test_turn", args: json!({ "n": n }) }];
    let model = FakeModel::new(vec![round("pensei-antes", 1), round("pensei-agora", 2), says("pronto")]).failing_with(2, too_long());
    let (_handle, signal) = TurnAbortHandle::new();
    assert_eq!(turn(&model, vec![], "thoughts_test_turn", signal).await.unwrap().text, "pronto");
    let last = model.requests.lock().unwrap()[3].clone();
    assert!(!last.contains("pensei-antes") && last.contains("pensei-agora"), "{last}");
}

/// Cutting the file in silence makes her answer about a contract she no longer sees.
#[tokio::test]
async fn a_pdf_that_does_not_fit_goes_last_and_leaves_a_note() {
    let model = (0..2).fold(FakeModel::new(vec![says("não coube")]), |model, at| model.failing_with(at, too_long()));
    let (_handle, signal) = TurnAbortHandle::new();
    let history = vec![Message::user("antiga".to_string())];
    let answer = open_documents::with_documents(Some("texto-do-pdf".into()), async {
        let asked = format!("olá\n\n{}", open_documents::prompt_block().unwrap());
        run_turn(model.model(), "system".into(), history, &asked, vec![], 6, None, None, None, signal, &NullObserver).await
    });
    assert_eq!(answer.await.unwrap().text, "não coube");
    let sent = model.requests.lock().unwrap();
    assert!(sent[1].contains("texto-do-pdf") && !sent[1].contains("antiga"));
    assert!(!sent[2].contains("texto-do-pdf") && sent[2].contains("did not fit this model"));
}
