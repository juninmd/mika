//! Fila de assuntos em aberto: o que o usuário deixou pendente numa conversa (pergunta sem resposta,
//! decisão adiada, compromisso com data) e que a Mika pode retomar depois, pelo motor proativo
//! (`awareness::open_loops_provider`). Vive no `MemoryStore` sob `mika:mem:open-loops`, então os
//! fluxos de "apagar memória" e o modo passageiro já a cobrem, sem caminho de limpeza próprio.
//! A lista é visível e apagável no painel de Memória (ação `open_loops` do `memory_console`).

pub mod extract;

use serde::{Deserialize, Serialize};

use crate::modules::memory::episodic::tokenize_query;
use crate::modules::memory::MemoryStore;

const KEY: &str = "mika:mem:open-loops";
const MAX_OPEN: usize = 20;
const MAX_TEXT_CHARS: usize = 140;
/// Um assunto vence em 3 dias: passado isso, perguntar vira ruído.
pub const TTL_MS: i64 = 3 * 24 * 60 * 60 * 1000;
/// A Mika só retoma depois de uma pausa; imediatamente seria repetir a conversa.
pub const MIN_AGE_MS: i64 = 20 * 60 * 1000;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenLoop {
    pub id: String,
    pub text: String,
    pub created_at: i64,
}

fn normalized(text: &str) -> String {
    tokenize_query(text).join(" ")
}

fn read_all(store: &MemoryStore) -> Result<Vec<OpenLoop>, String> {
    let mut loops: Vec<OpenLoop> = store.h_get_all(KEY)?.values().filter_map(|raw| serde_json::from_str(raw).ok()).collect();
    loops.sort_by_key(|item| item.created_at);
    Ok(loops)
}

/// Guarda um assunto novo. `false` quando já existe um igual ou a fila está cheia.
pub fn add(store: &MemoryStore, text: &str, now_ms: i64) -> Result<bool, String> {
    let clean: String = text.chars().filter(|c| !c.is_control()).collect::<String>().trim().chars().take(MAX_TEXT_CHARS).collect();
    if clean.is_empty() {
        return Ok(false);
    }
    let current = list(store, now_ms)?;
    if current.len() >= MAX_OPEN || current.iter().any(|item| normalized(&item.text) == normalized(&clean)) {
        return Ok(false);
    }
    let item = OpenLoop { id: format!("ol-{now_ms}-{}", current.len()), text: clean, created_at: now_ms };
    store.h_set(KEY, &item.id, &serde_json::to_string(&item).map_err(|e| e.to_string())?)?;
    Ok(true)
}

/// Os assuntos vigentes, do mais antigo ao mais novo; apaga os vencidos no caminho.
pub fn list(store: &MemoryStore, now_ms: i64) -> Result<Vec<OpenLoop>, String> {
    let (alive, expired): (Vec<_>, Vec<_>) = read_all(store)?.into_iter().partition(|item| now_ms - item.created_at < TTL_MS);
    for item in expired {
        store.h_del(KEY, &item.id)?;
    }
    Ok(alive)
}

pub fn delete(store: &MemoryStore, id: &str) -> Result<bool, String> {
    Ok(store.h_del(KEY, id)? > 0)
}

/// O assunto mais antigo já com pausa suficiente; sai da fila ao ser entregue (consumido).
pub fn take_due(store: &MemoryStore, now_ms: i64) -> Option<OpenLoop> {
    let due = list(store, now_ms).ok()?.into_iter().find(|item| now_ms - item.created_at >= MIN_AGE_MS)?;
    store.h_del(KEY, &due.id).ok()?;
    Some(due)
}

#[cfg(test)]
mod tests {
    use super::*;

    const T0: i64 = 1_000_000;

    fn store() -> MemoryStore {
        MemoryStore::open_in_memory().unwrap()
    }

    #[test]
    fn a_fresh_item_is_not_due_until_the_pause_has_passed() {
        let s = store();
        add(&s, "Escolher presente para a Bia", T0).unwrap();
        assert!(take_due(&s, T0 + MIN_AGE_MS - 1).is_none());
        assert_eq!(take_due(&s, T0 + MIN_AGE_MS).unwrap().text, "Escolher presente para a Bia");
    }

    #[test]
    fn a_delivered_item_leaves_the_queue() {
        let s = store();
        add(&s, "Decidir sobre o save", T0).unwrap();
        take_due(&s, T0 + MIN_AGE_MS).unwrap();
        assert!(take_due(&s, T0 + MIN_AGE_MS + 1).is_none());
        assert!(list(&s, T0 + MIN_AGE_MS).unwrap().is_empty());
    }

    #[test]
    fn an_expired_item_is_never_used_and_is_swept() {
        let s = store();
        add(&s, "Resposta do banco", T0).unwrap();
        assert!(take_due(&s, T0 + TTL_MS).is_none());
        assert!(s.h_get_all(KEY).unwrap().is_empty());
    }

    #[test]
    fn duplicates_ignoring_case_and_accents_are_dropped_and_the_queue_is_capped() {
        let s = store();
        assert!(add(&s, "Decidir o próximo jogo", T0).unwrap());
        assert!(!add(&s, "decidir o proximo  jogo", T0 + 1).unwrap());
        for n in 0..MAX_OPEN + 5 {
            add(&s, &format!("tarefa numero{n}"), T0 + 10 + n as i64).unwrap();
        }
        assert_eq!(list(&s, T0 + 100).unwrap().len(), MAX_OPEN);
    }

    #[test]
    fn delete_removes_only_the_chosen_item() {
        let s = store();
        add(&s, "um", T0).unwrap();
        add(&s, "dois", T0 + 1).unwrap();
        let first = list(&s, T0 + 2).unwrap()[0].id.clone();
        assert!(delete(&s, &first).unwrap());
        assert_eq!(list(&s, T0 + 2).unwrap().iter().map(|i| i.text.as_str()).collect::<Vec<_>>(), vec!["dois"]);
        assert!(!delete(&s, &first).unwrap());
    }

    #[test]
    fn text_is_trimmed_capped_and_blank_text_is_rejected() {
        let s = store();
        assert!(!add(&s, "  \u{7} ", T0).unwrap());
        add(&s, &"x".repeat(500), T0).unwrap();
        assert_eq!(list(&s, T0).unwrap()[0].text.chars().count(), MAX_TEXT_CHARS);
    }
}
