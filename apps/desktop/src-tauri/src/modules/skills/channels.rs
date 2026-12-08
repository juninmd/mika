//! Canais `mika:skills-*` da tela de Skills: listar (locais + MCP) e abrir a pasta.
//!
//! Toda rota é da superfície do dono. Não há canal de gravação: a skill é uma pasta que o usuário
//! cria no disco, e a tela mostra por que uma pasta inválida não é usada.

use async_trait::async_trait;
use serde_json::{json, Value};
use tauri::AppHandle;

use crate::native::NativeModule;
use crate::protocol::InvokeContext;
use crate::shell_actions::is_owner_surface;

pub const CH_LIST: &str = "mika:skills-list";
pub const CH_OPEN_DIR: &str = "mika:skills-open-dir";
const CHANNELS: &[&str] = &[CH_LIST, CH_OPEN_DIR];

struct SkillsModule;

#[async_trait]
impl NativeModule for SkillsModule {
    fn name(&self) -> &'static str {
        "skills"
    }

    fn channels(&self) -> &'static [&'static str] {
        CHANNELS
    }

    async fn invoke(&self, app: &AppHandle, ctx: &InvokeContext, channel: &str, _payload: Value) -> Result<Value, String> {
        if !is_owner_surface(ctx.window_type) {
            return Err(format!("{channel} recusado para {:?}", ctx.window_type));
        }
        let dir = crate::state::app_data_dir(app).map_err(|e| e.to_string())?.join("skills");
        match channel {
            CH_LIST => Ok(json!({ "dir": dir, "skills": super::list_all().await })),
            CH_OPEN_DIR => open_dir(&dir),
            other => Err(format!("canal '{other}' declarado em `skills` mas não tratado")),
        }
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
