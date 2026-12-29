//! What the model makes of the pages of a wiki: the answer in the owner's language. The numbers stay the
//! ones of the page: of the table of facts it only translates the names.

use std::collections::HashMap;

use serde_json::Value;

use super::facts::Fact;

/// The texts end up on a small card, which refuses to be drawn when they are too long.
const MAX_ANSWER_CHARS: usize = 600;
const MAX_ITEM_CHARS: usize = 220;
const MAX_NAME_CHARS: usize = 60;
const MAX_STEPS: usize = 10;
const MAX_TIPS: usize = 4;
const MAX_TRAITS: usize = 8;

#[derive(Debug, Default, Clone, PartialEq)]
pub(super) struct Written {
    /// `false`: the pages do not answer the question.
    pub(super) found: bool,
    pub(super) answer: String,
    pub(super) steps: Vec<String>,
    pub(super) tips: Vec<String>,
    pub(super) spoiler: String,
    pub(super) weak_to: Vec<String>,
    pub(super) resists: Vec<String>,
    labels: HashMap<String, String>,
}

/// One that did not follow the format still said something: its text is the answer. `None`: it said nothing.
pub(super) fn read(text: &str) -> Option<Written> {
    let text = text.trim();
    let object = text.find('{').zip(text.rfind('}')).filter(|(start, end)| start < end).map(|(start, end)| &text[start..=end]);
    let read = object.and_then(|object| serde_json::from_str::<Value>(object).ok()).map(|value| from_object(&value));
    let written = match read {
        Some(written) => written,
        // Cut in the middle, the raw object is no answer for anyone.
        None if text.starts_with('{') || text.starts_with("```") => return None,
        None => Written { found: true, answer: short(text, MAX_ANSWER_CHARS), ..Written::default() },
    };
    (!written.answer.trim().is_empty()).then_some(written)
}

/// Field by field: a small model that gets one wrong does not lose the others.
fn from_object(object: &Value) -> Written {
    let text = |name: &str| short(object[name].as_str().unwrap_or_default().trim(), MAX_ANSWER_CHARS);
    let list = |name: &str, most: usize, longest: usize| {
        let mut items: Vec<String> = Vec::new();
        for item in object[name].as_array().into_iter().flatten().filter_map(Value::as_str).map(|item| short(item.trim(), longest)) {
            if !item.is_empty() && items.len() < most && !items.contains(&item) {
                items.push(item);
            }
        }
        items
    };
    Written {
        found: object["found"] != false,
        answer: text("answer"),
        steps: list("steps", MAX_STEPS, MAX_ITEM_CHARS),
        tips: list("tips", MAX_TIPS, MAX_ITEM_CHARS),
        spoiler: text("spoiler"),
        weak_to: list("weakTo", MAX_TRAITS, MAX_NAME_CHARS),
        resists: list("resists", MAX_TRAITS, MAX_NAME_CHARS),
        labels: object["labels"].as_object().into_iter().flatten().filter_map(|(from, to)| Some((from.to_lowercase(), short(to.as_str()?.trim(), MAX_NAME_CHARS)))).filter(|(_, to)| !to.is_empty()).collect(),
    }
}

/// "$2700", "77.5%", "600 rounds per minute".
fn is_a_number(value: &str) -> bool {
    value.trim_start_matches(['$', '+', '-', '×']).starts_with(|c: char| c.is_ascii_digit())
}

fn short(text: &str, most: usize) -> String {
    match text.char_indices().nth(most) {
        Some((end, _)) => format!("{}…", text[..end].trim_end()),
        None => text.to_string(),
    }
}

impl Written {
    /// A small model gives the steps away whatever it was told.
    pub(super) fn within(mut self, help_level: &str) -> Self {
        if help_level != "solution" {
            self.steps.clear();
        }
        if help_level == "hint" {
            (self.tips, self.weak_to, self.resists) = Default::default();
        }
        self
    }

    /// Told to say it only if it is written there, a small model still makes up what an enemy is weak to.
    pub(super) fn only_traits_of(mut self, pages: &str) -> Self {
        let pages = pages.to_lowercase();
        let says_any = |signs: &[&str]| signs.iter().any(|sign| pages.contains(sign));
        if !says_any(&["weak", "vulnerab", "susceptib", "effective"]) {
            self.weak_to.clear();
        }
        if !says_any(&["resist", "immun", "effective", "absorb", "negat"]) {
            self.resists.clear();
        }
        self
    }

    /// The model leaves out of `labels` the rows that give the story away: without spoilers only the ones it
    /// let through are shown. Except the numbers: a small model forgets the whole list, and a price is no story.
    pub(super) fn named(&self, facts: Vec<Fact>, spoilers: bool) -> Vec<Fact> {
        let name = |fact: Fact| match self.labels.get(&fact.label.to_lowercase()) {
            Some(label) => Some(Fact { label: label.clone(), value: fact.value }),
            None => (spoilers || is_a_number(&fact.value)).then_some(fact),
        };
        facts.into_iter().filter_map(name).collect()
    }

    /// Everything in one text, for who reads instead of looking.
    pub(super) fn as_text(&self) -> String {
        let steps = self.steps.iter().enumerate().map(|(index, step)| format!("{}. {step}", index + 1));
        let tips = self.tips.iter().map(|tip| format!("- {tip}"));
        std::iter::once(self.answer.clone()).chain(steps).chain(tips).collect::<Vec<_>>().join("\n")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_weakness_no_page_mentions_was_made_up() {
        let made_up = || Written { weak_to: vec!["Fogo".into()], resists: vec!["Gelo".into()], ..Written::default() };
        assert_eq!(made_up().only_traits_of("Feebas is a Water-type"), Written::default());
        assert_eq!(made_up().only_traits_of("Weakest to: Dragon").weak_to, ["Fogo"]);
        assert_eq!(made_up().only_traits_of("It resists Ice").resists, ["Gelo"]);
    }

    #[test]
    fn a_nudge_never_carries_the_way() {
        let written = || read("{\"answer\":\"Olhe o museu.\",\"steps\":[\"Doe a semente\"],\"tips\":[\"Doe\"],\"weakTo\":[\"Fogo\"]}").unwrap();
        let [hint, tip, solution] = ["hint", "tip", "solution"].map(|level| written().within(level));
        assert_eq!((hint.steps.len(), hint.tips.len(), hint.weak_to.len()), (0, 0, 0));
        assert_eq!((tip.steps.len(), tip.tips.len()), (0, 1));
        assert_eq!(solution.steps.len(), 1);
    }

    #[test]
    fn an_answer_is_read_with_what_came_around_it_and_a_field_gone_wrong() {
        let written = read("```json\n{\"answer\":\"Fica na igreja.\",\"steps\":\"nenhum\",\"tips\":[\"Leve fogo\",3,\" \"],\"labels\":{\"Weight\":\"Peso\"}}\n```").unwrap();
        assert_eq!((written.answer.as_str(), written.steps.len(), &written.tips[..]), ("Fica na igreja.", 0, &["Leve fogo".to_string()][..]));
        let fact = |label: &str| Fact { label: label.into(), value: "The smith".into() };
        assert_eq!(written.named(vec![fact("weight"), fact("Skill")], true), [fact("Peso"), fact("Skill")], "the value is never the model's");
        assert_eq!(written.named(vec![fact("weight"), fact("Father")], false), [fact("Peso")], "a row the model did not let through");
        let price = Fact { label: "Price".into(), value: "$2700".into() };
        assert_eq!(written.named(vec![price.clone(), fact("Father")], false), [price], "a number tells no story");
        assert!(written.found && !read("{\"answer\":\"A wiki não diz.\",\"found\":false}").unwrap().found);
    }

    #[test]
    fn words_without_the_format_are_the_answer_but_half_an_object_is_not() {
        assert_eq!(read("Fica na igreja.").unwrap().answer, "Fica na igreja.");
        assert_eq!(read("{\"answer\":\"Fica na"), None);
        assert_eq!(read("{\"answer\":\"\"}"), None);
        assert_eq!(read(""), None);
    }
}
