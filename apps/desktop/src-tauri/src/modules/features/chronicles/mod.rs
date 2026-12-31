//! Crônicas da Mika: a real conversation becomes a branching storybook chapter, written by the
//! model from its actual turns and continued by the choice the user takes.
//!
//! - [`model`]: chapter, choices and caps (24 chapters, 3 choices, 2 400 chars of prose).
//! - [`store`]: `chronicles.json` under `<userData>`, one instance per process, wiped by privacy erase.
//! - [`llm`]: strict JSON chapter envelope over the same `run_turn_llm_raw` seam as the other one-shot tasks.
//! - [`rpc`]: `mika:plugin-rpc` for the Crônicas tab (`list`, `create`, `choose`, `speak`).

mod feature;
mod llm;
mod model;
mod plugin_test;
mod rpc;
mod store;

use std::sync::Arc;

use tauri::AppHandle;

use crate::config::store::ConfigStore;

pub(crate) use store::{chronicle_store, ChronicleStore, CHRONICLES_FILE};

pub fn register(config: Arc<ConfigStore>, app: &AppHandle) -> Result<(), String> {
    feature::register_feature();
    let store = chronicle_store(app)?;
    plugin_test::register(store, Arc::clone(&config));
    let chat_db = crate::modules::chat::chat_db_path(app)?;
    rpc::register(store, config, chat_db);
    Ok(())
}
