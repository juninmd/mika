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
    /// Sent by an MCP server; `Surface::source` says which.
    Connector,
}

impl Kind {
    /// Part of the task that is running: it never makes room for another card.
    fn is_of_the_task(self) -> bool {
        matches!(self, Self::Activity | Self::Steps | Self::Question)
    }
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
    pub(super) source: Option<Source>,
}

impl Surface {
    fn leaves_at(&self) -> Option<Instant> {
        match self.stay {
            Stay::Open => None,
            Stay::Silent(at) | Stay::Leaving { at, .. } => Some(self.held_until.map_or(at, |held| held.max(at))),
        }
    }

    /// What the bar at the end of the card draws, in milliseconds.
    fn countdown(&self, now: Instant) -> Option<Value> {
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
        surface.held_until = self.surfaces.iter().find(|s| s.id == surface.id).and_then(|s| s.held_until);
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

    /// A server may send as many cards as it wants: they leave first, and never take a message draft away.
    fn oldest_to_leave(&self) -> Option<String> {
        let (newest, others) = self.surfaces.split_last()?;
        let oldest = |kind: Kind| others.iter().find(|s| s.kind == kind);
        let leaving = match oldest(Kind::Connector) {
            Some(card) => card,
            None if newest.kind == Kind::Connector => oldest(Kind::Widget).unwrap_or(newest),
            None => others.iter().find(|s| !s.kind.is_of_the_task())?,
        };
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

    /// Time left of each card that is about to leave, by surface.
    pub(super) fn leaving(&self, now: Instant) -> Value {
        self.surfaces.iter().filter_map(|s| Some((s.id.clone(), s.countdown(now)?))).collect::<serde_json::Map<_, _>>().into()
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
mod tests {
    use super::*;

    fn surface(id: &str, kind: Kind) -> Surface {
        Surface { id: id.into(), kind, components: json!([{ "id": "root", "component": "Text", "text": id }]), data: json!({}), stay: Stay::Open, held_until: None, source: None }
    }

    fn deleted(messages: &[Value]) -> Vec<&str> {
        messages.iter().filter_map(|m| m["deleteSurface"]["surfaceId"].as_str()).collect()
    }

    /// The specification makes a `createSurface` on a live id an INTEGRITY_ERROR.
    #[test]
    fn showing_a_card_again_deletes_the_live_one_first() {
        let mut board = Board::default();
        board.put(surface("inbox", Kind::Widget));
        let messages = board.put(surface("inbox", Kind::Widget));
        assert_eq!(deleted(&messages), ["inbox"]);
        assert_eq!(messages[1]["createSurface"]["surfaceId"], "inbox");
        assert_eq!(board.snapshot().len(), 1);
    }

    #[test]
    fn the_oldest_card_leaves_and_what_she_is_doing_stays() {
        let mut board = Board::default();
        board.put(surface("activity", Kind::Activity));
        for id in ["a", "b", "c"] {
            assert!(deleted(&board.put(surface(id, Kind::Widget))).is_empty());
        }
        for (id, kind) in [("steps", Kind::Steps), ("question", Kind::Question)] {
            assert!(deleted(&board.put(surface(id, kind))).is_empty(), "{id} pushed a card of the owner out");
        }
        assert_eq!(deleted(&board.put(surface("d", Kind::Draft))), ["a"]);
        assert!(board.kind("activity").is_some());
    }

    /// By age alone, a server that sends card after card would take away a message the owner is writing.
    #[test]
    fn cards_of_a_server_leave_first_and_never_take_a_draft_away() {
        let mut board = Board::default();
        board.put(surface("draft", Kind::Draft));
        board.put(surface("inbox", Kind::Widget));
        board.put(surface("a", Kind::Connector));
        assert_eq!(deleted(&board.put(surface("b", Kind::Connector))), ["a"]);
        assert_eq!(deleted(&board.put(surface("email", Kind::Draft))), ["b"]);
        assert_eq!(deleted(&board.put(surface("c", Kind::Connector))), ["inbox"]);
        board.put(surface("whatsapp", Kind::Draft));
        assert_eq!(deleted(&board.put(surface("d", Kind::Connector))), ["d"], "three drafts leave no room for it");
    }

    #[test]
    fn only_what_is_due_expires() {
        let now = Instant::now();
        let mut board = Board::default();
        board.put(Surface { stay: Stay::Silent(now + Duration::from_secs(5)), ..surface("activity", Kind::Activity) });
        board.put(surface("inbox", Kind::Widget));
        assert!(board.expire(now).is_empty());
        assert_eq!(deleted(&board.expire(now + Duration::from_secs(5))), ["activity"]);
        assert!(!board.is_empty());
    }

    #[test]
    fn a_card_being_read_waits_and_then_gets_its_whole_time_again() {
        let now = Instant::now();
        let after = |seconds| now + Duration::from_secs(seconds);
        let mut board = Board::default();
        board.put(Surface { stay: Stay::leaving(now, Duration::from_secs(6)), ..surface("quote", Kind::Widget) });
        assert_eq!(board.leaving(after(4)), json!({ "quote": { "left": 2000, "total": 6000, "held": false } }));

        board.hold("quote", true, after(5));
        assert!(board.expire(after(60)).is_empty());
        assert_eq!(board.leaving(after(60))["quote"]["held"], true);
        assert_eq!(board.leaving(after(3600))["quote"]["held"], false, "past the longest hold it is on its way out");

        board.hold("quote", false, after(60));
        assert!(board.expire(after(65)).is_empty());
        assert_eq!(deleted(&board.expire(after(66))), ["quote"]);
    }

    /// The pointer rests on "what she is doing" while the steps change and the last one ends.
    #[test]
    fn news_on_a_card_being_read_do_not_let_go_of_it() {
        let now = Instant::now();
        let mut board = Board::default();
        board.put(Surface { stay: Stay::Silent(now), ..surface("activity", Kind::Activity) });
        board.hold("activity", true, now);
        board.set_data("activity", json!({}), Stay::leaving(now, Duration::from_secs(6)));
        board.put(Surface { stay: Stay::leaving(now, Duration::from_secs(6)), ..surface("activity", Kind::Activity) });
        assert!(board.expire(now + Duration::from_secs(60)).is_empty());
        // The window may have gone away under the pointer without a word.
        assert_eq!(deleted(&board.expire(now + LONGEST_HOLD)), ["activity"]);
    }

    #[test]
    fn a_plan_left_open_leaves_when_the_turn_ends_and_a_finished_one_keeps_its_time() {
        let now = Instant::now();
        let after = |seconds| now + Duration::from_secs(seconds);
        let mut board = Board::default();
        board.put(Surface { stay: Stay::Silent(after(600)), ..surface("steps", Kind::Steps) });
        assert_eq!(board.let_go("steps", Stay::leaving(now, Duration::from_secs(8))).len(), 1);
        assert!(board.let_go("steps", Stay::leaving(after(5), Duration::from_secs(8))).is_empty());
        assert_eq!(deleted(&board.expire(after(8))), ["steps"]);
    }

    /// She stops waiting at the end of the bar: a card held under the pointer would take an answer nobody reads.
    #[test]
    fn a_question_leaves_on_time_even_under_the_pointer() {
        let now = Instant::now();
        let mut board = Board::default();
        board.put(Surface { stay: Stay::leaving(now, Duration::from_secs(9)), ..surface("question", Kind::Question) });
        board.hold("question", true, now);
        assert_eq!(deleted(&board.expire(now + Duration::from_secs(9))), ["question"]);
    }

    /// A bar on a card that stays, or whose action is still running, would announce something false.
    #[test]
    fn only_a_card_that_leaves_by_itself_counts_down() {
        let now = Instant::now();
        let mut board = Board::default();
        board.put(surface("inbox", Kind::Widget));
        board.put(Surface { stay: Stay::Silent(now), ..surface("activity", Kind::Activity) });
        assert_eq!(board.leaving(now), json!({}));
    }

    /// The status of a draft changes while the owner may have edited the text in it.
    #[test]
    fn writing_one_key_does_not_send_the_others() {
        let mut board = Board::default();
        board.put(Surface { data: json!({ "body": "oi", "status": "" }), ..surface("draft", Kind::Draft) });
        let messages = board.set_key("draft", "status", json!("ok"));
        assert_eq!(messages, [protocol::update_data("draft", "/status", &json!("ok"))]);
    }
}
