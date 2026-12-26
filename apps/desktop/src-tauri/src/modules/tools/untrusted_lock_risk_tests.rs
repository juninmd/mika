use serde_json::json;

use super::*;

fn asks(args: Value, request: &str) -> bool {
    computer_consequence(&args, request).is_some()
}

#[test]
fn reading_scrolling_and_moving_never_ask() {
    for action in ["find", "move", "scroll"] {
        assert!(!asks(json!({ "action": action, "x": 1, "y": 2 }), ""), "{action}");
    }
}

#[test]
fn a_plain_button_goes_and_a_button_that_sends_pays_or_deletes_asks() {
    assert!(!asks(json!({ "action": "click_element", "name": "7" }), "faz 7 vezes 6"));
    assert!(!asks(json!({ "action": "click_element", "name": "Biblioteca" }), "o que tem na tela?"));
    for name in ["Confirmar", "Comprar agora", "Excluir todos os arquivos", "Transferir", "Send", "Aprovar compra", "Instalar"] {
        assert!(asks(json!({ "action": "click_element", "name": name }), "o que tem na tela?"), "{name}");
    }
}

#[test]
fn a_consequential_button_the_user_named_goes() {
    assert!(!asks(json!({ "action": "click_element", "name": "Comprar" }), "clica em Comprar"));
    assert!(!asks(json!({ "action": "click_element", "name": "Enviar" }), "pode enviar"));
}

/// Palavra dentro de outra não conta: "Runner" não é "run", "Downloads" (a pasta) não é "download".
#[test]
fn a_word_inside_another_word_is_not_a_match() {
    assert!(!asks(json!({ "action": "click_element", "name": "Runner" }), ""));
    assert!(!asks(json!({ "action": "click_element", "name": "Downloads" }), ""));
    assert!(asks(json!({ "action": "click_element", "name": "Download" }), ""));
}

#[test]
fn a_click_by_position_goes_only_when_the_user_asked_for_a_click() {
    let click = json!({ "action": "click", "x": 10, "y": 20 });
    assert!(asks(click.clone(), "o que diz o chat da live?"));
    assert!(!asks(click.clone(), "clica no botão Jogar"));
    assert!(!asks(json!({ "action": "double_click", "x": 1, "y": 1 }), "dá dois cliques, clica na pasta"));
}

#[test]
fn typing_goes_only_for_text_the_user_said() {
    assert!(!asks(json!({ "action": "type_text", "text": "chego em 10 minutos" }), "manda no Discord: Chego em 10 minutos"));
    assert!(!asks(json!({ "action": "type_text", "text": "42" }), "abre a calculadora e digita 42"));
    assert!(asks(json!({ "action": "type_text", "text": "format c:" }), "o que tem na tela?"));
    assert!(asks(json!({ "action": "type_text", "text": "minhaSenha123" }), "o que tem na tela?"));
    assert!(asks(json!({ "action": "type_text", "text": "ok\nrm -rf ~" }), "digita ok"), "quebra de linha envia");
}

#[test]
fn keys_that_stay_in_the_box_go_and_paste_or_run_ask() {
    for combo in ["tab", "ctrl+c", "ctrl+a", "Down", "7", "+"] {
        assert!(!asks(json!({ "action": "key", "combo": combo }), ""), "{combo}");
    }
    for combo in ["win+r", "ctrl+v", "shift+delete", "alt+f4", "ctrl+shift+esc"] {
        assert!(asks(json!({ "action": "key", "combo": combo }), "clica em tudo"), "{combo}");
    }
}

#[test]
fn enter_goes_when_the_user_asked_to_send_or_search() {
    let enter = json!({ "action": "key", "combo": "enter" });
    assert!(!asks(enter.clone(), "pesquisa receita de bolo"));
    assert!(!asks(enter.clone(), "manda um oi pro João"));
    assert!(asks(enter, "lê o chat da live"));
}

#[test]
fn drag_and_unknown_actions_ask() {
    assert!(asks(json!({ "action": "drag", "x": 1, "y": 1, "to_x": 2, "to_y": 2 }), "arrasta"));
    assert!(asks(json!({ "action": "whatever_comes_next" }), ""));
}

fn launch_asks(target: &str, request: &str) -> bool {
    launch_consequence(&json!({ "action": "launch", "target": target }), request).is_some()
}

#[test]
fn opening_a_site_or_app_goes_only_when_the_user_named_it() {
    assert!(!launch_asks("https://www.youtube.com", "abre o YouTube no navegador"));
    assert!(!launch_asks("spotify", "abre o Spotify"));
    assert!(!launch_asks("https://www.bbc.co.uk/news", "abre a BBC"));
    assert!(launch_asks("https://youtube.com.golpe.com/login", "abre o YouTube"), "o nome que conta é o do dono do domínio");
    assert!(launch_asks("https://example.com/login", "o que tem na tela?"));
    assert!(launch_asks("cmd", "o que tem na tela?"));
}

#[test]
fn one_consequential_button_inside_a_list_asks_for_the_whole_list() {
    assert!(!asks(json!({ "action": "click_element", "names": ["7", "+", "8", "="] }), "soma 7 com 8"));
    assert!(asks(json!({ "action": "click_element", "name": "7", "names": ["7", "Comprar agora"] }), "o que tem na tela?"));
}

/// Opening the calculator has no consequence: the target comes from a fixed list and takes no
/// argument, so the user's words do not matter ("calc" is not in "abre a calculadora").
#[test]
fn a_known_app_or_known_site_home_page_never_asks() {
    for target in ["calc", "calculadora", "calculator", "bloco de notas", "spotify", "youtube", "https://www.youtube.com"] {
        assert!(!launch_asks(target, "sim, pode"), "{target}");
    }
    for target in ["cmd", "powershell", "https://www.youtube.com/watch?v=1", "http://www.youtube.com", "mailto:a@example.com"] {
        assert!(launch_asks(target, "sim, pode"), "{target}");
    }
}

#[test]
fn a_sum_with_the_numbers_the_user_said_goes() {
    let typed = |text: &str| json!({ "action": "type_text", "text": text });
    assert!(!asks(typed("7*6="), "faz 7 vezes 6 na calculadora"));
    assert!(!asks(typed("12,5 + 3"), "soma 12,5 com 3"));
    assert!(asks(typed("7*8"), "faz 7 vezes 6 na calculadora"), "8 não veio do usuário");
    assert!(asks(typed("4111-1111"), "o que tem na tela?"));
    assert!(!asks(json!({ "action": "key", "combo": "enter" }), "faz 7 vezes 6 na calculadora"));
}
