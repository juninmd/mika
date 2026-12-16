//! Canal `mika:user-themes` da tela de temas: `list` lê a pasta, `open-dir` a abre no gerenciador
//! de arquivos. Só a superfície do dono; nenhum canal grava tema (o arquivo é do usuário).

use async_trait::async_trait;
use serde_json::{json, Value};
use tauri::AppHandle;

use crate::native::NativeModule;
use crate::protocol::InvokeContext;
use crate::shell_actions::is_owner_surface;

pub const CH_USER_THEMES: &str = "mika:user-themes";
const CHANNELS: &[&str] = &[CH_USER_THEMES];

struct ThemesModule;

#[async_trait]
impl NativeModule for ThemesModule {
    fn name(&self) -> &'static str {
        "themes"
    }

    fn channels(&self) -> &'static [&'static str] {
        CHANNELS
    }

    async fn invoke(&self, app: &AppHandle, ctx: &InvokeContext, channel: &str, payload: Value) -> Result<Value, String> {
        // A lista também pinta a janela principal e o HUD (o tema vale para todas), só não plugins.
        if matches!(ctx.window_type, crate::protocol::WindowType::PluginView | crate::protocol::WindowType::Unknown) {
            return Err(format!("{channel} recusado para {:?}", ctx.window_type));
        }
        let dir = super::dir(&crate::state::app_data_dir(app).map_err(|e| e.to_string())?);
        match payload["action"].as_str() {
            Some("list") => Ok(json!({ "dir": dir, "themes": super::scan(&dir) })),
            Some("open-dir") if is_owner_surface(ctx.window_type) => open_dir(&dir),
            Some("open-dir") => Err(format!("{channel} open-dir recusado para {:?}", ctx.window_type)),
            other => Err(format!("ação de tema desconhecida: {other:?}")),
        }
    }
}

fn open_dir(dir: &std::path::Path) -> Result<Value, String> {
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    #[allow(deprecated)] // mesma escolha de `skills/channels.rs::open_dir`
    tauri_plugin_shell::open::open(None, dir.to_string_lossy(), None).map_err(|e| e.to_string())?;
    Ok(json!({ "ok": true, "path": dir }))
}

pub fn modules() -> Vec<Box<dyn NativeModule>> {
    vec![Box::new(ThemesModule)]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_channel_is_declared_in_the_typescript_contract() {
        let contract = include_str!("../../../../../../packages/sdk/src/contracts/desktop-ipc-channels.ts");
        for channel in CHANNELS {
            assert!(contract.contains(&format!("'{channel}'")), "canal {channel} não existe em desktop-ipc-channels.ts");
        }
    }
}
