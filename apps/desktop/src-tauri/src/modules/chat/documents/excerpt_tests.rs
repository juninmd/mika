use super::*;

const FILLER: &str = "Texto comum que fala de outros assuntos da rotina do condomínio e se repete.\n";

/// 100 long pages; the answer is said once, on page 73.
fn book() -> Document {
    let page = |n: usize| match n {
        73 => format!("{}A multa por rescindir antes do prazo é de R$ 1.234,56.\n{FILLER}", FILLER.repeat(20)),
        n => format!("Seção número{n}.\n{}", FILLER.repeat(22)),
    };
    Document::new("livro.pdf".into(), (1..=100).map(page).collect(), 100)
}

#[test]
fn the_passage_that_answers_is_there_whatever_its_page() {
    let excerpts = book().excerpts("quais são as multas?", 8_000);
    assert!(excerpts.contains("R$ 1.234,56") && excerpts.contains("[page 73, from "), "{excerpts}");
}

#[test]
fn a_page_asked_by_number_is_there() {
    for question in ["o que diz a página 42?", "resume a pág. 42", "what is on page 42"] {
        assert!(book().excerpts(question, 8_000).contains("Seção número42."), "{question}");
    }
}

/// A summary made from the first pages only is a summary of the introduction.
#[test]
fn with_nothing_named_the_excerpts_cover_the_file_from_start_to_end() {
    let excerpts = book().excerpts("resume pra mim", 12_000);
    let pages: Vec<usize> = excerpts.lines().filter_map(|line| line.strip_prefix("[page ")?.split(',').next()?.parse().ok()).collect();
    assert_eq!(pages[0], 1);
    assert!(pages.windows(2).all(|pair| pair[1] - pair[0] <= 15), "{pages:?}");
    assert!(*pages.last().unwrap() > 85, "{pages:?}");
}

#[test]
fn the_excerpts_stay_within_the_budget() {
    for (question, budget) in [("multa", 3_000), ("texto comum da página 3", 6_000), ("oi", 20_000)] {
        let size = book().excerpts(question, budget).chars().count();
        // The marks of the pages come on top of the text.
        assert!(size <= budget + budget / 10 + PASSAGE_CHARS, "{question}: {size} de {budget}");
    }
}

#[test]
fn the_place_of_a_passage_is_where_read_more_finds_it() {
    let book = book();
    let excerpts = book.excerpts("multa", 4_000);
    let (_, tail) = excerpts.split_once("[page 73, from ").unwrap();
    let (from, tail) = tail.split_once("]\n").unwrap();
    let there: String = book.text().chars().skip(from.parse().unwrap()).take(200).collect();
    assert!(tail.starts_with(&there));
}

#[test]
fn a_word_said_on_every_page_does_not_make_a_question_about_the_file() {
    assert!(!book().bears_on("como está o condomínio?"));
    assert!(!book().bears_on("abre o navegador"));
    assert!(book().bears_on("e a multa?"));
    assert!(book().bears_on("página 100"));
    assert!(!book().bears_on("página 101"));
}

#[test]
fn no_text_is_lost_when_a_page_has_one_endless_line() {
    let endless: String = (0..2_000).map(|n| format!("{n} ")).collect();
    let document = Document::new("linha.pdf".into(), vec![endless.clone()], 1);
    assert_eq!(document.text(), format!("[page 1]\n{endless}\n"));
    assert_eq!(document.excerpts("resume", 100_000).split_once('\n').unwrap().1, endless);
}
