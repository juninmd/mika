//! Tool `widget`: the model puts a card on the desktop.

use std::sync::Arc;
use std::time::{Duration, Instant};

use async_trait::async_trait;
use serde_json::{json, Value};

use super::board::{Kind, Stay, Surface};
use super::draft::{self, Channel};
use super::own::is_reserved;
use super::{activity, ask, compose, steps, Widgets};
use crate::modules::tools::{ToolDefinition, ToolHandler};

const DESCRIPTION: &str = concat!(
    "Cards on the desktop: draft a WhatsApp or e-mail message, or show a list, summary or choice. ",
    "action=message {channel: whatsapp|email, to?, subject?, body} opens a draft the user edits and sends themselves: use it whenever they ask to send a WhatsApp message or an e-mail and no connected tool does it. ",
    "`to` is a phone number with country code or an e-mail address, only if the user gave it; never guess one. The result always has sent=false: say it is ready to review, never that it was sent. ",
    "action=show {surfaceId, components, data?, seconds?} draws an A2UI 1.0 surface, for results worth keeping in sight (e-mails, events, search results, a comparison, a choice). ",
    "It stays until the user closes it; for something only worth a glance pass `seconds` (5 to 600) and it leaves by itself, with a bar of the time left. ",
    "`components` is a flat list, each {id, component, ...props}; one has id \"root\"; children are ids. A card with one thing is that thing as the root: [{\"id\":\"root\",\"component\":\"Timer\",\"seconds\":1500,\"label\":\"Foco\"}]. ",
    "Components: Text{text,variant:body|caption}, Icon{name}, Row|Column|List{children}, Card{child}, Divider, Button{child,action,variant}, TextField{label,value}, CheckBox{label,value}, ChoicePicker{options,value}, Slider{value,max}, Tabs{tabs}, DateTimeInput{value}. ",
    "Prefer these where they fit: ListItem{title,subtitle?,detail?,icon?,image?,action?} one e-mail, file or result; Details{items:[{label,value}]} facts of one thing; Table{columns:[text],rows:[[cell]]} up to 3 columns; ",
    "Chart{points:[{label,value:number}],kind:bar|line,label?,unit?} line only for change over time; Stat{label,value,hint?,tone?}, two or three in a Row with weight:1; Progress{label,value,max?}; Rating{value 0-5,label?}; ",
    "Timeline{items:[{title,detail?,time?,state?:done|current|pending|failed}]} steps or an agenda; Countdown{until:\"2026-12-31T23:59:00\",label?} to a date and time they named, for a number of minutes use Timer; it does not ring: also create a reminder if they want to be called; ",
    "Weather{place,temperature,condition,hint?,days?:[{label,condition,max,min}]}, condition: sun|partly|cloud|rain|storm|snow|fog|wind|night; Trip{from,to,departs?,arrives?,mode?:plane|car|train|bus|bike|walk,detail?}; Scoreboard{home,away,homeScore,awayScore,status?}; Price{value,was?,label?,hint?}; ",
    "Donut{points:[{label,value}],label?,unit?} shares of a whole; Gauge{label,value,min?,max?,unit?,tone?}; Heatmap{columns:[text],rows:[{label,values:[number]}],label?} up to 7 columns; Calendar{month:\"2026-12\",marks?:[{day,label}]}; ",
    "Checklist{items:[text],value?:{\"@path\":\"/done\"}} to tick; Ranking{items:[{title,detail?,value?}]}; ProsCons{pros:[text],cons:[text]}; Shortcuts{items:[{keys:[\"Ctrl\",\"S\"],label}]}; Palette{colors:[{hex,name?}]}; FileTree{paths:[text]}; Diff{code,file?} unified diff; ",
    "Timer{seconds,label?} for a number of minutes, started by the user, silent at the end; Quiz{question,options:[text],answer:text of the right option,why?}; Flashcards{cards:[{front,back}]}. ",
    "For games: Gallery{images:[{url,caption?}]}; GameMap{image,markers:[{x,y,title,detail?,kind?}],title?} x and y in percent; ItemCard{name,image?,kind?,description?,facts?:[{label,value}]}; Walkthrough{steps:[text]} one at a time; Spoiler{text,label?} covered until clicked; Matchup{weak?:[text],resists?:[text]}. Pictures and maps only from the `mika-picture:` addresses that game_knowledge and web action=pictures give you, never one of the internet: for a card with a picture, get it there first. ",
    "Callout{text,title?,tone?} a warning or tip; Badge{text,tone?}; CodeBlock{code,language?}. tone: ok|warn|danger|info. ",
    "Bind to `data` with {\"@path\":\"/x\"}; repeat over a list with children {\"path\":\"/items\",\"componentId\":\"item\"}, where paths without / are of the item. ",
    "Button action: {\"event\":{\"name\":\"id\",\"userMessage\":\"what the user is asking\",\"context\":{...}}} comes back as a user message; {\"functionCall\":{\"@call\":\"openUrl\",\"args\":{\"url\":\"https://...\"}}} opens a link. ",
    "The same surfaceId replaces the card; action=close {surfaceId} removes it. Actions you run already get their own progress card: do not draw one."
);

struct WidgetTool(Arc<Widgets>);

fn fail(code: &str, message: impl Into<String>) -> Value {
    json!({ "success": false, "error": message.into(), "errorCode": code })
}

#[async_trait]
impl ToolHandler for WidgetTool {
    async fn call(&self, args: Value) -> Result<Value, String> {
        if !self.0.enabled() {
            return Ok(fail("disabled", "the user turned desktop widgets off in Settings; answer in the chat"));
        }
        let text = |key: &str| args[key].as_str().unwrap_or_default().trim().to_string();
        Ok(match args["action"].as_str() {
            Some("message") => self.message(&text("channel"), &text("to"), &text("subject"), &text("body")),
            Some("show") => self.show(&text("surfaceId"), &args),
            Some("close") if is_reserved(&text("surfaceId")) => fail("denied", "that card is not yours: the user closes it"),
            Some("close") => {
                self.0.dismiss(&text("surfaceId"));
                json!({ "success": true })
            }
            _ => fail("invalid_args", "action must be \"message\", \"show\" or \"close\""),
        })
    }
}

impl WidgetTool {
    fn message(&self, channel: &str, to: &str, subject: &str, body: &str) -> Value {
        let Some(channel) = Channel::parse(channel) else {
            return fail("invalid_args", "channel must be \"whatsapp\" or \"email\"");
        };
        if body.is_empty() {
            return fail("invalid_args", "message needs `body`, the text to send");
        }
        let components = draft::components(channel, &|key| self.0.translate(key));
        // The channel is the id: asking again replaces the draft instead of piling up.
        self.put(channel.name(), Kind::Draft, components, draft::data(channel, to, subject, body), Stay::Open);
        json!({ "success": true, "data": { "surfaceId": channel.name(), "sent": false, "note": "Draft on the desktop. The user reviews it, opens the app and sends it themselves." } })
    }

    fn show(&self, id: &str, args: &Value) -> Value {
        let (components, data) = (&args["components"], &args["data"]);
        if id.is_empty() || id.len() > 64 || [activity::SURFACE_ID, ask::SURFACE_ID, steps::SURFACE_ID].contains(&id) || is_reserved(id) || Channel::parse(id).is_some() {
            return fail("invalid_args", "surfaceId must be a short name of your own, such as \"inbox\"");
        }
        let components = &compose::written_as_text(components);
        match compose::check(components, data) {
            Err(reason) => fail("invalid_args", reason),
            Ok(components) => {
                let data = if data.is_object() { data.clone() } else { json!({}) };
                self.put(id, Kind::Widget, components, data, stay(&args["seconds"]));
                json!({ "success": true, "data": { "surfaceId": id } })
            }
        }
    }

    fn put(&self, id: &str, kind: Kind, components: Value, data: Value, stay: Stay) {
        self.0.change(|state| state.board.put(Surface { id: id.into(), kind, components, data, stay, held_until: None, pinned: false, source: None, presses: Vec::new() }));
    }
}

/// Too short to read or long enough to look stuck: both are brought back to something sane.
fn stay(seconds: &Value) -> Stay {
    match seconds.as_f64() {
        Some(seconds) => Stay::leaving(Instant::now(), Duration::from_secs_f64(seconds.clamp(5.0, 600.0))),
        None => Stay::Open,
    }
}

fn definition() -> ToolDefinition {
    ToolDefinition {
        name: "widget".into(),
        description: Some(DESCRIPTION.into()),
        input_schema: json!({
            "type": "object",
            "properties": {
                "action": { "type": "string", "enum": ["message", "show", "close"] },
                "channel": { "type": "string", "enum": ["whatsapp", "email"] },
                "to": { "type": "string" },
                "subject": { "type": "string" },
                "body": { "type": "string" },
                "surfaceId": { "type": "string" },
                "components": { "type": "array", "items": { "type": "object" } },
                "data": { "type": "object" },
                "seconds": { "type": "number" },
            },
            "required": ["action"],
        }),
        plugin_id: "mika.desktop".into(),
        requires_window: false,
    }
}

pub(super) fn register(widgets: Arc<Widgets>) {
    crate::modules::tools::registry().register(definition(), Arc::new(WidgetTool(widgets)));
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The model only sees the first 90 characters until it loads the tool: they have to be enough to
    /// find it when asked to send a message.
    #[test]
    fn the_first_words_say_when_to_load_it() {
        assert_eq!(definition().name, "widget");
        let start: String = DESCRIPTION.chars().take(90).collect();
        assert!(start.contains("WhatsApp") && start.contains("e-mail"), "{start}");
    }
}
