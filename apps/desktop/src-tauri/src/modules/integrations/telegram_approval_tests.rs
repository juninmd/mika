use super::*;

fn settings(approvals: bool) -> BridgeSettings {
    BridgeSettings { enabled: true, token: "t".into(), allowed: vec!["42".into(), "7".into()], approvals }
}

fn asked() -> Vec<Waiting> {
    vec![Waiting { secret: "s3".into(), chat_id: "42".into(), tool_call_id: "call-1".into(), answer: None }]
}

fn press(from: &str, chat_id: &str, data: &str) -> Press {
    Press { id: "q".into(), from: from.into(), chat_id: chat_id.into(), data: data.into() }
}

#[test]
fn the_person_being_answered_decides_once() {
    let mut waiting = asked();
    assert_eq!(verdict(&settings(true), &mut waiting, &press("42", "42", "allow:s3")), Some(("call-1".into(), true)));
    assert_eq!(verdict(&settings(true), &mut waiting, &press("42", "42", "deny:s3")), None, "the second tap changes nothing");
    assert_eq!(verdict(&settings(true), &mut asked(), &press("42", "42", "deny:s3")), Some(("call-1".into(), false)));
}

#[test]
fn nobody_else_can_answer() {
    let cases = [
        (settings(false), press("42", "42", "allow:s3"), "the owner did not turn it on"),
        (settings(true), press("7", "7", "allow:s3"), "allowed to talk, but this is someone else's request"),
        (settings(true), press("7", "42", "allow:s3"), "someone else in that chat"),
        (settings(true), press("42", "42", "allow:old"), "a button of an old message"),
        (settings(true), press("42", "42", "always:s3"), "only once can be granted from afar"),
        (BridgeSettings { allowed: vec!["7".into()], ..settings(true) }, press("42", "42", "allow:s3"), "taken off the list meanwhile"),
    ];
    for (settings, press, why) in cases {
        let mut waiting = asked();
        assert_eq!(verdict(&settings, &mut waiting, &press), None, "{why}");
        assert_eq!(waiting[0].answer, None, "{why}");
    }
}

fn message(can_be_undone: bool, args: Value) -> PhoneMessage {
    let request = ApprovalRequest { tool_call_id: "call-1".into(), tool_name: "desktop".into(), args, suggest_always: true, can_deny_always: true, critical: false, can_be_undone };
    PhoneMessage { asker: Asker { token: "t".into(), chat_id: "42".into() }, locale: "pt-BR".into(), secret: "s3".into(), request }
}

#[test]
fn only_what_is_known_to_have_a_way_back_has_buttons() {
    let args = json!({ "action": "launch", "target": "steam" });
    let body = message(false, args.clone()).body(None, None);
    assert!(body.get("reply_markup").is_none());
    assert!(body["text"].as_str().unwrap().contains("steam"));
    assert_eq!(message(true, args).body(None, None)["reply_markup"]["inline_keyboard"][0].as_array().unwrap().len(), 2);
}

#[test]
fn a_command_that_does_not_fit_in_the_message_is_not_approved_from_there() {
    let body = message(true, json!({ "text": format!("{} rm -rf ~", "a".repeat(ARGUMENT_CHARS)) })).body(None, None);
    assert!(body.get("reply_markup").is_none(), "the end of the command is out of sight");
}

/// Telegram's servers read the message.
#[test]
fn a_secret_in_the_arguments_does_not_leave_the_computer() {
    let key = ["sk", "proj", "abcdefghijklmnopqrstuvwxyz0123456789ABCD"].join("-");
    let body = message(true, json!({ "text": format!("a chave é {key}") })).body(None, None);
    assert!(!body.to_string().contains(&key), "{body}");
}

#[test]
fn a_tap_is_read_from_an_update() {
    let update = json!({ "update_id": 9, "callback_query": { "id": "q", "from": { "id": 42 }, "message": { "chat": { "id": 42 } }, "data": "allow:s3" } });
    assert_eq!(press_in(&update), Some(press("42", "42", "allow:s3")));
    assert_eq!(press_in(&json!({ "update_id": 9, "message": {} })), None);
}

#[test]
fn only_a_private_chat_with_the_setting_on_gets_her_requests() {
    let message = |private| Incoming { update_id: 1, chat_id: "42".into(), text: Some("abre a steam".into()), private, press: None };
    assert!(asker_of(&settings(false), &message(true)).is_none());
    assert!(asker_of(&settings(true), &message(false)).is_none(), "in a group anybody could tap");
    assert_eq!(asker_of(&settings(true), &message(true)).map(|asker| asker.chat_id), Some("42".into()));
}

/// The owner back at the computer, or a code agent, asks for something while she answers the phone.
#[tokio::test]
async fn a_request_of_another_turn_does_not_go_to_the_phone() {
    let message = Incoming { update_id: 1, chat_id: "42".into(), text: Some("abre a steam".into()), private: true, press: None };
    let here = || ASKER.try_with(|asker| asker.chat_id.clone()).ok();
    let (tool, other) = answering(&settings(true), &message, async {
        let tool = tokio::spawn(carried(async move { here() })).await.unwrap();
        (tool, tokio::spawn(async move { here() }).await.unwrap())
    })
    .await;
    assert_eq!((tool, other), (Some("42".into()), None));
}
