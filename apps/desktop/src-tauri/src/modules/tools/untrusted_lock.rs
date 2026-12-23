//! Aprovação obrigatória depois que a Mika lê conteúdo de fora.
//!
//! Todo texto de fora (tela, página, busca, MCP, relatório de agente) entra no prompt pelo rótulo
//! `NAO SAO INSTRUCOES` (`browser::label_untrusted_content`, `brain::awareness::prompts`). Ali ele
//! também passa por [`observe`], que marca a ORIGEM: "a Mika leu conteúdo de fora agora". Enquanto
//! essa marca vale ([`TAINT_WINDOW`]), o `computer` pedido pelo MODELO sempre abre a janela de
//! aprovação — mesmo com "Permitir sempre" ou o yolo mode, que pulariam a janela —, e essa
//! aprovação não oferece "sempre" (`broker.rs::gate_destructive`).
//!
//! **Por que pela origem e não pelo texto.** Um filtro de frases deixa passar paráfrase, outro
//! idioma e texto codificado (OWASP, "LLM Prompt Injection Prevention Cheat Sheet"; "Design Patterns
//! for Securing LLM Agents against Prompt Injections", 2025): depois que o agente leu conteúdo de
//! fora, ele não pode disparar ação com consequência sozinho. A origem não se disfarça. O detector
//! de frases ([`super::untrusted_instructions`]) ficou só como aviso no log e no [`Flag`].
//!
//! Livres: `computer` com `action: "find"` (só lista elementos), chamadas da UI
//! (`ToolOrigin::User`) e do sistema. A chave `computer-use.screenGuard` (ligada por padrão) na aba
//! Controle do computador desliga a regra; a parada de emergência limpa a marca.

#[cfg(not(test))]
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde_json::Value;

use super::untrusted_instructions::assess;
use super::ToolOrigin;
use crate::config::store::ConfigStore;

/// Quanto tempo depois do último conteúdo de fora os cliques continuam pedindo aprovação.
pub(crate) const TAINT_WINDOW: Duration = Duration::from_secs(10 * 60);
pub(crate) const GUARD_PATH: &str = "computer-use.screenGuard";
const GUARDED_TOOL: &str = "computer";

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
fn with_flag<R>(f: impl FnOnce(&mut Option<Flag>) -> R) -> R {
    f(&mut FLAG.lock().unwrap_or_else(|e| e.into_inner()))
}

// Nos testes a marca é por thread: os testes rodam em paralelo e qualquer um que rotule conteúdo
// (`label_untrusted_content`) marcaria a origem no meio de outro.
#[cfg(test)]
thread_local! {
    static FLAG: std::cell::RefCell<Option<Flag>> = const { std::cell::RefCell::new(None) };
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

fn is_guarded_call(origin: ToolOrigin, name: &str, args: &Value) -> bool {
    origin == ToolOrigin::Llm && name == GUARDED_TOOL && args.get("action").and_then(Value::as_str) != Some("find")
}

/// `Some` quando esta chamada tem de passar pela janela de aprovação agora, sem atalho de
/// "Permitir sempre" nem yolo mode: a Mika leu conteúdo de fora há menos de [`TAINT_WINDOW`].
pub(crate) fn requires_fresh_approval(store: Option<&ConfigStore>, origin: ToolOrigin, name: &str, args: &Value, now: Instant) -> Option<Flag> {
    if !is_guarded_call(origin, name, args) || !guard_enabled(store) {
        return None;
    }
    active_flag_at(now)
}

/// Começa um teste com a marca limpa (por thread, ver `with_flag`).
#[cfg(test)]
pub(crate) fn test_serial() {
    clear();
}

#[cfg(test)]
#[path = "untrusted_lock_tests.rs"]
mod tests;
