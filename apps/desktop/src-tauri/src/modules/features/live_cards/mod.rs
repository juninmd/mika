//! Cards the app draws by itself when something happens: a reminder, a search, a code agent at work. The
//! model answers in words as always and does not have to remember the card, and every figure on one is
//! what the tool answered, never what the model wrote.
//!
//! It only listens to the bus: a tool does not know it has a card. [`draw`] has the shapes, each other
//! file one subject, and `widgets::own` puts the card up and runs its buttons.

mod agent;
mod anime;
mod briefing;
mod computer;
mod dice;
mod draw;
mod game;
mod giveaways;
mod memory;
mod play;
mod recommendations;
mod reminder;
mod screen;
mod search;
mod steam;
mod store;
mod speedrun;
mod sums;
mod weather;

use std::sync::Arc;

use serde_json::{json, Value};

use crate::config::store::ConfigStore;
use crate::events::{bus, EventEnvelope, EventKey};
use crate::modules::widgets::own::{self, OwnCard};

/// The language of the owner, for a whole card.
type Translate<'a> = &'a dyn Fn(&str) -> String;

/// What to do with the desktop after an event.
enum Change {
    Show(OwnCard),
    Update { id: String, data: Value },
    Close(String),
    /// Every card whose id starts with it.
    CloseAll(&'static str),
}

/// Second boot pass. Subscribes before spawning: the bus does not replay.
pub fn register(store: Arc<ConfigStore>) {
    let mut events = bus().subscribe();
    let mut shutdown = crate::shutdown::subscribe();
    tauri::async_runtime::spawn(async move {
        let mut agents = agent::Agents::default();
        loop {
            let event = tokio::select! {
                () = crate::shutdown::until_triggered(&mut shutdown) => return,
                event = events.recv() => event,
            };
            let Some(event) = event else { return };
            // Turning the cards off took them away: the ones of the agents come back with the next step.
            if !own::enabled() {
                agents.not_drawn();
            }
            let locale = crate::config::locale::app_locale(&store);
            // The art of the games is decoded here, which takes a while: the other tasks of this thread go on.
            let change = tokio::task::block_in_place(|| react(&event, &mut agents, &|key| crate::modules::settings::t(key, &locale)));
            if let Some(change) = change {
                let is_search = matches!(&change, Change::Show(card) if card.id == search::ID);
                carry_out(change);
                if is_search && own::enabled() {
                    search::illustrate(store.clone(), event.payload["result"]["data"].clone());
                }
            }
        }
    });
}

fn react(event: &EventEnvelope, agents: &mut agent::Agents, t: Translate) -> Option<Change> {
    match event.key {
        EventKey::ActionProgress => after_a_tool(&event.payload, t).map(Change::Show),
        EventKey::ReminderChanged => reminder::react(&event.payload, t),
        EventKey::CodeTaskChanged => agents.react(&event.payload, t),
        EventKey::HardwareAlert if event.payload["level"] == "ok" => Some(Change::Close(memory::ID.into())),
        EventKey::HardwareAlert => Some(Change::Show(memory::card(&event.payload, t))),
        _ => None,
    }
}

fn after_a_tool(progress: &Value, t: Translate) -> Option<OwnCard> {
    if progress["phase"] != "finished" || progress["result"]["success"] != json!(true) {
        return None;
    }
    let (args, data) = (&progress["args"], &progress["result"]["data"]);
    match (progress["tool"].as_str()?, args["action"].as_str()) {
        ("calculator", _) => sums::calculation(data, t),
        ("unit_converter", Some("convert")) => sums::conversion(data, t),
        ("web", Some("search")) => search::card(data, t),
        ("web", Some("pictures")) => search::pictures(data, t),
        ("game_knowledge", Some("ask" | "map" | "pictures")) => game::card(data, t),
        ("game_knowledge", Some("free")) => giveaways::card(data, t),
        ("game_knowledge", Some("records")) => speedrun::card(data, t),
        ("steam", Some("achievements")) => steam::card(data, t),
        ("steam", Some("library")) => play::library(args, data, t),
        ("steam", Some("store")) => store::card(data, t),
        ("steam", Some("news")) => store::news(data, t),
        ("game_session", Some("playtime")) => play::hours(data, t),
        ("game_session", Some("today")) => play::day(data, t),
        ("anime", Some("about")) => anime::card(data, t),
        ("anime", Some("schedule")) => anime::schedule(data, t),
        ("dice", _) => dice::card(data, t),
        ("get_system_info", _) => computer::health(data, t),
        ("routine", Some("list")) => computer::routines(data, t),
        ("market_quote", _) => sums::currency(data, t),
        ("weather", _) => weather::card(data, t),
        ("day_briefing", _) => briefing::card(data, t),
        ("vision_read", Some("ocr")) => screen::card(data, t),
        ("recommend_media", _) => recommendations::card(data, t),
        _ => None,
    }
}

fn carry_out(change: Change) {
    let result = match change {
        Change::Show(card) => own::show(card),
        Change::Update { id, data } => {
            own::update(&id, data);
            Ok(())
        }
        Change::CloseAll(prefix) => {
            own::close_all(prefix);
            Ok(())
        }
        Change::Close(id) => {
            own::close(&id);
            Ok(())
        }
    };
    if let Err(error) = result {
        log::warn!("live_cards: a card was not drawn: {error}");
    }
}

#[cfg(test)]
mod tests;
