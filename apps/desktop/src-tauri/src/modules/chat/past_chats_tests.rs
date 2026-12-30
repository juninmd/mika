use super::super::history::ChatMessage;
use super::*;

fn db(messages: &[(&str, &str, u64)]) -> ChatDb {
    let db = ChatDb::open_in_memory().unwrap();
    for (seq, (role, content, at)) in messages.iter().enumerate() {
        db.append("s1", seq as i64, &ChatMessage { id: seq.to_string(), role: role.to_string(), content: content.to_string(), timestamp_ms: *at, attachment_previews: Vec::new() }).unwrap();
    }
    db
}

fn found(db: &ChatDb, query: &str, period: (i64, i64), limit: usize) -> Found {
    let terms = crate::modules::memory::episodic::tokenize_query(query);
    find(db, &Search { terms: if query.is_empty() { &[] } else { &terms }, since_ms: period.0, until_ms: period.1, limit }).unwrap()
}

fn said(found: &Found) -> Vec<(Option<&str>, Option<&str>)> {
    found.exchanges.iter().map(|one| (one.user.as_deref(), one.mika.as_deref())).collect()
}

const EVER: (i64, i64) = (0, i64::MAX);

#[test]
fn a_period_brings_what_was_said_in_it_in_the_order_it_was_said() {
    let db = db(&[("user", "antes", 10), ("assistant", "sim", 11), ("user", "ontem", 20), ("assistant", "claro", 21), ("assistant", "falei primeiro", 25), ("user", "hoje", 30)]);
    assert_eq!(said(&found(&db, "", (20, 30), 10)), [(Some("ontem"), Some("claro")), (None, Some("falei primeiro"))]);
}

/// The word can be in the question or in the answer, and either is useless without the other.
#[test]
fn a_word_brings_the_question_and_the_answer_together() {
    let db = db(&[("user", "qual era o chefe difícil?", 1), ("assistant", "A Malenia, no Elden Ring", 2), ("user", "boa noite", 3), ("assistant", "boa noite!", 4)]);
    let expected = [(Some("qual era o chefe difícil?"), Some("A Malenia, no Elden Ring"))];
    assert_eq!(said(&found(&db, "malenia", EVER, 10)), expected);
    assert_eq!(said(&found(&db, "DIFICIL", EVER, 10)), expected, "no accent, other case");
    assert_eq!(said(&found(&db, "chef", EVER, 10)), expected, "the start of a word");
    assert_eq!(said(&found(&db, "lenia", EVER, 10)), [], "not its middle");
}

#[test]
fn the_ones_with_more_of_the_words_win_over_newer_ones() {
    let db = db(&[("user", "reservei o hotel em Gramado", 1), ("user", "o hotel do jogo é assombrado", 2), ("user", "que hotel caro", 3)]);
    assert_eq!(said(&found(&db, "hotel Gramado", EVER, 10)), [(Some("reservei o hotel em Gramado"), None)]);
    assert_eq!(said(&found(&db, "hotel Paris", EVER, 10)).len(), 3, "none has both");
}

#[test]
fn the_newest_ones_fit_and_it_says_there_are_more() {
    let db = db(&[("user", "um jogo", 1), ("user", "dois jogo", 2), ("user", "três jogo", 3)]);
    for query in ["", "jogo"] {
        let two = found(&db, query, EVER, 2);
        assert_eq!((said(&two), two.more), (vec![(Some("dois jogo"), None), (Some("três jogo"), None)], true), "{query}");
        assert!(!found(&db, query, EVER, 3).more, "{query}");
    }
}

/// The request that got no answer was still said; the error in its place, and what the tools did, were not.
#[test]
fn only_what_the_two_said_counts() {
    let db = db(&[(UNANSWERED_ROLE, "fecha a calculadora", 1), ("system", "erro calculadora", 2), ("assistant", "calculadora, né?", 3)]);
    assert_eq!(said(&found(&db, "calculadora", EVER, 10)), [(Some("fecha a calculadora"), None), (None, Some("calculadora, né?"))]);
}

/// What was said while she worked went into the same turn, and the one answer is to both.
#[test]
fn a_message_that_joined_the_turn_keeps_the_question_with_its_answer() {
    let db = db(&[("user", "organiza a viagem", 5), ("user", "só o sábado", 5), ("assistant", "Fechado!", 9)]);
    assert_eq!(said(&found(&db, "viagem", EVER, 10)), [(Some("organiza a viagem\nsó o sábado"), Some("Fechado!"))]);
}
