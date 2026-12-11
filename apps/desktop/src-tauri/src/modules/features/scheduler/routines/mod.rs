//! Rotinas: a Mika faz uma coisa sozinha, uma vez ou de tempos em tempos (tela "Rotinas" + tool
//! `routine`). Moram junto de `scheduler` porque dividem o banco, o toggle mestre (`scheduler.enabled`)
//! e o motor de fala dos lembretes; a diferença é que o lembrete guarda um assunto e a rotina guarda
//! uma instrução com gatilho único, por intervalo ou diário, pausa e histórico de execuções.
//!
//! A ação de uma rotina é um turno de fala do LLM sem tools: nenhuma rotina executa efeito no PC sem
//! o gate de permissões, e o que precisar de tool fica fora desta primeira versão.

mod firing;
mod model;
mod store;
mod tool;

pub(super) use store::MIGRATION;

use std::sync::Arc;

use tauri::AppHandle;

use super::store::SchedulerStore;
use crate::config::store::ConfigStore;

/// Registra a tool `routine` e inicia a varredura; chamado por `scheduler::register`.
pub(super) fn register(store: Arc<SchedulerStore>, config: Arc<ConfigStore>, app: &AppHandle) {
    firing::spawn(app.clone(), Arc::clone(&store));
    tool::register(store, config, app.clone());
}
