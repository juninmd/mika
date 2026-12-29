//! Tool `ask`: a question with buttons, in the middle of a task. The same turn waits for the answer and goes
//! on from there; asking in the reply would end the turn and lose what she was doing.
//!
//! A click is a message like the ones the user types or says (`replies.rs`), so all three answer it.

use std::future::Future;
use std::sync::atomic::Ordering;
use std::sync::Arc;
use std::time::{Duration, Instant};

use async_trait::async_trait;
use serde_json::{json, Value};
use tokio::sync::oneshot;

use super::board::{Kind, Stay, Surface};
use super::Widgets;
use crate::modules::brain::turn::interjection::{self, Answer, CannotAsk};
use crate::modules::tools::{ToolDefinition, ToolHandler};

pub(super) const SURFACE_ID: &str = "question";
/// Ends before the limit of a tool call (`brain::turn::tool_step`), which would report a broken tool.
const WAIT: Duration = Duration::from_secs(170);
/// A little longer than the wait, or a card that ran out would look like one the user closed.
const ON_DESKTOP: Duration = Duration::from_secs(172);
const MAX_OPTIONS: usize = 4;
const MAX_QUESTION_CHARS: usize = 300;
const MAX_LABEL_CHARS: usize = 60;
const MAX_DETAIL_CHARS: usize = 140;

const DESCRIPTION: &str = concat!(
    "Asks the user one question with buttons and waits for the answer, in the middle of what you are doing. ",
    "Only when their request can mean clearly different things, a wrong guess would cost them something, and you can't find out yourself. ",
    "Never to confirm an action (the app asks for permission by itself) and never for small talk. ",
    "options: 2 to 4, your suggestion first, each {label, detail?} short and in their language. They can also answer in their own words. ",
    "Say the question in your text too, in the same step: they may be only listening."
);

#[derive(Debug, PartialEq)]
struct Question {
    text: String,
    options: Vec<(String, String)>,
}

fn clipped(value: &Value, max: usize) -> String {
    value.as_str().unwrap_or_default().trim().chars().filter(|c| !c.is_control()).take(max).collect()
}

fn parse(args: &Value) -> Result<Question, String> {
    let text = clipped(&args["question"], MAX_QUESTION_CHARS);
    if text.is_empty() {
        return Err("question is empty".into());
    }
    let mut options: Vec<(String, String)> = Vec::new();
    for option in args["options"].as_array().into_iter().flatten() {
        // Small models send the labels alone.
        let label = clipped(if option.is_string() { option } else { &option["label"] }, MAX_LABEL_CHARS);
        if !label.is_empty() && options.iter().all(|(known, _)| *known != label) {
            options.push((label, clipped(&option["detail"], MAX_DETAIL_CHARS)));
        }
    }
    match options.len() {
        2..=MAX_OPTIONS => Ok(Question { text, options }),
        count => Err(format!("options needs 2 to {MAX_OPTIONS} different labels, got {count}")),
    }
}

impl Question {
    fn components(&self, hint: &str) -> Value {
        let ids: Vec<String> = (0..self.options.len()).map(|n| format!("option{n}")).collect();
        let rows: Vec<&str> = std::iter::once("question").chain(ids.iter().map(String::as_str)).chain(["hint"]).collect();
        let mut components = vec![
            json!({ "id": "root", "component": "Card", "child": "content" }),
            json!({ "id": "content", "component": "Column", "children": rows }),
            json!({ "id": "question", "component": "Text", "text": { "@path": "/question" } }),
            json!({ "id": "hint", "component": "Text", "variant": "caption", "text": hint }),
        ];
        for (n, (label, _)) in self.options.iter().enumerate() {
            components.push(json!({ "id": format!("option{n}"), "component": "AnswerOption", "label": { "@path": format!("/options/{n}/label") }, "detail": { "@path": format!("/options/{n}/detail") }, "action": { "event": { "name": "answer", "userMessage": label } } }));
        }
        Value::Array(components)
    }

    fn data(&self) -> Value {
        let options: Vec<Value> = self.options.iter().map(|(label, detail)| json!({ "label": label, "detail": detail })).collect();
        json!({ "question": self.text, "options": options })
    }

    /// The model should read the option it wrote, not the message the click became.
    fn answer(&self, said: &Answer, clicks: &[String]) -> Value {
        let clicked = clicks.iter().position(|click| *click == said.text).map(|n| &self.options[n].0);
        let mut answer = match clicked {
            Some(label) => json!({ "answered": true, "option": label }),
            None => json!({ "answered": true, "ownWords": said.text }),
        };
        if !said.notes.is_empty() {
            answer["appNotice"] = json!(said.notes.trim());
        }
        answer
    }
}

/// However the wait ends, also when the turn is stopped halfway, the question leaves the desktop.
struct OnDesktop<'a>(&'a Widgets);

impl Drop for OnDesktop<'_> {
    fn drop(&mut self) {
        self.0.dismiss(SURFACE_ID);
    }
}

struct AskTool(Arc<Widgets>);

fn unanswered(why: &str) -> Value {
    json!({ "success": true, "data": { "answered": false, "note": why } })
}

#[async_trait]
impl ToolHandler for AskTool {
    async fn call(&self, args: Value) -> Result<Value, String> {
        let question = match parse(&args) {
            Ok(question) => question,
            Err(reason) => return Ok(json!({ "success": false, "error": reason, "errorCode": "invalid_args" })),
        };
        if !self.0.enabled() {
            return Ok(unanswered("The user turned desktop cards off. Ask in your reply instead, and end there."));
        }
        let clicks: Vec<String> = question.options.iter().map(|(label, _)| self.0.click_on(label)).collect();
        let answer = match interjection::ask(clicks.clone()) {
            Ok(answer) => answer,
            Err(CannotAsk::JustSpoke) => return Ok(unanswered("Not asked: the user just wrote something, you read it next. Ask again only if it does not answer this.")),
            Err(CannotAsk::NobodyThere) => return Ok(unanswered("Not asked: this is not a conversation with the user. Take the safest option and say which.")),
        };
        Ok(match self.wait(&question, answer).await {
            Waited::Answered(said) => json!({ "success": true, "data": question.answer(&said, &clicks) }),
            Waited::TurnOver => unanswered("The conversation ended before an answer."),
            Waited::Closed => unanswered("They closed the question without answering. Do not ask it again: take the safest option, or stop, and say which."),
            Waited::NoOne => unanswered("No answer yet, they may be away. Take the safest option, or stop, and say which."),
        })
    }
}

enum Waited {
    Answered(Answer),
    TurnOver,
    Closed,
    NoOne,
}

/// An answer that arrives together with the end of the wait is still an answer.
async fn first(answer: oneshot::Receiver<Answer>, closed: impl Future<Output = ()>, limit: Duration) -> Waited {
    tokio::select! {
        biased;
        said = answer => said.map_or(Waited::TurnOver, Waited::Answered),
        () = closed => Waited::Closed,
        () = tokio::time::sleep(limit) => Waited::NoOne,
    }
}

impl AskTool {
    async fn wait(&self, question: &Question, answer: oneshot::Receiver<Answer>) -> Waited {
        let surface = Surface {
            id: SURFACE_ID.into(),
            kind: Kind::Question,
            components: question.components(&self.0.translate("widgets.ask.hint")),
            data: question.data(),
            stay: Stay::leaving(Instant::now(), ON_DESKTOP),
            held_until: None, pinned: false,
            source: None,
            presses: Vec::new(),
        };
        let mut closed = None;
        self.0.change(|state| {
            let messages = state.board.put(surface);
            self.0.question_open.store(true, Ordering::SeqCst);
            // A `Notified` hears what comes after it was created: any earlier, a card that changed a moment
            // before this one was up would look like the user closing it.
            closed = Some(self.0.question_closed.notified());
            messages
        });
        let _shown = OnDesktop(&self.0);
        first(answer, closed.unwrap_or_else(|| self.0.question_closed.notified()), WAIT).await
    }
}

fn definition() -> ToolDefinition {
    ToolDefinition {
        name: "ask".into(),
        description: Some(DESCRIPTION.into()),
        input_schema: json!({
            "type": "object",
            "properties": {
                "question": { "type": "string" },
                "options": {
                    "type": "array", "minItems": 2, "maxItems": MAX_OPTIONS,
                    "items": { "type": "object", "properties": { "label": { "type": "string" }, "detail": { "type": "string" } }, "required": ["label"] },
                },
            },
            "required": ["question", "options"],
        }),
        plugin_id: "mika.desktop".into(),
        requires_window: false,
    }
}

pub(super) fn register(widgets: Arc<Widgets>) {
    crate::modules::tools::registry().register(definition(), Arc::new(AskTool(widgets)));
}

#[cfg(test)]
mod tests {
    use super::*;

    fn question() -> Question {
        parse(&json!({ "question": "Qual navegador?", "options": [{ "label": "Chrome", "detail": "o de sempre" }, "Google Chrome"] })).unwrap()
    }

    #[test]
    fn the_model_reads_the_option_that_was_clicked_or_the_words_that_were_said() {
        assert_eq!(definition().name, "ask");
        let clicks = ["▣ [Cartão] Chrome".to_string(), "▣ [Cartão] Google Chrome".to_string()];
        let read = |text: &str, notes: &str| question().answer(&Answer { text: text.into(), notes: notes.into() }, &clicks);
        assert_eq!(read(&clicks[0], "")["option"], "Chrome");
        assert_eq!(read(&clicks[1], "")["option"], "Google Chrome", "not the one it ends with");
        assert_eq!(read("nenhum, usa o Chrome", ""), json!({ "answered": true, "ownWords": "nenhum, usa o Chrome" }));
        assert_eq!(read("não aguento mais", "\n[aviso de crise]")["appNotice"], "[aviso de crise]", "what the app adds reaches the model");
    }

    #[tokio::test]
    async fn an_answer_beats_the_card_leaving_at_the_same_moment() {
        let ready = || std::future::ready(());
        let (send, answer) = oneshot::channel();
        assert!(send.send(Answer { text: "Chrome".into(), notes: String::new() }).is_ok());
        assert!(matches!(first(answer, ready(), Duration::ZERO).await, Waited::Answered(said) if said.text == "Chrome"));
        let (_open, answer) = oneshot::channel();
        assert!(matches!(first(answer, ready(), WAIT).await, Waited::Closed));
        let (_open, answer) = oneshot::channel();
        assert!(matches!(first(answer, std::future::pending(), Duration::ZERO).await, Waited::NoOne));
    }

    /// One option is not a question, and a wall of them is not something to pick from by ear.
    #[test]
    fn a_question_has_two_to_four_different_options() {
        for options in [json!([]), json!(["só um"]), json!(["igual", " igual "]), json!(["a", "b", "c", "d", "e"]), json!("a, b")] {
            assert!(parse(&json!({ "question": "Qual?", "options": options })).is_err(), "{options}");
        }
        assert!(parse(&json!({ "question": " ", "options": ["a", "b"] })).is_err());
    }

    /// A child without a component is a card that silently never appears.
    #[test]
    fn every_part_of_the_card_exists() {
        let question = question();
        let components = question.components("dica");
        let ids: Vec<&str> = components.as_array().unwrap().iter().map(|c| c["id"].as_str().unwrap()).collect();
        for child in components[1]["children"].as_array().unwrap() {
            assert!(ids.contains(&child.as_str().unwrap()), "{child} has no component");
        }
        assert_eq!(question.data()["options"][0], json!({ "label": "Chrome", "detail": "o de sempre" }));
    }
}
