//! Canal `mika:screen-ask` e o atalho Ctrl/Cmd+Shift+A de [`super::screen_ask`].
//!
//! `capture` pelo botão esconde a janela da Mika por um instante, para ela não sair na foto. Pelo
//! atalho a captura vem ANTES de trazer a janela para a frente: o que está na tela é o outro app.

use std::time::Duration;

use async_trait::async_trait;
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

use super::screen_ask;
use crate::native::NativeModule;
use crate::protocol::InvokeContext;
use crate::shell_actions::is_owner_surface;

pub const CH_SCREEN_ASK: &str = "mika:screen-ask";
/// Espelhado em `DESKTOP_EVENT_CHANNELS.ScreenAskOpen`.
pub const OPEN_EVENT: &str = "mika:event:screen-ask:open";
const ACCELERATOR: &str = "CommandOrControl+Shift+A";
const HIDE_SETTLE: Duration = Duration::from_millis(350);

pub struct ScreenAskModule;

#[async_trait]
impl NativeModule for ScreenAskModule {
    fn name(&self) -> &'static str {
        "screen-ask"
    }

    fn channels(&self) -> &'static [&'static str] {
        &[CH_SCREEN_ASK]
    }

    async fn invoke(&self, app: &AppHandle, ctx: &InvokeContext, channel: &str, payload: Value) -> Result<Value, String> {
        if !is_owner_surface(ctx.window_type) {
            return Err(format!("{channel} recusado para {:?}", ctx.window_type));
        }
        let store = crate::state::config_store(app)?;
        match payload.get("action").and_then(Value::as_str) {
            Some("capture") => capture_without_mika(app, &store).await,
            Some("ask") => ask(app, &store, &payload).await,
            Some("cancel") => {
                screen_ask::discard();
                Ok(json!({ "ok": true }))
            }
            other => Err(format!("ação desconhecida em {CH_SCREEN_ASK}: {other:?}")),
        }
    }
}

async fn capture_without_mika(app: &AppHandle, store: &crate::config::store::ConfigStore) -> Result<Value, String> {
    let window = app.get_webview_window(crate::windows::MAIN).filter(|w| w.is_visible().unwrap_or(false));
    if let Some(window) = &window {
        let _ = window.hide();
        tokio::time::sleep(HIDE_SETTLE).await;
    }
    let shot = screen_ask::capture(store);
    if let Some(window) = &window {
        let _ = window.show();
        let _ = window.set_focus();
    }
    shot
}

async fn ask(app: &AppHandle, store: &crate::config::store::ConfigStore, payload: &Value) -> Result<Value, String> {
    let (question, crop, redactions) = screen_ask::parse_request(payload)?;
    let reading = screen_ask::read_crop(store, &question, crop, &redactions).await?;
    let vars = std::collections::HashMap::from([
        ("question".to_string(), question),
        ("analysis".to_string(), super::responses::label_screen_output(&reading)),
    ]);
    let prompt = crate::modules::chat::load_prompt_no_handle("brain", "screen-ask", &vars)?;
    let answer = crate::modules::chat::proactive::send_reminder(app, store, &prompt).await;
    if answer.trim().is_empty() {
        return Err("a Mika não conseguiu responder agora".into());
    }
    Ok(json!({ "answer": answer }))
}

/// Atalho global: captura o que está na tela agora, traz a Mika e abre o seletor de recorte.
pub fn register_shortcut(app: &AppHandle) {
    let handle = app.clone();
    let result = app.global_shortcut().on_shortcut(ACCELERATOR, move |_app, _shortcut, event| {
        if event.state() != ShortcutState::Pressed {
            return;
        }
        let app = handle.clone();
        tauri::async_runtime::spawn(async move { open_from_shortcut(&app) });
    });
    if let Err(error) = result {
        log::warn!("atalho {ACCELERATOR} (perguntar sobre a tela) recusado pelo sistema: {error}");
    }
}

fn open_from_shortcut(app: &AppHandle) {
    let Ok(store) = crate::state::config_store(app) else { return };
    let shot = screen_ask::capture(&store).unwrap_or_else(|error| json!({ "error": error }));
    let Some(window) = app.get_webview_window(crate::windows::MAIN) else { return };
    let _ = window.show();
    let _ = window.set_focus();
    let _ = window.emit(OPEN_EVENT, shot);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn channel_and_event_are_declared_in_the_typescript_contract() {
        let contract = include_str!("../../../../../../packages/sdk/src/contracts/desktop-ipc-channels.ts");
        assert!(contract.contains(&format!("'{CH_SCREEN_ASK}'")));
        assert!(contract.contains(&format!("ScreenAskOpen: '{OPEN_EVENT}'")));
    }
}
