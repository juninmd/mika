//! Aprovação para ações com consequência depois que a Mika lê conteúdo de fora.
//!
//! Todo texto de fora (tela, página, busca, MCP, relatório de agente) entra no prompt pelo rótulo
//! `NAO SAO INSTRUCOES` (`browser::label_untrusted_content`, `brain::awareness::prompts`). Ali ele
//! também passa por [`observe`], que marca a ORIGEM: "a Mika leu conteúdo de fora agora". Enquanto
//! essa marca vale ([`TAINT_WINDOW`]), uma ação com consequência pedida pelo MODELO sempre abre a
//! janela de aprovação — mesmo com "Permitir sempre" ou o yolo mode —, e essa aprovação não oferece
//! "sempre" (`broker.rs`). O que é consequência está em [`super::untrusted_lock_risk`]: rolar,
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
    static CARD_REPLY: std::cell::RefCell<Option<String>> = const { std::cell::RefCell::new(None) };
}

#[cfg(not(test))]
static CARD_REPLY: Mutex<Option<String>> = Mutex::new(None);

#[cfg(not(test))]
fn with_card_reply<R>(f: impl FnOnce(&mut Option<String>) -> R) -> R {
    f(&mut CARD_REPLY.lock().unwrap_or_else(|e| e.into_inner()))
}

#[cfg(test)]
fn with_card_reply<R>(f: impl FnOnce(&mut Option<String>) -> R) -> R {
    CARD_REPLY.with(|cell| f(&mut cell.borrow_mut()))
}

#[cfg(not(test))]
fn with_request<R>(f: impl FnOnce(&mut String) -> R) -> R {
    f(&mut REQUEST.lock().unwrap_or_else(|e| e.into_inner()))
}

#[cfg(test)]
fn with_request<R>(f: impl FnOnce(&mut String) -> R) -> R {
    REQUEST.with(|cell| f(&mut cell.borrow_mut()))
}

/// Guarda o que o usuário pediu neste turno: só as palavras dele liberam uma ação com consequência.
pub(crate) fn note_user_request(text: &str) {
    let from_card = with_card_reply(|slot| slot.take_if(|reply| reply.as_str() == text.trim()).is_some());
    with_request(|slot| *slot = if from_card { String::new() } else { text.to_string() });
}

/// A button of a desktop card is about to speak for the user (`modules/widgets`). Its words are the
/// model's, maybe copied from an e-mail it read: they start a turn, but free no action.
pub(crate) fn note_card_reply(text: &str) {
    with_card_reply(|slot| *slot = Some(text.trim().to_string()));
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
        _ => destructive.then_some("tool com efeito fora da conversa"),
    }
}

/// `Some` quando esta chamada tem de passar pela janela de aprovação agora, sem atalho de
/// "Permitir sempre" nem yolo mode: a Mika leu conteúdo de fora há menos de [`TAINT_WINDOW`] e a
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
