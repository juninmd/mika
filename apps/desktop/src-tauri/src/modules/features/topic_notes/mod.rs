//! Topic notes ("Fichas"): what the user wrote down about a game, a project or an inside joke. A note only
//! reaches the prompt when one of its keywords comes up, so a hundred of them cost nothing on a turn that
//! talks about something else.
//!
//! - [`model`]: a note and its limits. [`store`]: `topic-notes.json`, one instance per process.
//! - [`matcher`]: which notes a conversation calls for. [`context`]: the prompt block, within a budget.
//! - [`rpc`]: the settings screen. [`tool`]: Mika writing one down when the user asks.
//!
//! The `character_book` of an imported card becomes notes too (`character::card_book`), tied to that
//! character: they sleep while she is someone else.

mod context;
mod feature;
mod matcher;
mod model;
mod rpc;
mod store;
mod tool;

use std::sync::Arc;

use tauri::AppHandle;

use crate::config::store::ConfigStore;

pub(crate) use context::build_topic_notes_block;
pub(crate) use matcher::usable_key;
pub(crate) use model::{NoteDraft, MAX_CONTENT, MAX_KEYS, MAX_NOTES};
pub(crate) use store::{note_store, NoteStore, NOTES_FILE};

pub fn register(config: Arc<ConfigStore>, app: &AppHandle) -> Result<(), String> {
    feature::register_feature();
    let notes = note_store(app)?;
    rpc::register(notes, Arc::clone(&config));
    tool::register(notes, config);
    Ok(())
}
