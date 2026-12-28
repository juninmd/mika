//! `game_knowledge` on the web: `ask` answered from the wikis of the game, `pictures` and `map` straight
//! from them. Only with the web on (`browser.enabled`); without it `ask` goes on answering from memory.

use serde_json::{json, Value};

use super::guide::{self, Miss, Want};
use crate::config::store::ConfigStore;
use crate::modules::brain::turn::{self, TurnAbortHandle};

const TEMPLATE: &str = include_str!("../../../../prompts/gamer-companion/game-guide.md");
/// The card already shows it, so there is nothing to read aloud.
const ON_A_CARD: &str = "The user sees all this on a card: comment on it in one or two sentences, do not read it out. `spoiler` is covered there: do not say it unless they ask.";
const NOT_SHOWN: &str = "The user turned the desktop cards off and sees none of this: tell them what matters in it. Warn before you say anything of `spoiler`.";

fn note() -> &'static str {
    if crate::modules::widgets::own::enabled() { ON_A_CARD } else { NOT_SHOWN }
}

pub(super) struct Question<'a> {
    pub(super) game: &'a str,
    /// What they want to know, in any words.
    pub(super) topic: Option<&'a str>,
    /// The name the wiki would use.
    pub(super) query: &'a str,
    pub(super) spoiler_level: &'a str,
    pub(super) help_level: &'a str,
    pub(super) nickname: &'a str,
}

/// `None`: the wikis did not help and the answer has to come from somewhere else.
pub(super) async fn answer(store: &ConfigStore, question: &Question<'_>) -> Option<Value> {
    if !crate::modules::browser::web_enabled(store) || question.query.is_empty() {
        return None;
    }
    // A nudge with the place marked below it, or in the table of facts, would not be a nudge.
    let want = if question.help_level == "hint" { Want::Nudge } else { Want::Answer };
    let found = guide::research(store, question.game, question.query, want).await.ok().filter(guide::Research::has_text)?;
    let (_handle, signal) = TurnAbortHandle::new();
    let text = match turn::run_plain_task(store, &asked(store, question), found.text(), signal).await {
        Ok(result) => result.text,
        Err(error) => {
            log::warn!("game guide: the answer was not written: {error}");
            return None;
        }
    };
    let mut data = found.into_answer(question.game, question.query, &text, question.help_level, question.spoiler_level == "full")?;
    data["topic"] = json!(question.topic.unwrap_or(question.query));
    data["helpLevel"] = json!(question.help_level);
    data["note"] = json!(note());
    Some(json!({ "success": true, "data": data }))
}

/// What the wikis say goes apart, as the message: a page is never part of the instructions.
fn asked(store: &ConfigStore, question: &Question) -> String {
    only_the_level(&only_the_level(TEMPLATE, "Spoilers", question.spoiler_level), "Help", question.help_level)
        .replace("{{nickname}}", question.nickname)
        .replace("{{language}}", &crate::config::locale::app_language(store))
        .replace("{{game}}", question.game)
        .replace("{{focus}}", question.topic.unwrap_or(question.query))
}

/// Of the lines `Name level: rule`, the one that counts: a small model reads the rules of all of them as its own.
fn only_the_level(template: &str, name: &str, level: &str) -> String {
    let other = |line: &&str| !line.starts_with(&format!("{name} ")) || line.starts_with(&format!("{name} {level}:"));
    template.lines().filter(other).collect::<Vec<_>>().join("\n")
}

pub(super) async fn look(store: &ConfigStore, game: &str, query: &str, want: Want, spoilers: bool) -> Value {
    if !crate::modules::browser::web_enabled(store) {
        return fail("The user has the web turned off in Settings → Browser, and this comes from the wikis of the game.", "not_configured");
    }
    let found = match guide::research(store, game, query, want).await {
        Ok(found) => found,
        Err(miss) => return fail(why(miss, game, query), "unavailable"),
    };
    let mut data = found.into_look(game, query, spoilers);
    let has = |name: &str| data[name].as_array().is_some_and(|list| !list.is_empty());
    if data["map"].is_null() && !has("pictures") {
        return fail(format!("There is a page about \"{query}\", but without {}. Use action=ask to tell what it says.", if want == Want::Map { "a map" } else { "pictures" }), "unavailable");
    }
    data["note"] = json!(note());
    json!({ "success": true, "data": data })
}

/// Told that there is nothing, the model says to the user that the item does not exist.
fn why(miss: Miss, game: &str, query: &str) -> String {
    match miss {
        Miss::Nothing => format!("The wikis of {game} have nothing under \"{query}\". Try the name in English, as the game writes it."),
        Miss::Busy => format!("The wikis of {game} are not taking requests right now. It says nothing about \"{query}\": tell the user to ask again in a minute."),
    }
}

fn fail(message: impl Into<String>, code: &str) -> Value {
    json!({ "success": false, "error": message.into(), "errorCode": code })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_model_only_reads_the_rules_of_the_level_asked_for() {
        for level in ["hint", "tip", "solution"] {
            let asked = only_the_level(&only_the_level(TEMPLATE, "Help", level), "Spoilers", "none");
            let rules: Vec<&str> = asked.lines().filter(|line| line.starts_with("Help ") || line.starts_with("Spoilers ")).collect();
            assert_eq!(rules.len(), 2, "{level}");
            assert!(asked.contains(&format!("Help {level}:")) && asked.contains("Spoilers none:"), "{level}");
        }
    }
}
