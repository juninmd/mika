use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};

use async_trait::async_trait;
use rig_core::message::{ToolFunction, ToolName};
use serde_json::json;

use super::super::TurnAbortHandle;
use super::*;
use crate::modules::tools::{registry, ApprovalDecision, ApprovalHandler, ApprovalRequest, ApprovalScope, ToolDefinition, ToolHandler};

#[derive(Default)]
struct Events(Mutex<Vec<TurnEvent>>);

impl TurnObserver for Events {
    fn emit(&self, event: TurnEvent) {
        self.0.lock().unwrap().push(event);
    }
}

/// Counts the calls that finished; `delay` keeps one in flight long enough to be stopped.
struct Slow {
    finished: Arc<AtomicUsize>,
    delay: Duration,
}

#[async_trait]
impl ToolHandler for Slow {
    async fn call(&self, _args: Value) -> Result<Value, String> {
        tokio::time::sleep(self.delay).await;
        self.finished.fetch_add(1, Ordering::SeqCst);
        Ok(json!({ "success": true }))
    }
}

const STOPPED_TOOL: &str = "erases_test_step";

/// The registry is shared by the whole test process: approves only this file's tool, and denies the
/// rest exactly like a registry without a handler does.
struct ApprovesOnlyTheStoppedTool;

#[async_trait]
impl ApprovalHandler for ApprovesOnlyTheStoppedTool {
    async fn decide(&self, request: ApprovalRequest) -> Result<ApprovalDecision, String> {
        Ok(ApprovalDecision { approved: request.tool_name == STOPPED_TOOL, scope: ApprovalScope::Once })
    }
}

fn definition(name: &str) -> ToolDefinition {
    ToolDefinition { name: name.into(), description: None, input_schema: json!({ "type": "object" }), plugin_id: "test".into(), requires_window: false }
}

fn call(id: usize, name: &str) -> ToolCall {
    ToolCall::from_wire(format!("t{id}"), ToolFunction::new(ToolName::new(name).unwrap(), json!({ "n": id })))
}

async fn run_step(calls: &[ToolCall], name: &str, abort: &TurnAbortSignal, events: &Events) -> Result<ToolStep, TurnError> {
    let state = TurnState { catalog: &LazyCatalog::new(vec![]), succeeded: &mut HashMap::new() };
    run(calls, &[name.to_string()], state, abort, events, Duration::from_secs(5)).await
}

/// `maxToolSteps` caps rounds, not calls: a small model asking for 40 tools in ONE round ran all 40.
/// The excess never runs, and each skipped call still gets an answer (providers reject a call
/// without a result) that is not counted as the tool being broken.
#[tokio::test]
async fn a_round_runs_at_most_the_cap_and_answers_the_calls_it_skipped() {
    let name = "flood_test_step";
    let finished = Arc::new(AtomicUsize::new(0));
    registry().register(definition(name), Arc::new(Slow { finished: Arc::clone(&finished), delay: Duration::ZERO }));
    let calls: Vec<ToolCall> = (0..40).map(|id| call(id, name)).collect();
    let (_handle, signal) = TurnAbortHandle::new();
    let events = Events::default();

    let step = run_step(&calls, name, &signal, &events).await.unwrap();

    assert_eq!(finished.load(Ordering::SeqCst), 8);
    assert_eq!((step.calls.len(), step.results.len(), step.executed.len()), (40, 40, 8));
    let shown = events.0.lock().unwrap().iter().filter(|event| matches!(event, TurnEvent::ToolCallStarted { .. })).count();
    assert_eq!(shown, 8, "a skipped call is not shown as something she did");
    assert!(!failure_tracker::failure_tracker().is_blocked(name));
}

async fn stop_midway(name: &'static str) -> Value {
    let (handle, signal) = TurnAbortHandle::new();
    let events = Events::default();
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(50)).await;
        handle.abort();
    });
    let outcome = run_step(&[call(1, name)], name, &signal, &events).await;
    assert!(matches!(outcome, Err(TurnError::Aborted)));
    let events = events.0.into_inner().unwrap();
    events
        .into_iter()
        .find_map(|event| match event {
            TurnEvent::ToolCallFinished { ok: false, result, .. } => Some(result),
            _ => None,
        })
        .expect("the stopped call is reported")
}

/// Stopping does not interrupt an approved destructive action, yet it was reported as "cancelled":
/// the user believed nothing had been erased.
#[tokio::test]
async fn stopping_says_when_the_action_was_not_interrupted() {
    registry().set_approval_handler(Arc::new(ApprovesOnlyTheStoppedTool));
    let finished = Arc::new(AtomicUsize::new(0));
    let handler = || Arc::new(Slow { finished: Arc::clone(&finished), delay: Duration::from_millis(200) });
    registry().register_destructive(definition(STOPPED_TOOL), handler());

    let result = stop_midway(STOPPED_TOOL).await;
    assert_eq!(result["stillRunning"], json!(true), "{result}");
    assert_ne!(result["error"], json!("cancelled"), "{result}");
    tokio::time::sleep(Duration::from_millis(400)).await;
    assert_eq!(finished.load(Ordering::SeqCst), 1, "the action really went on after the stop");

    registry().register(definition("reads_test_step"), handler());
    let result = stop_midway("reads_test_step").await;
    assert_eq!(result, json!({ "success": false, "error": "cancelled" }));
    tokio::time::sleep(Duration::from_millis(400)).await;
    assert_eq!(finished.load(Ordering::SeqCst), 1, "a plain read is really dropped");
}

/// Four calls must be inside at once before any may leave, so one at a time never finishes.
struct Together {
    door: tokio::sync::Barrier,
    running: AtomicUsize,
    most: AtomicUsize,
}

#[async_trait]
impl ToolHandler for Together {
    async fn call(&self, args: Value) -> Result<Value, String> {
        self.most.fetch_max(self.running.fetch_add(1, Ordering::SeqCst) + 1, Ordering::SeqCst);
        self.door.wait().await;
        // The first one is the slowest: finishing order is not the order asked.
        tokio::time::sleep(Duration::from_millis(40 - 10 * (args["n"].as_u64().unwrap_or(0) % 4))).await;
        self.running.fetch_sub(1, Ordering::SeqCst);
        Ok(json!({ "success": true, "n": args["n"] }))
    }
}

fn action_call(id: usize, name: &str, args: Value) -> ToolCall {
    ToolCall::from_wire(format!("t{id}"), ToolFunction::new(ToolName::new(name).unwrap(), args))
}

/// Three searches in a row used to take the sum of the three. The answers keep the order asked, whoever
/// finishes first: a provider matches them by position as well as by id. `routine` is the app's own
/// name, so the policy that decides is the real one.
#[tokio::test]
async fn neighbouring_reads_run_together_and_answer_in_the_order_asked() {
    let handler = Arc::new(Together { door: tokio::sync::Barrier::new(4), running: AtomicUsize::new(0), most: AtomicUsize::new(0) });
    registry().register(definition("routine"), handler.clone() as Arc<dyn ToolHandler>);
    let calls: Vec<ToolCall> = (0..8).map(|n| action_call(n, "routine", json!({ "action": "list", "n": n }))).collect();
    let (_handle, signal) = TurnAbortHandle::new();
    let events = Events::default();
    let step = tokio::time::timeout(Duration::from_secs(20), run_step(&calls, "routine", &signal, &events)).await.expect("one at a time").unwrap();

    assert_eq!(handler.most.load(Ordering::SeqCst), 4, "together, but never more than four");
    let events = events.0.into_inner().unwrap();
    let answered: Vec<u64> = events.iter().filter_map(|event| if let TurnEvent::ToolCallFinished { result, .. } = event { result["n"].as_u64() } else { None }).collect();
    assert_eq!(answered, [0, 1, 2, 3, 4, 5, 6, 7]);
    assert_eq!((step.calls.len(), step.results.len()), (8, 8));
}

fn batch_sizes(calls: &[(&str, Value)]) -> Vec<usize> {
    let calls: Vec<ToolCall> = calls.iter().enumerate().map(|(id, (name, args))| action_call(id, name, args.clone())).collect();
    batches(&calls).iter().map(|batch| batch.len()).collect()
}

/// `needs satisfy` changes something: it must see what came before it, and what comes after must see it.
#[test]
fn an_action_never_runs_beside_the_reads_around_it() {
    let needs = |action: &str| ("needs", json!({ "action": action }));
    assert_eq!(batch_sizes(&[needs("get"), ("habits", json!({ "action": "get" })), needs("satisfy"), needs("get")]), [2, 1, 1]);
}

/// In a batch of its own, the repeated read answers with the first result instead of running again.
#[test]
fn the_same_read_asked_twice_does_not_run_beside_itself() {
    let habits = || ("habits", json!({ "action": "get" }));
    assert_eq!(batch_sizes(&[habits(), habits()]), [1, 1]);
}

/// The risk that depends on the arguments wins over the list of reads: this one opens a game.
#[test]
fn a_read_that_asks_the_user_does_not_run_beside_others() {
    use super::super::read_calls::runs_beside_others;
    assert!(runs_beside_others("steam", &json!({ "action": "library", "mode": "list" })));
    assert!(!runs_beside_others("steam", &json!({ "action": "library", "mode": "open" })));
    assert!(!runs_beside_others("web", &json!({ "action": "search", "query": "a".repeat(300) })), "looks like data being sent out");
    assert!(!runs_beside_others("mcp_files_read", &json!({ "action": "read" })));
}

struct WantsNotation;

#[async_trait]
impl ToolHandler for WantsNotation {
    async fn call(&self, args: Value) -> Result<Value, String> {
        args.get("notation").map(|_| json!({ "success": true })).ok_or_else(|| "missing notation".to_string())
    }
}

/// A small model calls a tool it read only the name of and guesses the arguments. The error alone left it
/// guessing until the rounds ran out: now the failure brings the parameters along.
#[tokio::test]
async fn a_tool_called_blind_shows_its_parameters_when_it_fails() {
    let name = "blind_call_test_step";
    registry().register(definition(name), Arc::new(WantsNotation));
    let offered = |name: &str| rig_core::completion::ToolDefinition::new(ToolName::new(name).unwrap(), "Rolls dice.", json!({ "type": "object", "required": ["notation"] }));
    let catalog = LazyCatalog::new(vec![offered(CATALOG_TOOL), offered(name)]);
    let (_handle, signal) = TurnAbortHandle::new();

    let state = TurnState { catalog: &catalog, succeeded: &mut HashMap::new() };
    let calls = [action_call(1, name, json!({ "faces": "20" }))];
    let step = run(&calls, &[name.to_string()], state, &signal, &Events::default(), Duration::from_secs(5)).await.unwrap();

    let answer = serde_json::to_string(&step.results).unwrap();
    assert!(answer.contains("missing notation") && answer.contains("follow the parameters") && answer.contains("required"), "{answer}");
}

/// A tool that keeps failing is off, also through the catalog, where leaving the list does not hide it.
#[tokio::test]
async fn a_blocked_tool_does_not_run_through_the_catalog() {
    let name = "blocked_through_catalog_test_step";
    registry().register(definition(name), Arc::new(WantsNotation));
    (0..3).for_each(|_| drop(failure_tracker::failure_tracker().record_failure(name)));
    let offered = |name: &str| rig_core::completion::ToolDefinition::new(ToolName::new(name).unwrap(), "Rolls dice.", json!({ "type": "object" }));
    let catalog = LazyCatalog::new(vec![offered(CATALOG_TOOL), offered(name)]);
    let (_handle, signal) = TurnAbortHandle::new();
    let state = TurnState { catalog: &catalog, succeeded: &mut HashMap::new() };
    let calls = [action_call(1, CATALOG_TOOL, json!({ "action": "call", "names": [name], "arguments": "{\"notation\":\"1d20\"}" }))];
    let step = run(&calls, &[name.to_string()], state, &signal, &Events::default(), Duration::from_secs(5)).await.unwrap();
    let answer = serde_json::to_string(&step.results).unwrap();
    assert!(answer.contains("nothing was run"), "{answer}");
}

/// Slips with the catalog itself must not take it away, and every tool behind it.
#[tokio::test]
async fn bad_catalog_calls_never_block_the_catalog() {
    let catalog = LazyCatalog::new(vec![rig_core::completion::ToolDefinition::new(ToolName::new(CATALOG_TOOL).unwrap(), "", json!({ "type": "object" }))]);
    let (_handle, signal) = TurnAbortHandle::new();
    for _ in 0..4 {
        let state = TurnState { catalog: &catalog, succeeded: &mut HashMap::new() };
        let calls = [action_call(1, CATALOG_TOOL, json!({ "action": "nope" }))];
        run(&calls, &[CATALOG_TOOL.to_string()], state, &signal, &Events::default(), Duration::from_secs(5)).await.unwrap();
    }
    assert!(!failure_tracker::failure_tracker().is_blocked(CATALOG_TOOL));
}

/// Run through the catalog, a tool is shown and limited under its own name, while the provider gets back the call
/// it made: a result for a name it did not call is refused.
#[tokio::test]
async fn a_tool_run_through_the_catalog_keeps_the_call_the_model_made() {
    let name = "through_catalog_test_step";
    registry().register(definition(name), Arc::new(WantsNotation));
    let (_handle, signal) = TurnAbortHandle::new();
    let events = Events::default();
    let through = |id, arguments: Value| action_call(id, CATALOG_TOOL, json!({ "action": "call", "name": name, "arguments": arguments }));
    let calls = [through(1, json!("{\"notation\": \"2d6\"}")), through(2, json!({ "notation": "1d20" })), through(3, json!("{\"notation\": \"2d"))];

    let state = TurnState { catalog: &LazyCatalog::new(vec![]), succeeded: &mut HashMap::new() };
    let step = run(&calls, &[name.to_string(), CATALOG_TOOL.to_string()], state, &signal, &events, Duration::from_secs(5)).await.unwrap();

    assert_eq!(step.calls, calls.map(AssistantContent::ToolCall));
    let answers: Vec<String> = step.results.iter().map(|result| serde_json::to_string(result).unwrap()).collect();
    assert!(answers.iter().all(|answer| answer.contains(CATALOG_TOOL)), "{answers:?}");
    assert!(answers[2].contains("cut off"), "{answers:?}");
    let finished: Vec<(String, bool)> = events.0.lock().unwrap().iter().filter_map(|event| match event {
        TurnEvent::ToolCallFinished { name, ok, .. } => Some((name.clone(), *ok)),
        _ => None,
    }).collect();
    assert_eq!(finished, [(name.to_string(), true), (name.to_string(), true), (name.to_string(), false)]);
}

/// Hidden behind the catalog, a tool this turn did not offer is still refused.
#[tokio::test]
async fn the_catalog_does_not_run_what_the_turn_did_not_offer() {
    let (_handle, signal) = TurnAbortHandle::new();
    let calls = [action_call(1, CATALOG_TOOL, json!({ "action": "call", "name": "delegate", "arguments": "{}" }))];
    let step = run_step(&calls, CATALOG_TOOL, &signal, &Events::default()).await.unwrap();
    assert!(serde_json::to_string(&step.results).unwrap().contains("not available in this turn"));
}

/// "Launch" and then "launch" opened two calculators.
#[test]
fn the_same_call_written_another_way_has_the_same_key() {
    const NAME: &str = "same_call_test_turn";
    let schema = json!({ "type": "object", "properties": { "action": { "type": "string", "enum": ["launch"] }, "times": { "type": "integer" } } });
    crate::modules::tools::registry().register(ToolDefinition { input_schema: schema, ..definition(NAME) }, Arc::new(Slow { finished: Arc::default(), delay: Duration::ZERO }));
    let key = |args: Value| call_key(&repaired(action_call(1, NAME, args)));
    assert_eq!(key(json!({ "action": "Launch", "times": "1" })), key(json!({ "action": "launch", "times": 1 })));
}
