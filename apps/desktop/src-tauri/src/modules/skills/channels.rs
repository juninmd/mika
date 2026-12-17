//! Canais `mika:skills-*` da tela de Skills: listar (locais + MCP) e abrir a pasta.
//!
//! Toda rota é da superfície do dono. A única gravação é `skills-learn` `save`, que grava a skill
//! que a própria Mika propôs (ver `learning.rs`) depois do clique do usuário.

use async_trait::async_trait;
use serde_json::{json, Value};
use tauri::AppHandle;

use crate::native::NativeModule;
use crate::protocol::InvokeContext;
use crate::shell_actions::is_owner_surface;

pub const CH_LIST: &str = "mika:skills-list";
pub const CH_OPEN_DIR: &str = "mika:skills-open-dir";
pub const CH_LEARN: &str = "mika:skills-learn";
const CHANNELS: &[&str] = &[CH_LIST, CH_OPEN_DIR, CH_LEARN];

struct SkillsModule;

#[async_trait]
impl NativeModule for SkillsModule {
    fn name(&self) -> &'static str {
        "skills"
    }

    fn channels(&self) -> &'static [&'static str] {
        CHANNELS
    }

    async fn invoke(&self, app: &AppHandle, ctx: &InvokeContext, channel: &str, payload: Value) -> Result<Value, String> {
        if !is_owner_surface(ctx.window_type) {
            return Err(format!("{channel} recusado para {:?}", ctx.window_type));
        }
        let dir = crate::state::app_data_dir(app).map_err(|e| e.to_string())?.join("skills");
        match channel {
            CH_LIST => Ok(json!({ "dir": dir, "sharedDir": super::shared_root(), "skills": super::list_all().await })),
            CH_OPEN_DIR => open_dir(&dir),
            CH_LEARN => learn(&dir, &payload),
            other => Err(format!("canal '{other}' declarado em `skills` mas não tratado")),
        }
    }
}

fn learn(dir: &std::path::Path, payload: &Value) -> Result<Value, String> {
    match payload.get("action").and_then(Value::as_str) {
        Some("pending") => Ok(json!({ "suggestion": super::learning::pending() })),
        Some("save") => super::learning::save_pending(dir),
        Some("dismiss") => {
            super::learning::dismiss();
            Ok(json!({ "ok": true }))
        }
        other => Err(format!("ação desconhecida em {CH_LEARN}: {other:?}")),
    }
}

fn open_dir(dir: &std::path::Path) -> Result<Value, String> {
    // Cria a pasta antes: abrir uma pasta inexistente vira erro do SO, e é por aqui que o usuário começa.
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    #[allow(deprecated)] // mesma escolha de `mcp/servers.rs::open_dir`
    tauri_plugin_shell::open::open(None, dir.to_string_lossy(), None).map_err(|e| e.to_string())?;
    Ok(json!({ "ok": true, "path": dir }))
}

/// Registra a tool `skill` (sem config) como efeito colateral, no mesmo padrão de `brain::modules()`.
pub fn modules() -> Vec<Box<dyn NativeModule>> {
    super::tool::register();
    vec![Box::new(SkillsModule)]
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Contrato cross-language: cada canal existe no contrato TS — senão a UI nunca o manda.
    #[test]
    fn every_channel_is_declared_in_the_typescript_contract() {
        let contract = include_str!("../../../../../../packages/sdk/src/contracts/desktop-ipc-channels.ts");
        for channel in CHANNELS {
            assert!(contract.contains(&format!("'{channel}'")), "canal {channel} não existe em desktop-ipc-channels.ts");
        }
    }
}
