//! Goals and affinity: split from `clear.rs` only because of its line limit.

use crate::config::store::ConfigStore;
use crate::modules::memory::MemoryStore;

/// Espelha a metade "goals" de `clearGoalsAndMood`: `del` sobre a chave `brain:goals` inteira via
/// `brain::reflection::goals::clear_goals`, sem duplicar `GOALS_KEY` aqui fora.
pub(super) fn clear_goals(memory: &MemoryStore, cleared: &mut Vec<&'static str>, failed: &mut Vec<(&'static str, String)>) {
    match crate::modules::brain::reflection::goals::clear_goals(memory) {
        Ok(()) => cleared.push("goals"),
        Err(error) => failed.push(("goals", error)),
    }
}

/// The score is a setting: erasing it means going back to the schema default.
pub(super) fn clear_affinity(config: &ConfigStore, cleared: &mut Vec<&'static str>, failed: &mut Vec<(&'static str, String)>) {
    let fresh = config.schema().defaults()["character"]["affinityScore"].clone();
    match config.set("character.affinityScore", fresh) {
        Ok(_) => cleared.push("affinity"),
        Err(error) => failed.push(("affinity", error)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::modules::brain::reflection::goals::{add_goal, get_active_goals};

    #[test]
    fn clear_goals_reports_cleared_and_actually_empties_the_store() {
        let mem = MemoryStore::open_in_memory().unwrap();
        add_goal(&mem, "g1", "aprender rust", 0.5, 1000).unwrap();

        let mut cleared = Vec::new();
        let mut failed = Vec::new();
        clear_goals(&mem, &mut cleared, &mut failed);

        assert!(failed.is_empty());
        assert_eq!(cleared, vec!["goals"]);
        assert!(get_active_goals(&mem).unwrap().is_empty(), "meta sobreviveu ao clear_goals");
    }
}
