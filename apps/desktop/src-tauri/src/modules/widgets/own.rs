//! Cards the app draws itself from what it knows (`features/live_cards`), not from what the model wrote.
//! Their buttons may do something at once: what each one runs is kept here, never on the card, so neither
//! the model nor a page it read can write one.

use std::future::Future;
use std::sync::Arc;
use std::time::{Duration, Instant};

use serde_json::{json, Value};

use super::board::{Kind, Stay, Surface};
use super::connector::BOARD_PREFIX;
use super::{compose, Widgets};
use crate::events::{bus, EventKey};
use crate::modules::tools::{registry, ToolOrigin};

/// What a button of the card does when the owner clicks it. Any other button is an answer to Mika.
#[derive(Debug, Clone, PartialEq)]
pub(crate) enum Press {
    Close,
    /// Calls a tool as a click of the owner in the app does. The card leaves when it worked.
    Run { tool: &'static str, args: Value },
    /// Does something no tool offers, so the model has no way to ask for it.
    Act(Act),
    /// Clicked, and what it runs has not ended.
    Running,
}

type Doing = std::pin::Pin<Box<dyn Future<Output = Result<(), String>> + Send>>;

#[derive(Clone)]
pub(crate) struct Act(Arc<dyn Fn() -> Doing + Send + Sync>);

impl std::fmt::Debug for Act {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("Act")
    }
}

impl PartialEq for Act {
    fn eq(&self, other: &Self) -> bool {
        Arc::ptr_eq(&self.0, &other.0)
    }
}

impl Press {
    pub(crate) fn act<F: Future<Output = Result<(), String>> + Send + 'static>(run: impl Fn() -> F + Send + Sync + 'static) -> Self {
        Self::Act(Act(Arc::new(move || Box::pin(run()))))
    }
}

/// How long a card is up.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Stays {
    UntilClosed,
    /// Until news replace it. This many seconds later no news are coming, and it leaves without a bar.
    UntilNews(u64),
    /// Leaves by itself, with a bar of the time left.
    For(u64),
}

impl Stays {
    fn from(self, now: Instant) -> Stay {
        match self {
            Self::UntilClosed => Stay::Open,
            Self::UntilNews(seconds) => Stay::Silent(now + Duration::from_secs(seconds)),
            Self::For(seconds) => Stay::leaving(now, Duration::from_secs(seconds)),
        }
    }
}

pub(crate) struct OwnCard {
    /// Showing it again replaces the card.
    pub(crate) id: String,
    pub(crate) components: Value,
    pub(crate) data: Value,
    pub(crate) stays: Stays,
    pub(crate) presses: Vec<(&'static str, Press)>,
}

fn board_id(id: &str) -> String {
    format!("{OWN_PREFIX}{id}")
}

/// Reserved like the one of the servers: the model cannot replace a card of the app.
pub(super) const OWN_PREFIX: &str = "own:";
/// Of the cards of code agents.
pub(crate) const AGENT_PREFIX: &str = "agent:";

pub(super) fn is_reserved(id: &str) -> bool {
    [OWN_PREFIX, BOARD_PREFIX].iter().any(|prefix| id.starts_with(prefix))
}

/// Off in Settings, no card is drawn.
pub(crate) fn enabled() -> bool {
    super::widgets().is_ok_and(|widgets| widgets.enabled())
}

pub(crate) fn checked(card: &OwnCard) -> Result<Value, String> {
    compose::check(&card.components, &card.data)
}

/// The error is for the log: with the cards turned off there is nothing to say to anyone.
pub(crate) fn show(card: OwnCard) -> Result<(), String> {
    let widgets = super::widgets()?;
    if !widgets.enabled() {
        return Ok(());
    }
    let components = checked(&card)?;
    let stay = card.stays.from(Instant::now());
    let id = board_id(&card.id);
    widgets.change(|state| state.board.put(Surface { id, kind: Kind::Own, components, data: card.data, stay, held_until: None, pinned: false, source: None, presses: card.presses }));
    Ok(())
}

/// Draws a card that is up again. One the owner closed does not come back.
pub(crate) fn refresh(card: OwnCard) -> Result<(), String> {
    let is_up = super::widgets()?.lock().board.get(&board_id(&card.id)).is_some();
    if is_up { show(card) } else { Ok(()) }
}

/// New data for a card that is up, which is not drawn again. `false`: it is not there.
pub(crate) fn update(id: &str, data: Value) -> bool {
    let Ok(widgets) = super::widgets() else { return false };
    let mut there = false;
    widgets.change(|state| {
        let messages = state.board.set_data(&board_id(id), data, Stay::Open);
        there = !messages.is_empty();
        messages
    });
    there
}

pub(crate) fn close(id: &str) {
    if let Ok(widgets) = super::widgets() {
        widgets.dismiss(&board_id(id));
    }
}

/// Everything the owner asked to erase. An agent at work keeps its card: it is where one stops it.
pub(crate) fn close_personal() {
    super::pictures::forget_all();
    let Ok(widgets) = super::widgets() else { return };
    let agents = board_id(AGENT_PREFIX);
    let ids = widgets.lock().board.ids(OWN_PREFIX);
    ids.iter().filter(|id| !id.starts_with(&agents)).for_each(|id| widgets.dismiss(id));
}

/// Every card whose id starts with `prefix`.
pub(crate) fn close_all(prefix: &str) {
    let Ok(widgets) = super::widgets() else { return };
    let ids = widgets.lock().board.ids(&board_id(prefix));
    ids.iter().for_each(|id| widgets.dismiss(id));
}

/// The press behind a click. One that runs something holds the whole card until it ends, or a second click
/// would do it twice; `None` is a button that only talks to Mika.
fn take_press(presses: &mut [(&'static str, Press)], name: &str) -> Option<Press> {
    let press = presses.iter().find(|(known, _)| *known == name).map(|(_, press)| press.clone())?;
    if matches!(press, Press::Run { .. } | Press::Act(_)) {
        presses.iter_mut().for_each(|(_, press)| *press = Press::Running);
    }
    Some(press)
}

impl Widgets {
    pub(super) fn press(&'static self, id: &str, action: &Value) -> Result<(), String> {
        let name = action["name"].as_str().unwrap_or_default();
        let (before, press) = {
            let mut state = self.lock();
            let Some(presses) = state.board.presses(id) else { return Ok(()) };
            (presses.clone(), take_press(presses, name))
        };
        match press {
            None => return self.reply(action, &self.translate("widgets.reply")),
            Some(Press::Running) => {}
            Some(Press::Close) => self.dismiss(id),
            Some(press) => {
                let id = id.to_string();
                tauri::async_runtime::spawn(async move {
                    let worked = match press {
                        Press::Run { tool, args } => self.run(tool, args).await,
                        Press::Act(act) => self.told("a card", act.0().await),
                        Press::Close | Press::Running => return,
                    };
                    // What ran may have put another card in its place already, which stays.
                    let replaced = self.lock().board.presses(&id).is_none_or(|presses| !presses.iter().any(|(_, press)| *press == Press::Running));
                    match worked {
                        _ if replaced => {}
                        true => self.dismiss(&id),
                        false => {
                            if let Some(presses) = self.lock().board.presses(&id) {
                                *presses = before;
                            }
                        }
                    }
                });
            }
        }
        Ok(())
    }

    /// The same way as a click in the settings (`tools/native.rs`): what is risky asks first.
    async fn run(&self, tool: &'static str, args: Value) -> bool {
        let call_id = format!("card-{tool}-{}", uuid::Uuid::new_v4());
        if registry().ensure_call_approval(ToolOrigin::User, Some(&self.store), tool, &args, &call_id).await.is_some() {
            return false;
        }
        let result = registry().execute_as(ToolOrigin::User, tool, args).await;
        self.told(tool, result.and_then(|result| match result["success"] == json!(false) {
            true => Err(result["error"].as_str().unwrap_or("it failed").to_string()),
            false => Ok(()),
        }))
    }

    /// Whether it worked; a failure is told to the owner.
    fn told(&self, what: &str, result: Result<(), String>) -> bool {
        let Err(error) = result else { return true };
        log::warn!("widgets: a button of \"{what}\" did not work: {error}");
        bus().publish(EventKey::Notification, json!({ "type": "error", "source": self.translate("widgets.region"), "message": self.translate("widgets.own.failed") }));
        false
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_second_click_does_not_run_it_twice() {
        let snooze = Press::Run { tool: "reminder", args: json!({}) };
        let mut presses = vec![("done", Press::Close), ("snooze", snooze.clone())];
        assert_eq!(take_press(&mut presses, "others"), None, "an answer to Mika");
        assert_eq!(take_press(&mut presses, "snooze"), Some(snooze));
        assert_eq!(take_press(&mut presses, "snooze"), Some(Press::Running));
    }

    #[test]
    fn the_model_cannot_take_the_name_of_a_card_of_the_app() {
        assert!(is_reserved(&board_id("steam")) && is_reserved("mcp:x:y") && !is_reserved("steam"));
    }
}
