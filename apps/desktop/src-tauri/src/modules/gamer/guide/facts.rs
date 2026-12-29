//! The table of facts beside a page of a wiki: "Weight 6.5".

use std::collections::HashSet;

use scraper::{ElementRef, Html};

use super::article::{selector, text_of, HIDDEN, INFOBOX};
use super::names::{plain_words, without_one};
use crate::modules::browser::clean_text;

const MAX_FACTS: usize = 14;
const MAX_FACT_CHARS: usize = 80;
const INFOBOX_ROWS: &str = ".pi-data, .infobox-row-container, .infobox-data-row, .druid-row, .infobox .row, [class*=\"infobox\"] tr, #infoboxtable tr";
const LABELS: &str = ".pi-data-label, .infobox-row-label, .infobox-data-label, .druid-label, .row > .label";
const VALUES: &str = ".pi-data-value, .infobox-row-value, .infobox-data-value, .druid-data, .row > .value";

#[derive(Debug, Clone, PartialEq)]
pub(super) struct Fact {
    pub(super) label: String,
    pub(super) value: String,
}

/// The value of a fact for one game: "$2700 [icon of CS2] $2500 [icons of the older ones]" is two values, and only
/// the icons tell which is which. Without the icon of this game it stays whole.
fn value_for(element: ElementRef, game: &str) -> String {
    let mut parts: Vec<(String, bool)> = vec![Default::default()];
    let mut had_icon = false;
    for node in element.descendants() {
        if let Some(text) = node.value().as_text().filter(|text| !text.trim().is_empty()) {
            if had_icon {
                parts.push(Default::default());
                had_icon = false;
            }
            if let Some(part) = parts.last_mut() {
                part.0.push_str(text);
            }
        }
        let named = ElementRef::wrap(node).filter(|link| link.value().name() == "a" && link.select(&selector("img")).next().is_some()).and_then(|link| link.attr("title"));
        if let (Some(title), Some(part)) = (named, parts.last_mut()) {
            had_icon = true;
            part.1 |= plain_words(title) == plain_words(without_one(game));
        }
    }
    let of_game: Vec<String> = parts.iter().filter(|(_, is_of_game)| *is_of_game).map(|(text, _)| clean_text(text)).filter(|text| !text.is_empty()).collect();
    if of_game.is_empty() { text_of(element) } else { of_game.join(" ") }
}

pub(super) fn facts(page: &Html, game: &str) -> Vec<Fact> {
    let (label, value, cell) = (selector(LABELS), selector(VALUES), selector("th, td"));
    // The first table is of the thing itself; the ones after it are of what the page goes on to mention.
    let table = page.select(&selector(INFOBOX)).next().map(|element| element.id());
    let hidden: HashSet<_> = page.select(&selector(HIDDEN)).map(|element| element.id()).collect();
    let is_shown = |element: ElementRef| !hidden.contains(&element.id()) && !element.ancestors().any(|node| hidden.contains(&node.id()));
    let mut seen = HashSet::new();
    page.select(&selector(INFOBOX_ROWS))
        .filter(|row| row.ancestors().any(|node| Some(node.id()) == table))
        .filter_map(|row| {
            let (label, value) = match (row.select(&label).next(), row.select(&value).next()) {
                (Some(label), Some(value)) => (label, value),
                _ => {
                    let cells: Vec<ElementRef> = row.select(&cell).filter(|cell| is_shown(*cell)).collect();
                    // Two names side by side are the titles of the columns below them.
                    let [label, value] = cells[..] else { return None };
                    if value.value().name() == "th" {
                        return None;
                    }
                    (label, value)
                }
            };
            Some(Fact { label: text_of(label).trim_end_matches(':').to_string(), value: value_for(value, game) })
        })
        .filter(|fact| [&fact.label, &fact.value].iter().all(|text| !text.is_empty() && text.chars().count() <= MAX_FACT_CHARS))
        // "0 lbs.: 0 kg" and "5,106: 7,777" are two values of a table whose names are in another row.
        .filter(|fact| names_something(fact) && !fact.label.eq_ignore_ascii_case(&fact.value))
        // A table inside another gives the same row twice.
        .filter(|fact| seen.insert(fact.label.to_lowercase()))
        .take(MAX_FACTS)
        .collect()
}

fn names_something(fact: &Fact) -> bool {
    let is_amount = |text: &str| text.split_whitespace().next().is_some_and(|word| word.chars().all(|c| c.is_ascii_digit() || ".,".contains(c)));
    fact.label.chars().filter(|c| c.is_alphabetic()).count() > 1 && !(is_amount(&fact.label) && is_amount(&fact.value))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fact(label: &str, value: &str) -> Fact {
        Fact { label: label.into(), value: value.into() }
    }

    #[test]
    fn facts_are_read_from_the_tables_of_the_wikis_there_are() {
        let portable = r#"<aside class="portable-infobox"><div class="pi-item pi-data"><h3 class="pi-data-label">Weight:</h3><div class="pi-data-value">6.5</div></div></aside>"#;
        let table = r#"<div class="infobox item"><table class="stat"><tr><th>Damage</th><td>85 <small>(Melee)</small></td></tr><tr><td colspan="2">Statistics</td></tr><tr><th>Attack Power</th><th>Damage Negation</th></tr></table></div>"#;
        let by_id = r#"<table id="infoboxtable"><tr><td id="infoboxsection">Season</td><td><style>.a{color:red}</style>Spring</td></tr></table>"#;
        let read = |html: &str| facts(&Html::parse_fragment(html), "");
        assert_eq!(read(portable), [fact("Weight", "6.5")]);
        let another = r#"<aside class="portable-infobox"><div class="pi-data"><h3 class="pi-data-label">Source</h3><div class="pi-data-value">Elsewhere</div></div></aside>"#;
        assert_eq!(read(&format!("{portable}{another}")), [fact("Weight", "6.5")], "of another thing");
        assert_eq!(read(table), [fact("Damage", "85 (Melee)")]);
        assert_eq!(read(by_id), [fact("Season", "Spring")]);
        for [root, row, label, value] in [["infobox-root", "infobox-row-container", "infobox-row-label", "infobox-row-value"], ["druid-infobox", "druid-row", "druid-label", "druid-data"], ["infobox", "row", "label", "value"], ["infobox", "infobox-data-row", "infobox-data-label", "infobox-data-value"]] {
            let html = format!(r#"<div class="{root}"><div class="{row}"><div class="{label}">Type</div><div class="{value}">Rifle<span style="display: none;">0042</span></div></div></div>"#);
            assert_eq!(read(&html), [fact("Type", "Rifle")], "{root} {row}");
        }
        let nameless = r#"<table class="infobox"><tr><td>5,106</td><td>7,777</td></tr><tr><td>Unknown</td><td>Unknown</td></tr><tr><td>16.3 lbs.</td><td>7.4 kg</td></tr><tr><td>Water</td><td style="display: none">Fire</td></tr></table>"#;
        assert_eq!(read(nameless), []);
    }

    #[test]
    fn of_a_value_that_changed_between_the_games_only_the_one_of_this_stays() {
        let icon = |game: &str| format!(r#"<a href="/wiki/x" title="{game}"><img src="/i.png"></a>"#);
        let html = format!(
            r#"<aside class="portable-infobox"><div class="pi-data"><h3 class="pi-data-label">Price</h3><div class="pi-data-value">$2700 {}{}<br>$2500 {}</div></div></aside>"#,
            icon("Tiro 2"), icon("Tiro: Global"), icon("Tiro")
        );
        let price = |game: &str| facts(&Html::parse_fragment(&html), game)[0].value.clone();
        assert_eq!((price("Tiro 2"), price("Tiro 1"), price("Outro")), ("$2700".into(), "$2500".into(), "$2700 $2500".into()));
    }
}
