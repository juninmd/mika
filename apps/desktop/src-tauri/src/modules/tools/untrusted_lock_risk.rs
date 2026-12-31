//! Que chamadas têm consequência depois que a Mika leu conteúdo de fora (`untrusted_lock.rs`).
//!
//! A regra: depois de ler a tela, uma página ou um resultado de MCP, a Mika só age sem perguntar
//! quando a ação não tem consequência ou quando o PRÓPRIO pedido do usuário pede aquilo. Rolar,
//! mover o mouse e listar elementos nunca perguntam. Clicar num botão comum também não. Enviar,
//! comprar, apagar, confirmar, digitar texto que o usuário não disse, colar, abrir app ou link e rodar
//! código perguntam — a menos que o usuário tenha dito aquilo com as próprias palavras. Abrir app ou
//! link também pergunta, a menos que o usuário tenha dito o nome dele.
//!
//! O pedido do usuário vem de `note_user_request` (início do turno, `brain/turn.rs`), nunca do
//! modelo: um texto injetado consegue mudar o que o modelo pede, mas não o que o usuário disse.

use serde_json::Value;

use super::risk::{Risk, RiskFacts};
use super::untrusted_instructions::normalize;

/// Button that spends money or erases something: there is no way back after the click.
const IRREVERSIBLE_WORDS: &[&str] = &[
    "comprar", "compre", "buy", "purchase", "pagar", "pague", "pay", "checkout", "doar", "donate",
    "transferir", "transfer", "pix", "sacar", "withdraw", "depositar", "deposit",
    "excluir", "delete", "apagar", "deletar", "desinstalar", "uninstall",
];

/// Button that sends, installs or grants something. Whether that is a problem depends on what the user wants.
const CONSEQUENTIAL_WORDS: &[&str] = &[
    "enviar", "envie", "send", "submit", "post", "postar", "publicar", "publish", "responder", "reply", "compartilhar", "share",
    "finalizar", "remover", "remove", "lixeira", "trash", "assinar", "subscribe", "formatar", "format",
    "instalar", "install", "baixar", "download", "executar", "run", "rodar", "abrir arquivo",
    "confirmar", "confirm", "aceitar", "accept", "aprovar", "approve", "permitir", "allow", "autorizar", "authorize", "concordo", "agree",
    "entrar", "login", "log in", "sign in", "conectar", "connect", "senha", "password",
];

/// Teclas sem efeito fora da janela: navegar, selecionar, copiar, desfazer, trocar de aba.
const SAFE_KEYS: &[&str] = &[
    "tab", "shift+tab", "up", "down", "left", "right", "arrowup", "arrowdown", "arrowleft", "arrowright", "pageup", "pagedown",
    "home", "end", "escape", "esc", "backspace", "space", "ctrl+c", "ctrl+a", "ctrl+z", "ctrl+y", "ctrl+f", "ctrl+tab",
    "ctrl+shift+tab", "alt+tab", "f5", "ctrl+plus", "ctrl+minus", "ctrl+0",
];

/// Teclas que enviam o que está na caixa — valem quando o usuário pediu para enviar/buscar.
const SUBMIT_KEYS: &[&str] = &["enter", "return", "ctrl+enter", "shift+enter", "numpadenter"];

/// Palavras do usuário que pedem enviar, buscar ou confirmar (liberam `enter`).
const SUBMIT_VERBS: &[&str] = &[
    "enter", "envia", "enviar", "manda", "mandar", "send", "submit", "pesquisa", "pesquisar", "busca", "buscar", "procura",
    "procurar", "search", "confirma", "confirmar", "calcula", "resultado", "igual",
];

/// Palavras do usuário que pedem um clique (liberam clique por coordenada, cujo alvo é desconhecido).
const CLICK_VERBS: &[&str] = &["clica", "clique", "clicar", "click", "aperta", "apertar", "toca", "tocar", "seleciona", "selecionar", "press", "tap", "select"];

/// What is under the pointer or in front, read from the window itself (`computer_use::screen_facts`).
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Screen {
    pub element: Option<String>,
    pub window: Option<String>,
}

/// How dangerous this `computer` call is, or `None` when only its meaning can tell.
pub(crate) fn computer_risk(args: &Value, facts: &RiskFacts) -> Option<Risk> {
    let request = normalize(&facts.request);
    let text = |key: &str| args.get(key).and_then(Value::as_str).unwrap_or_default();
    let clear = |consequence: Option<&str>| (consequence.is_none() || !facts.after_outside_content).then_some(Risk::Harmless);
    match args.get("action").and_then(Value::as_str).unwrap_or_default() {
        "find" | "move" | "scroll" => Some(Risk::Harmless),
        "click_element" => names_risk(clicked_names(args), &request),
        "click" | "double_click" => match &facts.screen.element {
            Some(name) => names_risk(std::iter::once(name.as_str()), &request),
            None => clear((!has_any_word(&request, CLICK_VERBS)).then_some("unknown target")),
        },
        "type_text" => clear(typed_consequence(text("text"), &request)),
        "key" if is_submit_key(text("combo")) => clear(key_consequence(text("combo"), &request)),
        // Closing, pasting and erasing shortcuts depend on the app in front.
        "key" => key_consequence(text("combo"), &request).is_none().then_some(Risk::Harmless),
        _ => clear(Some("drag")),
    }
}

/// The worst of the list: one "Comprar" between harmless buttons decides for all.
fn names_risk<'a>(names: impl Iterator<Item = &'a str>, request: &str) -> Option<Risk> {
    let risks: Vec<Option<Risk>> = names.map(|name| element_risk(name, request)).collect();
    if risks.contains(&Some(Risk::Critical)) {
        return Some(Risk::Critical);
    }
    risks.iter().all(Option::is_some).then_some(Risk::Harmless)
}

/// Paying and erasing are critical even when the user named the button: that is where a mistake has no undo.
fn element_risk(name: &str, request: &str) -> Option<Risk> {
    if has_any_word(&normalize(name), IRREVERSIBLE_WORDS) {
        return Some(Risk::Critical);
    }
    element_consequence(name, request).is_none().then_some(Risk::Harmless)
}

/// Por que esta ação do `computer` precisa de aprovação agora, ou `None` se pode seguir.
pub(crate) fn computer_consequence(args: &Value, request: &str) -> Option<&'static str> {
    let request = normalize(request);
    let text = |key: &str| args.get(key).and_then(Value::as_str).unwrap_or_default();
    match args.get("action").and_then(Value::as_str).unwrap_or_default() {
        "find" | "move" | "scroll" => None,
        "click_element" => clicked_names(args).find_map(|name| element_consequence(name, &request)),
        "click" | "double_click" => (!has_any_word(&request, CLICK_VERBS)).then_some("clique sem alvo conhecido que você não pediu"),
        "type_text" => typed_consequence(text("text"), &request),
        "key" => key_consequence(text("combo"), &request),
        _ => Some("ação que move ou solta coisas na tela"),
    }
}

/// Abrir app ou link segue só quando o usuário disse o nome dele ("abre o YouTube"). O nome do app é
/// qualquer um que o sistema dá a ele: "calc" é a calculadora de "abre a calculadora".
/// Alvo que o `launch` recusa de qualquer jeito (terminal, nome ambíguo) não gera pergunta à toa.
pub(crate) fn launch_consequence(args: &Value, request: &str) -> Option<&'static str> {
    let target = args.get("target").and_then(Value::as_str).unwrap_or_default();
    if crate::modules::features::desktop::launch_was_asked_for(target, request) {
        return None;
    }
    (!link_was_asked_for(target, request)).then_some("abrir app ou link que você não pediu")
}

pub(crate) fn close_consequence(args: &Value, request: &str) -> Option<&'static str> {
    (!close_was_asked_for(args.get("target").and_then(Value::as_str).unwrap_or_default(), request)).then_some("fechar um programa que você não pediu")
}

/// Asking her to remember or to do something later, in the languages of the app with an alphabet.
const KEEP_VERBS: &[&str] = &[
    "lembra", "lembre", "lembrar", "guarda", "guarde", "anota", "anote", "memoriza", "rotina", "todo dia", "toda", "todos os dias", "sempre que", "quando",
    "remember", "remind", "note", "routine", "every", "whenever", "when", "recuerda", "rutina", "cada", "cuando", "routine", "chaque", "quand", "rappelle",
];
/// Shorter words ("que", "com") say nothing about the subject.
const SUBJECT_CHARS: usize = 4;

/// The user asked for something that lasts, about this subject: a page can bend what the model writes, not that.
pub(crate) fn lasting_order_consequence(args: &Value, request: &str) -> Option<&'static str> {
    let request = normalize(request);
    let text = |key: &str| args.get(key).and_then(Value::as_str).unwrap_or_default();
    let content = normalize(&[text("fact"), text("description"), text("name"), text("prompt"), text("label")].join(" "));
    let same_subject = content.split(|c: char| !c.is_alphanumeric()).any(|word| word.chars().count() >= SUBJECT_CHARS && contains_word(&request, word));
    (!(same_subject && has_any_word(&request, KEEP_VERBS))).then_some("algo que continua valendo depois da conversa")
}

/// The user said the name of the program, in their language or as the system calls it.
pub(crate) fn close_was_asked_for(target: &str, request: &str) -> bool {
    use crate::modules::features::desktop::{launch_grant_target, launch_was_asked_for};
    link_was_asked_for(target, request) || (launch_grant_target(target).is_some() && launch_was_asked_for(target, request))
}

/// The user said the name of the site ("abre o YouTube").
pub(crate) fn link_was_asked_for(target: &str, request: &str) -> bool {
    let name = launch_name(&normalize(target));
    name.len() >= 3 && contains_word(&normalize(request), &name)
}

/// "https://www.youtube.com/x" → "youtube"; "youtube.com.golpe.com" → "golpe"; "spotify" → "spotify".
fn launch_name(target: &str) -> String {
    let rest = target.split_once("://").map_or(target, |(_, rest)| rest);
    let host = rest.split(['/', '?', '#', ':']).next().unwrap_or_default();
    let labels: Vec<&str> = host.split('.').filter(|label| !label.is_empty()).collect();
    let second_level = ["co", "com", "org", "net", "gov", "edu"];
    let skip = match labels.as_slice() {
        [.., second, tld] if tld.len() == 2 && second_level.contains(second) => 3,
        [_, _, ..] => 2,
        _ => 1,
    };
    labels.len().checked_sub(skip).and_then(|i| labels.get(i)).unwrap_or(&host).to_string()
}

/// `name` and every item of `names`: a list must not hide a "Comprar" between two harmless buttons.
fn clicked_names(args: &Value) -> impl Iterator<Item = &str> {
    let listed = args.get("names").and_then(Value::as_array).into_iter().flatten();
    args.get("name").into_iter().chain(listed).filter_map(Value::as_str)
}

fn element_consequence(name: &str, request: &str) -> Option<&'static str> {
    let name = normalize(name);
    let consequential = has_any_word(&name, IRREVERSIBLE_WORDS) || has_any_word(&name, CONSEQUENTIAL_WORDS);
    (consequential && !request.contains(name.trim())).then_some("botão que envia, paga, apaga ou confirma")
}

fn typed_consequence(typed: &str, request: &str) -> Option<&'static str> {
    let typed = normalize(typed);
    let typed = typed.trim();
    if typed.is_empty() {
        return None;
    }
    (typed.contains('\n') || !(request.contains(typed) || is_requested_sum(typed, request))).then_some("texto que não veio do seu pedido")
}

/// "7*6=" para "faz 7 vezes 6": só números que o usuário disse, com sinais de conta entre eles.
fn is_requested_sum(typed: &str, request: &str) -> bool {
    let sign = |c: char| "+-*/x×÷=() ".contains(c);
    let mut numbers = typed.split(sign).filter(|part| !part.is_empty()).peekable();
    numbers.peek().is_some() && numbers.all(|number| number.starts_with(|c: char| c.is_ascii_digit()) && contains_word(request, number))
}

fn key_consequence(combo: &str, request: &str) -> Option<&'static str> {
    let combo = plain_combo(combo);
    if SAFE_KEYS.contains(&combo.as_str()) || is_plain_character(&combo) {
        return None;
    }
    if is_submit_key(&combo) {
        return (!has_any_word(request, SUBMIT_VERBS)).then_some("enter que você não pediu");
    }
    Some("atalho que cola, apaga, fecha ou abre programas")
}

fn plain_combo(combo: &str) -> String {
    combo.trim().to_lowercase().replace(' ', "")
}

fn is_submit_key(combo: &str) -> bool {
    SUBMIT_KEYS.contains(&plain_combo(combo).as_str())
}

/// Uma tecla só de letra, número ou operador ("7", "+", "=") não sai da caixa em que está.
fn is_plain_character(combo: &str) -> bool {
    combo.chars().count() == 1
}

fn has_any_word(text: &str, words: &[&str]) -> bool {
    words.iter().any(|word| contains_word(text, word))
}

/// `word` aparece em `text` como palavra inteira (ou frase), não dentro de outra palavra.
fn contains_word(text: &str, word: &str) -> bool {
    text.match_indices(word).any(|(start, _)| {
        let end = start + word.len();
        let boundary = |c: Option<char>| c.is_none_or(|c| !c.is_alphanumeric());
        boundary(text[..start].chars().next_back()) && boundary(text[end..].chars().next())
    })
}

#[cfg(test)]
#[path = "untrusted_lock_risk_tests.rs"]
mod tests;
