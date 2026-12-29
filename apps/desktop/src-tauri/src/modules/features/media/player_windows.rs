//! The media session of Windows, the same the volume overlay shows: Spotify, browsers and the system players.

use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSession as Session, GlobalSystemMediaTransportControlsSessionManager as Manager,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
};

use super::{Command, Track};

fn current() -> windows::core::Result<Option<Session>> {
    // No player at all is an error with no code here, not an empty answer.
    Ok(Manager::RequestAsync()?.join()?.GetCurrentSession().ok())
}

fn read() -> windows::core::Result<Option<Track>> {
    let Some(session) = current()? else { return Ok(None) };
    let media = session.TryGetMediaPropertiesAsync()?.join()?;
    let track = Track {
        title: media.Title()?.to_string(),
        artist: media.Artist()?.to_string(),
        album: media.AlbumTitle()?.to_string(),
        app: app_name(&session.SourceAppUserModelId()?.to_string()),
        playing: session.GetPlaybackInfo()?.PlaybackStatus()? == Status::Playing,
    };
    Ok(Some(track).filter(|track| !track.title.is_empty()))
}

/// `Spotify.exe`, or `Microsoft.ZuneMusic_8wekyb3d8bbwe!Microsoft.ZuneMusic` for a store app.
fn app_name(id: &str) -> String {
    let id = id.split('!').next().unwrap_or(id).split('_').next().unwrap_or(id);
    let id = id.strip_suffix(".exe").unwrap_or(id);
    id.rsplit('.').next().unwrap_or(id).to_string()
}

/// Any session, not only the current one: a paused Spotify can stay in front of the browser that plays.
fn any_playing() -> windows::core::Result<bool> {
    let sessions = Manager::RequestAsync()?.join()?.GetSessions()?;
    Ok(sessions.into_iter().any(|session| session.GetPlaybackInfo().and_then(|info| info.PlaybackStatus()).is_ok_and(|status| status == Status::Playing)))
}

fn act(command: Command) -> windows::core::Result<bool> {
    let Some(session) = current()? else { return Ok(false) };
    match command {
        Command::PlayPause => session.TryTogglePlayPauseAsync()?.join(),
        Command::Next => session.TrySkipNextAsync()?.join(),
        Command::Previous => session.TrySkipPreviousAsync()?.join(),
    }
}

async fn blocking<T: Send + 'static>(work: fn() -> windows::core::Result<T>) -> Result<T, String> {
    tokio::task::spawn_blocking(work).await.map_err(|error| error.to_string())?.map_err(|error| error.to_string())
}

pub(super) async fn now() -> Result<Option<Track>, String> {
    blocking(read).await
}

pub(super) async fn is_playing() -> bool {
    blocking(any_playing).await.unwrap_or(false)
}

/// `false`: nobody is playing, or the player does not take this command.
pub(super) async fn send(command: Command) -> Result<bool, String> {
    match command {
        Command::PlayPause => blocking(|| act(Command::PlayPause)).await,
        Command::Next => blocking(|| act(Command::Next)).await,
        Command::Previous => blocking(|| act(Command::Previous)).await,
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn a_player_is_called_by_its_name_and_not_by_its_package() {
        assert_eq!(super::app_name("Spotify.exe"), "Spotify");
        assert_eq!(super::app_name("Microsoft.ZuneMusic_8wekyb3d8bbwe!Microsoft.ZuneMusic"), "ZuneMusic");
        assert_eq!(super::app_name("chrome"), "chrome");
    }
}
