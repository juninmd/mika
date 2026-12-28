//! Whether Mika's voice is coming out of the speakers, as the window that plays it says.
//! `SpeechFinished` does not serve: it marks the end of the synthesis, seconds before the sound ends.

use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};

/// The sound still in the system's buffers when the player says it stopped, and the gap between two sentences.
const TAIL: Duration = Duration::from_millis(600);
/// No answer of hers lasts this long: the window closed before saying that it stopped.
const LONGEST: Duration = Duration::from_secs(180);

#[derive(Clone, Copy)]
struct Playback {
    playing: bool,
    since: Instant,
}

impl Playback {
    fn audible(self, now: Instant) -> bool {
        now.saturating_duration_since(self.since) < if self.playing { LONGEST } else { TAIL }
    }
}

/// One entry per player (the chat's, the voice samples' in Settings): one that stops does not speak for another.
static PLAYERS: Mutex<Option<HashMap<String, Playback>>> = Mutex::new(None);

pub(in crate::modules::voice) fn note_playback(player: String, playing: bool) {
    let mut players = PLAYERS.lock().unwrap_or_else(|e| e.into_inner());
    players.get_or_insert_default().insert(player, Playback { playing, since: Instant::now() });
}

pub(super) fn audible(now: Instant) -> bool {
    let players = PLAYERS.lock().unwrap_or_else(|e| e.into_inner());
    players.as_ref().is_some_and(|players| players.values().any(|playback| playback.audible(now)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn her_voice_counts_until_the_speakers_are_done_with_it() {
        let since = Instant::now();
        let speaking = Playback { playing: true, since };
        let stopped = Playback { playing: false, since };
        assert!(speaking.audible(since + Duration::from_secs(20)));
        assert!(stopped.audible(since + Duration::from_millis(300)), "the end of the sentence is still sounding");
        assert!(!stopped.audible(since + Duration::from_secs(1)));
    }

    #[test]
    fn a_window_that_closed_while_she_spoke_does_not_leave_her_deaf() {
        let since = Instant::now();
        assert!(!Playback { playing: true, since }.audible(since + LONGEST));
    }
}
