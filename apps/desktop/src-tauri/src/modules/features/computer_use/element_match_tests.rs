#![cfg(test)]
use super::*;

fn at(left: i32, top: i32, size: i32) -> Option<Bounds> {
    Some(Bounds { left, top, right: left + size, bottom: top + size })
}

fn button(name: &str, left: i32) -> Candidate {
    Candidate { name: name.into(), clickable: true, bounds: at(left, 100, 50) }
}

fn text(name: &str, left: i32, top: i32) -> Candidate {
    Candidate { name: name.into(), clickable: false, bounds: at(left, top, 10) }
}

/// Antonio, 2026-12-25: "eu peço para clicar nos numeros da calculadora e ela tem muita
/// dificuldade". The click on "7" used to land on the display and count as done.
#[test]
fn a_display_that_shows_the_digit_is_never_clicked_as_if_it_were_the_key() {
    let all = [text("7", 0, 0), text("A exibição é 7", 0, 0), button("Sete", 100)];
    assert_eq!(choose("7", &all, false), Choice::OnlyText);
    assert_eq!(choose("Sete", &all, false), Choice::One(2));
}

/// Nothing here knows that "Sete" is 7: the key is found because the "7" is drawn on it.
#[test]
fn a_digit_drawn_on_a_key_reaches_the_key_whatever_its_name() {
    let window = Candidate { bounds: at(0, 0, 1000), ..button("Área", 0) };
    let all = [window, text("7", 0, 0), button("Sieben", 100), text("7", 120, 120), button("Acht", 200), text("8", 220, 120)];
    assert_eq!(choose("8", &all, false), Choice::One(4));
    assert_eq!(choose("7", &all[1..], false), Choice::One(1));
}

#[test]
fn a_plain_text_is_clicked_only_when_that_kind_was_asked_for() {
    let all = [text("Termos de uso", 0, 0)];
    assert_eq!(choose("termos de uso", &all, false), Choice::OnlyText);
    assert_eq!(choose("termos de uso", &all, true), Choice::One(0));
}

#[test]
fn an_exact_name_beats_an_earlier_element_that_only_contains_it() {
    let all = [button("Salvar como", 0), button("Salvar", 100), text("Salvar", 500, 0)];
    assert_eq!(choose("salvar", &all, false), Choice::One(1));
}

#[test]
fn win32_accelerator_marks_and_shortcut_hints_are_not_part_of_the_name() {
    assert_eq!(choose("Pesquisar", &[button("&Pesquisar\tCtrl+P", 0)], false), Choice::One(0));
}

/// Two different partial matches: a wrong click costs more than asking again with the full name.
#[test]
fn different_partial_matches_are_ambiguous_instead_of_a_guess() {
    let all = [button("Excluir conta", 0), button("Excluir filtro", 100)];
    assert_eq!(choose("excluir", &all, false), Choice::Ambiguous(vec![0, 1]));
    assert_eq!(choose("excluir filtro", &all, false), Choice::One(1));
}

#[test]
fn a_short_query_never_matches_part_of_another_name() {
    let all = [button("Página 7", 0), button("Opções", 100)];
    for query in ["7", "OP", "  "] {
        assert_eq!(choose(query, &all, false), Choice::None, "{query}");
    }
}

#[test]
fn an_element_on_screen_beats_one_scrolled_away() {
    let all = [Candidate { bounds: None, ..button("Abrir", 0) }, button("Abrir", 100)];
    assert_eq!(choose("Abrir", &all, false), Choice::One(1));
}

/// The button inside the card inside the page: a "Comprar" must not hide behind the card around it.
#[test]
fn the_smallest_control_under_the_point_is_the_one_a_click_would_hit() {
    let named = |name: &str, size: i32| Candidate { name: name.into(), clickable: true, bounds: at(0, 0, size) };
    let all = [named("Produto", 400), named("Comprar", 40), text("Preço", 0, 0)];
    assert_eq!(at_point((20, 20), &all).map(|found| found.name.as_str()), Some("Comprar"));
    assert_eq!(at_point((200, 200), &all).map(|found| found.name.as_str()), Some("Produto"));
    assert!(at_point((900, 900), &all).is_none());
}
