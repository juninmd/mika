use super::*;
use crate::modules::chat::ChatMessage;

fn message(role: &str, content: &str) -> ChatMessage {
    ChatMessage { id: "id".into(), role: role.into(), content: content.into(), timestamp_ms: 1, attachment_previews: Vec::new() }
}

#[test]
fn a_plain_chapter_json_becomes_title_scene_and_choices() {
    let raw = r#"{"title":"A Dança das Asas","scene":"Mika encara a Malenia.\n\nO salão treme.","choices":["Enfrentar a dança","Estudar a lâmina","Pedir ajuda à Mika"]}"#;
    let draft = parse_chapter(raw).unwrap();
    assert_eq!(draft.title, "A Dança das Asas");
    assert_eq!(draft.scene, "Mika encara a Malenia.\n\nO salão treme.");
    assert_eq!(draft.choices, ["Enfrentar a dança", "Estudar a lâmina", "Pedir ajuda à Mika"]);
}

#[test]
fn fenced_json_and_chatter_around_the_object_are_repaired() {
    let fenced = "```json\n{\"title\": \"Queda\", \"scene\": \"O chão racha.\", \"choices\": [\"Saltar\"]}\n```";
    let draft = parse_chapter(fenced).unwrap();
    assert_eq!((draft.title.as_str(), draft.scene.as_str()), ("Queda", "O chão racha."));

    let chatty = "Claro! Aqui está o capítulo:\n{\"title\":\"Ponte\",\"scene\":\"Uma ponte estreita.\",\"choices\":[\"Atravessar\",\"Voltar\"]}\nBoa leitura.";
    let draft = parse_chapter(chatty).unwrap();
    assert_eq!(draft.choices, ["Atravessar", "Voltar"]);
}

#[test]
fn choices_are_deduped_capped_and_scene_is_truncated() {
    let long_scene = "a".repeat(MAX_SCENE + 500);
    let raw = format!(
        "{{\"title\":\"{}\",\"scene\":\"{}\",\"choices\":[\"Lutar\",\" lutar \",\"{}\", \"Correr\", \"Quarta\"]}}",
        "t".repeat(MAX_TITLE + 30),
        long_scene,
        "x".repeat(MAX_CHOICE + 30)
    );
    let draft = parse_chapter(&raw).unwrap();
    assert_eq!(draft.title.chars().count(), MAX_TITLE);
    assert_eq!(draft.scene.chars().count(), MAX_SCENE);
    assert_eq!(draft.choices.len(), MAX_CHOICES);
    assert_eq!(draft.choices[0], "Lutar");
    assert_eq!(draft.choices[1].chars().count(), MAX_CHOICE);
    assert_eq!(draft.choices[2], "Correr");
}

#[test]
fn missing_fields_and_non_json_are_refused_never_filled_with_canned_prose() {
    assert_eq!(parse_chapter("não sou JSON").unwrap_err(), "invalid_output");
    assert_eq!(parse_chapter("{\"title\":\"x\",\"scene\":\"y\"}").unwrap_err(), "invalid_choices");
    assert_eq!(parse_chapter("{\"title\":\"\",\"scene\":\"y\",\"choices\":[\"a\"]}").unwrap_err(), "invalid_title");
    assert_eq!(parse_chapter("{\"title\":\"x\",\"scene\":\"  \",\"choices\":[\"a\"]}").unwrap_err(), "invalid_scene");
    assert_eq!(parse_chapter("{\"title\":\"x\",\"scene\":\"y\",\"choices\":[\" \",\"\"]}").unwrap_err(), "invalid_choices");
}

#[test]
fn the_conversation_excerpt_is_bounded_in_messages_and_characters() {
    let messages: Vec<ChatMessage> = (0..20).map(|i| message(if i % 2 == 0 { "user" } else { "assistant" }, &format!("fala {i}"))).collect();
    let text = conversation_text(&messages);
    assert_eq!(text.lines().count(), 20);
    assert!(text.starts_with("User: fala 0\nMika: fala 1"));

    let with_error = vec![message("user", "oi"), message("system", "turn failed: timeout"), message("assistant", "olá")];
    let text = conversation_text(&with_error);
    assert_eq!(text, "User: oi\nMika: olá");

    let huge = vec![message("user", &"palavra ".repeat(2000)), message("assistant", "depois")];
    let text = conversation_text(&huge);
    assert_eq!(text.chars().count(), MAX_SOURCE_CHARS);
    assert!(!text.contains("depois"), "nothing after the ceiling sneaks in");
}

#[test]
fn previous_chapter_context_keeps_title_and_scene() {
    let previous = previous_context("A Dança das Asas", "Mika encara a Malenia.\nO salão treme.");
    assert!(previous.starts_with("### A Dança das Asas\n"));
    assert!(previous.contains("O salão treme."));
}
