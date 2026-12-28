use super::*;

const BASIC: &str = "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json";

fn create(id: &str) -> Value {
    json!({ "version": "1.0", "createSurface": { "surfaceId": id, "catalogId": BASIC } })
}

fn title(id: &str) -> Value {
    json!({ "version": "1.0", "updateComponents": { "surfaceId": id, "components": [{ "id": "root", "component": "Text", "text": { "@path": "/title" } }] } })
}

fn data(id: &str, path: &str, value: Value) -> Value {
    json!({ "version": "1.0", "updateDataModel": { "surfaceId": id, "path": path, "value": value } })
}

fn recipe(value: &str) -> Delivery {
    Delivery { server: "kitchen".into(), templates: vec![create("recipe"), title("recipe")], messages: vec![data("recipe", "/", json!({ "title": value }))], data: None }
}

fn sent(messages: Vec<Value>) -> Delivery {
    Delivery { server: "kitchen".into(), messages, ..Delivery::default() }
}

#[test]
fn a_layout_and_the_data_of_the_call_become_one_card() {
    let mut board = Board::default();
    let (messages, result) = apply(&mut board, recipe("Salmão"));
    assert_eq!(result, Ok(()));
    assert_eq!(messages.len(), 1, "drawn once, with everything in it: {messages:?}");
    assert_eq!(messages[0]["createSurface"]["surfaceId"], "mcp:kitchen:recipe");
    assert_eq!(messages[0]["createSurface"]["dataModel"]["title"], "Salmão");
    assert_eq!(board.origins()["mcp:kitchen:recipe"]["server"], "kitchen");
}

/// The specification: the same template on a card that is up must be skipped, or what the owner typed in
/// it would be lost on every call.
#[test]
fn the_same_layout_again_only_sends_the_new_data() {
    let mut board = Board::default();
    apply(&mut board, recipe("Salmão")).1.unwrap();
    let (messages, _) = apply(&mut board, recipe("Bolo"));
    assert_eq!(messages, [data("mcp:kitchen:recipe", "/", json!({ "title": "Bolo" }))]);
    assert_eq!(board.snapshot()[0]["createSurface"]["dataModel"]["title"], "Bolo", "a window that opens late has it too");

    let mut changed = recipe("Bolo");
    changed.templates[1]["updateComponents"]["components"][0]["text"] = json!("outra");
    let (messages, _) = apply(&mut board, Delivery { messages: Vec::new(), ..changed });
    assert_eq!(messages.len(), 2, "another layout: the card is drawn again");
    assert_eq!(messages[1]["createSurface"]["dataModel"]["title"], "Bolo", "with what was on it");
}

#[test]
fn a_server_cannot_touch_what_is_not_its_own() {
    let mut board = Board::default();
    apply(&mut board, recipe("Salmão")).1.unwrap();
    let intruder = |message: Value| Delivery { server: "other".into(), messages: vec![message], ..Delivery::default() };
    for message in [data("recipe", "/title", json!("x")), data("mcp:kitchen:recipe", "/title", json!("x")), json!({ "deleteSurface": { "surfaceId": "recipe" } })] {
        let (messages, result) = apply(&mut board, intruder(message.clone()));
        assert!(messages.is_empty() && result.is_err(), "{message}");
    }
    assert_eq!(board.snapshot()[0]["createSurface"]["dataModel"]["title"], "Salmão");
}

/// Each would be a card that is wrong, dangerous or not there; the reason goes to the model.
#[test]
fn what_cannot_be_shown_is_refused_with_the_reason() {
    let with = |component: Value| {
        vec![json!({ "createSurface": { "surfaceId": "a", "catalogId": BASIC, "components": [component] } })]
    };
    let cases = [
        (with(json!({ "id": "root", "component": "McpApp" })), "unknown component"),
        (with(json!({ "id": "root", "component": "ActionStep" })), "unknown component"),
        (with(json!({ "id": "root", "component": "TextField", "label": "Senha", "variant": "obscured", "value": { "@path": "/p" } })), "password"),
        (vec![json!({ "createSurface": { "surfaceId": "a", "catalogId": "https://example.com/other" } })], "is not supported"),
        (vec![json!({ "version": "v0.9", "createSurface": { "surfaceId": "a" } })], "v0.9"),
        (vec![data("a", "/", json!({}))], "createSurface first"),
        (vec![json!({ "callRendererFunction": { "functionCallId": "1" } })], "no card"),
    ];
    for (messages, reason) in cases {
        let mut board = Board::default();
        let (out, result) = apply(&mut board, sent(messages));
        assert!(result.as_ref().is_err_and(|error| error.contains(reason)), "{reason}: {result:?}");
        assert!(out.is_empty() && board.is_empty(), "{reason}");
    }
}

#[test]
fn a_bad_update_leaves_the_card_as_it_was() {
    let mut board = Board::default();
    apply(&mut board, recipe("Salmão")).1.unwrap();
    let broken = json!({ "updateComponents": { "surfaceId": "recipe", "components": [{ "id": "root", "component": "Nope" }] } });
    let (messages, result) = apply(&mut board, sent(vec![broken]));
    assert!(messages.is_empty() && result.is_err());
    assert_eq!(board.snapshot()[0]["createSurface"]["components"][0]["component"], "Text");
}

#[test]
fn structured_content_fills_the_card_when_nothing_else_does() {
    let structured = || Some((None, json!({ "title": "do structuredContent" })));
    let mut board = Board::default();
    apply(&mut board, Delivery { messages: Vec::new(), data: structured(), ..recipe("") }).1.unwrap();
    assert_eq!(board.snapshot()[0]["createSurface"]["dataModel"]["title"], "do structuredContent");
    apply(&mut board, Delivery { data: structured(), ..recipe("da mensagem") }).1.unwrap();
    assert_eq!(board.snapshot()[0]["createSurface"]["dataModel"]["title"], "da mensagem");
}

/// What is typed on a card is the owner's: it goes only to the server that drew the card, and only when
/// it said it would ask for it.
#[test]
fn what_is_filled_in_is_shared_only_with_who_asked_for_it() {
    let mut board = Board::default();
    let mut asking = create("form");
    asking["createSurface"]["sendDataModel"] = json!(true);
    apply(&mut board, sent(vec![asking, title("form"), data("form", "/title", json!("x"))])).1.unwrap();
    apply(&mut board, recipe("Salmão")).1.unwrap();
    assert_eq!(Value::Object(board.shared_with("kitchen")), json!({ "form": { "title": "x" } }));
    assert!(board.shared_with("other").is_empty());
}

/// Drawing the card again would take away what the owner is typing in it.
#[test]
fn a_change_of_components_reaches_the_card_without_drawing_it_again() {
    let mut board = Board::default();
    apply(&mut board, recipe("Salmão")).1.unwrap();
    let note = json!({ "updateComponents": { "surfaceId": "recipe", "components": [{ "id": "root", "component": "Text", "text": "novo" }] } });
    let (messages, result) = apply(&mut board, sent(vec![note]));
    assert_eq!(result, Ok(()));
    assert_eq!(messages.len(), 1);
    assert_eq!(messages[0]["updateComponents"]["components"][0]["text"], "novo");
    assert_eq!(board.snapshot()[0]["createSurface"]["components"][0]["text"], "novo");
}

/// Without this a click could be sent twice while the server still works on the first.
#[test]
fn a_card_drawn_again_is_still_waiting_for_its_server() {
    let mut board = Board::default();
    apply(&mut board, recipe("Salmão")).1.unwrap();
    board.source_mut("mcp:kitchen:recipe").unwrap().state = SourceState::Busy(7);
    apply(&mut board, sent(vec![create("recipe"), title("recipe")])).1.unwrap();
    assert_eq!(board.source_mut("mcp:kitchen:recipe").unwrap().state, SourceState::Busy(7));
}

#[test]
fn a_server_with_a_colon_in_its_name_is_not_another_one() {
    assert_ne!(board_id("a", "b:c"), board_id("a:b", "c"));
}

/// All of it would be applied while every other card waits.
#[test]
fn an_endless_delivery_is_refused_before_it_is_looked_at() {
    let many = sent((0..=MAX_MESSAGES).map(|_| data("a", "/x", json!(1))).collect());
    assert!(sane(&many).is_err());
    assert!(sane(&sent(vec![data("a", "/x", json!("x".repeat(MAX_BYTES)))])).is_err());
    assert!(sane(&recipe("Salmão")).is_ok());
}
