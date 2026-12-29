//! Mika dances to what the computer plays: tells the avatar when a song is on, and its beat.
//!
//! Runs only with `voice.computerAudio` and `character.musicSway` on, and asks the classifier only while some
//! player says that it is playing, so a game keeps the processor and its soundtrack does not make her dance.
//! Nothing of the sound leaves this file: the avatar gets a yes or no, a speed and the time of a beat.

use std::sync::Arc;
use std::time::{Duration, Instant};

use serde_json::{json, Value};

use super::tempo::{self, Tempo};
use super::{capture, listen, own_voice, recorder, SAMPLE_RATE};
use crate::config::store::ConfigStore;
use crate::events::{bus, EventKey};
use crate::modules::features::media;
use crate::modules::inference::sound_class::{self, Scores};
use crate::modules::system_signals::active_window;

const CFG_DANCE: &str = "character.musicSway";
const TICK: Duration = Duration::from_secs(2);
/// Long enough for a slow song to repeat its beat a few times.
const BEAT_WINDOW: Duration = Duration::from_secs(8);
/// What decides whether it is music: short, so that she joins a song soon after it starts.
const MUSIC_WINDOW: usize = 4 * SAMPLE_RATE;
const LEAST: usize = 3 * SAMPLE_RATE;
/// Mean `Music` of a song (`voice/music_gate.rs` has the measurements).
const MIN_MUSIC: f32 = 0.5;
/// A bridge without instruments does not end the song.
const MISSES: u32 = 2;

/// Unlike the microphone's gate, a voice does not rule the song out: rap scores as speech too. Someone talking
/// over quiet background music scores higher as speech than as music.
fn is_song(scores: Scores) -> bool {
    scores.music > MIN_MUSIC && scores.music > scores.speech_peak
}

#[derive(Debug, Clone, Copy, PartialEq)]
enum Sound {
    /// Off, paused, private, silent, or no player playing.
    Nothing,
    NotMusic,
    Song(Option<Tempo>, Instant),
}

#[derive(Default)]
struct Dance {
    on: bool,
    misses: u32,
}

impl Dance {
    /// What to tell the avatar, if anything: a song repeats every tick, its end is told once.
    fn hear(&mut self, sound: Sound, now: Instant) -> Option<Value> {
        self.misses = if sound == Sound::NotMusic { self.misses + 1 } else { 0 };
        if let Sound::Song(tempo, end) = sound {
            self.on = true;
            let since = |tempo: Tempo| (tempo.since_beat + now.saturating_duration_since(end)).as_millis() as u64;
            return Some(json!({ "playing": true, "bpm": tempo.map(|t| t.bpm), "sinceBeatMs": tempo.map(since) }));
        }
        let over = sound == Sound::Nothing || self.misses >= MISSES;
        (over && std::mem::take(&mut self.on)).then(|| json!({ "playing": false, "bpm": null, "sinceBeatMs": null }))
    }
}

fn wanted(store: &ConfigStore) -> bool {
    listen::deaf(store).is_none() && store.get(CFG_DANCE).and_then(|v| v.as_bool()).unwrap_or(true)
}

/// Players that do not answer the system (a browser on a Mac) still name the video in their window.
async fn someone_plays() -> bool {
    if media::is_playing().await {
        return true;
    }
    let focused = tokio::task::spawn_blocking(active_window::look_now).await;
    crate::modules::vision::is_watching(focused.ok().flatten().as_ref())
}

async fn listen_once(store: &ConfigStore) -> Sound {
    if !wanted(store) {
        return Sound::Nothing;
    }
    let Some((samples, end)) = recorder::unbroken(BEAT_WINDOW) else { return Sound::Nothing };
    let latest = samples.len().saturating_sub(MUSIC_WINDOW);
    if samples.len() < LEAST || listen::is_silence(&samples[samples.len() - LEAST..]) || !someone_plays().await {
        return Sound::Nothing;
    }
    let Some(data_dir) = listen::data_dir() else { return Sound::Nothing };
    let judged = tokio::task::spawn_blocking(move || {
        sound_class::classify(&data_dir, &samples[latest..]).map(|scores| {
            log::debug!("[computer audio] music {:.2}, speech {:.2}", scores.music, scores.speech_peak);
            if is_song(scores) { Sound::Song(tempo::find(&samples), end) } else { Sound::NotMusic }
        })
    });
    match judged.await.map_err(|e| e.to_string()).and_then(|sound| sound) {
        Ok(sound) => sound,
        Err(error) => {
            log::warn!("[computer audio] no dancing, the classifier failed: {error}");
            Sound::Nothing
        }
    }
}

pub(super) fn spawn(store: Arc<ConfigStore>) {
    tauri::async_runtime::spawn(async move {
        let mut shutdown = crate::shutdown::subscribe();
        let mut dance = Dance::default();
        loop {
            tokio::select! {
                _ = crate::shutdown::until_triggered(&mut shutdown) => break,
                _ = tokio::time::sleep(TICK) => {}
            }
            // Where her voice cannot be left out of the recording there is nothing to judge while she talks.
            if !capture::LEAVES_MIKA_OUT && own_voice::audible(Instant::now()) {
                continue;
            }
            let was_on = dance.on;
            let sound = listen_once(&store).await;
            if let Some(told) = dance.hear(sound, Instant::now()) {
                if dance.on != was_on {
                    log::info!("[computer audio] {}", if dance.on { "a song is playing: she dances" } else { "the song is over" });
                }
                bus().publish(EventKey::SongBeat, told);
            }
        }
    });
}

#[cfg(test)]
mod tests;
