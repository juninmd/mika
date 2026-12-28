//! The searches of the stores and sites always answer with something close to the name of the game asked.

use super::guide::{plain_words, without_one};
use crate::modules::memory::text::strip_diacritics;

/// The one with that very name or its initials ("cs2"), or else the first that has all the words of it. `true` when
/// it is the one asked.
pub(super) fn closest<'a, Id>(games: Vec<(Id, &'a str)>, asked: &str) -> Option<(Id, &'a str, bool)> {
    let wanted = words_of(asked);
    let is_same = |name: &str| words_of(name).concat() == wanted.concat() || initials(name) == wanted.concat();
    let has_all = |name: &str| wanted.iter().all(|word| words_of(name).contains(word));
    // "Mortal Kombat 1" is not the first of them: where there is one with the number, it is that one.
    let literal = games.iter().position(|(_, name)| plain_words(name) == plain_words(asked));
    let same = literal.or_else(|| games.iter().position(|(_, name)| is_same(name)));
    let at = same.or_else(|| games.iter().position(|(_, name)| has_all(name))).unwrap_or(0);
    let (id, name) = games.into_iter().nth(at)?;
    Some((id, name, same.is_some()))
}

/// "Hades II", "hades 2" and "HADES II™" are the same name.
fn words_of(name: &str) -> Vec<String> {
    const NUMBERS: [(&str, &str); 6] = [("ii", "2"), ("iii", "3"), ("iv", "4"), ("vi", "6"), ("vii", "7"), ("viii", "8")];
    let plain = strip_diacritics(without_one(name)).to_lowercase().replace(['\'', '’'], "");
    let words = plain.split(|c: char| !c.is_alphanumeric()).filter(|word| !word.is_empty());
    words.map(|word| NUMBERS.iter().find(|(roman, _)| *roman == word).map_or(word, |(_, number)| number).to_string()).collect()
}

fn initials(name: &str) -> String {
    words_of(name).iter().filter_map(|word| word.chars().next()).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_game_with_the_number_one_in_its_name_comes_before_the_first_of_the_series() {
        let games = |names: &[&'static str]| names.iter().copied().enumerate().collect::<Vec<_>>();
        assert_eq!(closest(games(&["Mortal Kombat", "Mortal Kombat 1"]), "mortal kombat 1"), Some((1, "Mortal Kombat 1", true)));
        assert_eq!(closest(games(&["Half-Life 2", "Half-Life"]), "Half-Life 1"), Some((1, "Half-Life", true)));
    }
}
