//! Which parts of a file go in a turn. A book does not fit a prompt, and a small model does not page
//! through it with a tool: the pages it asks for by number, the passages that say its words, and an even
//! sample of the rest (what a summary needs) are picked here, with no other model call.

use std::collections::BTreeSet;

use crate::modules::memory::episodic::{is_cjk, normalize_memory_text, says_term, tokenize_query};

const PASSAGE_CHARS: usize = 1_200;
/// Of the budget, in percent, for what the question names; the sample gets the rest.
const ASKED_SHARE: usize = 60;
/// Shorter files have no "said everywhere": any word they contain counts.
const FEW_PASSAGES: usize = 4;

struct Passage {
    page: usize,
    /// Where it starts in [`Document::text`], in characters: the `from` of `read_more`.
    from: usize,
    length: usize,
    text: String,
    normalized: String,
}

pub(super) struct Document {
    pub(super) name: String,
    total_pages: usize,
    read_pages: usize,
    text: String,
    length: usize,
    passages: Vec<Passage>,
}

impl Document {
    pub(super) fn new(name: String, pages: Vec<String>, total_pages: usize) -> Self {
        let mut document = Self { name, total_pages, read_pages: pages.len(), text: String::new(), length: 0, passages: Vec::new() };
        for (index, page) in pages.iter().enumerate().filter(|(_, page)| !page.is_empty()) {
            document.push(&format!("[page {}]\n", index + 1));
            for piece in split(page) {
                let normalized = normalize_memory_text(&piece);
                let length = piece.chars().count();
                document.passages.push(Passage { page: index + 1, from: document.length, length, text: piece.clone(), normalized });
                document.push(&piece);
            }
            document.push("\n");
        }
        document
    }

    fn push(&mut self, text: &str) {
        self.text.push_str(text);
        self.length += text.chars().count();
    }

    pub(super) fn text(&self) -> &str {
        &self.text
    }

    pub(super) fn length(&self) -> usize {
        self.length
    }

    pub(super) fn title(&self) -> String {
        let read = if self.read_pages < self.total_pages { format!(", only the first {} were read", self.read_pages) } else { String::new() };
        format!("### {} ({} pages{read})", self.name, self.total_pages)
    }

    /// The question names a page of this file or words that it does not say all over.
    pub(super) fn bears_on(&self, question: &str) -> bool {
        let page = asked_page(question).is_some_and(|page| page <= self.total_pages);
        page || self.scores(question).iter().any(|score| *score > 0.0)
    }

    pub(super) fn excerpts(&self, question: &str, budget: usize) -> String {
        let mut picked = BTreeSet::new();
        let mut left = budget;
        let asked = budget * (100 - ASKED_SHARE) / 100;
        for index in self.asked_for(question) {
            if left.saturating_sub(self.passages[index].length) < asked {
                break;
            }
            self.pick(index, &mut picked, &mut left);
        }
        for index in sample(self.passages.len(), left / PASSAGE_CHARS) {
            self.pick(index, &mut picked, &mut left);
        }
        self.join(&picked)
    }

    fn pick(&self, index: usize, picked: &mut BTreeSet<usize>, left: &mut usize) {
        if picked.insert(index) {
            *left = left.saturating_sub(self.passages[index].length);
        }
    }

    /// The page asked for by number, then the passages that say the words of the question, best first.
    fn asked_for(&self, question: &str) -> Vec<usize> {
        let page = asked_page(question);
        let on_page = (0..self.passages.len()).filter(|index| Some(self.passages[*index].page) == page);
        let scores = self.scores(question);
        let mut ranked: Vec<usize> = (0..scores.len()).filter(|index| scores[*index] > 0.0).collect();
        ranked.sort_by(|a, b| scores[*b].total_cmp(&scores[*a]));
        on_page.chain(ranked).collect()
    }

    /// Rare words weigh more; one said in more than half of the file ("contrato" in a contract) finds nothing.
    fn scores(&self, question: &str) -> Vec<f64> {
        let count = self.passages.len();
        let mut scores = vec![0.0; count];
        for term in tokenize_query(question) {
            let exact = self.saying(&term);
            let said = if exact.is_empty() { self.saying(&stem(&term)) } else { exact };
            if said.is_empty() || (count >= FEW_PASSAGES && said.len() * 2 > count) {
                continue;
            }
            let weight = 1.0 + (count as f64 / said.len() as f64).ln();
            said.into_iter().for_each(|index| scores[index] += weight);
        }
        scores
    }

    fn saying(&self, term: &str) -> Vec<usize> {
        (0..self.passages.len()).filter(|index| says_term(&self.passages[*index].normalized, term)).collect()
    }

    fn join(&self, picked: &BTreeSet<usize>) -> String {
        let mut out = String::new();
        let mut last: Option<usize> = None;
        for index in picked {
            let passage = &self.passages[*index];
            let follows = last.is_some_and(|last| last + 1 == *index && self.passages[last].page == passage.page);
            if !follows {
                out.push_str(&format!("\n[page {}, from {}]\n", passage.page, passage.from));
            }
            out.push_str(&passage.text);
            last = Some(*index);
        }
        out.trim_start().to_string()
    }
}

/// `take` places spread over `count`, the first always in: a file says what it is where it starts.
fn sample(count: usize, take: usize) -> impl Iterator<Item = usize> {
    let take = take.clamp(1, count.max(1)).min(count);
    (0..take).map(move |step| step * count / take)
}

/// Whole lines while they fit; a longer line is cut.
fn split(page: &str) -> Vec<String> {
    let mut pieces = vec![String::new()];
    let mut size = 0;
    for line in page.split_inclusive('\n') {
        let mut rest: Vec<char> = line.chars().collect();
        if size > 0 && size + rest.len() > PASSAGE_CHARS {
            pieces.push(String::new());
            size = 0;
        }
        while rest.len() > PASSAGE_CHARS {
            let tail = rest.split_off(PASSAGE_CHARS);
            pieces.extend([rest.into_iter().collect(), String::new()]);
            rest = tail;
        }
        size += rest.len();
        pieces.last_mut().expect("starts with one").extend(rest);
    }
    pieces.retain(|piece| !piece.is_empty());
    pieces
}

/// "multas" has to find "multa", and "rescindir", "rescisão": [`says_term`] matches the start of a word.
fn stem(term: &str) -> String {
    let length = term.chars().count();
    let cut = match length {
        _ if term.chars().any(is_cjk) => 0,
        0..=3 => 0,
        4..=6 => usize::from(term.ends_with('s')),
        _ => 3,
    };
    term.chars().take(length - cut).collect()
}

fn asked_page(question: &str) -> Option<usize> {
    static PAGE: std::sync::OnceLock<regex::Regex> = std::sync::OnceLock::new();
    let page = PAGE.get_or_init(|| regex::Regex::new(r"(?i)\bp(?:[aá]g(?:ina)?s?|ages?|gs?)\b\.?\s*(\d{1,4})\b").expect("fixed pattern"));
    page.captures(question)?[1].parse().ok()
}

#[cfg(test)]
#[path = "excerpt_tests.rs"]
mod tests;
