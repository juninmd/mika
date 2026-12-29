//! Whether what an engine answered has to do with what was asked. Bing and Yahoo answer a program they do not trust
//! with a normal page of results about something else (films of werewolves for a question about a game), and taken
//! as an answer it is worse than none.

use crate::modules::memory::text::strip_diacritics;

/// Shorter words are of any subject. A number says something at any length.
const TELLING_CHARS: usize = 4;
/// A question in many words is answered by a page with the few that matter.
const WORDS_ENOUGH: usize = 2;

fn words_of(text: &str) -> Vec<String> {
    let simple = strip_diacritics(text).to_lowercase();
    simple.split(|c: char| !c.is_alphanumeric()).filter(|word| !word.is_empty()).map(str::to_string).collect()
}

/// `text`: all that is known of the result (title, address, snippet).
pub(super) fn is_about(query: &str, text: &str) -> bool {
    has_words_of(query, text, |telling| telling.div_ceil(2).min(WORDS_ENOUGH))
}

/// A picture is of the thing or it is not, and all there is to judge it by is a title: "Ferrari F40" is not any Ferrari.
pub(crate) fn is_named(name: &str, text: &str) -> bool {
    has_words_of(name, text, |telling| telling)
}

fn has_words_of(query: &str, text: &str, needed: impl Fn(usize) -> usize) -> bool {
    let asked = words_of(query);
    let said: Vec<String> = words_of(text).iter().flat_map(|word| forms_of(word)).collect();
    let telling: Vec<&String> = asked.iter().filter(|word| is_telling(word)).collect();
    if telling.is_empty() {
        return asked.iter().all(|word| is_said(word, &said));
    }
    telling.iter().filter(|word| is_said(word, &said)).count() >= needed(telling.len())
}

fn is_telling(word: &str) -> bool {
    let enough = if word.chars().any(is_syllable) { 2 } else { TELLING_CHARS };
    word.chars().count() >= enough || word.chars().any(|c| c.is_ascii_digit() || is_unspaced(c))
}

fn is_said(word: &str, said: &[String]) -> bool {
    if word.chars().any(is_unspaced) {
        return is_said_unspaced(word, said);
    }
    if !is_telling(word) || word.chars().count() < TELLING_CHARS && word.is_ascii() {
        return said.iter().any(|one| one == word);
    }
    // "auroras boreais" is what a page calls "aurora boreal": the end of a word does not count.
    let (least, end) = if word.chars().any(is_syllable) { (2, 1) } else { (TELLING_CHARS, 2) };
    let stem = |form: &String| form.chars().take(least.max(form.chars().count().saturating_sub(end))).collect::<String>();
    forms_of(word).iter().map(stem).any(|stem| said.iter().any(|one| one.contains(&stem)))
}

/// "vulcoes" is of "vulcao", and shares too little of it to be found by its beginning.
fn forms_of(word: &str) -> Vec<String> {
    let singular = ["oes", "aes", "aos"].iter().find_map(|end| word.strip_suffix(end)).map(|start| format!("{start}ao"));
    std::iter::once(word.to_string()).chain(singular).collect()
}

/// Chinese and Japanese are written without spaces: a sentence is one word, that no title has. Of its pairs of
/// characters, a page about it has some.
fn is_said_unspaced(sentence: &str, said: &[String]) -> bool {
    let characters: Vec<char> = sentence.chars().collect();
    let pairs: Vec<String> = characters.windows(2).map(|pair| pair.iter().collect()).collect();
    if pairs.is_empty() {
        return said.iter().any(|one| one.contains(sentence));
    }
    let known = pairs.iter().filter(|pair| said.iter().any(|one| one.contains(*pair))).count();
    known >= pairs.len().div_ceil(3)
}

fn is_unspaced(c: char) -> bool {
    matches!(c, '\u{3040}'..='\u{30FF}' | '\u{3400}'..='\u{9FFF}')
}

/// Of Korean, which has spaces: a character is a whole syllable, and two already make a word.
fn is_syllable(c: char) -> bool {
    matches!(c, '\u{AC00}'..='\u{D7A3}')
}

#[cfg(test)]
mod tests {
    use super::*;

    /// All of the refused ones were first in the answer of an engine to that very question, on 2026-12-28.
    #[test]
    fn a_page_about_something_else_is_no_answer() {
        for (asked, decoy) in [
            ("onde encontrar Anubis no Palworld", "10 Best Werewolf Movies of the 2020s (So Far) movieweb.com"),
            ("melhor placa de vídeo custo benefício 2026", "Arsenal: Tabela de classificação atualizada 2026 365scores.com"),
            ("quem ganhou o brasileirão 2026", "Quem | Definition & Meaning - Merriam-Webster"),
            ("brasileirão 2026 campeão", "Premier League Fixtures 2026 premierleague.com"),
            ("G-man", "Letter G pink alphabet glossy vecteezy.com"),
            ("capivara", "Pixel Mario Characters"),
            ("팰월드 아누비스 위치", "프리미어리그 순위 2026"),
            ("アヌビスの場所", "プレミアリーグ順位表"),
        ] {
            assert!(!is_about(asked, decoy), "{asked}: {decoy}");
        }
        for (asked, page) in [
            ("onde encontrar Anubis no Palworld", "Anubis | Palworld Wiki | Fandom"),
            ("auroras boreais", "Aurora boreal: o que é"),
            ("preço do PS5 hoje", "PS5: menor preço e ofertas"),
            ("G-Man Half-Life", "Half-Life's G-Man Mystery Should Never Be Answered"),
            ("G-man", "The G-Man | Villains Wiki"),
            ("qual o melhor jeito de derrotar o Anubis no Palworld com nível baixo", "How to defeat Anubis in Palworld"),
            ("アヌビスの場所", "【パルワールド】アヌビスの入手方法"),
            ("팰월드 아누비스 위치", "아누비스는 어디에? 팰월드 공략"),
            ("vulcões", "Vulcão – Wikipédia"),
            ("leão", "Leões da savana"),
            ("heroes", "My hero"),
        ] {
            assert!(is_about(asked, page), "{asked}: {page}");
        }
        assert!(is_about("Ferrari F40", "Ferrari") && !is_named("Ferrari F40", "Ferrari Testarossa") && is_named("Ferrari F40", "1991 Ferrari F40"));
        assert!(!is_named("Red Dead Redemption Arthur Morgan", "Red Dead Redemption John Marston wallpaper"));
    }
}
