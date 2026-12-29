//! Global shortcuts (they work with the window out of focus), over `tauri_plugin_global_shortcut`.
//!
//! - [`catalog`]: which ones exist, their default keys and which keys are allowed;
//! - [`registry`]: keeps the OS registration equal to the `shortcuts.*` config;
//! - [`channel`]: what the "Atalhos" settings tab calls to change a key or turn one off;
//! - this file: what each shortcut does.
//!
//! What the OS answers is the REAL result: `Err` means another program owns the combination. It
//! never stops the boot; it becomes a log line and a warning in the settings tab.

mod catalog;
mod channel;
mod registry;

use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_global_shortcut::ShortcutState;

pub fn modules() -> Vec<Box<dyn crate::native::NativeModule>> {
    vec![Box::new(channel::GlobalShortcutsModule)]
}

/// Canais que o renderer escuta quando o atalho dispara. Espelham `DESKTOP_EVENT_CHANNELS` em
/// `packages/sdk/src/contracts/desktop-ipc-channels.ts`.
const TOGGLE_MIC: &str = "shortcut:toggle-mic";
const TOGGLE_INPUT: &str = "shortcut:toggle-input";
/// Segurar-para-falar: `{ "pressed": bool }` na borda de descida e na de subida da tecla.
const PUSH_TO_TALK: &str = "shortcut:push-to-talk";
/// Conversa rápida pelo dock de borda: abre o chat compacto E o microfone. O renderer decide o resto
/// (`useGlobalShortcuts::onDockTalk`); também tira o dock do modo discreto (`dock_discreet.rs`).
const DOCK_TALK: &str = "shortcut:dock-talk";

/// What each shortcut does ([`run`]).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Action {
    /// Avisa o renderer, e **não** traz a janela para a frente — mexer no microfone não pode roubar o
    /// foco de quem está jogando.
    ToggleMic,
    /// Segurado = microfone aberto; soltou, fecha — o mesmo caminho de segurar o botão de mic do dock.
    PushToTalk,
    /// Traz para a frente ANTES de avisar: o usuário vai digitar, então a janela precisa do foco.
    ToggleInput,
    /// Chat compacto e microfone, sem trazer a janela para a frente.
    DockTalk,
    /// Alterna visibilidade. Não manda evento nenhum — é ação de janela, não do renderer.
    ToggleVisibility,
    MuteSpeech,
    VisionScreenshot,
    ScreenAsk,
    /// Atalho de pânico: mic e tela de uma vez, o mesmo interruptor do item da bandeja.
    PauseSenses,
}

/// Registers the shortcuts at boot and again on every change of the `shortcuts.*` config, whoever
/// wrote it (settings tab or an imported backup).
pub fn register_app_shortcuts(app: &AppHandle) {
    let store = match crate::state::config_store(app) {
        Ok(store) => store,
        Err(error) => {
            log::error!("atalhos: ConfigStore indisponível ({error}); nenhum atalho global foi registrado");
            return;
        }
    };
    registry::sync(app, &store);
    let (app, watched) = (app.clone(), store.clone());
    store.watch(Box::new(move |path, _| {
        if !path.starts_with(catalog::NAMESPACE) {
            return;
        }
        // Never inline: registering waits for the main thread, and the store drops the notifications of
        // every other setting saved while an observer runs.
        let (app, store) = (app.clone(), watched.clone());
        tauri::async_runtime::spawn_blocking(move || {
            let _editing = channel::editing();
            registry::sync(&app, &store);
        });
    }));
}

fn run(app: &AppHandle, action: Action, state: ShortcutState) {
    if action == Action::PushToTalk {
        return push_to_talk(app, state);
    }
    // O SO emite Pressed E Released; sem este filtro cada aperto dispara a ação duas vezes.
    if state != ShortcutState::Pressed {
        return;
    }
    match action {
        Action::ToggleMic => emit(app, TOGGLE_MIC, json!(null)),
        Action::DockTalk => emit(app, DOCK_TALK, json!(null)),
        Action::ToggleInput => {
            show_main_window(app);
            emit(app, TOGGLE_INPUT, json!(null));
        }
        Action::ToggleVisibility => toggle_visibility(app),
        Action::MuteSpeech => toggle_mute(),
        Action::VisionScreenshot => drop(tauri::async_runtime::spawn(dispatch_screenshot_shortcut())),
        Action::ScreenAsk => {
            let app = app.clone();
            tauri::async_runtime::spawn(async move { crate::modules::vision::open_screen_ask_from_shortcut(&app) });
        }
        Action::PauseSenses => {
            crate::tray::toggle_senses(app);
        }
        Action::PushToTalk => {}
    }
}

fn emit(app: &AppHandle, channel: &str, payload: Value) {
    if let Some(window) = app.get_webview_window(crate::windows::MAIN) {
        let _ = window.emit(channel, payload);
    }
}

fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(crate::windows::MAIN) {
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn toggle_visibility(app: &AppHandle) {
    match app.get_webview_window(crate::windows::MAIN) {
        Some(window) if window.is_visible().unwrap_or(false) => {
            let _ = window.hide();
        }
        _ => show_main_window(app),
    }
}

/// Tecla segurada agora? O SO repete `Pressed` enquanto a tecla está baixa (auto-repeat); só as
/// bordas viram evento.
static PUSH_TO_TALK_HELD: AtomicBool = AtomicBool::new(false);

/// Borda que o renderer precisa ver, ou `None` para auto-repeat / soltar sem ter apertado.
fn push_to_talk_edge(held: bool, state: ShortcutState) -> Option<bool> {
    let pressed = state == ShortcutState::Pressed;
    (pressed != held).then_some(pressed)
}

fn push_to_talk(app: &AppHandle, state: ShortcutState) {
    if let Some(pressed) = push_to_talk_edge(PUSH_TO_TALK_HELD.load(Ordering::SeqCst), state) {
        PUSH_TO_TALK_HELD.store(pressed, Ordering::SeqCst);
        emit(app, PUSH_TO_TALK, json!({ "pressed": pressed }));
    }
}

/// A key unregistered while held never sends its release: without this the mic would stay open.
fn release(app: &AppHandle, action: Action) {
    if action == Action::PushToTalk {
        push_to_talk(app, ShortcutState::Released);
    }
}

/// Espelha `MUTE_WINDOW_MS` do TS: 15 minutos de mudo por aperto.
///
/// `pub(crate)`: `voice::silence_command` reusa a MESMA janela para o comando de voz equivalente
/// (`"cala a boca"`) — um comando falado não é mais nem menos definitivo que o atalho de teclado.
pub(crate) const MUTE_WINDOW_MS: i64 = 15 * 60_000;

/// Instante (epoch ms) até quando a fala está muda; `0` = não muda agora. Um único processo, então
/// um estático basta — mesmo padrão de `now_ms()` privado por módulo já usado no resto do crate.
fn now_ms() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}

/// Porte de `nextMutePayload` (`main/infrastructure/mute-shortcut.ts`): alterna — se já está mudo,
/// desmuda agora; senão muda pelos próximos [`MUTE_WINDOW_MS`]. `currently_muted` vem do MESMO
/// estado que a TTS respeita (`speech_mute`): um estado próprio aqui inverteria o atalho sempre que
/// o mudo viesse de outro lugar (a tool `voice mute`).
fn next_mute_payload(currently_muted: bool, now: i64) -> serde_json::Value {
    if currently_muted {
        return json!({ "muted": false });
    }
    json!({ "muted": true, "untilMs": now + MUTE_WINDOW_MS })
}

/// Alterna o mudo da fala: publica o `EventKey::MuteSpeech` que `voice::tts::bus_bridge` consome via
/// `speech_mute::apply`.
fn toggle_mute() {
    let now = now_ms();
    let payload = next_mute_payload(crate::modules::voice::tts::speech_mute::is_muted(now), now);
    crate::events::bus().publish(crate::events::EventKey::MuteSpeech, payload);
}

/// Captura a tela, manda analisar pela tool `vision_capture` e publica
/// `EventKey::BrainProactiveThought`, consumido por `modules::brain::thought::spawn_thought_service`.
async fn dispatch_screenshot_shortcut() {
    let result = crate::modules::tools::registry()
        .execute("vision_capture", json!({ "action": "screenshot" }))
        .await;

    match result {
        Ok(value) => {
            if value["success"].as_bool() != Some(true) {
                // Falha de negócio (visão desligada, captura vazia, provedor fora) — mesmo
                // tratamento silencioso do TS (`ctx.logger.warn`, sem propagar ao usuário).
                log::warn!("atalho de captura de tela: vision_capture sem sucesso: {value}");
                return;
            }
            let Some(analysis) = value["data"]["analysis"].as_str() else {
                return;
            };
            crate::events::bus().publish(
                crate::events::EventKey::BrainProactiveThought,
                crate::modules::vision::proactive_thought_payload_for_screenshot(analysis),
            );
        }
        Err(error) => log::warn!("atalho de captura de tela: vision_capture falhou: {error}"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// O atalho alterna a partir do estado que a TTS respeita: mudo vindo da tool também desmuda.
    #[test]
    fn the_mute_shortcut_toggles_from_the_real_speech_state() {
        assert_eq!(next_mute_payload(true, 1_000), json!({ "muted": false }));
        assert_eq!(next_mute_payload(false, 1_000), json!({ "muted": true, "untilMs": 1_000 + MUTE_WINDOW_MS }));
    }

    /// Auto-repeat do SO manda `Pressed` várias vezes com a tecla baixa: só a primeira abre o mic, e
    /// soltar fecha uma vez — sem isto o renderer recebia um `setMic(true)` a cada ~30 ms.
    #[test]
    fn push_to_talk_emits_only_the_press_and_release_edges() {
        assert_eq!(push_to_talk_edge(false, ShortcutState::Pressed), Some(true));
        assert_eq!(push_to_talk_edge(true, ShortcutState::Pressed), None);
        assert_eq!(push_to_talk_edge(true, ShortcutState::Released), Some(false));
        assert_eq!(push_to_talk_edge(false, ShortcutState::Released), None);
    }

    /// O canal tem de existir no contrato que a ponte escuta, ou o atalho emite para ninguém.
    #[test]
    fn every_shortcut_event_is_in_the_desktop_ipc_contract() {
        let contract = include_str!("../../../../../../packages/sdk/src/contracts/desktop-ipc-channels.ts");
        for channel in [TOGGLE_MIC, TOGGLE_INPUT, PUSH_TO_TALK, DOCK_TALK] {
            assert!(contract.contains(&format!("'{channel}'")), "canal {channel} fora de desktop-ipc-channels.ts");
        }
    }
}
