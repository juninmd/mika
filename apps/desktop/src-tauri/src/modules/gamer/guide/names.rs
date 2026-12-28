//! How a game is written: by who asks, by the farms of wikis in an address, and by a wiki in its own name.

use crate::modules::memory::text::strip_diacritics;

/// In the names of sites without telling which game they are about.
const COMMON_WORDS: [&str; 14] = ["the", "and", "for", "game", "games", "edition", "online", "world", "wiki", "wikia", "official", "community", "driven", "encyclopedia"];

/// How a farm may write the game: "halflife2", and the series without the number or the subtitle, "halflife",
/// also with the hyphen of its own name, "half-life", or without the article, "witcher". Most series have a single wiki.
pub(super) fn names_on_farms(game: &str) -> Vec<String> {
    let title = without_one(game).split([':', '–']).next().unwrap_or(game).trim();
    let is_number = |word: &str| word.chars().all(|c| c.is_ascii_digit()) || matches!(word.to_lowercase().as_str(), "ii" | "iii" | "iv" | "v" | "vi" | "vii" | "viii" | "ix" | "x");
    let series = title.rsplit_once(' ').filter(|(_, last)| is_number(last)).map_or(title, |(name, _)| name);
    let hyphened = series.split('-').map(|part| plain_words(part).concat()).collect::<Vec<_>>().join("-");
    let mut names: Vec<String> = Vec::new();
    let without_article = series.strip_prefix("The ").map(|name| plain_words(name).concat()).unwrap_or_default();
    for name in [plain_words(game).concat(), plain_words(series).concat(), hyphened.trim_matches('-').to_string(), without_article] {
        if !name.is_empty() && !names.contains(&name) {
            names.push(name);
        }
    }
    names
}

/// "Half-Life 1" is what people call the game whose name is only "Half-Life".
pub(in super::super) fn without_one(name: &str) -> &str {
    name.trim().strip_suffix(" 1").unwrap_or(name.trim())
}

pub(super) fn plain_words(text: &str) -> Vec<String> {
    let simple = strip_diacritics(text).to_lowercase().replace(['\'', '’'], "");
    simple.split(|c: char| !c.is_alphanumeric()).filter(|word| !word.is_empty()).map(str::to_string).collect()
}

/// An encyclopedia about everything is a MediaWiki too, and answers with the film and the soundtrack; and a
/// wiki of another game shares a word ("war") with this one. So the site has to be named after the game, or
/// have no word in its name that is not of the game: "Witcher Wiki" is, "Dark Souls Wiki" is not of "Ark".
pub(super) fn is_about(game: &str, site: &str, host: &str) -> bool {
    let (game, site) = (plain_words(game), plain_words(site));
    let slug = game.concat();
    if slug.is_empty() {
        return false;
    }
    let telling: Vec<&String> = site.iter().filter(|word| word.len() > 2 && !COMMON_WORDS.contains(&word.as_str()) && !word.ends_with("pedia")).collect();
    let initials: String = game.iter().filter_map(|word| word.chars().next()).collect();
    let is_of_game = |word: &str| game.iter().any(|known| known == word) || word == slug || (word.len() > 2 && initials.starts_with(word));
    host.split('.').any(|label| label.replace('-', "") == slug) || (!telling.is_empty() && telling.iter().all(|word| is_of_game(word)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_wiki_of_everything_is_not_the_one_of_the_game() {
        for (game, site, host) in [
            ("Elden Ring", "Elden Ring Wiki", "eldenring.wiki.fextralife.com"),
            ("The Witcher 3: Wild Hunt", "Witcher Wiki", "witcher.fandom.com"),
            ("Baldur's Gate 3", "Baldur's Gate 3 Wiki", "bg3.wiki"),
            ("Pokémon Emerald", "Bulbapedia, the community-driven Pokémon encyclopedia", "bulbapedia.bulbagarden.net"),
            ("Grand Theft Auto V", "GTA Wiki", "gta.fandom.com"),
        ] {
            assert!(is_about(game, site, host), "{game}");
        }
        assert!(!is_about("Elden Ring", "Wikipedia", "en.wikipedia.org"));
        assert!(!is_about("The World Ends with You", "The World Wiki", "world.example"));
        assert!(!is_about("God of War", "Warframe Wiki", "warframe.fandom.com") && !is_about("God of War", "War Thunder Wiki", "wiki.warthunder.com"));
        assert!(!is_about("Ark", "Dark Souls Wiki", "darksouls.fandom.com") && !is_about("★", "Wikipedia", "en.wikipedia.org"));
    }

    #[test]
    fn a_game_of_a_series_is_looked_for_in_the_wiki_of_the_series() {
        assert_eq!(names_on_farms("Half-Life 2"), ["halflife2", "halflife", "half-life"]);
        assert_eq!(names_on_farms("Half-Life 1"), ["halflife1", "halflife", "half-life"]);
        assert_eq!(names_on_farms("Counter-Strike 2"), ["counterstrike2", "counterstrike", "counter-strike"]);
        assert_eq!(names_on_farms("The Witcher 3: Wild Hunt"), ["thewitcher3wildhunt", "thewitcher", "witcher"]);
        assert_eq!(names_on_farms("Final Fantasy VII"), ["finalfantasyvii", "finalfantasy"]);
        assert_eq!((names_on_farms("Hollow Knight"), names_on_farms("★")), (vec!["hollowknight".to_string()], vec![]));
        assert!(is_about("Half-Life 2", "Half-Life Wiki", "half-life.fandom.com") && is_about("Counter-Strike 2", "Counter-Strike Wiki", "counterstrike.fandom.com"));
    }
}
