//! What is playing, with the buttons of a player.

use serde_json::{json, Value};

use super::{Command, Track};
use crate::modules::widgets::own::{self, OwnCard, Press, Stays};

const SECONDS_ON_SCREEN: u64 = 45;
/// In the order of any player.
const BUTTONS: [(&str, Command); 3] = [("previous", Command::Previous), ("play_pause", Command::PlayPause), ("next", Command::Next)];

pub(super) fn draw(track: &Track, t: &dyn Fn(&str) -> String, press: &dyn Fn(Command) -> Press) -> OwnCard {
    let state = t(if track.playing { "widgets.media.playing" } else { "widgets.media.paused" });
    let who = [track.artist.as_str(), track.album.as_str()].into_iter().filter(|part| !part.is_empty()).collect::<Vec<_>>().join(" · ");
    let mut components = vec![
        json!({ "id": "state", "component": "Text", "variant": "caption", "text": state.replace("{{app}}", &track.app) }),
        json!({ "id": "track", "component": "ListItem", "icon": "music", "title": track.title, "subtitle": who }),
        json!({ "id": "buttons", "component": "Row", "children": BUTTONS.map(|(name, _)| name) }),
        json!({ "id": "root", "component": "Column", "children": ["state", "track", "buttons"] }),
    ];
    for (name, _) in BUTTONS {
        let key = match name {
            "play_pause" if track.playing => "pause",
            "play_pause" => "play",
            other => other,
        };
        let label = t(&format!("widgets.media.{key}"));
        let variant = if name == "play_pause" { "primary" } else { "default" };
        components.push(json!({ "id": name, "component": "Button", "variant": variant, "child": format!("{name}_label"), "action": { "event": { "name": name, "userMessage": label, "context": {} } } }));
        components.push(json!({ "id": format!("{name}_label"), "component": "Text", "text": label }));
    }
    let presses = BUTTONS.map(|(name, command)| (name, press(command))).to_vec();
    OwnCard { id: "media".into(), components: Value::Array(components), data: json!({}), stays: Stays::For(SECONDS_ON_SCREEN), presses }
}

/// The card comes back with the new track, which gives its buttons a new life after a click.
pub(super) fn show(track: &Track, t: &dyn Fn(&str) -> String, press: &dyn Fn(Command) -> Press) {
    if let Err(error) = own::show(draw(track, t, press)) {
        log::warn!("now_playing: no card: {error}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_button_says_what_it_will_do_and_the_board_takes_the_card() {
        let track = |playing| Track { title: "Aquarela".into(), artist: "Toquinho".into(), app: "Spotify".into(), playing, ..Track::default() };
        let label = |card: &OwnCard| card.components.as_array().unwrap().iter().find(|one| one["id"] == "play_pause_label").unwrap()["text"].clone();
        let (on, off) = (draw(&track(true), &|key| key.into(), &|_| Press::Close), draw(&track(false), &|key| key.into(), &|_| Press::Close));
        own::checked(&on).unwrap();
        assert_eq!((label(&on), label(&off)), (json!("widgets.media.pause"), json!("widgets.media.play")));
        assert_eq!(on.presses.len(), 3);
    }
}
