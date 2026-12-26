//! Which on-screen element the user meant by "o 7", "mais" or "Salvar". Pure and OS-free, so the
//! choice is tested without a real window; [`super::uia_live`] feeds it what UI Automation lists.
//!
//! Why not a plain "name contains": the Windows Calculator names its digits in words ("Sete", with
//! the id `num7Button`), so "7" was only ever found in the display's text ("A exibição é 7"), and
//! the first substring hit won over the button with that very name.

use crate::modules::tools::untrusted_instructions::normalize;

/// What the user or the model may call the same key. Matched against the element's name and its
/// automation id (`num7Button`, `plusButton`), which does not change with the Windows language.
const SAME_KEY: &[&[&str]] = &[
    &["0", "zero"],
    &["1", "um", "one"],
    &["2", "dois", "two"],
    &["3", "tres", "three"],
    &["4", "quatro", "four"],
    &["5", "cinco", "five"],
    &["6", "seis", "six"],
    &["7", "sete", "seven"],
    &["8", "oito", "eight"],
    &["9", "nove", "nine"],
    &["+", "mais", "somar", "adicionar", "plus", "add"],
    &["-", "\u{2212}", "\u{2013}", "menos", "subtrair", "minus", "subtract"],
    &["*", "\u{d7}", "vezes", "multiplicar", "multiplicar por", "times", "multiply", "multiply by"],
    &["/", "\u{f7}", "dividir", "dividir por", "dividido por", "divide", "divide by", "divided by"],
    &["=", "igual", "igual a", "equal", "equals"],
    &["%", "por cento", "porcentagem", "percent"],
    &[",", ".", "virgula", "ponto", "separador decimal", "decimal", "decimal separator"],
    &["c", "limpar", "clear"],
    &["ce", "limpar entrada", "clear entry"],
    &["backspace", "\u{232b}"],
];

/// Parts of an automation id that say what kind of thing it is, not which one.
const ID_NOISE: &[&str] = &["num", "number", "digit", "button", "btn", "key"];

/// Shorter queries only match a whole name: "7" inside "Page 7" is another element.
const MIN_PARTIAL_CHARS: usize = 3;

#[derive(Debug, Clone, Default)]
pub struct Candidate {
    pub name: String,
    pub automation_id: String,
    /// Receives a click by itself (button, link, item), as opposed to a label or a container.
    pub clickable: bool,
    pub visible: bool,
}

#[derive(Debug, PartialEq)]
pub enum Choice {
    One(usize),
    /// Only partial matches, with different names: guessing would click the wrong thing.
    Ambiguous(Vec<usize>),
    None,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum Closeness {
    Substring,
    Words,
    SameKey,
    Exact,
}

/// Lowercase, no accents, without the `&` accelerator mark and the "\tCtrl+S" hint of Win32 names.
fn label(name: &str) -> String {
    normalize(name.split('\t').next().unwrap_or_default().replace('&', "").as_str())
}

fn same_key(query: &str) -> &'static [&'static str] {
    SAME_KEY.iter().copied().find(|group| group.contains(&query)).unwrap_or_default()
}

/// `num7Button` -> `7`, `clearEntryButton` -> `clearentry`.
fn id_key(id: &str) -> String {
    let mut words: Vec<String> = Vec::new();
    let mut previous: Option<char> = None;
    for c in id.chars() {
        let boundary = previous.is_none_or(|p| (c.is_uppercase() && !p.is_uppercase()) || c.is_ascii_digit() != p.is_ascii_digit() || !p.is_alphanumeric());
        if boundary {
            words.push(String::new());
        }
        if let (true, Some(word)) = (c.is_alphanumeric(), words.last_mut()) {
            word.extend(c.to_lowercase());
        }
        previous = Some(c);
    }
    words.retain(|word| !ID_NOISE.contains(&word.as_str()));
    words.concat()
}

fn has_whole_words(text: &str, query: &str) -> bool {
    text.match_indices(query).any(|(start, found)| {
        let outside = |c: Option<char>| c.is_none_or(|c| !c.is_alphanumeric());
        outside(text[..start].chars().next_back()) && outside(text[start + found.len()..].chars().next())
    })
}

fn closeness(query: &str, candidate: &Candidate) -> Option<Closeness> {
    let name = label(&candidate.name);
    if name == query {
        return Some(Closeness::Exact);
    }
    let group = same_key(query);
    let id = id_key(&candidate.automation_id);
    // The id only counts for the keys above: a click that lands on a button by its hidden id would
    // skip the approval rule, which reads the visible name ("Enviar").
    if group.contains(&name.as_str()) || group.iter().any(|word| word.replace(' ', "") == id) {
        return Some(Closeness::SameKey);
    }
    if query.chars().count() < MIN_PARTIAL_CHARS {
        return None;
    }
    if has_whole_words(&name, query) {
        return Some(Closeness::Words);
    }
    name.contains(query).then_some(Closeness::Substring)
}

/// Every element the query may mean, best first; ties keep the on-screen order.
pub fn matches(query: &str, candidates: &[Candidate]) -> Vec<usize> {
    ranked(query, candidates).into_iter().map(|(_, index)| index).collect()
}

/// Whole name or same key first, then what takes a click, then how close the name is.
type Rank = (bool, bool, Closeness, bool);

fn ranked(query: &str, candidates: &[Candidate]) -> Vec<(Rank, usize)> {
    let query = label(query);
    let query = query.trim();
    if query.is_empty() {
        return Vec::new();
    }
    let mut found: Vec<(Rank, usize)> = candidates
        .iter()
        .enumerate()
        .filter_map(|(index, c)| closeness(query, c).map(|close| ((close >= Closeness::SameKey, c.clickable, close, c.visible), index)))
        .collect();
    found.sort_by(|(a, _), (b, _)| b.cmp(a));
    found
}

pub fn choose(query: &str, candidates: &[Candidate]) -> Choice {
    let found = ranked(query, candidates);
    let Some((best, first)) = found.first().copied() else {
        return Choice::None;
    };
    let tied: Vec<usize> = found.iter().take_while(|(rank, _)| *rank == best).map(|(_, index)| *index).collect();
    let same_name = tied.iter().all(|index| label(&candidates[*index].name) == label(&candidates[first].name));
    if best.0 || same_name {
        return Choice::One(first);
    }
    Choice::Ambiguous(tied)
}

#[cfg(test)]
#[path = "element_match_tests.rs"]
mod tests;
