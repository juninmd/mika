//! Aprovação para ações com consequência depois que a Mika lê conteúdo de fora.
//!
//! Todo texto de fora (tela, página, busca, MCP, relatório de agente) entra no prompt pelo rótulo
//! `NAO SAO INSTRUCOES` (`browser::label_untrusted_content`, `brain::awareness::prompts`). Ali ele
//! também passa por [`observe`], que marca a ORIGEM: "a Mika leu conteúdo de fora agora". Enquanto
//! essa marca vale ([`TAINT_WINDOW`]), uma ação com consequência pedida pelo MODELO abre a janela de
//! aprovação no modo Perguntar, mesmo com "Permitir sempre", e essa aprovação não oferece "sempre"
//! (`broker.rs`). Nos modos Automático e YOLO a mesma ação vai para a avaliação de risco (`risk.rs`). O que é consequência está em [`super::untrusted_lock_risk`]: rolar,
//! listar e clicar num botão comum seguem direto; enviar, comprar, apagar, digitar o que o usuário
//! não disse, colar, abrir app ou link, rodar código e qualquer outra tool destrutiva perguntam.
//!
//! **Por que pela origem e não pelo texto.** Um filtro de frases deixa passar paráfrase, outro
//! idioma e texto codificado (OWASP, "LLM Prompt Injection Prevention Cheat Sheet"; "Design Patterns
//! for Securing LLM Agents against Prompt Injections", 2025): depois que o agente leu conteúdo de
//! fora, ele não pode disparar ação com consequência sozinho. A origem não se disfarça. O detector
//! de frases ([`super::untrusted_instructions`]) ficou só como aviso no log e no [`Flag`].
//!
//! **O pedido do usuário libera.** [`note_user_request`] guarda o que o usuário disse no turno; uma
//! ação que ele pediu com as próprias palavras ("digita 42", "clica em Comprar", "manda") segue.
//!
//! Livres sempre: chamadas da UI (`ToolOrigin::User`) e do sistema. A chave
//! `computer-use.screenGuard` (ligada por padrão) na aba Controle do computador desliga a regra; a
//! parada de emergência limpa a marca.

#[cfg(not(test))]
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde_json::Value;

use super::untrusted_instructions::assess;
use super::ToolOrigin;
use crate::config::store::ConfigStore;

/// Quanto tempo depois do último conteúdo de fora as ações com consequência continuam pedindo aprovação.
pub(crate) const TAINT_WINDOW: Duration = Duration::from_secs(10 * 60);
pub(crate) const GUARD_PATH: &str = "computer-use.screenGuard";

#[derive(Debug, Clone, PartialEq)]
pub(crate) struct Flag {
    /// De onde veio o último conteúdo de fora (`TELA`, `PAGINA_WEB`, `MCP_<servidor>`…).
    pub origin: String,
    /// Sinais do detector de frases, se o texto parecia dar ordens — só para o log.
    pub signals: Vec<&'static str>,
    pub at: Instant,
}

#[cfg(not(test))]
static FLAG: Mutex<Option<Flag>> = Mutex::new(None);

#[cfg(not(test))]
static REQUEST: Mutex<String> = Mutex::new(String::new());

#[cfg(not(test))]
fn with_flag<R>(f: impl FnOnce(&mut Option<Flag>) -> R) -> R {
    f(&mut FLAG.lock().unwrap_or_else(|e| e.into_inner()))
}

// Nos testes a marca é por thread: os testes rodam em paralelo e qualquer um que rotule conteúdo
// (`label_untrusted_content`) marcaria a origem no meio de outro.
#[cfg(test)]
thread_local! {
    static FLAG: std::cell::RefCell<Option<Flag>> = const { std::cell::RefCell::new(None) };
    static REQUEST: std::cell::RefCell<String> = const { std::cell::RefCell::new(String::new()) };
}

#[cfg(not(test))]
fn with_request<R>(f: impl FnOnce(&mut String) -> R) -> R {
    f(&mut REQUEST.lock().unwrap_or_else(|e| e.into_inner()))
}

#[cfg(test)]
fn with_request<R>(f: impl FnOnce(&mut String) -> R) -> R {
    REQUEST.with(|cell| f(&mut cell.borrow_mut()))
}

/// Starts every message that a button of a desktop card sends for the user (`modules/widgets`). It is
/// in the text, not in a note on the side, so it survives the queue of a busy turn, a retry and a restart.
pub(crate) const CARD_MARK: &str = "▣ ";

/// Starts every line that comes from the chat of a game (`features/minecraft`): on a server without paid
/// accounts anybody can join under the owner's nickname.
pub(crate) const GAME_CHAT_MARK: &str = "⛏ ";

/// Where a message that looks like the owner's came from, when it is not theirs for sure.
fn outside_origin(text: &str) -> Option<&'static str> {
    [(CARD_MARK, "CARTAO"), (GAME_CHAT_MARK, "CHAT_DO_JOGO")].into_iter().find(|(mark, _)| text.trim_start().starts_with(mark.trim_end())).map(|(_, origin)| origin)
}

pub(crate) fn is_from_card(text: &str) -> bool {
    outside_origin(text) == Some("CARTAO")
}

/// Guarda o que o usuário pediu neste turno: só as palavras dele liberam uma ação com consequência.
/// The words of a card button are the model's, maybe copied from an e-mail it read a while ago: they
/// start the turn as content from outside.
pub(crate) fn note_user_request(text: &str) {
    let outside = outside_origin(text);
    if let Some(origin) = outside {
        observe(origin, text);
    }
    with_request(|slot| *slot = if outside.is_some() { String::new() } else { text.to_string() });
}

/// More words of the user in the turn that is running (`brain::turn::interjection`). `free`: not the answer
/// to a question of hers, whose buttons say what she wrote a moment ago in this same turn.
pub(crate) fn add_to_user_request(text: &str, free: bool) {
    match outside_origin(text) {
        None => with_request(|slot| *slot = format!("{slot}\n{text}")),
        Some(origin) if free => {
            observe(origin, text);
        }
        Some(_) => {}
    }
}

#[cfg(test)]
fn with_flag<R>(f: impl FnOnce(&mut Option<Flag>) -> R) -> R {
    FLAG.with(|cell| f(&mut cell.borrow_mut()))
}

/// Marca que a Mika leu conteúdo de fora. Texto vazio não conta. Devolve se ele parecia dar ordens.
pub(crate) fn observe(origin: &str, text: &str) -> bool {
    if text.trim().is_empty() {
        return false;
    }
    let assessment = assess(text);
    let suspicious = assessment.is_instruction();
    if suspicious {
        log::warn!("untrusted_lock: {origin} parece dar ordens à Mika ({:?})", assessment.signals);
    }
    with_flag(|slot| *slot = Some(Flag { origin: origin.to_string(), signals: assessment.signals, at: Instant::now() }));
    suspicious
}

/// A marca de conteúdo de fora, se ainda vale em `now`.
pub(crate) fn active_flag_at(now: Instant) -> Option<Flag> {
    with_flag(|slot| slot.clone()).filter(|flag| now.saturating_duration_since(flag.at) < TAINT_WINDOW)
}

pub(crate) fn clear() {
    with_flag(|slot| *slot = None);
}

fn guard_enabled(store: Option<&ConfigStore>) -> bool {
    store.and_then(|s| s.get(GUARD_PATH)).and_then(|v| v.as_bool()).unwrap_or(true)
}

/// Por que esta chamada do MODELO tem consequência, ou `None`. `destructive`: a tool foi registrada
/// com `register_destructive` (código, MCP, apagar histórico…) — todas contam, menos o `computer`,
/// que é julgado por ação.
fn consequence(name: &str, args: &Value, destructive: bool) -> Option<&'static str> {
    let action = args.get("action").and_then(Value::as_str);
    match super::registry::ToolRegistry::normalize_name(name).as_str() {
        "computer" => with_request(|request| super::untrusted_lock_risk::computer_consequence(args, request)),
        "desktop" if action == Some("launch") => with_request(|request| super::untrusted_lock_risk::launch_consequence(args, request)),
        "desktop" if action == Some("close") => with_request(|request| super::untrusted_lock_risk::close_consequence(args, request)),
        // Everybody in that world reads it.
        "minecraft" if action == Some("say") => Some("fala no chat público do jogo"),
        _ if super::access::leaves_a_standing_order(name, args) => with_request(|request| super::untrusted_lock_risk::lasting_order_consequence(args, request)),
        _ => destructive.then_some("tool com efeito fora da conversa"),
    }
}

/// The user's own words in this turn.
pub(crate) fn user_request() -> String {
    with_request(|request| request.clone())
}

/// Mika read something from outside a moment ago and the guard is on.
pub(crate) fn read_outside_content(store: Option<&ConfigStore>, now: Instant) -> bool {
    guard_enabled(store) && active_flag_at(now).is_some()
}

/// `Some` quando esta chamada tem de passar pela janela de aprovação agora, sem atalho de
/// "Permitir sempre": a Mika leu conteúdo de fora há menos de [`TAINT_WINDOW`] e a
/// ação tem consequência que o usuário não pediu.
pub(crate) fn requires_fresh_approval(store: Option<&ConfigStore>, origin: ToolOrigin, name: &str, args: &Value, destructive: bool, now: Instant) -> Option<Flag> {
    if origin != ToolOrigin::Llm || !guard_enabled(store) {
        return None;
    }
    let flag = active_flag_at(now)?;
    let reason = consequence(name, args, destructive)?;
    log::info!("untrusted_lock: {name} pede aprovação depois de ler {} ({reason})", flag.origin);
    Some(flag)
}

/// Começa um teste com a marca limpa (por thread, ver `with_flag`).
#[cfg(test)]
pub(crate) fn test_serial() {
    clear();
    note_user_request("");
}

#[cfg(test)]
#[path = "untrusted_lock_tests.rs"]
mod tests;
