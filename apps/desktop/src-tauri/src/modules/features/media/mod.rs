//! Tool `now_playing`: which song or video is playing on the computer, asked to the player itself, with a card
//! whose buttons pause it and change the track. `pc_control` (media keys) goes through here too, so the card
//! shows what its command did.
//!
//! What the system calls a player is in `player_<system>.rs`; [`card`] draws; [`tool`] joins them.

mod card;
#[cfg(target_os = "windows")]
#[path = "player_windows.rs"]
mod player;
#[cfg(target_os = "macos")]
#[path = "player_macos.rs"]
mod player;
#[cfg(target_os = "linux")]
#[path = "player_linux.rs"]
mod player;
mod tool;

pub(crate) use tool::{after_a_media_key, register};

/// Whether some player says that it is playing. Asks nothing of the owner and shows nothing.
pub(crate) async fn is_playing() -> bool {
    player::is_playing().await
}

#[derive(Debug, Clone, PartialEq, Default)]
struct Track {
    title: String,
    /// Empty when the player does not say, as with most videos.
    artist: String,
    album: String,
    /// "Spotify", as the player calls itself.
    app: String,
    playing: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Command {
    PlayPause,
    Next,
    Previous,
}
