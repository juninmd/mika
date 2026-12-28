//! What ends a turn that has a goal, and what sends her back to work.

use std::collections::VecDeque;

use rig_core::message::{ToolCall, ToolFunction, ToolName, ToolResult};

use super::*;

fn call(id: &str, args: Value) -> Message {
    let function = ToolFunction::new(ToolName::new("web").unwrap(), args);
    Message::from(vec![AssistantContent::ToolCall(ToolCall::from_wire(id, function))])
}

fn result(call: &Message, text: &str) -> Message {
    let Message::Assistant(said) = call else { unreachable!() };
    let AssistantContent::ToolCall(call) = &said.content[0] else { unreachable!() };
    let content = vec![ToolResultContent::text(text)];
    Message::User { content: vec![UserContent::ToolResult(ToolResult { call: call.id.clone(), name: call.function.name.clone(), content, is_error: false })] }
}

fn worked(calls: usize) -> Vec<Message> {
    (0..calls).flat_map(|n| {
        let call = call(&format!("c{n}"), json!({ "query": format!("busca {n}") }));
        let answered = result(&call, &format!("resultado {n}"));
        [call, answered]
    }).collect()
}

/// Answers each review with the next of `replies` and keeps what it was shown.
fn judging(replies: &[&str]) -> (Reviewer, Arc<Mutex<Vec<String>>>) {
    let shown = Arc::new(Mutex::new(Vec::new()));
    let replies = Mutex::new(replies.iter().map(ToString::to_string).collect::<VecDeque<_>>());
    let seen = Arc::clone(&shown);
    let reviewer: Reviewer = Arc::new(move |evidence| {
        seen.lock().unwrap().push(evidence);
        let reply = replies.lock().unwrap().pop_front().ok_or_else(|| "no model".to_string());
        Box::pin(async move { reply })
    });
    (reviewer, shown)
}

/// As in a real turn: from the task of a tool.
async fn a_tool_sets(goal: &'static str) -> bool {
    tokio::spawn(carried(async move { set(goal) })).await.unwrap()
}

const GO_ON: &str = r#"```json
{"verdict":"continue","reason":"falta o preço","next":"abrir a loja"}
```"#;

#[tokio::test]
async fn only_a_turn_with_a_goal_pays_for_a_review() {
    let (_handle, abort) = super::super::TurnAbortHandle::new();
    let (reviewer, shown) = judging(&[GO_ON]);
    pursuing("oi".into(), reviewer, async {
        assert_eq!(review("oi!", &worked(1), &abort).await, Next::End);
    })
    .await;
    assert!(shown.lock().unwrap().is_empty());
    assert!(!set("nada"), "nobody reviews a background task");
}

#[tokio::test]
async fn she_goes_on_with_what_is_missing_until_it_is_met() {
    let (_handle, abort) = super::super::TurnAbortHandle::new();
    let (reviewer, shown) = judging(&[GO_ON, r#"{"verdict":"done","reason":"o preço apareceu"}"#]);
    pursuing("acha o preço e não para até achar".into(), reviewer, async {
        assert!(a_tool_sets("o preço da loja").await);
        let Next::Continue(notice) = review("Achei!", &worked(1), &abort).await else { panic!("her word is not evidence") };
        assert!(notice.contains("falta o preço") && notice.contains("abrir a loja"));
        assert!(!a_tool_sets("qualquer preço").await, "she cannot make it easier");
        assert_eq!(review("Achei mesmo.", &worked(2), &abort).await, Next::End);
        assert_eq!(review("E mais isto.", &worked(3), &abort).await, Next::End);
    })
    .await;
    let shown = shown.lock().unwrap();
    assert_eq!(shown.len(), 2, "a goal that was met is not reviewed again");
    let evidence: Value = serde_json::from_str(&shown[1]).unwrap();
    assert_eq!(evidence["goal"], "o preço da loja");
    assert_eq!(evidence["user_said"], json!(["acha o preço e não para até achar"]));
    assert_eq!(evidence["work"][1], json!({ "tool": "web", "arguments": { "query": "busca 1" }, "result": "resultado 1" }));
}

/// Without these a model that cannot do it, or a reviewer that is never happy, spends money until someone notices.
#[tokio::test]
async fn it_stops_when_nothing_new_was_done_or_the_limit_is_reached() {
    let (_handle, abort) = super::super::TurnAbortHandle::new();
    let (reviewer, _) = judging(&[GO_ON, GO_ON]);
    pursuing("x".into(), reviewer, async {
        a_tool_sets("x").await;
        assert!(matches!(review("a", &worked(1), &abort).await, Next::Continue(_)));
        assert!(matches!(review("b", &worked(1), &abort).await, Next::GiveUp(notice) if notice.contains("falta o preço")));
    })
    .await;
    let (reviewer, _) = judging(&[GO_ON; MAX_REVIEWS + 1]);
    pursuing("x".into(), reviewer, async {
        a_tool_sets("x").await;
        for calls in 1..MAX_REVIEWS {
            assert!(matches!(review("a", &worked(calls), &abort).await, Next::Continue(_)), "review {calls}");
        }
        assert!(matches!(review("a", &worked(MAX_REVIEWS), &abort).await, Next::GiveUp(_)));
        assert_eq!(review("a", &worked(MAX_REVIEWS + 1), &abort).await, Next::End);
    })
    .await;
}

#[tokio::test]
async fn a_review_that_cannot_be_read_ends_the_turn_with_the_answer_she_gave() {
    let (_handle, abort) = super::super::TurnAbortHandle::new();
    for replies in [&["parece pronto"][..], &[r#"{"verdict":"maybe"}"#], &[], &[r#"{"verdict":"blocked","reason":"precisa da senha"}"#]] {
        let (reviewer, _) = judging(replies);
        pursuing("x".into(), reviewer, async {
            a_tool_sets("x").await;
            assert_eq!(review("a", &worked(1), &abort).await, Next::End, "{replies:?}");
        })
        .await;
    }
}

/// The proof is in the last steps, and a password in one of them is not for the reviewer.
#[test]
fn a_long_work_keeps_its_end_and_no_secret() {
    let mut turn = worked(60);
    let last = call("last", json!({ "text": "token=hunter2hunter2" }));
    for message in &mut turn {
        if let Message::User { content } = message {
            if let UserContent::ToolResult(result) = &mut content[0] {
                result.content = vec![ToolResultContent::text("x".repeat(3_000))];
            }
        }
    }
    turn.extend([last.clone(), result(&last, "pronto")]);
    let evidence = evidence("g", "minha senha: token=hunter2hunter2", &work(&turn), "feito");
    assert!(evidence.chars().count() < WORK_CHARS + 4_000);
    assert!(evidence.contains("\"result\":\"pronto\""));
    assert!(!evidence.contains("hunter2"));
    let read: Value = serde_json::from_str(&evidence).unwrap();
    assert!(read["earlier_steps_left_out"].as_u64().unwrap() > 40);
}

/// Tools answer in JSON; an empty result in its place made every goal look unproven.
#[test]
fn the_reviewer_reads_what_a_tool_returned() {
    let returning = |value: Value| {
        let call = call("c", json!({}));
        let mut answered = result(&call, "");
        let Message::User { content } = &mut answered else { unreachable!() };
        let UserContent::ToolResult(result) = &mut content[0] else { unreachable!() };
        result.content = vec![ToolResultContent::json(value)];
        work(&[call, answered]).remove(0)["result"].take()
    };
    assert_eq!(returning(json!({ "success": true, "data": { "result": 391 } }))["data"]["result"], 391);
    let rows: Vec<Value> = (0..5_000).map(|n| json!({ "row": n })).collect();
    assert!(returning(json!(rows)).as_str().unwrap().chars().count() < RESULT_CHARS + 20);
}
