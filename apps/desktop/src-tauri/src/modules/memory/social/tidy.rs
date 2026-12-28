//! The daily tidy takes facts off the list and never writes one: a merged text would be a sentence that the
//! user never said. What leaves stays on disk, inactive, and comes back with [`restore`].

use super::fact_rules::{contradicts, functional_conflict};
use super::rules::USER_SUBJECT;
use super::types::{LearnedFact, Tidied, TidyReason, SOCIAL_TABLE_FACTS};
use super::{projects, store};
use crate::modules::memory::MemoryStore;

#[derive(Debug, Clone, PartialEq)]
pub struct Leaving {
    pub id: String,
    pub why: TidyReason,
    /// The fact that already says it.
    pub keep: Option<String>,
}

/// The newest facts about the user that are in use.
pub(super) fn in_use(mem: &MemoryStore, limit: i64) -> Result<Vec<LearnedFact>, String> {
    let facts: Vec<LearnedFact> = store::get_recent_by_subject(mem, SOCIAL_TABLE_FACTS, USER_SUBJECT, limit)?;
    Ok(facts.into_iter().filter(|fact| fact.active != Some(false) && !projects::is_project_folder(fact)).collect())
}

/// Keeps `updated_at`, the day it was learned: a new date would send it to the weekly review.
pub(super) fn retire(mem: &MemoryStore, leaving: &[Leaving], now: i64) -> Result<usize, String> {
    let mut retired = 0;
    for Leaving { id, why, keep } in leaving {
        let Some(fact) = store::get_by_id::<LearnedFact>(mem, SOCIAL_TABLE_FACTS, id)? else { continue };
        if fact.active == Some(false) || fact.kept {
            continue;
        }
        let gone = LearnedFact { active: Some(false), superseded_by: keep.clone(), tidied: Some(Tidied { at: now, why: *why }), ..fact };
        store::upsert(mem, SOCIAL_TABLE_FACTS, id, gone.updated_at as f64, &gone)?;
        retired += 1;
    }
    Ok(retired)
}

/// The fact `gone` no longer says anything (deleted, corrected or rewritten): what stood behind it says it alone
/// again. With `now_says`, only what the tidy took as a repetition, and never what the new text contradicts.
pub(super) fn stand_alone(mem: &MemoryStore, gone: &str, now_says: Option<&LearnedFact>) -> Result<(), String> {
    let facts: Vec<LearnedFact> = store::get_all(mem, SOCIAL_TABLE_FACTS)?;
    let behind = facts.into_iter().filter(|fact| fact.superseded_by.as_deref() == Some(gone));
    for fact in behind.filter(|fact| now_says.is_none() || fact.tidied.as_ref().is_some_and(|by| by.why == TidyReason::Repeated)) {
        let replaced_by = now_says.filter(|new| replaces(new, &fact)).map(|new| new.id.clone());
        let settled = LearnedFact { active: Some(replaced_by.is_none()), superseded_by: replaced_by, tidied: None, ..fact };
        store::upsert(mem, SOCIAL_TABLE_FACTS, &settled.id, settled.updated_at as f64, &settled)?;
    }
    Ok(())
}

fn replaces(new: &LearnedFact, old: &LearnedFact) -> bool {
    contradicts(&old.fact, &new.fact) || functional_conflict(old.predicate.as_deref(), old.object.as_deref(), new.predicate.as_deref(), new.object.as_deref())
}

/// `Ok(None)`: the tidy did not take a fact with this id.
pub(super) fn restore(mem: &MemoryStore, id: &str) -> Result<Option<LearnedFact>, String> {
    let found = store::get_by_id::<LearnedFact>(mem, SOCIAL_TABLE_FACTS, id)?;
    let Some(fact) = found.filter(|fact| fact.active == Some(false) && fact.tidied.is_some()) else { return Ok(None) };
    let back = LearnedFact { active: Some(true), superseded_by: None, tidied: None, kept: true, ..fact };
    store::upsert(mem, SOCIAL_TABLE_FACTS, id, back.updated_at as f64, &back)?;
    Ok(Some(back))
}

#[cfg(test)]
mod tests {
    use super::super::fact_store::{add_fact, AddFactInput};
    use super::*;

    fn learn(mem: &MemoryStore, fact: &str, at: i64) -> String {
        add_fact(mem, AddFactInput { fact: fact.into(), ..Default::default() }, at).unwrap().id
    }

    fn texts(mem: &MemoryStore) -> Vec<String> {
        in_use(mem, 100).unwrap().into_iter().map(|fact| fact.fact).collect()
    }

    fn outdated(id: &str) -> Vec<Leaving> {
        vec![Leaving { id: id.into(), why: TidyReason::Outdated, keep: None }]
    }

    #[test]
    fn a_fact_that_left_comes_back_as_it_was_and_is_left_alone_after() {
        let mem = MemoryStore::open_in_memory().unwrap();
        let exam = learn(&mem, "tem prova de cálculo na sexta", 5);
        learn(&mem, "gosta de rust", 6);
        assert_eq!(retire(&mem, &outdated(&exam), 100).unwrap(), 1);
        assert_eq!(texts(&mem), ["gosta de rust"]);

        let back = restore(&mem, &exam).unwrap().unwrap();
        assert_eq!((back.fact.as_str(), back.updated_at), ("tem prova de cálculo na sexta", 5));
        assert_eq!(retire(&mem, &outdated(&exam), 200).unwrap(), 0, "the user already said it stays");
        assert_eq!(texts(&mem).len(), 2);
    }

    /// Deleting the fact that stayed must not lose what the other one said.
    #[test]
    fn deleting_the_fact_that_stayed_brings_the_repeated_one_back() {
        let mem = MemoryStore::open_in_memory().unwrap();
        let (short, full) = (learn(&mem, "tem um gato", 1), learn(&mem, "mora com o gato Pixel em Recife", 2));
        retire(&mem, &[Leaving { id: short, why: TidyReason::Repeated, keep: Some(full.clone()) }], 100).unwrap();
        super::super::SocialMemoryService::new(&mem).delete_fact(&full).unwrap();
        assert_eq!(texts(&mem), ["tem um gato"]);
    }

    fn repeated(mem: &MemoryStore, id: &str, keep: &str) {
        retire(mem, &[Leaving { id: id.into(), why: TidyReason::Repeated, keep: Some(keep.into()) }], 100).unwrap();
    }

    #[test]
    fn correcting_or_rewriting_the_fact_that_stayed_brings_the_repeated_one_back() {
        let mem = MemoryStore::open_in_memory().unwrap();
        let (short, full) = (learn(&mem, "fuma", 1), learn(&mem, "fuma cigarro e tem um gato", 2));
        let cat = learn(&mem, "gato chamado Pixel", 3);
        repeated(&mem, &cat, &full);
        repeated(&mem, &short, &full);
        learn(&mem, "parou de fumar cigarro e tem um gato", 4);
        let left = texts(&mem);
        assert!(left.contains(&"gato chamado Pixel".to_string()), "{left:?}");
        assert_eq!(restore(&mem, &full).unwrap(), None, "a correction is not undone by the tidy");

        let mem = MemoryStore::open_in_memory().unwrap();
        let (cat, full) = (learn(&mem, "tem um gato", 1), learn(&mem, "mora com o gato Pixel em Recife", 2));
        repeated(&mem, &cat, &full);
        super::super::SocialMemoryService::new(&mem).update_fact(true, &full, "mora em Recife", None, 5).unwrap();
        assert_eq!(texts(&mem).len(), 2);
    }

    /// Back on the list, it is an ordinary fact: a later correction is not something the tidy took.
    #[test]
    fn a_fact_that_came_back_forgets_the_tidy() {
        let mem = MemoryStore::open_in_memory().unwrap();
        let (smokes, full) = (learn(&mem, "fuma cigarro", 1), learn(&mem, "tem um maço no bolso", 2));
        repeated(&mem, &smokes, &full);
        super::super::SocialMemoryService::new(&mem).delete_fact(&full).unwrap();
        learn(&mem, "parou de fumar cigarro", 3);
        assert_eq!(restore(&mem, &smokes).unwrap(), None);
    }

    /// A fact replaced by a correction is history, not something the tidy took.
    #[test]
    fn a_corrected_fact_is_not_restored_by_the_tidy() {
        let mem = MemoryStore::open_in_memory().unwrap();
        let old = learn(&mem, "fuma cigarro", 1);
        learn(&mem, "parou de fumar cigarro", 2);
        assert_eq!(restore(&mem, &old).unwrap(), None);
    }
}
