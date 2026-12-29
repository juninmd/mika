//! What the name of a page says before it is read: which thing it is of, and of which game of the series.

use super::names::plain_words;

/// From the best: the thing in this game ("Master Sword (Skyrim)"), the thing, the thing in some other sense, a
/// page with another name.
pub(super) fn distance(title: &str, asked: &str, game: &str) -> u8 {
    let (name, sense) = parts(title);
    match sense {
        _ if plain_words(title) == plain_words(asked) && sense.is_some() => 0,
        _ if plain_words(name) != plain_words(asked) => 3,
        Some(sense) if is_within(&plain_words(sense), &plain_words(game)) => 0,
        None => 1,
        Some(_) => 2,
    }
}

pub(super) fn is_of(title: &str, asked: &str) -> bool {
    distance(title, asked, "") < 3
}

/// "Coal-Powered Generator", for who asked for the "Coal Generator".
pub(super) fn has_all_words_of(title: &str, asked: &str) -> bool {
    is_within(&plain_words(asked), &plain_words(title))
}

/// A list of senses, or the same page in another language ("Wheatley/pt-br"), which many wikis keep beside it.
pub(super) fn is_no_answer(title: &str) -> bool {
    let is_code = |part: &str| (2..=3).contains(&part.len()) && part.chars().all(|c| c.is_ascii_lowercase());
    let translated = title.rsplit_once('/').is_some_and(|(_, last)| is_code(last.split('-').next().unwrap_or(last)));
    translated || parts(title).1.is_some_and(|sense| sense.eq_ignore_ascii_case("disambiguation"))
}

fn parts(title: &str) -> (&str, Option<&str>) {
    match title.strip_suffix(')').and_then(|title| title.rsplit_once(" (")) {
        Some((name, sense)) => (name, Some(sense)),
        None => (title, None),
    }
}

fn is_within(words: &[String], all: &[String]) -> bool {
    !words.is_empty() && words.iter().all(|word| all.contains(word))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_thing_of_this_game_comes_before_the_one_of_another() {
        let mut titles = ["Crest", "Harlequin Crest (Diablo II)", "Harlequin Crest", "Harlequin Crest (Diablo IV)"];
        titles.sort_by_key(|title| distance(title, "harlequin crest", "Diablo IV"));
        assert_eq!(titles, ["Harlequin Crest (Diablo IV)", "Harlequin Crest", "Harlequin Crest (Diablo II)", "Crest"]);
        assert!(is_of("Feebas (Pokémon)", "feebas") && !is_of("Feebas line", "feebas"));
        assert_eq!(distance("Karlach (BG3)", "Karlach (BG3)", ""), 0, "asked as the wiki titles it");
    }

    #[test]
    fn a_translation_and_a_list_of_senses_answer_nothing() {
        assert!(["Wheatley/ru", "Wheatley/pt-br", "Scorpion (disambiguation)"].iter().all(|title| is_no_answer(title)));
        assert!(!["Mirage/Guide", "Half-Life/Blast Pit", "Wheatley", "Karlach (BG3)"].iter().any(|title| is_no_answer(title)));
    }
}
