//! What the owner does on a card of an MCP server goes back to that server and to no other: a button
//! event to its `a2ui_action`, a `callMcpTool` to the tool it names, which passes the same permission
//! check as when it is asked for in the settings.

use serde_json::{json, Value};

use super::board::{SourceState, Surface};
use super::{pointer, protocol, Widgets};
use crate::modules::mcp::cards::{self, CardError};
use crate::modules::tools::CARD_MARK;

const MAX_NOTE_CHARS: usize = 300;
const MAX_FILLED_BYTES: usize = 32 * 1024;

/// What the owner did, with the server and the id it knows the card by.
struct Request {
    server: String,
    card: String,
    number: u64,
}

impl Widgets {
    /// One thing at a time on each card: a second click while the server works would do it twice.
    fn start(&self, id: &str, filled: Option<Value>) -> Result<Request, String> {
        let mut request = Err(format!("no card of a server here: {id}"));
        if let Some(filled) = &filled {
            check_filled(filled)?;
        }
        let mut state = self.lock();
        // Every batch has another number, and this one is about to go.
        let number = state.seq;
        if let Some(source) = state.board.source_mut(id) {
            if matches!(source.state, SourceState::Busy(_)) {
                return Err("the server is still answering".into());
            }
            source.state = SourceState::Busy(number);
            request = Ok(Request { server: source.server.clone(), card: source.id.clone(), number });
            if let Some(filled) = filled {
                state.board.write(id, filled, Vec::new());
            }
        }
        self.publish(state, Vec::new());
        request
    }

    /// The owner typed on a card of a server: kept, for a window that reloads and for the server's next call.
    pub(super) fn keep_filled(&self, id: &str, filled: Value) -> Result<(), String> {
        check_filled(&filled)?;
        let mut state = self.lock();
        if state.board.source_mut(id).is_some() {
            state.board.write(id, filled, Vec::new());
        }
        Ok(())
    }

    fn finish(&self, id: &str, number: u64, end: SourceState) {
        let mut state = self.lock();
        if let Some(source) = state.board.source_mut(id).filter(|source| source.state == SourceState::Busy(number)) {
            source.state = end;
            self.publish(state, Vec::new());
        }
    }

    pub(super) fn send_event(&'static self, id: &str, action: &Value, filled: Option<Value>) -> Result<(), String> {
        let request = self.start(id, filled)?;
        let (id, mut action) = (id.to_string(), action.clone());
        action["surfaceId"] = json!(request.card);
        tauri::async_runtime::spawn(async move {
            let end = match cards::send_action(&self.store, &request.server, &action).await {
                Ok(Some(answer)) => said(&answer.text),
                // The server left the conversation to us: the click goes on as something the owner said.
                Ok(None) => self.tell_mika(&request.server, &action),
                Err(error) => self.failed(&error),
            };
            self.finish(&id, request.number, end);
        });
        Ok(())
    }

    pub(super) fn call_tool(&'static self, id: &str, name: String, args: Value, target: Option<String>, filled: Option<Value>) -> Result<(), String> {
        let request = self.start(id, filled)?;
        let id = id.to_string();
        tauri::async_runtime::spawn(async move {
            let end = match cards::call_tool(&self.store, &request.server, &name, args).await {
                Ok(answer) => match target {
                    Some(path) => self.keep_answer(&id, request.number, &path, answer.payload),
                    None => said(&answer.text),
                },
                Err(error) => self.failed(&error),
            };
            self.finish(&id, request.number, end);
        });
        Ok(())
    }

    /// `targetDataPath`: the answer becomes data of the card, where its components are bound to it.
    fn keep_answer(&self, id: &str, number: u64, path: &str, mut payload: Value) -> SourceState {
        let mut end = SourceState::Idle;
        self.change(|state| {
            let waiting = |surface: &&Surface| surface.source.as_ref().is_some_and(|source| source.state == SourceState::Busy(number));
            let Some(before) = state.board.get(id).filter(waiting).map(|surface| surface.data.clone()) else { return Vec::new() };
            // The same answer is in there in up to four forms: the bulkiest go first.
            for extra in [None, Some("toolResult"), Some("json")] {
                if let Some(extra) = extra {
                    payload.as_object_mut().and_then(|fields| fields.remove(extra));
                }
                let mut data = before.clone();
                match pointer::write(&mut data, path, Some(&payload)).and_then(|()| check_filled(&data)) {
                    Ok(()) => return state.board.write(id, data, vec![protocol::update_data(id, path, &payload)]),
                    Err(error) => log::warn!("widgets: the answer for {id} does not fit on the card: {error}"),
                }
            }
            // It ran all the same: a "failed" would ask for it to be done again.
            end = SourceState::Said(self.translate("widgets.connector.tooBig"));
            Vec::new()
        });
        end
    }

    fn tell_mika(&self, server: &str, action: &Value) -> SourceState {
        let template = self.translate("widgets.connector.reply").replace("{{server}}", server);
        match self.reply(action, &template) {
            Ok(()) => SourceState::Idle,
            Err(error) => {
                log::warn!("widgets: a click on a card of {server} was lost: {error}");
                SourceState::Failed(self.translate("widgets.connector.failed"))
            }
        }
    }

    fn failed(&self, error: &CardError) -> SourceState {
        SourceState::Failed(match error {
            CardError::Offline => self.translate("widgets.connector.offline"),
            CardError::Denied => self.translate("widgets.state.denied"),
            CardError::Refused(text) if !text.trim().is_empty() => note(text),
            CardError::Refused(_) | CardError::Broken(_) => self.translate("widgets.connector.failed"),
        })
    }
}

fn said(text: &str) -> SourceState {
    match note(text) {
        text if text.is_empty() => SourceState::Idle,
        text => SourceState::Said(text),
    }
}

/// Words of a server on a line of ours: short, on one line, and never with the mark of a card reply.
fn note(text: &str) -> String {
    let line = text.replace(CARD_MARK.trim_end(), "").split_whitespace().collect::<Vec<_>>().join(" ");
    line.chars().filter(|c| !c.is_control()).take(MAX_NOTE_CHARS).collect()
}

fn check_filled(data: &Value) -> Result<(), String> {
    match data.is_object() && data.to_string().len() <= MAX_FILLED_BYTES {
        true => Ok(()),
        false => Err("the data of a card must be an object of a sane size".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A long log or an answer with line breaks would push the rest of the card off the screen.
    #[test]
    fn what_a_server_says_is_one_short_line() {
        assert_eq!(said("Reserva\n  confirmada"), SourceState::Said("Reserva confirmada".into()));
        assert_eq!(said(" \n "), SourceState::Idle);
        let SourceState::Said(long) = said(&"a".repeat(5000)) else { panic!("said something") };
        assert_eq!(long.len(), MAX_NOTE_CHARS);
    }
}
