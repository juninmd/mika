//! What the last seconds of the computer's sound are: which sounds, and which words.

use std::path::PathBuf;
use std::sync::OnceLock;
use std::time::Duration;

use super::super::transcribe::{transcribe_as_asked, TranscribeRequest};
use super::{enabled, recorder, SAMPLE_RATE};
use crate::config::store::ConfigStore;
use crate::modules::inference::sound_class;
use crate::modules::privacy::senses;

/// A sound that the classifier is less sure of than this is a guess.
const SURE: f32 = 0.3;
const MAX_SOUNDS: usize = 6;
/// Below this nobody hears it either: a player that is paused still sends a noise floor.
const SILENCE_PEAK: f32 = 0.003;

const VOICES: [&str; 9] =
    ["Speech", "Child speech, kid speaking", "Conversation", "Narration, monologue", "Speech synthesizer", "Singing", "Rapping", "Vocal music", "Shout"];

static DATA_DIR: OnceLock<PathBuf> = OnceLock::new();

pub(super) fn arm(data_dir: PathBuf) {
    DATA_DIR.get_or_init(|| data_dir);
}

#[derive(Debug, Clone, PartialEq)]
pub(crate) struct Heard {
    pub(crate) seconds: usize,
    /// The clearest first, in English, as the classifier names them ("Speech", "Gunshot, gunfire").
    pub(crate) sounds: Vec<&'static str>,
    /// What was said or sung. `None`: nobody.
    pub(crate) words: Option<Result<String, String>>,
    /// Only music was recognised. The classifier does not tell a singer from the instruments, so the words may
    /// be misheard, or not be there at all.
    pub(crate) through_music: bool,
}

/// Why there is nothing to tell.
#[derive(Debug, Clone, PartialEq)]
pub(crate) enum Deaf {
    Off,
    Paused,
    PrivateApp,
    Broken(String),
    /// Not open yet: on a Mac, the system is waiting for the owner's permission.
    Opening,
    Silence,
}

pub(super) fn data_dir() -> Option<PathBuf> {
    DATA_DIR.get().cloned()
}

pub(super) fn deaf(store: &ConfigStore) -> Option<Deaf> {
    if !enabled(store) {
        return Some(Deaf::Off);
    }
    if senses::paused() {
        return Some(Deaf::Paused);
    }
    if recorder::is_private() {
        return Some(Deaf::PrivateApp);
    }
    if let Some(problem) = recorder::problem() {
        return Some(Deaf::Broken(problem));
    }
    (!recorder::is_open()).then_some(Deaf::Opening)
}

pub(super) fn is_silence(samples: &[f32]) -> bool {
    samples.iter().all(|s| s.abs() < SILENCE_PEAK)
}

fn any_of(sounds: &[(&str, f32)], names: &[&str]) -> bool {
    sounds.iter().any(|(name, _)| names.contains(name))
}

/// Listens to the last `window` that the recorder kept.
pub(crate) async fn heard(store: &ConfigStore, window: Duration) -> Result<Heard, Deaf> {
    if let Some(reason) = deaf(store) {
        return Err(reason);
    }
    let data_dir = data_dir().ok_or_else(|| Deaf::Broken("the app has no data folder".into()))?;
    let heard = understand(store, data_dir, recorder::last(window), || deaf(store)).await?;
    deaf(store).map_or(Ok(heard), Err)
}

/// `deaf` is asked again before the sound leaves for the speech-to-text, which may be in the cloud: the owner can
/// have paused her meanwhile.
async fn understand(store: &ConfigStore, data_dir: PathBuf, samples: Vec<f32>, deaf: impl Fn() -> Option<Deaf>) -> Result<Heard, Deaf> {
    if is_silence(&samples) {
        return Err(Deaf::Silence);
    }
    let (classifier_dir, samples) = (data_dir.clone(), samples);
    let named = tokio::task::spawn_blocking(move || sound_class::name_sounds(&classifier_dir, &samples, SURE).map(|sounds| (sounds, samples))).await;
    let (mut sounds, samples) = named.map_err(|e| Deaf::Broken(e.to_string()))?.map_err(Deaf::Broken)?;
    // The pauses of a conversation score as "Silence" too: told first, it reads as if nothing played.
    let had_pauses = any_of(&sounds, &["Silence"]);
    sounds.retain(|(name, _)| *name != "Silence");
    if had_pauses && sounds.is_empty() {
        return Err(Deaf::Silence);
    }
    let through_music = !any_of(&sounds, &VOICES) && any_of(&sounds, &["Music"]);
    if let Some(reason) = deaf() {
        return Err(reason);
    }
    let words = if through_music || any_of(&sounds, &VOICES) { Some(transcribe(store, data_dir, &samples).await) } else { None };
    Ok(Heard {
        seconds: samples.len().div_ceil(SAMPLE_RATE),
        sounds: sounds.into_iter().take(MAX_SOUNDS).map(|(name, _)| name).collect(),
        words: words.filter(|words| words.as_ref().map_or(true, |text| !text.is_empty())),
        through_music,
    })
}

async fn transcribe(store: &ConfigStore, data_dir: PathBuf, samples: &[f32]) -> Result<String, String> {
    let audio = samples.iter().flat_map(|s| ((s.clamp(-1.0, 1.0) * f32::from(i16::MAX)) as i16).to_le_bytes()).collect();
    let request = TranscribeRequest { audio, mime_type: Some(format!("audio/pcm;rate={SAMPLE_RATE}")), language: None };
    let answer = transcribe_as_asked(store, data_dir, request).await;
    match answer["data"]["text"].as_str() {
        Some(text) => Ok(text.trim().to_string()),
        None => Err(answer["error"].as_str().unwrap_or("the speech-to-text did not answer").to_string()),
    }
}

#[cfg(test)]
mod tests;
