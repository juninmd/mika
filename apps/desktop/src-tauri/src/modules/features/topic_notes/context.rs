//! The block a turn gets: the notes [`super::matcher`] picked, within a budget. Every source is read at the
//! moment the prompt is put together, like the rest of `brain::persona`.

use crate::config::store::ConfigStore;
use crate::modules::brain::tools::prompts::render;
use crate::modules::features::character::card_macros::Names;
use crate::modules::features::character::self_image::character_name;

use super::feature::master_enabled;
use super::matcher::{pick, Topic};
use super::model::Note;
use super::store::note_reader;

const TEMPLATE: &str = include_str!("../../../../../prompts/brain/topic-notes.md");
/// Characters of notes per turn, near 1,000 tokens: a small local model still has room to talk.
pub(super) const BUDGET: usize = 4000;

/// `recent`: the last lines of the conversation, so a topic does not drop out on "e aí?".
pub(crate) fn build_topic_notes_block(config: &ConfigStore, message: &str, recent: &[String]) -> String {
    if !master_enabled(config) {
        return String::new();
    }
    let Some(store) = note_reader() else { return String::new() };
    let notes = store.list();
    let chosen = chosen(&notes, config, message, recent);
    if chosen.is_empty() {
        return String::new();
    }
    let names = Names::from_config(config);
    let lines = chosen.iter().map(|note| section(&note.title, &names.fill(&note.content))).collect::<Vec<_>>().join("\n\n");
    format!("\n\n{}", render(TEMPLATE, &[("notes", &lines)]).trim_end())
}

fn section(title: &str, content: &str) -> String {
    format!("### {title}\n{content}")
}

/// What this message would bring right now, in order. The screen's "try a sentence" shows this same list.
pub(super) fn chosen<'a>(notes: &'a [Note], config: &ConfigStore, message: &str, recent: &[String]) -> Vec<&'a Note> {
    let mut around = recent.to_vec();
    around.extend(on_screen());
    within_budget(pick(notes, &Topic::new(message, &around), &character_name(config)))
}

/// The game that is running and the window in front: open the project and its note is there.
fn on_screen() -> Vec<String> {
    let game = crate::modules::gamer::session_memory().and_then(|memory| memory.current_session()).map(|session| session.game_name);
    let window = crate::modules::system_signals::active_window::last_known().and_then(|window| window.title);
    game.into_iter().chain(window).collect()
}

/// A note that does not fit gives its place to a smaller one further down.
fn within_budget(notes: Vec<&Note>) -> Vec<&Note> {
    let mut left = BUDGET;
    notes
        .into_iter()
        .filter(|note| {
            let size = section(&note.title, &note.content).chars().count();
            let fits = size <= left;
            left -= if fits { size } else { 0 };
            fits
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn note(title: &str, size: usize) -> Note {
        serde_json::from_value(serde_json::json!({ "id": title, "title": title, "keys": ["x"], "content": "a".repeat(size), "enabled": true, "updatedAt": 0 })).unwrap()
    }

    #[test]
    fn the_budget_skips_what_does_not_fit_and_keeps_going() {
        let notes = [note("a", 2500), note("b", 2500), note("c", 1000)];
        let kept: Vec<_> = within_budget(notes.iter().collect()).iter().map(|n| n.title.as_str()).collect();
        assert_eq!(kept, ["a", "c"]);
    }

    #[test]
    fn a_note_of_exactly_the_budget_fits_and_one_more_character_does_not() {
        let room = BUDGET - section("a", "").chars().count();
        assert_eq!(within_budget(vec![&note("a", room)]).len(), 1);
        assert!(within_budget(vec![&note("a", room + 1)]).is_empty());
    }
}
