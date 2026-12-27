use super::super::package;
use super::super::test_support::{schema, Temp};
use super::*;

/// Um plugin real em disco: cada par (evento, saída) vira um script executado de verdade.
fn plugin(temp: &Temp, hooks: &[(&str, &str)]) -> Active {
    temp.manifest("1.1.0");
    let mut config = Map::new();
    for (event, output) in hooks {
        temp.hook(event, output);
        config.insert(event.to_string(), json!([{ "command": format!("./hooks/{event}") }]));
    }
    temp.json("hooks.json", &json!({ "$schema": schema("1.1.0", "hooks"), "hooks": config }));
    let package = package::load(&temp.plugin(), &temp.data()).unwrap();
    assert!(package.issues.is_empty(), "{:?}", package.issues);
    Active { name: "demo".into(), title: "Demo".into(), roots: package.roots, hooks: package.hooks }
}

fn received(temp: &Temp, event: &str) -> Value {
    serde_json::from_str(&std::fs::read_to_string(temp.data().join(format!("{event}.json"))).unwrap()).unwrap()
}

fn tool_call() -> Map<String, Value> {
    fields(json!({ "tool_use_id": "t1", "tool_name": "web", "tool_input": { "action": "search" } }))
}

#[tokio::test]
async fn the_session_starts_once_and_its_context_stays_for_every_request() {
    let temp = Temp::new();
    let engine = Engine::new(vec![plugin(&temp, &[("SessionStart", r#"{"additional_context":"regra"}"#), ("UserPromptSubmit", "")])]);
    assert_eq!(engine.submit("oi").await, Submission::Proceed(vec!["Demo: regra".into()]));
    std::fs::remove_file(temp.data().join("SessionStart.json")).unwrap();
    assert_eq!(engine.submit("de novo").await, Submission::Proceed(vec!["Demo: regra".into()]));
    assert!(!temp.data().join("SessionStart.json").exists(), "não roda de novo na mesma sessão");

    let input = received(&temp, "UserPromptSubmit");
    assert_eq!((input["hook_event_name"].as_str(), input["prompt"].as_str()), (Some("UserPromptSubmit"), Some("de novo")));
    assert!(!input["session_id"].as_str().unwrap().is_empty());
    assert!(std::path::Path::new(input["cwd"].as_str().unwrap()).is_absolute());
    assert_eq!(input.as_object().unwrap().len(), 4, "só campos que a spec define");
}

#[tokio::test]
async fn a_denied_prompt_carries_the_reason_and_no_context() {
    let (blocker, helper) = (Temp::new(), Temp::new());
    let engine = Engine::new(vec![
        plugin(&helper, &[("UserPromptSubmit", r#"{"additional_context":"ajuda"}"#)]),
        plugin(&blocker, &[("UserPromptSubmit", r#"{"decision":"deny","reason":"sem senha aqui"}"#)]),
    ]);
    assert_eq!(engine.submit("x").await, Submission::Denied("Demo: sem senha aqui".into()));
}

#[tokio::test]
async fn deny_wins_over_allow_and_every_handler_sees_the_same_call() {
    let (yes, no) = (Temp::new(), Temp::new());
    let engine = Engine::new(vec![
        plugin(&yes, &[("PreToolUse", r#"{"decision":"allow"}"#)]),
        plugin(&no, &[("PreToolUse", r#"{"decision":"deny","reason":"não"}"#)]),
    ]);
    assert_eq!(engine.before_tool(&tool_call()).await, Some("Demo: não".into()));
    assert_eq!(received(&yes, "PreToolUse"), received(&no, "PreToolUse"));
    assert_eq!(received(&no, "PreToolUse")["tool_input"], json!({ "action": "search" }));
}

/// Um hook quebrado não decide nada, não derruba a conversa e aparece na tela.
#[tokio::test]
async fn a_broken_hook_is_reported_and_decides_nothing() {
    let temp = Temp::new();
    let engine = Engine::new(vec![plugin(&temp, &[("PreToolUse", r#"{"decision":"maybe"}"#), ("UserPromptSubmit", "{}")])]);
    assert_eq!(engine.before_tool(&tool_call()).await, None);
    assert_eq!(engine.failures()["demo"].event, "PreToolUse");
    assert_eq!(engine.submit("oi").await, Submission::Proceed(vec![]));
    assert_eq!(engine.failures()["demo"].event, "UserPromptSubmit");
}

#[tokio::test]
async fn stop_asks_to_continue_and_tells_whether_it_already_did() {
    let temp = Temp::new();
    let engine = Engine::new(vec![plugin(&temp, &[("Stop", r#"{"decision":"continue","reason":"falta testar"}"#)])]);
    assert_eq!(engine.stop(true).await, ["Demo: falta testar"]);
    assert_eq!(received(&temp, "Stop")["continuation_active"], json!(true));
}

#[test]
fn output_schemas_are_closed_per_event() {
    let ok = |event, value: Value| answer(event, &value).is_ok();
    assert!(ok(Event::PreToolUse, json!({ "decision": "allow" })));
    for (event, value) in [
        (Event::PreToolUse, json!({ "decision": "allow", "reason": "x" })),
        (Event::PreToolUse, json!({ "decision": "deny" })),
        (Event::PreToolUse, json!({ "decision": "deny", "reason": "" })),
        (Event::PreToolUse, json!({ "additional_context": "x" })),
        (Event::UserPromptSubmit, json!({ "decision": "allow" })),
        (Event::UserPromptSubmit, json!({ "additional_context": "x", "decision": "deny" })),
        (Event::PostToolUse, json!({ "decision": "deny", "reason": "x" })),
        (Event::Stop, json!({ "decision": "deny", "reason": "x" })),
        (Event::SessionStart, json!({})),
        (Event::SessionStart, json!([])),
    ] {
        assert!(!ok(event, value.clone()), "{event:?} {value}");
    }
}
