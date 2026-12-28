//! Which on-screen element a name means. Pure and OS-free, so the choice is tested without a real
//! window; [`super::ui_automation`] feeds it what UI Automation lists.
//!
//! Only what the window itself declares is used: names, positions and what each control accepts.
//! There is no table of synonyms here on purpose. "7" and "Sete" are matched by the model, which
//! gets the window's own list from `find` (or from a miss) and answers with a name that is in it.

use crate::modules::tools::untrusted_instructions::normalize;

/// Shorter queries only match a whole name: "7" inside "Page 7" is another element.
const MIN_PARTIAL_CHARS: usize = 3;

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Bounds {
    pub left: i32,
    pub top: i32,
    pub right: i32,
    pub bottom: i32,
}

impl Bounds {
    pub fn center(&self) -> (i32, i32) {
        (self.left + (self.right - self.left) / 2, self.top + (self.bottom - self.top) / 2)
    }

    fn contains(&self, (x, y): (i32, i32)) -> bool {
        (self.left..self.right).contains(&x) && (self.top..self.bottom).contains(&y)
    }

    fn area(&self) -> i64 {
        i64::from(self.right - self.left) * i64::from(self.bottom - self.top)
    }
}

#[derive(Debug, Clone, Default)]
pub struct Candidate {
    pub name: String,
    /// The control declares that it can be activated, as opposed to a label or a container.
    pub clickable: bool,
    /// `None` when it is not on screen.
    pub bounds: Option<Bounds>,
}

/// The smallest named control that covers the point: a card inside a list inside a page.
pub fn at_point(point: (i32, i32), candidates: &[Candidate]) -> Option<&Candidate> {
    let covers = |candidate: &&Candidate| candidate.clickable && !candidate.name.trim().is_empty() && candidate.bounds.is_some_and(|bounds| bounds.contains(point));
    candidates.iter().filter(covers).min_by_key(|candidate| candidate.bounds.map(|bounds| bounds.area()))
}

#[derive(Debug, PartialEq)]
pub enum Choice {
    One(usize),
    /// Only partial matches, with different names: guessing would click the wrong thing.
    Ambiguous(Vec<usize>),
    /// The name is only a text (a display, a label): clicking it would do nothing and look done.
    OnlyText,
    None,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum Closeness {
    Substring,
    Words,
    Exact,
}

/// Lowercase, no accents, without the `&` accelerator mark and the "\tCtrl+S" hint of Win32 names.
fn label(name: &str) -> String {
    normalize(name.split('\t').next().unwrap_or_default().replace('&', "").as_str())
}

fn has_whole_words(text: &str, query: &str) -> bool {
    text.match_indices(query).any(|(start, found)| {
        let outside = |c: Option<char>| c.is_none_or(|c| !c.is_alphanumeric());
        outside(text[..start].chars().next_back()) && outside(text[start + found.len()..].chars().next())
    })
}

fn closeness(query: &str, name: &str) -> Option<Closeness> {
    let name = label(name);
    if name == query {
        return Some(Closeness::Exact);
    }
    if query.chars().count() < MIN_PARTIAL_CHARS {
        return None;
    }
    if has_whole_words(&name, query) {
        return Some(Closeness::Words);
    }
    name.contains(query).then_some(Closeness::Substring)
}

/// Whole name first, then what takes a click, then how close the name is.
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
        .filter_map(|(index, c)| closeness(query, &c.name).map(|close| ((close == Closeness::Exact, c.clickable, close, c.bounds.is_some()), index)))
        .collect();
    found.sort_by(|(a, _), (b, _)| b.cmp(a));
    found
}

/// Every element the query may mean, best first; ties keep the on-screen order.
pub fn matches(query: &str, candidates: &[Candidate]) -> Vec<usize> {
    ranked(query, candidates).into_iter().map(|(_, index)| index).collect()
}

/// The control a text is drawn on: a key announced as "Sete" still shows a "7" inside it.
fn control_under(text: &Candidate, candidates: &[Candidate]) -> Option<usize> {
    let center = text.bounds?.center();
    let holds = |c: &Candidate| c.bounds.filter(|bounds| c.clickable && bounds.contains(center));
    (0..candidates.len()).filter_map(|i| holds(&candidates[i]).map(|bounds| (bounds.area(), i))).min().map(|(_, i)| i)
}

/// `accept_text`: the caller asked for that kind of element, so a plain text may be clicked.
pub fn choose(query: &str, candidates: &[Candidate], accept_text: bool) -> Choice {
    let found = ranked(query, candidates);
    let targets: Vec<(Rank, usize)> = found
        .iter()
        .filter_map(|&(rank, index)| {
            let candidate = &candidates[index];
            if candidate.clickable || accept_text {
                return Some((rank, index));
            }
            control_under(candidate, candidates).map(|control| (rank, control))
        })
        .collect();
    let Some((best, first)) = targets.first().copied() else {
        return if found.is_empty() { Choice::None } else { Choice::OnlyText };
    };
    let mut tied: Vec<usize> = targets.iter().take_while(|(rank, _)| *rank == best).map(|(_, index)| *index).collect();
    tied.dedup();
    let same_name = tied.iter().all(|index| label(&candidates[*index].name) == label(&candidates[first].name));
    if best.0 || same_name {
        return Choice::One(first);
    }
    Choice::Ambiguous(tied)
}

#[cfg(test)]
#[path = "element_match_tests.rs"]
mod tests;
