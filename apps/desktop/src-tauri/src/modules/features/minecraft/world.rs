//! Her stay in one world, from joining to leaving. One at a time.

use std::path::PathBuf;
use std::sync::{Arc, Mutex, Weak};
use std::time::Duration;

use serde_json::{json, Value};
use tokio::sync::{mpsc, Mutex as AsyncMutex};

use super::player_process::{node, Failure, PlayerEvent, PlayerProcess};
use super::settings::{self, Settings};
use crate::config::store::ConfigStore;

/// Longer than the limit of the player itself, whose answer says why.
const JOIN_LIMIT: Duration = Duration::from_secs(50);
const ANSWER_LIMIT: Duration = Duration::from_secs(25);
const LEAVE_LIMIT: Duration = Duration::from_secs(2);

/// What is known without asking the game.
#[derive(Debug, Clone, PartialEq)]
pub(super) struct Presence {
    pub(super) nickname: String,
    pub(super) owner: String,
    pub(super) version: String,
    /// What she is still at, in the words of the request: "collect 10 oak_log".
    pub(super) task: Option<String>,
}

pub(super) struct World {
    store: Arc<ConfigStore>,
    script: Option<PathBuf>,
    player: AsyncMutex<Option<Arc<PlayerProcess>>>,
    presence: Mutex<Option<Presence>>,
    news: mpsc::UnboundedSender<PlayerEvent>,
    /// Taken once by whoever tells the news.
    unread: Mutex<Option<mpsc::UnboundedReceiver<PlayerEvent>>>,
}

impl World {
    pub(super) fn new(store: Arc<ConfigStore>, script: Option<PathBuf>) -> Self {
        let (news, unread) = mpsc::unbounded_channel();
        Self { store, script, player: AsyncMutex::new(None), presence: Mutex::new(None), news, unread: Mutex::new(Some(unread)) }
    }

    pub(super) fn take_news(&self) -> Option<mpsc::UnboundedReceiver<PlayerEvent>> {
        self.unread.lock().unwrap_or_else(|e| e.into_inner()).take()
    }

    pub(super) fn settings(&self) -> Settings {
        Settings::read(&self.store)
    }

    pub(super) fn store(&self) -> &Arc<ConfigStore> {
        &self.store
    }

    pub(super) fn script(&self) -> Result<&PathBuf, Failure> {
        self.script.as_ref().ok_or_else(|| Failure::new("player_missing", "this copy of the app came without the Minecraft player"))
    }

    pub(super) fn presence(&self) -> Option<Presence> {
        self.presence.lock().unwrap_or_else(|e| e.into_inner()).clone()
    }

    fn set_presence(&self, presence: Option<Presence>) {
        *self.presence.lock().unwrap_or_else(|e| e.into_inner()) = presence;
    }

    fn set_task(&self, task: Option<String>) {
        if let Some(presence) = self.presence.lock().unwrap_or_else(|e| e.into_inner()).as_mut() {
            presence.task = task;
        }
    }

    pub(super) async fn join(self: &Arc<Self>) -> Result<Value, Failure> {
        let settings = self.settings();
        settings.check()?;
        crate::modules::privacy::assert_network_allowed(&self.store, &settings.url(), "minecraft").map_err(|error| Failure::new("not_configured", error))?;
        let mut player = self.player.lock().await;
        if let Some(player) = player.as_ref() {
            return player.ask("status", json!({}), ANSWER_LIMIT).await;
        }
        let (node, _) = node().await?;
        let (tell, events) = mpsc::unbounded_channel();
        let process = Arc::new(PlayerProcess::start(&node, self.script()?, tell)?);
        let status = process.ask("join", settings.to_join(), JOIN_LIMIT).await?;
        self.set_presence(Some(Presence {
            nickname: settings.nickname,
            owner: settings.owner,
            version: status["version"].as_str().unwrap_or_default().into(),
            task: None,
        }));
        tokio::spawn(Arc::clone(self).follow_events(events, Arc::downgrade(&process)));
        *player = Some(process);
        Ok(status)
    }

    /// Until she leaves. A program that ends without a word is one more way out of the world.
    async fn follow_events(self: Arc<Self>, mut events: mpsc::UnboundedReceiver<PlayerEvent>, process: Weak<PlayerProcess>) {
        let mut last = None;
        while let Some(event) = events.recv().await {
            match &event {
                PlayerEvent::Left { .. } => {
                    last = Some(event);
                    break;
                }
                PlayerEvent::TaskDone { .. } | PlayerEvent::Died { .. } => self.set_task(None),
                PlayerEvent::Chat { .. } => {}
            }
            let _ = self.news.send(event);
        }
        // Whoever told her to go took the process away first and needs no news of it; she may even be back already.
        let mut player = self.player.lock().await;
        if player.as_ref().is_some_and(|current| Weak::ptr_eq(&Arc::downgrade(current), &process)) {
            *player = None;
            self.set_presence(None);
            let _ = self.news.send(last.unwrap_or(PlayerEvent::Left { code: "player_stopped".into(), detail: "her player program stopped".into() }));
        }
    }

    pub(super) async fn ask(&self, command: &str, args: Value) -> Result<Value, Failure> {
        let player = self.player.lock().await.clone();
        let Some(player) = player else { return Err(Failure::new("not_joined", "she is not in a Minecraft world: use action=join first")) };
        // Set before the answer: a task can end between the answer and here, and its end must be the last word.
        if command == "act" {
            self.set_task(Some(described(&args)));
        }
        let answer = player.ask(command, args, ANSWER_LIMIT).await;
        let working = command == "act" && answer.as_ref().is_ok_and(|answer| answer["state"] == "working");
        if ["act", "stop"].contains(&command) && !working {
            self.set_task(None);
        }
        answer
    }

    /// `false` when she was in none.
    pub(super) async fn leave(&self) -> bool {
        let Some(player) = self.player.lock().await.take() else { return false };
        self.set_presence(None);
        if let Err(failure) = player.ask("leave", json!({}), LEAVE_LIMIT).await {
            log::warn!("minecraft: left without a goodbye: {}", failure.message);
        }
        true
    }

    pub(super) fn enabled(&self) -> bool {
        self.store.get(settings::ENABLED) == Some(json!(true))
    }
}

/// "collect 10 oak_log".
fn described(request: &Value) -> String {
    let count = request["count"].as_u64().map(|count| count.to_string());
    [request["action"].as_str(), count.as_deref(), request["target"].as_str()].into_iter().flatten().collect::<Vec<_>>().join(" ")
}

#[cfg(test)]
#[path = "world_tests.rs"]
mod tests;
