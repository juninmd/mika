//! A topic note, and the limits that hold wherever it comes from: the screen, the tool or an imported card.

use serde::{Deserialize, Serialize};

pub(crate) const MAX_TITLE: usize = 80;
pub(crate) const MAX_KEYS: usize = 24;
pub(crate) const MAX_KEY: usize = 120;
pub(crate) const MAX_CONTENT: usize = 3000;
pub(crate) const MAX_NOTES: usize = 1000;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Note {
    pub id: String,
    pub title: String,
    /// Any of these brings the note. `/pattern/i` is a regular expression.
    pub keys: Vec<String>,
    /// When not empty, one of these has to be there as well.
    #[serde(default)]
    pub also_keys: Vec<String>,
    pub content: String,
    /// On every turn, no keyword needed.
    #[serde(default)]
    pub always: bool,
    pub enabled: bool,
    /// Name of the character this note belongs to; `None` holds for any.
    #[serde(default)]
    pub character: Option<String>,
    pub updated_at: i64,
}

/// What a note is made of before the store gives it an id.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub(crate) struct NoteDraft {
    pub id: Option<String>,
    pub title: String,
    pub keys: Vec<String>,
    pub also_keys: Vec<String>,
    pub content: String,
    pub always: bool,
    pub enabled: Option<bool>,
    pub character: Option<String>,
}

impl NoteDraft {
    /// Trimmed and within the limits, or the code of what is missing.
    pub fn checked(self) -> Result<Self, &'static str> {
        let draft = Self {
            title: line(&self.title, MAX_TITLE),
            keys: keywords(self.keys),
            also_keys: keywords(self.also_keys),
            content: text(&self.content, MAX_CONTENT),
            character: self.character.map(|name| line(&name, MAX_TITLE)).filter(|name| !name.is_empty()),
            ..self
        };
        if draft.title.is_empty() {
            return Err("missing_title");
        }
        if draft.content.is_empty() {
            return Err("missing_content");
        }
        if draft.keys.is_empty() && !draft.always {
            return Err("missing_keys");
        }
        if draft.keys.iter().chain(&draft.also_keys).any(|key| !super::matcher::usable_key(key)) {
            return Err("bad_key");
        }
        Ok(draft)
    }
}

fn text(raw: &str, max: usize) -> String {
    let kept: String = raw.chars().filter(|c| *c == '\n' || !c.is_control()).collect();
    kept.trim().chars().take(max).collect::<String>().trim_end().to_string()
}

fn line(raw: &str, max: usize) -> String {
    text(&raw.split_whitespace().collect::<Vec<_>>().join(" "), max)
}

fn keywords(raw: Vec<String>) -> Vec<String> {
    let mut keys: Vec<String> = Vec::new();
    for key in raw.iter().map(|key| line(key, MAX_KEY)).filter(|key| !key.is_empty()) {
        if !keys.iter().any(|known| known.to_lowercase() == key.to_lowercase()) {
            keys.push(key);
        }
    }
    keys.truncate(MAX_KEYS);
    keys
}

#[cfg(test)]
mod tests {
    use super::*;

    fn draft(keys: &[&str]) -> NoteDraft {
        NoteDraft { title: " Elden\nRing ".into(), keys: keys.iter().map(|k| k.to_string()).collect(), content: " Travou na Malenia. ".into(), ..Default::default() }
    }

    #[test]
    fn a_draft_is_tidied_and_repeated_keywords_become_one() {
        let note = draft(&["Malenia", " malenia ", "", "Elden  Ring"]).checked().unwrap();
        assert_eq!((note.title.as_str(), note.content.as_str()), ("Elden Ring", "Travou na Malenia."));
        assert_eq!(note.keys, ["Malenia", "Elden Ring"]);
    }

    #[test]
    fn a_note_that_could_never_show_up_is_refused_with_the_reason() {
        assert_eq!(draft(&[" "]).checked(), Err("missing_keys"));
        assert_eq!(draft(&["/(aberto/"]).checked(), Err("bad_key"));
        assert_eq!(NoteDraft { content: "\u{0} ".into(), ..draft(&["x"]) }.checked(), Err("missing_content"));
        assert_eq!(NoteDraft { title: "".into(), ..draft(&["x"]) }.checked(), Err("missing_title"));
        assert!(NoteDraft { always: true, ..draft(&[]) }.checked().is_ok());
    }
}
