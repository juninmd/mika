use super::*;
use serde_json::json;

fn inbox() -> Value {
    json!([
        { "id": "root", "component": "Card", "child": "list" },
        { "id": "list", "component": "List", "children": { "path": "/mails", "componentId": "mail" } },
        { "id": "mail", "component": "Text", "text": { "@path": "subject" } },
    ])
}

fn refused(components: Value) -> String {
    check(&components, &json!({})).unwrap_err()
}

#[test]
fn a_list_from_data_passes_as_written() {
    assert_eq!(check(&inbox(), &json!({ "mails": [{ "subject": "Oi" }] })).unwrap(), inbox());
}

/// The reply has to say what to fix: "invalid" makes a model give up or repeat the same card.
#[test]
fn each_mistake_is_named() {
    let text = |id: &str| json!({ "id": id, "component": "Text", "text": "oi" });
    for (components, hint) in [
        (json!([]), "non-empty"),
        (json!([text("title")]), "\"root\""),
        (json!([text("root"), text("root")]), "twice"),
        (json!([text("a-b")]), "`id`"),
        (json!([{ "id": "root", "component": "Table" }]), "unknown component \"Table\""),
        (json!([{ "id": "root", "component": "Text" }]), "needs `text`"),
        (json!([{ "id": "root", "component": "Card", "child": "gone" }]), "\"gone\""),
        (json!([{ "id": "root", "component": "Column", "children": ["card"] }, { "id": "card", "component": "Card", "child": "root" }]), "contains itself"),
    ] {
        let reason = refused(components);
        assert!(reason.contains(hint), "{reason:?} does not mention {hint:?}");
    }
}

/// The same component in two places is a graph, not a loop.
#[test]
fn a_shared_child_is_not_a_loop() {
    let shared = json!([
        { "id": "root", "component": "Column", "children": ["a", "b"] },
        { "id": "a", "component": "Card", "child": "line" },
        { "id": "b", "component": "Card", "child": "line" },
        { "id": "line", "component": "Divider" },
    ]);
    assert!(check(&shared, &Value::Null).is_ok());
}

#[test]
fn a_card_that_would_fill_the_memory_is_refused() {
    let many: Vec<Value> = (0..=MAX_COMPONENTS).map(|i| json!({ "id": format!("c{i}"), "component": "Divider" })).collect();
    assert!(refused(Value::Array(many)).contains("limit is 60"));
    assert!(check(&inbox(), &json!({ "mails": "x".repeat(MAX_BYTES) })).unwrap_err().contains("too big"));
}

#[test]
fn the_bindings_of_a2ui_0_9_become_the_ones_of_1_0() {
    let old = json!([
        { "id": "root", "component": "Column", "children": { "path": "/mails", "componentId": "open" } },
        { "id": "open", "component": "Button", "child": "label", "action": { "functionCall": { "call": "openUrl", "args": { "url": { "path": "/url" } } } } },
        { "id": "label", "component": "Text", "text": { "path": "subject" } },
    ]);
    let new = check(&old, &json!({})).unwrap();
    assert_eq!(new[0]["children"], json!({ "path": "/mails", "componentId": "open" }), "a template keeps `path`");
    assert_eq!(new[1]["action"]["functionCall"], json!({ "@call": "openUrl", "args": { "url": { "@path": "/url" } } }));
    assert_eq!(new[2]["text"], json!({ "@path": "subject" }));
}
