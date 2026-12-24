//! Retoma o assunto que o usuário deixou em aberto (`brain::open_loops`): um candidato por tick, o
//! mais antigo que já passou da pausa mínima. Respeita `memory.enabled`: com a memória desligada a
//! fila nem é consultada. Só sai da fila quando a Mika de fato fala dele: barrado (horário silencioso,
//! conversa em andamento, LLM fora), continua lá até vencer. O cooldown por chave do motor segura o ritmo.

use std::sync::Mutex;

use super::prompts;
use super::types::{ProactiveCandidate, ProactiveProvider};
use crate::modules::brain::open_loops;
use crate::modules::memory::MemoryStore;

const KEY: &str = "open-loop";

pub struct OpenLoopProvider {
    store: Option<&'static MemoryStore>,
    nickname: String,
    /// `id` do assunto oferecido por último — o que [`ProactiveProvider::on_delivered`] tira da fila.
    offered: Mutex<Option<String>>,
}

impl OpenLoopProvider {
    pub fn new(store: Option<&'static MemoryStore>, nickname: String) -> Self {
        Self { store, nickname, offered: Mutex::new(None) }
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
        self.offer(now_ms)
    }

    fn on_delivered(&self, key: &str, _now_ms: u64) {
        if key != KEY {
            return;
        }
        let offered = self.offered.lock().unwrap_or_else(|e| e.into_inner()).take();
        let (Some(store), Some(id)) = (self.store, offered) else { return };
        if let Err(error) = open_loops::delete(store, &id) {
            log::warn!("provider proativo 'open-loop': assunto entregue não saiu da fila: {error}");
        }
    }
}

impl OpenLoopProvider {
    fn offer(&self, now_ms: u64) -> Option<ProactiveCandidate> {
        let item = open_loops::peek_due(self.store?, now_ms as i64)?;
        let prompt = prompts::open_loop(&self.nickname, &item.text)
            .inspect_err(|error| log::error!("provider proativo 'open-loop': prompt não carregou: {error}"))
            .ok()?;
        *self.offered.lock().unwrap_or_else(|e| e.into_inner()) = Some(item.id);
        Some(ProactiveCandidate { key: KEY.into(), priority: 5, label: "open loop".into(), prompt })
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use super::super::engine::{ProactiveEngine, ProactiveSender};
    use super::*;

    const T0: i64 = 1_000_000;
    const TOPIC: &str = "Escolher presente para a Bia";

    /// `due` só acrescenta o gate de `memory.enabled`, que lê um global de processo: aqui se prova a fila.
    struct Ungated(Arc<OpenLoopProvider>);
    impl ProactiveProvider for Ungated {
        fn id(&self) -> &'static str {
            self.0.id()
        }
        fn due(&self, now_ms: u64) -> Option<ProactiveCandidate> {
            self.0.offer(now_ms)
        }
        fn on_delivered(&self, key: &str, now_ms: u64) {
            self.0.on_delivered(key, now_ms);
        }
    }

    struct Reply(&'static str);
    #[async_trait::async_trait]
    impl ProactiveSender for Reply {
        async fn send(&self, _prompt: &str) -> String {
            self.0.to_string()
        }
    }

    /// Quantos assuntos sobram na fila depois de um tick às `hour` horas (silêncio das 23h às 7h).
    async fn left_after_a_tick(hour: u32, reply: &'static str) -> usize {
        let store: &'static MemoryStore = Box::leak(Box::new(MemoryStore::open_in_memory().unwrap()));
        open_loops::add(store, TOPIC, T0).unwrap();
        let provider = Arc::new(OpenLoopProvider::new(Some(store), "Jun".into()));
        let engine = ProactiveEngine::new(
            vec![Box::new(Ungated(provider))],
            Box::new(Reply(reply)),
            false,
            1_000,
            Box::new(|| (23, 7)),
            Box::new(|| 50.0),
            Box::new(move || hour),
        );
        let now = T0 + open_loops::MIN_AGE_MS;
        engine.tick(now as u64).await;
        open_loops::list(store, now).unwrap().len()
    }

    /// Às 23h30 a fala é barrada; o assunto era apagado mesmo assim, um por tick, e de manhã a fila
    /// estava vazia sem ela ter puxado nenhum.
    #[tokio::test]
    async fn a_topic_blocked_by_quiet_hours_stays_in_the_queue() {
        assert_eq!(left_after_a_tick(23, "E o presente da Bia?").await, 1);
    }

    #[tokio::test]
    async fn a_topic_leaves_the_queue_only_when_she_actually_speaks() {
        assert_eq!(left_after_a_tick(15, "").await, 1, "o LLM falhou: ela não falou nada");
        assert_eq!(left_after_a_tick(15, "E o presente da Bia?").await, 0);
    }
}
