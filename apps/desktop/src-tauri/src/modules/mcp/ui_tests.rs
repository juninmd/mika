use super::*;
use rmcp::model::{Annotations, MetaObject};

fn meta_of(value: Value) -> MetaObject {
    MetaObject(object(value))
}

fn block(text: &str) -> EmbeddedResource {
    EmbeddedResource::new(ResourceContents::text(text, "a2ui://card/data").with_mime_type("application/a2ui+json; charset=utf-8"))
}

fn with_card(text: &str) -> CallToolResult {
    CallToolResult::success(vec![ContentBlock::text("Receita pronta"), ContentBlock::Resource(block(text))])
}

fn tool(name: &str, meta: Value) -> Tool {
    Tool::new(name.to_string(), "d", std::sync::Arc::new(object(json!({ "type": "object" })))).with_meta(meta_of(meta))
}

#[test]
fn the_server_is_told_what_can_be_drawn_in_both_places_it_may_look() {
    let capabilities = serde_json::to_value(client_config().capabilities).unwrap();
    for settings in [&capabilities["extensions"]["org.a2ui/ui"], &capabilities["a2ui"]] {
        assert_eq!(settings["rendererCapabilities"]["1.0"]["supportedCatalogIds"], json!(SERVER_CATALOGS), "{capabilities}");
    }
}

#[test]
fn the_card_leaves_the_result_and_the_text_stays() {
    let mut result = with_card(r#"[{"deleteSurface":{"surfaceId":"a"}}]"#);
    let card = take(&mut result, None).unwrap().expect("has a card");
    assert_eq!(card.messages, [json!({ "deleteSurface": { "surfaceId": "a" } })]);
    tell_model(&mut result, Some(card), &Ok(()));
    let text = serde_json::to_string(&result.content).unwrap();
    assert!(text.contains("Receita pronta") && text.contains("already on the user's desktop") && !text.contains("deleteSurface"), "{text}");
}

/// The answer must not depend on the card: if it did not show, the model gets what was in it.
#[test]
fn a_card_that_did_not_show_goes_back_to_the_model() {
    let mut result = with_card(r#"[{"deleteSurface":{"surfaceId":"a"}}]"#);
    let card = take(&mut result, None).unwrap();
    tell_model(&mut result, card, &Err("cards are off".into()));
    let text = serde_json::to_string(&result.content).unwrap();
    assert!(text.contains("cards are off") && text.contains("deleteSurface"), "{text}");
}

#[test]
fn what_is_only_for_the_assistant_and_what_failed_are_not_cards() {
    let mut audience = Annotations::default();
    audience.audience = Some(vec![Role::Assistant]);
    let mut data = block("[]");
    data.annotations = Some(audience);
    let mut result = CallToolResult::success(vec![ContentBlock::Resource(data)]);
    assert_eq!(take(&mut result, None), Ok(None));
    assert_eq!(result.content.len(), 1);

    let mut failed = with_card("[]");
    failed.is_error = Some(true);
    assert_eq!(take(&mut failed, Some(&meta_of(json!({ "org.a2ui/ui": { "resourceUri": "a2ui://card" } })))), Ok(None));
}

#[test]
fn a_card_that_does_not_read_is_an_error_and_not_a_silence() {
    for text in ["{", "7", &format!("[{}]", " ".repeat(MAX_TEXT))] {
        let mut result = with_card(text);
        assert!(take(&mut result, None).is_err());
        assert_eq!(result.content.len(), 2, "the model still gets all of it");
    }
}

/// Order of the specification: the result before the tool, our key before the old one, `[]` to say no.
#[test]
fn the_layout_is_the_one_the_specification_picks() {
    let on_tool = meta_of(json!({ "org.a2ui/ui": { "resourceUri": "a2ui://tool" } }));
    let cases = [
        (json!({}), vec!["a2ui://tool"]),
        (json!({ "org.a2ui/ui": { "resourceUri": ["a2ui://a", "", "https://example.com", "a2ui://a", "a2ui://b"] } }), vec!["a2ui://a", "a2ui://b"]),
        (json!({ "ui": { "resourceUri": "a2ui://old" } }), vec!["a2ui://old"]),
        (json!({ "ui": { "resourceUri": "ui://html-app" } }), vec!["a2ui://tool"]),
        (json!({ "org.a2ui/ui": { "resourceUri": "a2ui://x", "mimeType": "text/html" } }), vec![]),
        (json!({ "org.a2ui/ui": { "resourceUri": [] } }), vec![]),
    ];
    for (own, expected) in cases {
        let mut result = CallToolResult::success(vec![ContentBlock::text("ok")]);
        result.meta = Some(meta_of(own.clone()));
        let templates = take(&mut result, Some(&on_tool)).unwrap().map(|card| card.templates).unwrap_or_default();
        assert_eq!(templates, expected, "{own}");
    }
}

#[test]
fn each_tool_answers_only_who_it_declares() {
    let app_only = tool("next_page", json!({ "org.a2ui/ui": { "visibility": ["app"] } }));
    assert!(visible_to(Caller::Card, &app_only) && !visible_to(Caller::Model, &app_only));
    let model_only = tool("wipe", json!({ "ui": { "visibility": ["model"] } }));
    assert!(visible_to(Caller::Model, &model_only) && !visible_to(Caller::Card, &model_only));
    let plain = tool("list", json!({}));
    assert!(visible_to(Caller::Model, &plain) && visible_to(Caller::Card, &plain));
}

/// A server that forgets to hide it would let the model click for the owner.
#[test]
fn the_model_never_sees_the_tool_that_receives_clicks() {
    let exposed = tool(ACTION_TOOL, json!({ "org.a2ui/ui": { "visibility": ["model", "app"] } }));
    assert!(!visible_to(Caller::Model, &exposed) && !visible_to(Caller::Card, &exposed));
}
