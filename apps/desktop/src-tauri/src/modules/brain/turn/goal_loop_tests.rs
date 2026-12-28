//! A goal inside the real loop: who is reviewed, when, and with how many steps left.

use super::*;
use crate::modules::brain::turn::goal::{carried, pursuing, set, Reviewer};

const DONE: &str = r#"{"verdict":"done","reason":"ok"}"#;
const GO_ON: &str = r#"{"verdict":"continue","reason":"falta","next":"seguir"}"#;

fn clock(id: &'static str) -> Vec<FakeChunk> {
    vec![FakeChunk::ToolCall { id, name: "get_time_test_turn", args: json!({ "round": id }) }]
}

fn register_clock() {
    crate::modules::tools::registry().register(
        crate::modules::tools::ToolDefinition { name: "get_time_test_turn".into(), description: None, input_schema: json!({ "type": "object" }), plugin_id: "test".into(), requires_window: false },
        Arc::new(FixedTimeTool),
    );
}

/// The reviewer is a turn of its own, as in production, so whatever it inherits shows up here.
fn reviewing(replies: &[&'static str]) -> (Reviewer, FakeModel) {
    let model = FakeModel::new(replies.iter().map(|reply| vec![FakeChunk::Text(reply)]).collect());
    let judge = model.clone();
    let reviewer: Reviewer = Arc::new(move |_| {
        let judge = judge.clone();
        Box::pin(async move { run(judge, 1).await.0.map(|turn| turn.text).map_err(|error| error.to_string()) })
    });
    (reviewer, model)
}

async fn pursue(script: Vec<Vec<FakeChunk>>, max_steps: u32, replies: &[&'static str]) -> (String, FakeModel, FakeModel) {
    register_clock();
    let (reviewer, judge) = reviewing(replies);
    let model = FakeModel::new(script);
    let turn = pursuing("não para até saber".into(), reviewer, async {
        tokio::spawn(carried(async { set("saber a hora") })).await.unwrap();
        plugin_stop::allow(async { run(model.clone(), max_steps).await.0 }).await
    });
    let text = tokio::time::timeout(Duration::from_secs(20), turn).await.expect("the turn ends").unwrap().text;
    (text, model, judge)
}

/// Defect: the review ran inside the turn it was judging, so its own end asked for a review, and so on.
#[tokio::test]
async fn a_review_is_not_reviewed_and_says_nothing_to_the_user() {
    let script = vec![clock("1"), vec![FakeChunk::Text("Acho que sei.")], clock("2"), vec![FakeChunk::Text("Agora sei.")]];
    let (text, _, judge) = pursue(script, 6, &[GO_ON, DONE]).await;
    assert_eq!(text, "Acho que sei.\n\nAgora sei.");
    assert_eq!(judge.call_count(), 2);
}

/// Defect: a long task hit the limit of steps and stopped without anyone checking the goal.
#[tokio::test]
async fn running_out_of_steps_is_a_review_and_not_the_end() {
    let script = vec![clock("1"), clock("2"), clock("3"), vec![FakeChunk::Text("São dez horas.")]];
    let (text, model, judge) = pursue(script, 2, &[GO_ON, DONE]).await;
    assert_eq!(text, "São dez horas.");
    assert_eq!(judge.call_count(), 2);
    assert!(model.tool_counts.lock().unwrap().iter().all(|offered| *offered > 0), "still working, not wrapping up");
}
