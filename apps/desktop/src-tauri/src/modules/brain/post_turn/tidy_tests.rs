use super::*;

fn facts(texts: &[&str]) -> Vec<LearnedFact> {
    let fact = |(i, text): (usize, &&str)| LearnedFact {
        id: format!("f{}", i + 1), subject: "usuário".into(), fact: text.to_string(), confidence: 0.9, predicate: None, object: None, active: Some(true),
        superseded_by: None, source_turn_id: None, created_at: None, updated_at: 0, tidied: None, kept: false,
    };
    texts.iter().enumerate().map(fact).collect()
}

fn eight() -> Vec<LearnedFact> {
    facts(&["tem um gato", "mora com o gato Pixel", "tem prova na sexta", "gosta de rust", "joga xadrez", "mora em Recife", "toma café", "estuda física"])
}

#[test]
fn the_answer_becomes_the_facts_that_leave() {
    let reply = r#"Claro: {"leave":[{"fact":1,"why":"repeated","keep":2},{"fact":3,"why":"outdated"}]}"#;
    let leaving = chosen(&eight(), reply).unwrap();
    assert_eq!(leaving, [
        Leaving { id: "f1".into(), why: TidyReason::Repeated, keep: Some("f2".into()) },
        Leaving { id: "f3".into(), why: TidyReason::Outdated, keep: None },
    ]);
}

#[test]
fn a_pick_that_makes_no_sense_is_dropped() {
    let mut facts = eight();
    facts[3].kept = true;
    for pick in [
        r#"{"fact":0,"why":"outdated"}"#,
        r#"{"fact":99,"why":"outdated"}"#,
        r#"{"fact":1,"why":"repeated"}"#,
        r#"{"fact":1,"why":"repeated","keep":1}"#,
        r#"{"fact":1,"why":"boring"}"#,
        r#"{"fact":4,"why":"outdated"}"#,
    ] {
        assert_eq!(chosen(&facts, &format!(r#"{{"leave":[{pick}]}}"#)), Ok(vec![]), "{pick}");
    }
}

#[test]
fn two_facts_that_point_at_each_other_both_stay() {
    let reply = r#"{"leave":[{"fact":1,"why":"repeated","keep":2},{"fact":2,"why":"repeated","keep":1}]}"#;
    assert_eq!(chosen(&eight(), reply), Ok(vec![]));
}

/// A small model answers "all of them" now and then.
#[test]
fn an_answer_that_empties_the_list_is_refused_whole() {
    let all: Vec<String> = (1..=8).map(|n| format!(r#"{{"fact":{n},"why":"outdated"}}"#)).collect();
    assert!(chosen(&eight(), &format!(r#"{{"leave":[{}]}}"#, all.join(","))).is_err());
    assert!(chosen(&eight(), "não sei").is_err());
}

/// `tidy` never asks with so few, but the share holds on its own: one of three is already more than one in four.
#[test]
fn a_short_list_loses_nothing() {
    for few in [&eight()[..1], &eight()[..3]] {
        assert!(chosen(few, r#"{"leave":[{"fact":1,"why":"outdated"}]}"#).is_err());
    }
}

#[test]
fn it_runs_once_a_day_and_only_with_something_new() {
    assert!(is_due(DAY_MS, 0, 5));
    assert!(!is_due(DAY_MS + 10, 20, 30), "less than a day");
    assert!(!is_due(3 * DAY_MS, DAY_MS, 5), "nothing learned since");
    assert!(is_due(DAY_MS, 9 * DAY_MS, 2 * DAY_MS), "the clock went back");
}
