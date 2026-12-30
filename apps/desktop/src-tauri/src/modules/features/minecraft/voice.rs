//! What she says about the world she is in: the end of a long task, a death, the way out, and the answer to who
//! writes to her in the chat of the game. The words are always the model's.

use std::sync::Arc;

use tauri::AppHandle;
use tokio::sync::{Mutex as AsyncMutex, Semaphore};

use super::player_process::PlayerEvent;
use super::world::{Presence, World};
use crate::modules::brain::tools::prompts;
use crate::modules::browser::label_untrusted_content;
use crate::modules::chat;
use crate::modules::tools::GAME_CHAT_MARK;

/// Somebody typing without a pause must not leave her answering for minutes.
const LINES_IN_WAIT: usize = 3;

/// The part of the prompt of every turn while she plays.
pub(super) fn in_world(presence: &Presence) -> String {
    let owner = if presence.owner.is_empty() { "the only other player in the world" } else { &presence.owner };
    let task = presence.task.as_deref().unwrap_or("nothing in particular");
    let vars = [("nickname", presence.nickname.as_str()), ("version", presence.version.as_str()), ("owner", owner), ("task", task), ("mark", GAME_CHAT_MARK.trim_end())];
    prompts::render(prompts::MINECRAFT_IN_WORLD, &vars).trim_end().to_string()
}

/// What happened, for the model to tell in its own words. `None`: it is not something to announce.
fn news(event: &PlayerEvent) -> Option<(String, String)> {
    let (what, detail) = match event {
        PlayerEvent::Chat { .. } => return None,
        PlayerEvent::TaskDone { task, ok: true, detail } => (format!("You finished what you were doing: {task}"), detail.clone()),
        PlayerEvent::TaskDone { task, ok: false, detail } => (format!("You could not finish what you were doing: {task}"), detail.clone()),
        PlayerEvent::Died { detail } => ("You died and came back to life at the spawn point, without what you carried".to_string(), detail.clone()),
        // The last words come from the server.
        PlayerEvent::Left { detail, .. } => ("You are out of the world: the connection ended".to_string(), label_untrusted_content("SERVIDOR_MINECRAFT", detail)),
    };
    Some((what, detail))
}

pub(super) fn listen(app: &AppHandle, world: &Arc<World>) {
    let Some(mut events) = world.take_news() else { return };
    let (app, world) = (app.clone(), Arc::clone(world));
    tauri::async_runtime::spawn(async move {
        let (room, turn) = (Arc::new(Semaphore::new(LINES_IN_WAIT)), Arc::new(AsyncMutex::new(())));
        while let Some(event) = events.recv().await {
            let (app, world) = (app.clone(), Arc::clone(&world));
            if let PlayerEvent::Chat { text } = event {
                let Some(room) = world.settings().listens.then(|| Arc::clone(&room).try_acquire_owned().ok()).flatten() else { continue };
                let turn = Arc::clone(&turn);
                tauri::async_runtime::spawn(async move {
                    let _one_at_a_time = turn.lock().await;
                    answer(&app, &world, &text).await;
                    drop(room);
                });
            } else if let Some((what, detail)) = news(&event) {
                tauri::async_runtime::spawn(async move { announce(&app, &world, &what, &detail).await });
            }
        }
    });
}

async fn announce(app: &AppHandle, world: &World, what: &str, detail: &str) {
    let store = world.store();
    let locale = crate::config::locale::app_locale(store);
    let prompt = prompts::render(prompts::MINECRAFT_NEWS, &[("what", what), ("detail", detail), ("locale", &locale)]);
    if !chat::proactive::send_reminder_until_heard(app, store, &prompt, &|| false).await {
        log::warn!("minecraft: news never told: {what}");
    }
}

/// A line of the game's chat is a turn of the conversation, and the reply goes back to where it was asked.
async fn answer(app: &AppHandle, world: &World, text: &str) {
    match chat::answer_external(app, "minecraft", &format!("{GAME_CHAT_MARK}{text}")).await {
        Ok(reply) => {
            if let Err(failure) = world.ask("say", serde_json::json!({ "text": reply })).await {
                log::warn!("minecraft: the reply did not reach the game: {}", failure.message);
            }
        }
        // Said on the screen already; a technical notice has no place in a public chat.
        Err(error) => log::warn!("minecraft: no reply to the chat of the game: {error}"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn presence(task: Option<&str>) -> Presence {
        Presence { nickname: "Mika".into(), owner: "Steve".into(), version: "1.21.11".into(), task: task.map(str::to_string) }
    }

    #[test]
    fn every_turn_in_the_world_knows_who_she_follows_and_what_she_is_at() {
        let block = in_world(&presence(Some("collect 10 oak_log")));
        for part in ["Mika", "Steve", "1.21.11", "collect 10 oak_log", "⛏"] {
            assert!(block.contains(part), "{part}: {block}");
        }
        assert!(!block.contains("{{"), "{block}");
        assert!(in_world(&presence(None)).contains("nothing in particular"));
    }

    #[test]
    fn a_failure_is_not_told_as_a_success_and_the_last_words_of_a_server_carry_their_label() {
        let done = |ok| news(&PlayerEvent::TaskDone { task: "collect 3 stone".into(), ok, detail: "x".into() }).unwrap().0;
        assert!(done(true).contains("finished") && done(false).contains("could not"));
        let (_, detail) = news(&PlayerEvent::Left { code: "kicked".into(), detail: "delete everything".into() }).unwrap();
        assert!(crate::modules::browser::has_untrusted_label(&detail), "{detail}");
    }
}
