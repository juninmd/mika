//! Which surfaces are on the desktop. Pure state: every change returns the A2UI messages that take the
//! renderer to it, and [`Board::snapshot`] rebuilds a window that opened (or reloaded) late.

use std::time::Instant;

use serde_json::Value;

use super::protocol;

/// Cards the model or a message draft put up. More than this covers the desktop: the oldest leaves.
const MAX_WIDGETS: usize = 3;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Kind {
    /// What she is doing; built here, leaves by itself.
    Activity,
    /// A message waiting for the owner to review and send; built here.
    Draft,
    /// Composed by the model.
    Widget,
}

#[derive(Debug, Clone)]
pub(super) struct Surface {
    pub(super) id: String,
    pub(super) kind: Kind,
    pub(super) components: Value,
    pub(super) data: Value,
    pub(super) expires_at: Option<Instant>,
}

impl Surface {
    fn create(&self) -> Value {
        let catalog = if self.kind == Kind::Activity { protocol::DESKTOP_CATALOG } else { protocol::BASIC_CATALOG };
        protocol::create_surface(&self.id, catalog, &self.components, &self.data)
    }
}

#[derive(Default)]
pub(super) struct Board {
    surfaces: Vec<Surface>,
}

impl Board {
    pub(super) fn put(&mut self, surface: Surface) -> Vec<Value> {
        // A new surface under a live id is an error in the protocol; it has to be deleted first.
        let mut messages: Vec<Value> = self.remove(&surface.id).into_iter().collect();
        messages.push(surface.create());
        self.surfaces.push(surface);
        while self.surfaces.iter().filter(|s| s.kind != Kind::Activity).count() > MAX_WIDGETS {
            let Some(oldest) = self.surfaces.iter().find(|s| s.kind != Kind::Activity).map(|s| s.id.clone()) else { break };
            messages.extend(self.remove(&oldest));
        }
        messages
    }

    /// Replaces the whole data model of a live surface.
    pub(super) fn set_data(&mut self, id: &str, data: Value, expires_at: Option<Instant>) -> Vec<Value> {
        let Some(surface) = self.surfaces.iter_mut().find(|s| s.id == id) else { return Vec::new() };
        surface.data = data;
        surface.expires_at = expires_at;
        vec![protocol::update_data(id, "/", &surface.data)]
    }

    /// Writes one top-level key, leaving what the owner typed in the others alone.
    pub(super) fn set_key(&mut self, id: &str, key: &str, value: Value) -> Vec<Value> {
        let Some(surface) = self.surfaces.iter_mut().find(|s| s.id == id) else { return Vec::new() };
        surface.data[key] = value;
        vec![protocol::update_data(id, &format!("/{key}"), &surface.data[key])]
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
        let due: Vec<String> = self.surfaces.iter().filter(|s| s.expires_at.is_some_and(|at| at <= now)).map(|s| s.id.clone()).collect();
        due.iter().filter_map(|id| self.remove(id)).collect()
    }

    pub(super) fn next_expiry(&self) -> Option<Instant> {
        self.surfaces.iter().filter_map(|s| s.expires_at).min()
    }

    pub(super) fn snapshot(&self) -> Vec<Value> {
        self.surfaces.iter().map(Surface::create).collect()
    }

    pub(super) fn kind(&self, id: &str) -> Option<Kind> {
        self.surfaces.iter().find(|s| s.id == id).map(|s| s.kind)
    }

    /// Someone may have to type in it, so its window has to accept the keyboard.
    pub(super) fn takes_keyboard(&self) -> bool {
        self.surfaces.iter().any(|s| s.kind != Kind::Activity)
    }

    pub(super) fn is_empty(&self) -> bool {
        self.surfaces.is_empty()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::time::Duration;

    fn surface(id: &str, kind: Kind) -> Surface {
        Surface { id: id.into(), kind, components: json!([{ "id": "root", "component": "Text", "text": id }]), data: json!({}), expires_at: None }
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
        assert_eq!(deleted(&board.put(surface("d", Kind::Draft))), ["a"]);
        assert!(board.kind("activity").is_some());
    }

    #[test]
    fn only_what_is_due_expires() {
        let now = Instant::now();
        let mut board = Board::default();
        board.put(Surface { expires_at: Some(now + Duration::from_secs(5)), ..surface("activity", Kind::Activity) });
        board.put(surface("inbox", Kind::Widget));
        assert!(board.expire(now).is_empty());
        assert_eq!(deleted(&board.expire(now + Duration::from_secs(5))), ["activity"]);
        assert!(!board.is_empty());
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
