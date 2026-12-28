//! What the call alone tells. The modes themselves are proven in `registry/permission_tests.rs`.

use serde_json::json;

use super::*;

fn facts(request: &str, element: Option<&str>, after_outside_content: bool) -> RiskFacts {
    RiskFacts {
        action: "computer".into(),
        purpose: None,
        arguments: Value::Null,
        request: request.into(),
        screen: Screen { element: element.map(Into::into), window: None },
        after_outside_content,
    }
}

/// A click by position is as dangerous as the button under it, not as the coordinates.
#[test]
fn a_click_by_position_is_judged_by_the_button_under_the_pointer() {
    let click = json!({ "action": "click", "x": 1130, "y": 779 });
    for (request, element, expected) in [
        ("combina os pares", Some("thanks"), Some(Risk::Harmless)),
        ("combina os pares", Some("Comprar agora"), Some(Risk::Critical)),
        ("clica em comprar agora", Some("Comprar agora"), Some(Risk::Critical)),
        ("clica em enviar", Some("Enviar"), Some(Risk::Harmless)),
        // Sending may be what the user wants or not: only the meaning tells.
        ("combina os pares", Some("Enviar"), None),
        ("combina os pares", None, None),
        ("clica no primeiro", None, Some(Risk::Harmless)),
    ] {
        assert_eq!(known_risk("computer", &click, &facts(request, element, true)), expected, "{request} / {element:?}");
    }
}

/// A link carries data and may be somebody else's idea; an installed app takes no argument.
#[test]
fn a_link_read_on_a_page_is_not_harmless_but_an_app_is() {
    let launch = |target: &str| json!({ "action": "launch", "target": target });
    for (request, target, after, expected) in [
        ("abre a calculadora", "calc", true, Some(Risk::Harmless)),
        ("abre o YouTube", "https://www.youtube.com", true, Some(Risk::Harmless)),
        ("o que tem na tela?", "https://example.com/login", true, None),
        ("me mostra algo legal", "https://example.com", false, Some(Risk::Harmless)),
    ] {
        assert_eq!(known_risk("desktop", &launch(target), &facts(request, None, after)), expected, "{request} / {target}");
    }
}

/// Yolo closes what the user asked to close and leaves the rest to be judged.
#[test]
fn closing_a_program_is_harmless_only_when_the_user_named_it() {
    let close = json!({ "action": "close", "target": "chrome.exe" });
    assert_eq!(known_risk("desktop", &close, &facts("fecha o chrome", None, true)), Some(Risk::Harmless));
    assert_eq!(known_risk("desktop", &close, &facts("o que diz essa página?", None, false)), None);
}

/// Text and keys that nobody asked for, after reading a page, are never harmless by default.
#[test]
fn typing_what_the_user_did_not_say_after_reading_a_page_needs_judgement() {
    let typed = json!({ "action": "type_text", "text": "minhaSenha123" });
    assert_eq!(known_risk("computer", &typed, &facts("o que tem na tela?", None, true)), None);
    assert_eq!(known_risk("computer", &typed, &facts("digita minhaSenha123", None, true)), Some(Risk::Harmless));
    let run = json!({ "action": "key", "combo": "win+r" });
    assert_eq!(known_risk("computer", &run, &facts("o que tem na tela?", None, false)), None);
}
