//! Music and Spotify, which answer AppleScript. Since macOS 15.4 only Apple's own programs may ask the system
//! what is playing, so a video in the browser is not seen here: its media keys still work.

use std::time::Duration;

use objc2_app_kit::NSRunningApplication;
use objc2_foundation::NSString;

use super::{Command, Track};

/// The name AppleScript takes and the bundle id. Fixed: nothing from outside goes into a script.
const PLAYERS: &[(&str, &str)] = &[("Spotify", "com.spotify.client"), ("Music", "com.apple.Music")];
/// Includes the first time, when macOS asks the owner whether Mika may talk to the player.
const SCRIPT_TIMEOUT: Duration = Duration::from_secs(30);
const SEPARATOR: char = '\u{1f}';

/// `tell application` would open one that is closed.
fn is_running(bundle_id: &str) -> bool {
    !NSRunningApplication::runningApplicationsWithBundleIdentifier(&NSString::from_str(bundle_id)).is_empty()
}

async fn run(script: String) -> Result<String, String> {
    let mut command = tokio::process::Command::new("/usr/bin/osascript");
    let output = tokio::time::timeout(SCRIPT_TIMEOUT, command.arg("-e").arg(script).kill_on_drop(true).output()).await;
    let output = output.map_err(|_| "the player did not answer".to_string())?.map_err(|error| error.to_string())?;
    if output.status.success() { Ok(String::from_utf8_lossy(&output.stdout).trim_end().to_string()) } else { Err(String::from_utf8_lossy(&output.stderr).trim().to_string()) }
}

/// The one that is playing, or else one that is paused, with its name for AppleScript.
async fn current() -> Result<Option<Track>, String> {
    let mut paused = None;
    let mut failed = None;
    for (name, _) in PLAYERS.iter().filter(|(_, id)| is_running(id)) {
        let script = format!(
            "tell application \"{name}\"\nif player state is stopped then return \"\"\nset s to character id 31\nreturn (player state as text) & s & (name of current track) & s & (artist of current track) & s & (album of current track)\nend tell"
        );
        match run(script).await {
            Ok(answer) => match read(&answer, name) {
                Some(track) if track.playing => return Ok(Some(track)),
                track => paused = paused.or(track),
            },
            Err(error) => failed = Some(error),
        }
    }
    match (paused, failed) {
        (None, Some(error)) => Err(error),
        (paused, _) => Ok(paused),
    }
}

fn read(answer: &str, app: &str) -> Option<Track> {
    let mut parts = answer.split(SEPARATOR).map(str::to_string);
    let playing = parts.next()? == "playing";
    let title = parts.next().filter(|title| !title.is_empty())?;
    Some(Track { title, artist: parts.next().unwrap_or_default(), album: parts.next().unwrap_or_default(), app: app.into(), playing })
}

pub(super) async fn now() -> Result<Option<Track>, String> {
    current().await
}

/// Open is as far as this goes: asking for the state makes macOS ask the owner for permission.
pub(super) async fn is_playing() -> bool {
    PLAYERS.iter().any(|(_, id)| is_running(id))
}

/// `false`: nobody is playing.
pub(super) async fn send(command: Command) -> Result<bool, String> {
    let Some(track) = current().await? else { return Ok(false) };
    let verb = match command {
        Command::PlayPause => "playpause",
        Command::Next => "next track",
        Command::Previous => "previous track",
    };
    run(format!("tell application \"{}\" to {verb}", track.app)).await.map(|_| true)
}

#[cfg(test)]
mod tests {
    #[test]
    fn a_stopped_player_has_no_track() {
        assert_eq!(super::read("", "Music"), None);
        let track = super::read("paused\u{1f}Aquarela\u{1f}Toquinho\u{1f}", "Music").unwrap();
        assert_eq!((track.title.as_str(), track.playing), ("Aquarela", false));
    }
}
