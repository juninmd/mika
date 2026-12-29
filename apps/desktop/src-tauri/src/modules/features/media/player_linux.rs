//! MPRIS: every Linux player, browsers included, answers on the session bus under `org.mpris.MediaPlayer2.*`.

use std::collections::HashMap;
use std::time::Duration;

use zbus::zvariant::{OwnedValue, Value};
use zbus::{Connection, Proxy};

use super::{Command, Track};

const PREFIX: &str = "org.mpris.MediaPlayer2.";
const PATH: &str = "/org/mpris/MediaPlayer2";
/// A player that hung would hold the answer of everyone else.
const CALL_TIMEOUT: Duration = Duration::from_secs(2);

async fn session() -> zbus::Result<Connection> {
    zbus::connection::Builder::session()?.method_timeout(CALL_TIMEOUT).build().await
}

/// The one that is playing, or else one that is paused.
async fn current(bus: &Connection) -> zbus::Result<Option<(Proxy<'static>, String)>> {
    let names = zbus::fdo::DBusProxy::new(bus).await?.list_names().await?;
    let mut paused = None;
    for name in names.into_iter().map(|name| name.to_string()).filter(|name| name.starts_with(PREFIX)) {
        let player = Proxy::new(bus, name.clone(), PATH, "org.mpris.MediaPlayer2.Player").await?;
        match player.get_property::<String>("PlaybackStatus").await.as_deref() {
            Ok("Playing") => return Ok(Some((player, name))),
            Ok("Paused") => paused = paused.or(Some((player, name))),
            _ => {}
        }
    }
    Ok(paused)
}

pub(super) async fn now() -> Result<Option<Track>, String> {
    read().await.map_err(|error| error.to_string())
}

async fn read() -> zbus::Result<Option<Track>> {
    let bus = session().await?;
    let Some((player, name)) = current(&bus).await? else { return Ok(None) };
    let playing = player.get_property::<String>("PlaybackStatus").await? == "Playing";
    let metadata = player.get_property::<HashMap<String, OwnedValue>>("Metadata").await?;
    let app = Proxy::new(&bus, name.clone(), PATH, "org.mpris.MediaPlayer2").await?.get_property::<String>("Identity").await;
    Ok(Some(track(&metadata, app.unwrap_or_else(|_| name.trim_start_matches(PREFIX).to_string()), playing)).filter(|track| !track.title.is_empty()))
}

fn track(metadata: &HashMap<String, OwnedValue>, app: String, playing: bool) -> Track {
    let text = |key: &str| metadata.get(key).map(|value| written(value)).unwrap_or_default();
    Track { title: text("xesam:title"), artist: text("xesam:artist"), album: text("xesam:album"), app, playing }
}

/// Artists are a list in the specification and a plain text in some players.
fn written(value: &Value) -> String {
    match value {
        Value::Str(text) => text.to_string(),
        Value::Array(list) => list.iter().map(written).filter(|one| !one.is_empty()).collect::<Vec<_>>().join(", "),
        Value::Value(inner) => written(inner),
        _ => String::new(),
    }
}

pub(super) async fn is_playing() -> bool {
    now().await.is_ok_and(|track| track.is_some_and(|track| track.playing))
}

/// `false`: nobody is playing.
pub(super) async fn send(command: Command) -> Result<bool, String> {
    let method = match command {
        Command::PlayPause => "PlayPause",
        Command::Next => "Next",
        Command::Previous => "Previous",
    };
    let sent = async {
        let bus = session().await?;
        let Some((player, _)) = current(&bus).await? else { return Ok(false) };
        player.call_method(method, &()).await.map(|_| true)
    };
    sent.await.map_err(|error: zbus::Error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn artists_come_as_a_list_or_as_a_text() {
        let owned = |value: Value<'static>| OwnedValue::try_from(value).unwrap();
        let metadata = |artist: Value<'static>| HashMap::from([("xesam:title".to_string(), owned(Value::from("Aquarela"))), ("xesam:artist".to_string(), owned(artist))]);
        let list = track(&metadata(Value::from(vec!["Toquinho", "Vinicius"])), "Player".into(), true);
        assert_eq!((list.title.as_str(), list.artist.as_str()), ("Aquarela", "Toquinho, Vinicius"));
        assert_eq!(track(&metadata(Value::from("Toquinho")), "Player".into(), true).artist, "Toquinho");
    }
}
