//! Retoma o assunto que o usuário deixou em aberto (`brain::open_loops`): um candidato por tick, o
//! mais antigo que já passou da pausa mínima. Respeita `memory.enabled`: com a memória desligada a
//! fila nem é consultada. Entregue, o assunto sai da fila; o cooldown por chave do motor segura o ritmo.

use super::prompts;
use super::types::{ProactiveCandidate, ProactiveProvider};
use crate::modules::brain::open_loops;
use crate::modules::memory::MemoryStore;

pub struct OpenLoopProvider {
    store: Option<&'static MemoryStore>,
    nickname: String,
}

impl OpenLoopProvider {
    pub fn new(store: Option<&'static MemoryStore>, nickname: String) -> Self {
        Self { store, nickname }
    }
}

impl ProactiveProvider for OpenLoopProvider {
    fn id(&self) -> &'static str {
        "open-loop"
    }

    fn due(&self, now_ms: u64) -> Option<ProactiveCandidate> {
        if !crate::modules::memory::recording_allowed_cached() {
            return None;
        }
        let item = open_loops::take_due(self.store?, now_ms as i64)?;
        match prompts::open_loop(&self.nickname, &item.text) {
            Ok(prompt) => Some(ProactiveCandidate { key: "open-loop".into(), priority: 5, label: "open loop".into(), prompt }),
            Err(error) => {
                log::error!("provider proativo 'open-loop': prompt não carregou: {error}");
                None
            }
        }
    }
}
