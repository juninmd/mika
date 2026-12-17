//! Music never becomes a user turn: before the STT (local or cloud), a clip that the sound
//! classifier hears as music is dropped. The "Yeah." in the user's history was a chorus picked up by
//! the mic: sung vocals pass Silero and `speech_gate.rs` (voiced, periodic, low-band), and the STT
//! wrote down the word. A word filter only knew the languages it listed; this looks at the sound.
//!
//! Thresholds and dataset in `inference/sound_class.rs`. The rule needs BOTH low speech and high
//! music: a voice over a song keeps its speech score, and a clip that is neither stays with the VAD.
//! Any failure lets the clip through: losing what the user said is worse than answering a song.

use std::path::Path;

use crate::config::store::ConfigStore;
use crate::modules::inference::sound_class::{self, Scores};

use super::transcribe::{is_pcm16_mime, pcm_sample_rate, DEFAULT_PCM_SAMPLE_RATE};

const CFG_MUSIC_FILTER: &str = "voice.musicFilter";
/// No 0.96 s patch reaches this `Speech` score: nobody talks (voices over a song peaked >= 0.57).
const MAX_SPEECH_PEAK: f32 = 0.5;
/// Mean YAMNet `Music` above this: a song is playing (songs scored >= 0.52, speech <= 0.02).
const MIN_MUSIC: f32 = 0.5;

fn enabled(store: &ConfigStore) -> bool {
    store.get(CFG_MUSIC_FILTER).and_then(|v| v.as_bool()).unwrap_or(true)
}

fn is_music(scores: Scores) -> bool {
    scores.speech_peak < MAX_SPEECH_PEAK && scores.music > MIN_MUSIC
}

/// PCM16 LE bytes → samples in `[-1, 1]`, without the silent edges (the STT drops them too, and
/// silent patches would dilute the music score).
fn samples(pcm: &[u8]) -> Vec<f32> {
    let mut pcm16: Vec<i16> = pcm.chunks_exact(2).map(|b| i16::from_le_bytes([b[0], b[1]])).collect();
    super::stt_cleanup::trim_silence(&mut pcm16);
    pcm16.into_iter().map(|s| f32::from(s) / 32_768.0).collect()
}

/// `true` when this clip is music and must not be transcribed.
pub(super) async fn rejects(store: &ConfigStore, data_dir: &Path, mime_type: &str, pcm: &[u8]) -> bool {
    if !enabled(store) || !is_pcm16_mime(mime_type) || pcm_sample_rate(mime_type) != DEFAULT_PCM_SAMPLE_RATE {
        return false;
    }
    let (data_dir, samples) = (data_dir.to_path_buf(), samples(pcm));
    match tokio::task::spawn_blocking(move || sound_class::classify(&data_dir, &samples)).await {
        Ok(Ok(scores)) if is_music(scores) => {
            log::info!("[STT] trecho é música (fala {:.2}, música {:.2}): não vira turno", scores.speech_peak, scores.music);
            true
        }
        Ok(Ok(_)) => false,
        Ok(Err(e)) => {
            log::warn!("[STT] portão de música indisponível, trecho segue: {e}");
            false
        }
        Err(e) => {
            log::warn!("[STT] portão de música cancelado, trecho segue: {e}");
            false
        }
    }
}

#[cfg(test)]
mod tests;
