//! From a name someone said to one installed app.

use super::InstalledApp;
use crate::modules::memory::text::strip_diacritics;

/// Below this, the start of a word is too common to mean an app ("calc" is, "ca" is not).
const MIN_PREFIX: usize = 4;
/// Longest app name looked for in what the user said, in words.
const MAX_NAME_WORDS: usize = 4;
const MIN_WORD: usize = 3;

#[derive(Debug, PartialEq, Eq)]
pub(in super::super) enum Found<'a> {
    One(&'a InstalledApp),
    /// Equally good candidates: whoever asked has to choose.
    Many(Vec<&'a InstalledApp>),
    None,
}

pub(super) fn words(text: &str) -> Vec<String> {
    let folded = strip_diacritics(text).to_lowercase();
    let mut words: Vec<String> = folded.split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).map(String::from).collect();
    if words.len() > 1 && words.last().is_some_and(|last| last == "exe") {
        words.pop();
    }
    words
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Match {
    Whole,
    SomeWords,
    StartOfWord,
}

/// How `asked` fits a name, and how many words the name has: between equal fits the shorter name wins
/// ("Hollow Knight" before "Desinstalar Hollow Knight").
fn fit(asked: &[String], name: &str) -> Option<(Match, usize)> {
    let name = words(name);
    let kind = if name == asked {
        Match::Whole
    } else if asked.iter().all(|word| name.contains(word)) {
        Match::SomeWords
    } else if matches!(asked, [word] if word.len() >= MIN_PREFIX && name.iter().any(|n| n.starts_with(word.as_str()))) {
        Match::StartOfWord
    } else {
        return None;
    };
    Some((kind, name.len()))
}

fn best<'a>(apps: &'a [InstalledApp], asked: &[String], kind: Match) -> Vec<&'a InstalledApp> {
    let length = |app: &InstalledApp| app.names.iter().filter_map(|name| fit(asked, name)).filter(|(k, _)| *k == kind).map(|(_, length)| length).min();
    let shortest = apps.iter().filter_map(length).min();
    apps.iter().filter(|app| shortest.is_some() && length(app) == shortest).collect()
}

/// A short form can be a word of one app and the start of another ("calc": LibreOffice Calc or the
/// calculator). Neither is a safe guess, so both are offered.
fn find_words<'a>(apps: &'a [InstalledApp], asked: &[String]) -> Found<'a> {
    if asked.is_empty() {
        return Found::None;
    }
    let mut candidates = best(apps, asked, Match::Whole);
    if candidates.is_empty() {
        candidates = best(apps, asked, Match::SomeWords);
        candidates.extend(best(apps, asked, Match::StartOfWord));
    }
    // The same app installed twice (package and Flatpak) has one label: the first will do.
    let mut labels = std::collections::HashSet::new();
    candidates.retain(|app| labels.insert(app.label()));
    match candidates.as_slice() {
        [] => Found::None,
        [only] => Found::One(only),
        _ => Found::Many(candidates),
    }
}

pub(in super::super) fn find<'a>(apps: &'a [InstalledApp], name: &str) -> Found<'a> {
    // A link or a path is not a name; without this its words could match an app.
    if name.contains(['/', '\\', ':']) {
        return Found::None;
    }
    find_words(apps, &words(name))
}

/// Some stretch of `request` names this app and no other ("abre a calculadora" names it whatever
/// language or short form the model used for the target).
pub(in super::super) fn is_named_in(apps: &[InstalledApp], app: &InstalledApp, request: &str) -> bool {
    let request = words(request);
    (1..=MAX_NAME_WORDS).any(|size| {
        request.windows(size).filter(|part| part.iter().any(|word| word.len() >= MIN_WORD)).any(|part| find_words(apps, part) == Found::One(app))
    })
}

#[cfg(test)]
#[path = "matching_tests.rs"]
mod tests;
