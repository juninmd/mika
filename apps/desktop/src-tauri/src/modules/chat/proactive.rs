//! `send_awareness`/`send_reminder`/`send_proactive_unless` — um turno de chat SEM mensagem de usuário, disparado pelo motor proativo
//! (`brain::awareness::ProactiveEngine`). Reusa o MESMO par observador/barramento de `send.rs`
//! (`turn_event_bus`) para que a fala automática (AutoSpeak) trate um turno proativo como qualquer
//! outro. O renderer recebe só a mensagem final (`assistant_bridge`), como no TS: repassar o
//! thinking/stream acendia "PENSANDO" no HUD para uma fala que ninguém pediu.
//!
//! `run_turn_llm_raw` (não `run_turn_llm`) é o turno certo aqui: aceita `user_content` sem exigir
//! que ele seja literalmente "o que o usuário disse" — é o mesmo par que `game_session_tool`/
//! `game_knowledge_tool` já usam para turnos instrucionais sem mensagem de usuário real.
//!
//! Histórico: só a fala (papel `assistant`) é gravada, via o chokepoint de escrita já existente
//! (`super::append_message`, sobre o MESMO `chat.db`) — um turno proativo não tem "mensagem de
//! usuário" para gravar, mesmo comportamento de `sendProactive` no TS.

use tauri::AppHandle;

use super::send::turn_event_bus;
use crate::config::store::ConfigStore;
use crate::events::{bus, EventBus, EventKey};
use crate::modules::brain::turn;

const RESULT_ATTEMPTS: u32 = 15;
const RESULT_RETRY: std::time::Duration = std::time::Duration::from_secs(20);

/// Holds the turn's bus events until the finished text is approved: AutoSpeak streams
/// `StreamChunk`, so publishing live spoke drafts that the repetition guard or the staleness
/// checks in `run_proactive_turn` later discarded (smoke 2026-09-26).
struct ProactiveTurnObserver<'a> {
    bus: &'a EventBus,
    held: std::sync::Mutex<Vec<(EventKey, serde_json::Value)>>,
}

impl<'a> ProactiveTurnObserver<'a> {
    fn new(bus: &'a EventBus) -> Self {
        Self { bus, held: std::sync::Mutex::new(Vec::new()) }
    }

    fn release(&self) {
        for (key, payload) in self.held.lock().unwrap_or_else(|e| e.into_inner()).drain(..) {
            self.bus.publish(key, payload);
        }
    }
}

impl turn::TurnObserver for ProactiveTurnObserver<'_> {
    fn emit(&self, event: turn::TurnEvent) {
        // Turno proativo não tem "conteúdo do usuário" — string vazia no mapeamento reaproveitado de
        // `send.rs` (só `ThinkingStart` usa `userContent`, e HUD/AutoSpeak não dependem dele aqui).
        if let Some((key, mut payload)) = turn_event_bus(&event, "") {
            // Keeps the post-turn pipeline from storing a speech nobody asked for as a conversation.
            if let Some(map) = payload.as_object_mut() {
                map.insert("origin".into(), serde_json::Value::from(crate::modules::brain::post_turn::BACKGROUND_ORIGIN));
            }
            self.held.lock().unwrap_or_else(|e| e.into_inner()).push((key, payload));
        }
    }
}

/// A fired reminder: never held back as a repeat — "beber água" twice a day is the point.
pub async fn send_reminder(app: &AppHandle, store: &ConfigStore, prompt: &str) -> String {
    send_reminder_unless(app, store, prompt, &|| false).await
}

/// A reminder whose moment can pass while the LLM thinks: `stale()` drops it before it is spoken.
pub(super) async fn send_reminder_unless(app: &AppHandle, store: &ConfigStore, prompt: &str, stale: &(dyn Fn() -> bool + Sync)) -> String {
    let (_handle, signal) = turn::TurnAbortHandle::new();
    run_proactive_turn(app, store, prompt, signal, stale, false, None).await.into_text()
}

/// The result of long work the user asked for: a line is dropped when the user speaks over it, and a
/// lively conversation can drop several in a row, so this one is tried again for about five minutes.
/// It gives up as soon as `stale()` says the line lost its point. `false`: never spoken.
pub async fn send_reminder_until_heard(app: &AppHandle, store: &ConfigStore, prompt: &str, stale: &(dyn Fn() -> bool + Sync)) -> bool {
    for attempt in 0..RESULT_ATTEMPTS {
        if attempt > 0 {
            tokio::time::sleep(RESULT_RETRY).await;
        }
        if stale() {
            return false;
        }
        if !send_reminder_unless(app, store, prompt, stale).await.is_empty() {
            return true;
        }
    }
    false
}

/// How a routine turn ended: `Passed` is the model saying there was nothing to report.
pub enum RoutineReply {
    Spoken(String),
    Passed,
    Silent,
}

/// A routine run: like a reminder, but the model may answer [`super::proactive_novelty::PASS_TOKEN`]
/// when the instruction only asks it to speak if something holds, so "nada novo" is not spoken.
pub async fn send_routine(app: &AppHandle, store: &ConfigStore, prompt: &str) -> RoutineReply {
    let (_handle, signal) = turn::TurnAbortHandle::new();
    match run_proactive_turn(app, store, prompt, signal, &|| false, false, None).await {
        ProactiveReply::Spoken(text) => RoutineReply::Spoken(text),
        ProactiveReply::HeldBack => RoutineReply::Passed,
        ProactiveReply::Silent => RoutineReply::Silent,
    }
}

/// How a proactive turn ended. `HeldBack` is a choice (a repeat, or the model passed), not a failure:
/// the awareness engine keeps its cooldown for it so she waits instead of rephrasing right away.
enum ProactiveReply {
    Spoken(String),
    HeldBack,
    Silent,
}

impl ProactiveReply {
    fn into_text(self) -> String {
        match self {
            Self::Spoken(text) => text,
            Self::HeldBack | Self::Silent => String::new(),
        }
    }
}

/// The awareness engine's turn: sees what she said lately and may pass, see [`super::proactive_novelty`].
/// `topic` reaches the renderer with the line, for the "agora não"/"boa hora" buttons on its bubble.
pub async fn send_awareness(app: &AppHandle, store: &ConfigStore, prompt: &str, topic: Option<&'static str>) -> String {
    let recent = crate::modules::brain::guards::repetition_guard().recent().to_vec();
    let prompt = super::proactive_novelty::with_recent_lines(prompt, &recent);
    let (_handle, signal) = turn::TurnAbortHandle::new();
    match run_proactive_turn(app, store, &prompt, signal, &|| false, true, topic).await {
        ProactiveReply::HeldBack => crate::modules::brain::awareness::engine::HELD_BACK.to_string(),
        reply => reply.into_text(),
    }
}

/// The repetition guard's meaning check runs the ONNX embedder: blocking work, kept off the async
/// workers that also drive the user's chat turn.
async fn approve_off_thread(text: &str) -> bool {
    let text = text.to_string();
    tokio::task::spawn_blocking(move || crate::modules::brain::guards::approve_proactive(&text))
        .await
        .unwrap_or_else(|error| {
            log::warn!("guarda de repetição falhou, fala proativa retida: {error}");
            false
        })
}

/// Turno proativo que desiste se `stale()` virar verdade — antes do LLM e antes de falar/gravar.
/// O wizard usa isto: clicar rápido por 4 etapas não pode enfileirar 4 falas, das quais o balão
/// mostra só a última.
pub async fn send_proactive_unless(
    app: &AppHandle,
    store: &ConfigStore,
    prompt: &str,
    stale: &(dyn Fn() -> bool + Sync),
) -> String {
    if stale() {
        return String::new();
    }
    let (_handle, signal) = turn::TurnAbortHandle::new();
    run_proactive_turn(app, store, prompt, signal, stale, true, None).await.into_text()
}

/// O corpo comum: chama o LLM, descarta se um turno real começou enquanto esperava
/// (`stale`/`chat_turns_started`), grava e fala se o texto veio não-vazio e passou pelo guarda de repetição.
#[allow(clippy::too_many_arguments)]
async fn run_proactive_turn(
    app: &AppHandle,
    store: &ConfigStore,
    prompt: &str,
    signal: turn::TurnAbortSignal,
    stale: &(dyn Fn() -> bool + Sync),
    repetition_guarded: bool,
    topic: Option<&'static str>,
) -> ProactiveReply {
    let observer = ProactiveTurnObserver::new(bus());
    let turns_before = turn::chat_turns_started();
    // `PromptFamily::Chat`: jogada proativa é a mesma família de prompt do chat principal (persona)
    // — mesmo slot de KV-cache, ver `turn::kv_cache_id_slot` (item 6).
    let prompt = super::with_mood(prompt, &crate::modules::features::mood::current_mood_label());
    let outcome = turn::run_turn_llm_raw_family(turn::PromptFamily::Chat, store, None, &prompt, signal, &observer).await;
    // A fila de fundo espera o chat: se o usuário falou enquanto esta fala esperava, ela nasceu
    // velha (um "pode falar" DEPOIS da resposta ao que ele disse).
    let outdated = outcome.is_ok() && (turn::chat_turns_started() != turns_before || stale());
    // Before the guard: approving records the line, and a pass is not a line.
    let repeated = match &outcome {
        Ok(result) if repetition_guarded && !outdated && !super::proactive_novelty::is_pass(&result.text) => {
            !approve_off_thread(&result.text).await
        }
        _ => false,
    };
    match outcome {
        Ok(_) if outdated => ProactiveReply::Silent,
        Ok(result) if super::proactive_novelty::is_pass(&result.text) => ProactiveReply::HeldBack,
        // Same observation, same line: TS dropped it here too (`chat-proactive.runtime.ts`).
        Ok(_) if repeated => ProactiveReply::HeldBack,
        Ok(result) if !result.text.trim().is_empty() => {
            match super::chat_db_path(app) {
                Ok(db_path) => {
                    if let Err(error) = super::append_message(&db_path, "assistant", &result.text) {
                        log::warn!("fala proativa gerada mas não persistida no histórico: {error}");
                    }
                }
                Err(error) => log::warn!("fala proativa gerada mas chat.db não resolveu: {error}"),
            }
            observer.release();
            let (provider, model) = super::send::resolve_health_key(store);
            let cost = if result.served_by_failover {
                (!result.failover_paid).then_some(0.0)
            } else {
                crate::modules::token_usage::cost_for(app, &provider, &model, &result.usage)
            };
            if result.served_by_failover {
                crate::modules::token_usage::record_backup(app, "chat", &provider, &model, &result.usage, cost, None);
            } else {
                crate::modules::token_usage::record(app, "chat", &provider, &model, &result.usage, cost);
            }
            let context_window = crate::modules::llm::model_profile::effective_context_window(store, &provider, &model).await;
            let mut payload = super::assistant_bridge::turn_payload(&result.text, super::send::now_millis(), &result.usage, cost, context_window);
            if let Some(topic) = topic {
                payload["topic"] = serde_json::json!(topic);
            }
            super::assistant_bridge::emit_to_renderer(app, &payload);
            ProactiveReply::Spoken(result.text)
        }
        Ok(_) => ProactiveReply::Silent,
        Err(error) => {
            log::warn!("turno proativo falhou: {error}");
            ProactiveReply::Silent
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Smoke 2026-09-26: a draft the repetition guard later drops was already streaming to TTS.
    #[tokio::test]
    async fn proactive_turn_events_reach_the_bus_only_once_released() {
        use turn::TurnObserver;
        let local = EventBus::new();
        let mut sub = local.subscribe();
        let observer = ProactiveTurnObserver::new(&local);
        observer.emit(turn::TurnEvent::TextChunk("oi".into()));
        let early = tokio::time::timeout(std::time::Duration::from_millis(50), sub.recv()).await;
        assert!(early.is_err(), "nothing may be spoken before the text is approved");
        observer.release();
        let late = tokio::time::timeout(std::time::Duration::from_millis(50), sub.recv()).await.unwrap().unwrap();
        assert_eq!(late.key, EventKey::StreamChunk);
    }
}
