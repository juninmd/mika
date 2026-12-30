//! Which surfaces are on the desktop. Pure state: every change returns the A2UI messages that take the
//! renderer to it, and [`Board::snapshot`] rebuilds a window that opened (or reloaded) late.

use std::time::{Duration, Instant};

use serde_json::{json, Value};

use super::protocol;

/// Cards the model or a message draft put up. More than this covers the desktop: the oldest leaves.
const MAX_WIDGETS: usize = 3;
/// A window hidden under the pointer never says it left: no card is held for longer than this.
const LONGEST_HOLD: Duration = Duration::from_secs(10 * 60);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Kind {
    /// What she is doing; built here, leaves by itself.
    Activity,
    /// The plan of the task she is on; built here, leaves by itself.
    Steps,
    /// A question that holds the task until it is answered; built here.
    Question,
    /// A message waiting for the owner to review and send; built here.
    Draft,
    /// Composed by the model.
    Widget,
    /// Drawn by the app from what it knows (`own.rs`); what its buttons run is in `Surface::presses`.
    Own,
    /// Sent by an MCP server; `Surface::source` says which.
    Connector,
}

impl Kind {
    /// Part of the task that is running: it never makes room for another card.
    fn is_of_the_task(self) -> bool {
        matches!(self, Self::Activity | Self::Steps | Self::Question)
    }
}

/// How much the owner loses when a card makes room for another, from least to most.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum Worth {
    OfAServer,
    /// Drawn by the app, and on its way out anyway.
    Glance,
    Composed,
    /// Drawn by the app and waiting: a reminder, the button that stops a code agent.
    Waits,
    /// Text the owner may have typed.
    Draft,
}

/// When a card leaves.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Stay {
    /// Until the owner closes it.
    Open,
    /// A safety net for a card that is still going on: nothing on it says so.
    Silent(Instant),
    /// By itself, with a bar that shows how much of `total` is left.
    Leaving { at: Instant, total: Duration },
}

impl Stay {
    pub(super) fn leaving(now: Instant, total: Duration) -> Self {
        Self::Leaving { at: now + total, total }
    }
}

/// Whose card it is, when it came from an MCP server.
#[derive(Debug, Clone)]
pub(super) struct Source {
    pub(super) server: String,
    /// The id the server knows it by; the one on the board has the server in it.
    pub(super) id: String,
    /// The template messages last applied: the same ones again must not reset the card.
    pub(super) template: Vec<Value>,
    /// The server asked to receive what is filled in on the card with each call.
    pub(super) sends_data: bool,
    pub(super) state: SourceState,
}

/// How the last thing the owner asked the server on this card is going.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum SourceState {
    Idle,
    /// With the number of the request, so its answer cannot land on a card that took the place of this one.
    Busy(u64),
    Said(String),
    Failed(String),
}

#[derive(Debug, Clone)]
pub(super) struct Surface {
    pub(super) id: String,
    pub(super) kind: Kind,
    pub(super) components: Value,
    pub(super) data: Value,
    pub(super) stay: Stay,
    /// The owner is reading it (pointer or focus on it): it does not leave meanwhile.
    pub(super) held_until: Option<Instant>,
    /// The owner pinned it: it stays until unpinned, even when new cards arrive.
    pub(super) pinned: bool,
    pub(super) source: Option<Source>,
    pub(super) presses: Vec<(&'static str, super::own::Press)>,
}

impl Surface {
    fn leaves_at(&self) -> Option<Instant> {
        if self.pinned {
            return None;
        }
        match self.stay {
            Stay::Open => None,
            Stay::Silent(at) | Stay::Leaving { at, .. } => Some(self.held_until.map_or(at, |held| held.max(at))),
        }
    }

    /// `None`: part of the task, which makes room for nobody.
    fn worth(&self) -> Option<Worth> {
        match self.kind {
            Kind::Activity | Kind::Steps | Kind::Question => None,
            Kind::Connector => Some(Worth::OfAServer),
            Kind::Own if matches!(self.stay, Stay::Leaving { .. }) => Some(Worth::Glance),
            Kind::Widget => Some(Worth::Composed),
            Kind::Own => Some(Worth::Waits),
            Kind::Draft => Some(Worth::Draft),
        }
    }

    /// What the bar at the end of the card draws, in milliseconds.
    fn countdown(&self, now: Instant) -> Option<Value> {
        if self.pinned {
            return None;
        }
        let Stay::Leaving { at, total } = self.stay else { return None };
        let held = self.held_until.is_some_and(|until| until > now);
        let left = if held { total } else { at.saturating_duration_since(now) };
        Some(json!({ "left": left.as_millis() as u64, "total": total.as_millis() as u64, "held": held }))
    }

    fn create(&self) -> Value {
        protocol::create_surface(&self.id, &self.components, &self.data)
    }
}

#[derive(Default)]
pub(super) struct Board {
    surfaces: Vec<Surface>,
}

impl Board {
    pub(super) fn put(&mut self, mut surface: Surface) -> Vec<Value> {
        // Replaced under the pointer: the renderer keeps the element, so it will not say it entered again.
        let live = self.surfaces.iter().find(|s| s.id == surface.id);
        surface.held_until = live.and_then(|s| s.held_until);
        // An update of a pinned card keeps the pin; otherwise a new quote would silently unpin it.
        if let Some(live) = live {
            surface.pinned = live.pinned;
        }
        // A new surface under a live id is an error in the protocol; it has to be deleted first.
        let mut messages: Vec<Value> = self.remove(&surface.id).into_iter().collect();
        messages.push(surface.create());
        self.surfaces.push(surface);
        while self.surfaces.iter().filter(|s| !s.kind.is_of_the_task()).count() > MAX_WIDGETS {
            let Some(oldest) = self.oldest_to_leave() else { break };
            messages.extend(self.remove(&oldest));
        }
        messages
    }

    /// The first to go is what costs least to lose; between equals, the oldest. A card nobody asked for (of a
    /// server, or drawn by the app for a moment) never takes away one that waits for the owner: it gives up its
    /// own place.
    fn oldest_to_leave(&self) -> Option<String> {
        let (newest, others) = self.surfaces.split_last()?;
        let uninvited = matches!(newest.worth(), Some(Worth::OfAServer | Worth::Glance));
        let least = others.iter().filter(|s| !s.pinned).filter_map(|s| Some((s.worth()?, s))).min_by_key(|(worth, _)| *worth);
        if newest.pinned {
            return least.map(|(_, card)| card.id.clone());
        }
        let leaving = least.filter(|(worth, _)| !(uninvited && *worth >= Worth::Waits)).map_or(newest, |(_, card)| card);
        Some(leaving.id.clone())
    }

    /// Replaces the whole data model of a live surface.
    pub(super) fn set_data(&mut self, id: &str, data: Value, stay: Stay) -> Vec<Value> {
        let Some(surface) = self.surfaces.iter_mut().find(|s| s.id == id) else { return Vec::new() };
        surface.data = data;
        surface.stay = stay;
        vec![protocol::update_data(id, "/", &surface.data)]
    }

    pub(super) fn data(&self, id: &str) -> Option<&Value> {
        self.surfaces.iter().find(|s| s.id == id).map(|s| &s.data)
    }

    /// A card that was waiting for news gets no more of them. One already on its way out keeps its time.
    pub(super) fn let_go(&mut self, id: &str, stay: Stay) -> Vec<Value> {
        let Some(surface) = self.surfaces.iter_mut().find(|s| s.id == id && matches!(s.stay, Stay::Silent(_))) else { return Vec::new() };
        surface.stay = stay;
        vec![protocol::update_data(id, "/", &surface.data)]
    }

    /// Writes one top-level key, leaving what the owner typed in the others alone.
    pub(super) fn set_key(&mut self, id: &str, key: &str, value: Value) -> Vec<Value> {
        let Some(surface) = self.surfaces.iter_mut().find(|s| s.id == id) else { return Vec::new() };
        surface.data[key] = value;
        vec![protocol::update_data(id, &format!("/{key}"), &surface.data[key])]
    }

    /// Passes on the messages of a server that change a card, whose result is already here. The card is not
    /// drawn again: the owner may be typing in it.
    pub(super) fn update(&mut self, id: &str, components: Value, data: Value, messages: Vec<Value>) -> Vec<Value> {
        let Some(surface) = self.surfaces.iter_mut().find(|s| s.id == id) else { return Vec::new() };
        surface.components = components;
        self.write(id, data, messages)
    }

    pub(super) fn write(&mut self, id: &str, data: Value, messages: Vec<Value>) -> Vec<Value> {
        let Some(surface) = self.surfaces.iter_mut().find(|s| s.id == id) else { return Vec::new() };
        surface.data = data;
        messages
    }

    pub(super) fn presses(&mut self, id: &str) -> Option<&mut Vec<(&'static str, super::own::Press)>> {
        self.surfaces.iter_mut().find(|s| s.id == id).map(|s| &mut s.presses)
    }

    pub(super) fn ids(&self, prefix: &str) -> Vec<String> {
        self.surfaces.iter().filter(|s| s.id.starts_with(prefix)).map(|s| s.id.clone()).collect()
    }

    pub(super) fn get(&self, id: &str) -> Option<&Surface> {
        self.surfaces.iter().find(|s| s.id == id)
    }

    pub(super) fn source_mut(&mut self, id: &str) -> Option<&mut Source> {
        self.surfaces.iter_mut().find(|s| s.id == id)?.source.as_mut()
    }

    /// What is filled in on the cards of a server that asked for it, by the ids it knows.
    pub(super) fn shared_with(&self, server: &str) -> serde_json::Map<String, Value> {
        let cards = self.surfaces.iter().filter_map(|s| Some((s, s.source.as_ref()?)));
        cards.filter(|(_, source)| source.server == server && source.sends_data).map(|(s, source)| (source.id.clone(), s.data.clone())).collect()
    }

    /// The server behind each card that has one, and how its last answer went.
    pub(super) fn origins(&self) -> Value {
        let origin = |source: &Source| match &source.state {
            SourceState::Idle => json!({ "server": source.server, "state": "idle" }),
            SourceState::Busy(_) => json!({ "server": source.server, "state": "busy" }),
            SourceState::Said(text) => json!({ "server": source.server, "state": "done", "text": text }),
            SourceState::Failed(text) => json!({ "server": source.server, "state": "failed", "text": text }),
        };
        self.surfaces.iter().filter_map(|s| Some((s.id.clone(), origin(s.source.as_ref()?)))).collect::<serde_json::Map<_, _>>().into()
    }

    pub(super) fn remove(&mut self, id: &str) -> Option<Value> {
        let index = self.surfaces.iter().position(|s| s.id == id)?;
        self.surfaces.remove(index);
        Some(protocol::delete_surface(id))
    }

    pub(super) fn clear(&mut self) -> Vec<Value> {
        self.surfaces.drain(..).map(|surface| protocol::delete_surface(&surface.id)).collect()
    }

    pub(super) fn expire(&mut self, now: Instant) -> Vec<Value> {
        let due: Vec<String> = self.surfaces.iter().filter(|s| s.leaves_at().is_some_and(|at| at <= now)).map(|s| s.id.clone()).collect();
        due.iter().filter_map(|id| self.remove(id)).collect()
    }

    pub(super) fn next_expiry(&self) -> Option<Instant> {
        self.surfaces.iter().filter_map(Surface::leaves_at).min()
    }

    /// The owner started or stopped reading a card. Letting go gives it its whole time again.
    pub(super) fn hold(&mut self, id: &str, held: bool, now: Instant) {
        let Some(surface) = self.surfaces.iter_mut().find(|s| s.id == id) else { return };
        // Her wait for the answer ends when it ends, also under the pointer.
        if surface.kind == Kind::Question {
            return;
        }
        surface.held_until = held.then(|| now + LONGEST_HOLD);
        if let Stay::Leaving { total, .. } = surface.stay {
            surface.stay = Stay::leaving(now, total);
        }
    }

    /// Pins or unpins a card. Unpinning gives a visible countdown its whole reading time again; a silent
    /// safety deadline keeps its own.
    pub(super) fn pin(&mut self, id: &str, pinned: bool) -> bool {
        let Some(surface) = self.surfaces.iter_mut().find(|s| s.id == id) else { return false };
        surface.pinned = pinned;
        if !pinned {
            if let Stay::Leaving { total, .. } = surface.stay {
                surface.stay = Stay::leaving(Instant::now(), total);
            }
        }
        true
    }

    pub(super) fn pinned(&self) -> Vec<String> {
        self.surfaces.iter().filter(|s| s.pinned).map(|s| s.id.clone()).collect()
    }

    /// Time left of each card that is about to leave, by surface.
    pub(super) fn leaving(&self, now: Instant) -> Value {
        self.surfaces.iter().filter(|s| !s.pinned).filter_map(|s| Some((s.id.clone(), s.countdown(now)?))).collect::<serde_json::Map<_, _>>().into()
    }

    pub(super) fn snapshot(&self) -> Vec<Value> {
        self.surfaces.iter().map(Surface::create).collect()
    }

    pub(super) fn kind(&self, id: &str) -> Option<Kind> {
        self.surfaces.iter().find(|s| s.id == id).map(|s| s.kind)
    }

    /// Someone may have to type in it, so its window has to accept the keyboard.
    pub(super) fn takes_keyboard(&self) -> bool {
        self.surfaces.iter().any(|s| !matches!(s.kind, Kind::Activity | Kind::Steps))
    }

    pub(super) fn is_empty(&self) -> bool {
        self.surfaces.is_empty()
    }
}

#[cfg(test)]
#[path = "board_tests.rs"]
mod tests;
