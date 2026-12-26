#![cfg(test)]
use super::*;

fn element(name: &str, id: &str, clickable: bool) -> Candidate {
    Candidate { name: name.into(), automation_id: id.into(), clickable, visible: true }
}

/// Names and ids of the Windows Calculator in pt-BR, in tree order: the display comes first.
fn calculator() -> Vec<Candidate> {
    let mut all = vec![
        element("Calculadora", "", false),
        element("A exibição é 7", "CalculatorResults", false),
        element("Adicionar à memória", "MemPlus", true),
        element("Porcentagem", "percentButton", true),
        element("Limpar entrada", "clearEntryButton", true),
        element("Limpar", "clearButton", true),
        element("Backspace", "backSpaceButton", true),
        element("Dividir por", "divideButton", true),
        element("Multiplicar por", "multiplyButton", true),
        element("Menos", "minusButton", true),
        element("Mais", "plusButton", true),
        element("Igual a", "equalButton", true),
        element("Positivo negativo", "negateButton", true),
        element("Separador decimal", "decimalSeparatorButton", true),
    ];
    for (digit, word) in ["Zero", "Um", "Dois", "Três", "Quatro", "Cinco", "Seis", "Sete", "Oito", "Nove"].iter().enumerate() {
        all.push(element(word, &format!("num{digit}Button"), true));
    }
    all
}

fn chosen_id(query: &str, all: &[Candidate]) -> String {
    match choose(query, all) {
        Choice::One(index) => all[index].automation_id.clone(),
        other => format!("{other:?}"),
    }
}

/// Antonio, 2026-12-25: "eu peço para clicar nos numeros da calculadora e ela tem muita
/// dificuldade". "7" used to land on the display's own text.
#[test]
fn every_digit_reaches_its_calculator_key_and_never_the_display() {
    let all = calculator();
    for digit in 0..=9 {
        assert_eq!(chosen_id(&digit.to_string(), &all), format!("num{digit}Button"));
    }
}

/// Seen on Windows, 2026-12-26: the big "7" drawn inside the key, and the display right after it is
/// pressed, are texts named exactly "7". The key called "Sete" is still the one to press.
#[test]
fn a_text_that_shows_the_digit_never_wins_over_the_key() {
    let mut all = calculator();
    all.insert(0, element("7", "", false));
    assert_eq!(chosen_id("7", &all), "num7Button");
}

#[test]
fn operators_reach_their_key_by_symbol_or_by_word() {
    let all = calculator();
    let cases = [
        ("+", "plusButton"), ("mais", "plusButton"), ("plus", "plusButton"), ("-", "minusButton"), ("*", "multiplyButton"),
        ("×", "multiplyButton"), ("vezes", "multiplyButton"), ("/", "divideButton"), ("÷", "divideButton"), ("=", "equalButton"),
        ("igual", "equalButton"), ("C", "clearButton"), ("CE", "clearEntryButton"), (",", "decimalSeparatorButton"),
        ("%", "percentButton"), ("backspace", "backSpaceButton"),
    ];
    for (query, id) in cases {
        assert_eq!(chosen_id(query, &all), id, "{query}");
    }
}

/// The id does not change with the Windows language, so a name in a language we never listed works.
#[test]
fn digits_work_when_windows_speaks_another_language() {
    let all = [element("Sieben", "num7Button", true), element("Plus", "plusButton", true), element("Ist gleich", "equalButton", true)];
    assert_eq!(chosen_id("7", &all), "num7Button");
    assert_eq!(chosen_id("=", &all), "equalButton");
}

#[test]
fn a_calculator_that_shows_the_digit_itself_also_works_when_asked_in_words() {
    let all = [element("7", "137", true), element("Add", "93", true)];
    assert_eq!(chosen_id("sete", &all), "137");
    assert_eq!(chosen_id("mais", &all), "93");
}

#[test]
fn an_exact_name_beats_an_earlier_element_that_only_contains_it() {
    let all = [element("Salvar como", "a", true), element("Salvar", "b", true), element("Salvar", "label", false)];
    assert_eq!(chosen_id("salvar", &all), "b");
}

#[test]
fn the_button_beats_the_label_with_the_same_name() {
    let all = [element("Pesquisar", "label", false), element("&Pesquisar\tCtrl+P", "button", true)];
    assert_eq!(chosen_id("Pesquisar", &all), "button");
}

/// Two different partial matches: a wrong click costs more than asking again with the full name.
#[test]
fn different_partial_matches_are_ambiguous_instead_of_a_guess() {
    let all = [element("Excluir conta", "a", true), element("Excluir filtro", "b", true)];
    assert_eq!(choose("excluir", &all), Choice::Ambiguous(vec![0, 1]));
    assert_eq!(chosen_id("excluir filtro", &all), "b");
}

#[test]
fn a_short_query_never_matches_part_of_another_name() {
    let all = [element("Página 7", "", true), element("Opções", "", true)];
    assert_eq!(choose("7", &all), Choice::None);
    assert_eq!(choose("OP", &all), Choice::None);
    assert_eq!(choose("  ", &all), Choice::None);
}

/// The approval rule reads the name the model asked for; reaching "Enviar" through a hidden id
/// would send something without that question.
#[test]
fn a_hidden_id_never_reaches_a_button_the_name_does_not() {
    let all = [element("Enviar", "nextButton", true)];
    assert_eq!(choose("next", &all), Choice::None);
}

/// "mais" is also the word for the "+" key; where there is no such key it is a normal name.
#[test]
fn a_key_word_still_finds_a_longer_name_outside_a_calculator() {
    let all = [element("Mais opções", "", true), element("Página inicial", "", true)];
    assert_eq!(choose("mais", &all), Choice::One(0));
}

#[test]
fn an_element_on_screen_beats_one_scrolled_away() {
    let hidden = Candidate { visible: false, ..element("Abrir", "hidden", true) };
    let all = [hidden, element("Abrir", "shown", true)];
    assert_eq!(chosen_id("Abrir", &all), "shown");
}
