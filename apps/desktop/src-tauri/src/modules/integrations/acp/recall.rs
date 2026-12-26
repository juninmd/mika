//! Traz de volta o texto de uma sessão encerrada antes de o app reiniciar: o texto só vive na memória,
//! mas o próprio agente o reenvia no `session/load`. O processo sobe só para isso e sai em seguida.

use std::path::Path;
use std::sync::Arc;
use std::time::Duration;

use serde_json::Value;

use super::cancel::CancelFlag;
use super::emit::session_update_payload;
use super::manager::AcpState;
use super::metadata::AcpSessionMetadata;
use super::permissions::{DenyPermissionHandler, PermissionContext};
use super::process::validate_cwd_path;
use super::protocol::translate_session_update;
use super::session::open_resumed_session;
use crate::modules::integrations::settings::Settings;

const RECALL_TIMEOUT: Duration = Duration::from_secs(60);

impl AcpState {
    /// Não abre a sessão para o usuário nem deixa o agente trabalhar: nenhum pedido é enviado.
    pub async fn recall(&self, settings: &Settings, meta: &AcpSessionMetadata) -> Result<(), String> {
        if self.is_open(&meta.id) || !meta.resumable {
            return Err("this session cannot be read again".into());
        }
        let _opening = self.reserve(&meta.id)?;
        let agent = settings.acp_agents.iter().find(|agent| agent.id == meta.agent_id).ok_or("the agent of this session is not configured anymore")?;
        let preset = agent.presets.iter().find(|preset| Some(&preset.id) == meta.preset.as_ref());
        let cwd = validate_cwd_path(Path::new(&meta.cwd))?;
        let context = PermissionContext { session_id: meta.id.clone(), agent_id: agent.id.clone(), agent_name: agent.name.clone(), cancel: CancelFlag::new() };
        let (log, owner) = (self.history().clone(), meta.clone());
        let on_update = Arc::new(move |params: &Value| {
            if let Some(update) = translate_session_update(params) {
                log.record(session_update_payload(&owner.id, &owner.acp_session_id, &owner.agent_id, &owner.agent_name, update));
            }
        });
        self.history().begin_replay(&meta.id);
        let opened = open_resumed_session(agent, preset, &cwd, &meta.acp_session_id, Arc::new(DenyPermissionHandler), context, on_update, RECALL_TIMEOUT).await;
        self.history().end_replay(&meta.id, opened.is_ok());
        opened?.kill().await;
        Ok(())
    }
}
