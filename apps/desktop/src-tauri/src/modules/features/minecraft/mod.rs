//! Mika inside the user's Minecraft (Java) world: she joins as one more player and walks, mines, crafts, fights
//! and hands things over, instead of only commenting on the screen.
//!
//! Her body is `packages/minecraft-player`, a Node program bundled as a resource and run by the Node of the
//! user's computer, like the MCP servers and code agents. [`player_process`] talks to it, [`world`] is her stay
//! in one world, [`tool`] what the model may ask of it, [`voice`] what she says by herself about it.
//!
//! The address and the owner's nickname come from Settings only: a model that read something from outside must not
//! be able to send her to another server, nor make her obey another person.

mod player_process;
mod plugin_test;
#[cfg(test)]
mod scratch;
mod settings;
mod tool;
mod voice;
mod world;

use std::sync::{Arc, OnceLock};

use tauri::AppHandle;

use crate::config::store::ConfigStore;
use world::World;

static WORLD: OnceLock<Arc<World>> = OnceLock::new();

/// Second boot pass, called once.
pub fn register(app: &AppHandle, store: Arc<ConfigStore>) {
    let world = Arc::new(World::new(Arc::clone(&store), player_process::script(app)));
    if WORLD.set(Arc::clone(&world)).is_err() {
        return;
    }
    settings::register_tool_and_tab(Arc::clone(&world));
    voice::listen(app, &world);
    store.watch(Box::new(move |path, value| {
        if path == settings::ENABLED && value.as_bool() == Some(false) {
            let world = Arc::clone(&world);
            tauri::async_runtime::spawn(async move { world.leave().await });
        }
    }));
}

/// What a chat turn has to know while she is in a world, or `None`.
pub fn prompt_block() -> Option<String> {
    WORLD.get().and_then(|world| world.presence()).map(|presence| voice::in_world(&presence))
}

/// Loaded from the start of the turn while she plays: "vem cá" must not cost a search in the catalog.
pub fn tools_in_use() -> &'static [&'static str] {
    match WORLD.get().and_then(|world| world.presence()) {
        Some(_) => &[tool::NAME],
        None => &[],
    }
}

/// The app is closing: she says goodbye to the server instead of dropping out of it.
pub async fn shutdown() {
    if let Some(world) = WORLD.get() {
        world.leave().await;
    }
}
