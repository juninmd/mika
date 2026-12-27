//! Hora e data brasileiras por extenso, antes dos números: "14h30" lido só algarismo por algarismo
//! vira "catorze h trinta". O `ptts::preprocess` não as escreve em português.

use std::sync::LazyLock;

use regex::{Captures, Regex};

static TIME: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\b([01]?\d|2[0-3])(?:[:h]([0-5]\d)|\s?h)\b").expect("regex de hora"));
static DATE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\b(0?[1-9]|[12]\d|3[01])/(0?[1-9]|1[0-2])/(\d{4})\b").expect("regex de data"));
const MONTHS: [&str; 12] =
    ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

fn number(found: &Captures<'_>, group: usize) -> usize {
    found.get(group).and_then(|digits| digits.as_str().parse().ok()).unwrap_or(0)
}

fn time(found: &Captures<'_>) -> String {
    match (number(found, 1), number(found, 2)) {
        (hour @ (0 | 1), 0) => format!("{hour} hora"),
        (hour, 0) => format!("{hour} horas"),
        (hour, minute) => format!("{hour} e {minute}"),
    }
}

fn date(found: &Captures<'_>) -> String {
    let day = match number(found, 1) {
        1 => "primeiro".to_string(),
        day => day.to_string(),
    };
    format!("{day} de {} de {}", MONTHS[number(found, 2) - 1], &found[3])
}

pub(super) fn spell_out(text: &str) -> String {
    let dated = DATE.replace_all(text, date);
    TIME.replace_all(&dated, time).into_owned()
}
