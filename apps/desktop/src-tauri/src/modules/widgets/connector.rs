//! Cards an MCP server sends (A2UI over MCP, `modules/mcp/ui.rs`): its messages become cards of its own
//! on the board. Everything here comes from outside. A server reaches only its own cards, what it sends
//! passes the same check as what the model composes, and the window says whose card it is.
//!
//! <https://a2ui.org/specification/v1.0-mcp-extension-specification/>

use serde_json::{json, Value};

use super::board::{Board, Kind, Source, SourceState, Stay, Surface};
use super::{compose, pointer, protocol, ENABLED_PATH};

/// Of every card of a server: the model cannot put one of its own there (`tool.rs`).
pub(super) const BOARD_PREFIX: &str = "mcp:";
/// Beyond any card that fits on the desktop, and small enough to go through while everything else waits.
const MAX_MESSAGES: usize = 200;
const MAX_BYTES: usize = 512 * 1024;

/// What one tool result brings to the desktop.
#[derive(Debug, Default)]
pub(crate) struct Delivery {
    pub(crate) server: String,
    /// Messages of the layout resources the result points to, in order.
    pub(crate) templates: Vec<Value>,
    pub(crate) messages: Vec<Value>,
    /// `structuredContent`, for the card named or else the only one in `templates`.
    pub(crate) data: Option<(Option<String>, Value)>,
}

/// Puts the cards up. The error says what was wrong, in English: it goes to the model and the log.
pub(crate) fn deliver(delivery: Delivery) -> Result<(), String> {
    let widgets = super::widgets()?;
    if !widgets.enabled() {
        return Err(format!("the user turned desktop cards off ({ENABLED_PATH})"));
    }
    sane(&delivery)?;
    let mut outcome = Ok(());
    widgets.change(|state| {
        let (messages, result) = apply(&mut state.board, delivery);
        outcome = result;
        messages
    });
    outcome
}

fn sane(delivery: &Delivery) -> Result<(), String> {
    let count = delivery.templates.len() + delivery.messages.len();
    if count > MAX_MESSAGES {
        return Err(format!("{count} messages at once, the limit is {MAX_MESSAGES}"));
    }
    let messages = delivery.templates.iter().chain(&delivery.messages).chain(delivery.data.iter().map(|(_, data)| data));
    match messages.map(|message| message.to_string().len()).sum::<usize>() > MAX_BYTES {
        true => Err(format!("the card is too big (limit {MAX_BYTES} bytes)")),
        false => Ok(()),
    }
}

/// What the owner filled in on the cards of `server`, if it asked to receive it.
pub(crate) fn shared_data(server: &str) -> Option<Value> {
    let surfaces = super::widgets().ok()?.lock().board.shared_with(server);
    (!surfaces.is_empty()).then(|| json!({ "version": protocol::VERSION, "surfaces": surfaces }))
}

/// Two servers may use the same id, and neither may use one of ours. A server called "a:b" is not "a".
fn board_id(server: &str, id: &str) -> String {
    format!("{BOARD_PREFIX}{}:{id}", server.replace('%', "%25").replace(':', "%3A"))
}

/// A card while the messages of one delivery are applied to it.
struct Work {
    id: String,
    components: Vec<Value>,
    data: Value,
    sends_data: bool,
    template: Vec<Value>,
    /// The changes for a card that is up, in order.
    writes: Vec<Value>,
    /// Created now, so it is drawn whole instead.
    redraw: bool,
    removed: bool,
}

impl Work {
    fn new(id: &str) -> Self {
        Self { id: id.into(), components: Vec::new(), data: json!({}), sends_data: false, template: Vec::new(), writes: Vec::new(), redraw: false, removed: true }
    }

    fn open(board: &Board, server: &str, id: &str) -> Self {
        let live = board.get(&board_id(server, id)).and_then(|surface| Some((surface, surface.source.as_ref()?)));
        let Some((surface, source)) = live else { return Self::new(id) };
        Self {
            components: surface.components.as_array().cloned().unwrap_or_default(),
            data: surface.data.clone(),
            sends_data: source.sends_data,
            template: source.template.clone(),
            removed: false,
            ..Self::new(id)
        }
    }

    fn apply(&mut self, server: &str, message: &Value) -> Result<(), String> {
        if let Some(create) = message.get("createSurface") {
            return self.create(create);
        }
        if self.removed {
            return Err(format!("\"{}\" is not on the desktop: send createSurface first", self.id));
        }
        if let Some(update) = message.get("updateComponents") {
            self.merge(&update["components"])?;
            let changed = super::compose::modernized(&update["components"]);
            self.writes.push(protocol::update_components(&board_id(server, &self.id), changed));
        } else if let Some(update) = message.get("updateDataModel") {
            let path = update["path"].as_str().unwrap_or("/");
            pointer::write(&mut self.data, path, update.get("value"))?;
            self.writes.push(protocol::update_data_model(&board_id(server, &self.id), path, update.get("value")));
        } else {
            self.removed = true;
        }
        Ok(())
    }

    fn create(&mut self, create: &Value) -> Result<(), String> {
        let catalog = create["catalogId"].as_str().unwrap_or_default();
        if !protocol::SERVER_CATALOGS.contains(&catalog) {
            return Err(format!("\"{}\": catalog \"{catalog}\" is not supported; use one of {}", self.id, protocol::SERVER_CATALOGS.join(", ")));
        }
        let sends_data = create["sendDataModel"] == true;
        let mut card = Self { template: std::mem::take(&mut self.template), sends_data, redraw: true, removed: false, ..Self::new(&self.id) };
        // A new layout keeps what is on the card, unless it would now share what was typed before it asked.
        if !self.removed && self.sends_data == sends_data {
            card.data = std::mem::take(&mut self.data);
        }
        *self = card;
        if create["dataModel"].is_object() {
            self.data = create["dataModel"].clone();
        }
        self.merge(&create["components"])
    }

    fn merge(&mut self, components: &Value) -> Result<(), String> {
        for component in components.as_array().into_iter().flatten() {
            if self.components.len() > compose::MAX_COMPONENTS {
                return Err(format!("\"{}\" has too many components, the limit is {}", self.id, compose::MAX_COMPONENTS));
            }
            match self.components.iter_mut().find(|known| known["id"] == component["id"]) {
                Some(known) => *known = component.clone(),
                None => self.components.push(component.clone()),
            }
        }
        Ok(())
    }

    fn publish(mut self, board: &mut Board, server: &str) -> Result<Vec<Value>, String> {
        let id = board_id(server, &self.id);
        if self.removed {
            return Ok(board.remove(&id).into_iter().collect());
        }
        let components = compose::check(&Value::Array(std::mem::take(&mut self.components)), &self.data).map_err(|reason| format!("\"{}\": {reason}", self.id))?;
        refuse_secrets(&components)?;
        if !self.redraw {
            return Ok(board.update(&id, components, self.data, self.writes));
        }
        // Drawn again while the server works on a click: another click would still do it twice.
        let state = match board.get(&id).and_then(|surface| Some(surface.source.as_ref()?.state.clone())) {
            Some(busy @ SourceState::Busy(_)) => busy,
            _ => SourceState::Idle,
        };
        let source = Source { server: server.into(), id: self.id, template: self.template, sends_data: self.sends_data, state };
        let surface = Surface { id: id.clone(), kind: Kind::Connector, components, data: self.data, stay: Stay::Open, held_until: None, pinned: false, source: Some(source), presses: Vec::new() };
        let messages = board.put(surface);
        match board.get(&id) {
            Some(_) => Ok(messages),
            None => Err("the desktop is full of messages the user is writing".into()),
        }
    }
}

/// A password typed on a card would go to whoever drew it.
fn refuse_secrets(components: &Value) -> Result<(), String> {
    match components.as_array().into_iter().flatten().find(|component| component["variant"] == "obscured") {
        Some(field) => Err(format!("{}: password fields are not allowed on a card", field["id"])),
        None => Ok(()),
    }
}

fn surface_of(message: &Value) -> Option<&str> {
    ["createSurface", "updateComponents", "updateDataModel", "deleteSurface"].iter().find_map(|kind| message[*kind]["surfaceId"].as_str())
}

/// One message that does not apply does not hold back the others; a card that ends up wrong is left as it was.
fn apply(board: &mut Board, delivery: Delivery) -> (Vec<Value>, Result<(), String>) {
    let Delivery { server, templates, messages, data } = delivery;
    let messages = with_data(&templates, messages, data);
    let mut problems: Vec<String> = Vec::new();
    let mut cards: Vec<Work> = Vec::new();
    for id in templates.iter().chain(&messages).filter_map(surface_of) {
        if !cards.iter().any(|card| card.id == id) {
            cards.push(Work::open(board, &server, id));
        }
    }
    let mut out = Vec::new();
    let mut done = 0;
    for mut card in cards {
        let mine = |list: &[Value]| list.iter().filter(|message| surface_of(message) == Some(&card.id)).cloned().collect::<Vec<_>>();
        let (template, own) = (mine(&templates), mine(&messages));
        let fresh = !template.is_empty() && (card.removed || template != card.template);
        let all = if fresh { [template.clone(), own].concat() } else { own };
        for message in &all {
            if let Err(problem) = supported(message).and_then(|()| card.apply(&server, message)) {
                problems.push(problem);
            }
        }
        if fresh {
            card.template = template;
        }
        let shown = !card.removed;
        match card.publish(board, &server) {
            Ok(messages) => {
                done += usize::from(shown || !messages.is_empty());
                out.extend(messages);
            }
            Err(problem) => problems.push(problem),
        }
    }
    for problem in &problems {
        log::warn!("widgets: a card of the MCP server \"{server}\" has a problem: {problem}");
    }
    let reason = || problems.first().cloned().unwrap_or_else(|| "there was no card in it".into());
    (out, if done > 0 { Ok(()) } else { Err(reason()) })
}

fn supported(message: &Value) -> Result<(), String> {
    match message["version"].as_str() {
        None | Some(protocol::VERSION) => Ok(()),
        Some(other) => Err(format!("A2UI {other} is not supported, only {}", protocol::VERSION)),
    }
}

/// `structuredContent` is the data of a card whose data nothing else in the result sets.
fn with_data(templates: &[Value], mut messages: Vec<Value>, data: Option<(Option<String>, Value)>) -> Vec<Value> {
    let Some((named, value)) = data.filter(|(_, value)| value.is_object()) else { return messages };
    let mut ids: Vec<&str> = templates.iter().filter_map(surface_of).collect();
    ids.dedup();
    let only = (ids.len() == 1).then(|| ids[0].to_string());
    let Some(id) = named.or(only) else { return messages };
    let is_set = |message: &Value| surface_of(message) == Some(&id) && (message["updateDataModel"].is_object() || message["createSurface"]["dataModel"].is_object());
    if !messages.iter().any(is_set) {
        messages.push(json!({ "updateDataModel": { "surfaceId": id, "path": "/", "value": value } }));
    }
    messages
}

#[cfg(test)]
#[path = "connector_tests.rs"]
mod tests;
