//! Where the rest of a cut reply ([`super::cut_reply`]) meets what was already said. The rest starts by
//! repeating the last words; they are compared without emotion tags and with any run of spaces as one,
//! because a model that copies its own words rarely copies those.

use crate::modules::memory::episodic::is_cjk;

/// Holds the start of the rest while it can still be a repetition.
pub(super) struct Seam {
    said: Vec<char>,
    ends_apart: bool,
    held: String,
    joined: bool,
}

struct Letter {
    letter: char,
    /// Where it ends in the text it came from.
    end: usize,
}

impl Seam {
    pub(super) fn after(said: &str) -> Self {
        let mut letters: Vec<char> = letters(said).iter().map(|one| one.letter).collect();
        letters.truncate(letters.iter().rposition(|letter| *letter != ' ').map_or(0, |last| last + 1));
        Self { said: letters, ends_apart: said.ends_with(char::is_whitespace), held: String::new(), joined: false }
    }

    pub(super) fn push(&mut self, text: &str) -> String {
        if self.joined {
            return text.to_string();
        }
        self.held.push_str(text);
        let may_repeat = without_tag(&self.held).is_none_or(|rest| self.contains(repeated(rest)));
        if may_repeat { String::new() } else { self.finish() }
    }

    pub(super) fn finish(&mut self) -> String {
        let held = without_tag(&self.held).unwrap_or_default();
        if std::mem::replace(&mut self.joined, true) || held.trim().is_empty() {
            return String::new();
        }
        let rest = repeated(held);
        if let Some(end) = self.overlap(rest) {
            let new = &rest[end..];
            return if self.ends_apart { new.trim_start() } else { new }.to_string();
        }
        format!("{}{held}", if self.needs_space(held) { " " } else { "" })
    }

    fn contains(&self, rest: &str) -> bool {
        let rest: Vec<char> = letters(rest).iter().map(|one| one.letter).collect();
        let rest = rest.strip_suffix(&[' ']).unwrap_or(&rest);
        rest.is_empty() || self.said.windows(rest.len()).any(|part| part == rest)
    }

    /// Where the repetition ends in `rest`.
    fn overlap(&self, rest: &str) -> Option<usize> {
        let rest = letters(rest);
        let same = |count: &usize| self.said[self.said.len() - count..].iter().zip(&rest).all(|(said, one)| *said == one.letter);
        (1..=self.said.len().min(rest.len())).rev().filter(same).find(|count| self.is_repetition(*count)).map(|count| rest[count - 1].end)
    }

    /// A few letters in common are a coincidence ("o" and "os"), unless they are all she said.
    fn is_repetition(&self, count: usize) -> bool {
        let (before, part) = self.said.split_at(self.said.len() - count);
        let Some(last) = before.last() else { return true };
        let no_spaces = is_cjk(part[0]);
        let long_enough = part.contains(&' ') || part.iter().filter(|letter| is_cjk(**letter)).count() >= 4;
        long_enough && (no_spaces || !last.is_alphanumeric())
    }

    fn needs_space(&self, rest: &str) -> bool {
        let goes_on = |c: char| c.is_whitespace() || is_cjk(c) || ",.;:!?)]}%…、。！？".contains(c);
        !self.ends_apart && !rest.starts_with(goes_on)
    }
}

/// Without the tags, and up to one that is still coming.
fn letters(text: &str) -> Vec<Letter> {
    let mut letters: Vec<Letter> = Vec::new();
    let mut at = 0;
    while let Some(letter) = text[at..].chars().next() {
        if text[at..].starts_with("<|") {
            let Some(length) = text[at..].find("|>") else { break };
            at += length + 2;
            continue;
        }
        at += letter.len_utf8();
        if letters.is_empty() && letter.is_whitespace() {
            continue;
        }
        match letters.last_mut().filter(|last| last.letter == ' ' && letter.is_whitespace()) {
            Some(space) => space.end = at,
            None => letters.push(Letter { letter: if letter.is_whitespace() { ' ' } else { letter }, end: at }),
        }
    }
    letters
}

/// Her replies open with an emotion tag, and out of habit so does the rest of one. `None` while the tag is still
/// coming.
fn without_tag(held: &str) -> Option<&str> {
    let start = held.trim_start();
    if !(start.starts_with("<|") || "<|".starts_with(start)) {
        return Some(held);
    }
    start.split_once("|>").map(|(_, after)| after.trim_start())
}

/// Models like to open a repeated piece with quotes or an ellipsis.
fn repeated(rest: &str) -> &str {
    rest.trim_start_matches(|c: char| c.is_whitespace() || matches!(c, '"' | '\'' | '«' | '“' | '…' | '.'))
}

#[cfg(test)]
#[path = "seam_tests.rs"]
mod tests;
