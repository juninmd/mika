//! The `{{char}}`/`{{user}}` of character cards. A card is written for whoever imports it, so the names are
//! blanks. They are filled on import and again when a prompt is put together: cards imported before this
//! existed, and text the user pasted by hand, still carry them.

use std::sync::OnceLock;

use regex::{Captures, Regex};

use crate::config::store::ConfigStore;

use super::self_image::character_name;

/// For a prompt, which is in English, when the user never said their name.
const NAMELESS_USER: &str = "the user";

pub(crate) struct Names {
    character: String,
    /// `None` leaves `{{user}}` where it is, for the prompt to fill once there is a name.
    user: Option<String>,
}

impl Names {
    /// For the text of a prompt: every blank gets something.
    pub fn from_config(config: &ConfigStore) -> Self {
        Self { character: character_name(config), user: Some(user_name(config).unwrap_or_else(|| NAMELESS_USER.into())) }
    }

    pub(super) fn of_card(character: &str, user: Option<String>) -> Self {
        Self { character: character.into(), user }
    }

    pub fn fill(&self, text: &str) -> String {
        if !text.contains(['{', '<']) {
            return text.to_string();
        }
        let swap = |found: &Captures| match found[0].to_lowercase().trim_matches(['{', '}', '<', '>', ' ']) {
            "char" | "bot" => self.character.clone(),
            "user" => self.user.clone().unwrap_or_else(|| "{{user}}".into()),
            // `{{original}}` stands for the app's own prompt, always there; the rest are the author's notes.
            _ => String::new(),
        };
        blanks().replace_all(text, swap).into_owned()
    }
}

fn blanks() -> &'static Regex {
    static BLANKS: OnceLock<Regex> = OnceLock::new();
    BLANKS.get_or_init(|| Regex::new(r"(?i)\{\{\s*(?:char|user|original)\s*\}\}|<(?:char|bot|user)>|\{\{\s*(?://|comment:|hidden_key:)[^}]*\}\}").expect("fixed pattern"))
}

/// What Mika calls the user: the nickname, else the name.
pub(super) fn user_name(config: &ConfigStore) -> Option<String> {
    ["user.nickname", "user.name"].iter().find_map(|path| {
        let name = config.get(path)?.as_str()?.trim().to_string();
        (!name.is_empty()).then_some(name)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_spelling_of_the_two_names_is_filled() {
        let names = Names::of_card("Áurea", Some("Bia".into()));
        assert_eq!(names.fill("{{char}} ama {{ User }}. <BOT> espera <user>. {{CHAR}}!"), "Áurea ama Bia. Áurea espera Bia. Áurea!");
        assert_eq!(names.fill("{{original}}Fale baixo.{{// só para o autor}}"), "Fale baixo.");
        assert_eq!(names.fill("<b>oi</b> {{language}} {x}"), "<b>oi</b> {{language}} {x}", "the rest is not ours");
    }

    #[test]
    fn a_name_that_looks_like_a_blank_is_not_filled_again() {
        assert_eq!(Names::of_card("{{user}}", Some("$0".into())).fill("{{char}} e {{user}}"), "{{user}} e $0");
    }

    #[test]
    fn without_a_name_the_import_waits_for_one() {
        assert_eq!(Names::of_card("Áurea", None).fill("{{char}} e <USER>"), "Áurea e {{user}}");
    }
}
