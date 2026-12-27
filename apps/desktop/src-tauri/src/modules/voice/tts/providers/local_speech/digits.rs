//! Algarismos → palavras. O `ptts::preprocess` já resolveu moeda, hora, data e milhões, mas deixa os
//! números pequenos e os anos em algarismo. O Kokoro só lê fonemas, e o Pocket TTS em português fala
//! "30%" como uma palavra sem sentido (as seis combinações de voz e modelo, conferido em 2026-12-27).

const UNITS: [&str; 20] = [
    "zero", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze", "catorze",
    "quinze", "dezesseis", "dezessete", "dezoito", "dezenove",
];
const TENS: [&str; 10] = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];
const HUNDREDS: [&str; 10] = [
    "", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos", "oitocentos", "novecentos",
];
const ORDINALS: [&str; 10] = ["primeir", "segund", "terceir", "quart", "quint", "sext", "sétim", "oitav", "non", "décim"];
/// Terminam em `a` e não pedem "uma/duas": "2 dias", "2 vírgula 5".
const MASCULINE_A: [&str; 9] = ["vírgula", "dia", "programa", "problema", "sistema", "mapa", "planeta", "tema", "grama"];

fn below_thousand(n: u32) -> String {
    let tens = |n: u32| match (n / 10, n % 10) {
        _ if n < 20 => UNITS[n as usize].to_string(),
        (ten, 0) => TENS[ten as usize].to_string(),
        (ten, unit) => format!("{} e {}", TENS[ten as usize], UNITS[unit as usize]),
    };
    match (n / 100, n % 100) {
        (0, rest) => tens(rest),
        (1, 0) => "cem".to_string(),
        (hundred, 0) => HUNDREDS[hundred as usize].to_string(),
        (hundred, rest) => format!("{} e {}", HUNDREDS[hundred as usize], tens(rest)),
    }
}

fn cardinal(n: u32) -> String {
    let (thousands, rest) = (n / 1000, n % 1000);
    let head = match thousands {
        0 => return below_thousand(rest),
        1 => "mil".to_string(),
        _ => format!("{} mil", below_thousand(thousands)),
    };
    match rest {
        0 => head,
        // "dois mil e vinte e seis", "mil e cem", mas "mil novecentos e noventa".
        _ if rest < 100 || rest % 100 == 0 => format!("{head} e {}", below_thousand(rest)),
        _ => format!("{head} {}", below_thousand(rest)),
    }
}

fn is_feminine(noun: &str) -> bool {
    let noun = noun.to_lowercase();
    let singular = noun.strip_suffix('s').unwrap_or(&noun);
    !MASCULINE_A.contains(&singular) && ["a", "ade", "ção", "çõe", "vez", "veze"].iter().any(|end| singular.ends_with(end))
}

fn agree(number: String, noun: &str) -> String {
    if !is_feminine(noun) {
        return number;
    }
    let number = number.replace("entos", "entas");
    match (number.strip_suffix("dois"), number.strip_suffix("um")) {
        (Some(head), _) => format!("{head}duas"),
        (_, Some(head)) => format!("{head}uma"),
        _ => number,
    }
}

fn read(digits: &str, after: &str) -> String {
    let value = digits.parse::<u32>().ok().filter(|n| *n < 1_000_000 && (digits.len() == 1 || !digits.starts_with('0')));
    let Some(value) = value else {
        let one_by_one: Vec<&str> = digits.bytes().map(|b| UNITS[usize::from(b - b'0')]).collect();
        return one_by_one.join(" ");
    };
    match after.chars().next() {
        Some(mark @ ('º' | 'ª')) if (1..=10).contains(&value) => {
            format!("{}{}", ORDINALS[value as usize - 1], if mark == 'º' { 'o' } else { 'a' })
        }
        _ => {
            let noun = after.trim_start().split(|c: char| !c.is_alphabetic()).next().unwrap_or_default();
            agree(cardinal(value), noun)
        }
    }
}

pub(super) fn spell_out(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(c) = rest.chars().next() {
        let run = rest.len() - rest.trim_start_matches(|c: char| c.is_ascii_digit()).len();
        let (digits, tail) = rest.split_at(run);
        if !digits.is_empty() {
            if out.ends_with(char::is_alphanumeric) {
                out.push(' ');
            }
            out.push_str(&read(digits, tail));
            rest = tail.strip_prefix(['º', 'ª']).unwrap_or(tail);
            if rest.starts_with(char::is_alphanumeric) {
                out.push(' ');
            }
            continue;
        }
        match c {
            '%' => out.push_str(" por cento"),
            '°' => out.push_str(" graus"),
            _ => out.push(c),
        }
        rest = &rest[c.len_utf8()..];
    }
    out
}

#[cfg(test)]
mod tests {
    use super::spell_out;

    #[test]
    fn numbers_are_read_like_a_brazilian_would() {
        for (text, spoken) in [
            ("0", "zero"),
            ("16", "dezesseis"),
            ("30%", "trinta por cento"),
            ("45", "quarenta e cinco"),
            ("100", "cem"),
            ("101", "cento e um"),
            ("999", "novecentos e noventa e nove"),
            ("1000", "mil"),
            ("1100", "mil e cem"),
            ("1999", "mil novecentos e noventa e nove"),
            ("2026", "dois mil e vinte e seis"),
            ("007", "zero zero sete"),
            ("12345678", "um dois três quatro cinco seis sete oito"),
            ("2 horas", "duas horas"),
            ("21 vezes", "vinte e uma vezes"),
            ("200 pessoas", "duzentas pessoas"),
            ("2 dias", "dois dias"),
            ("1 jogo", "um jogo"),
            ("1º lugar", "primeiro lugar"),
            ("3ª fase", "terceira fase"),
            ("25°", "vinte e cinco graus"),
            ("sem número", "sem número"),
        ] {
            assert_eq!(spell_out(text), spoken, "{text}");
        }
    }
}
