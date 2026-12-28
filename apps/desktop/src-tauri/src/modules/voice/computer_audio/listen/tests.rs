//! Real recordings through the bundled classifier. The speech-to-text is set to the browser's, which Rust
//! refuses without touching the network: what matters here is whether it was asked.

use std::path::Path;

use serde_json::json;

use super::*;

struct TempDir(PathBuf);

impl TempDir {
    fn new(name: &str) -> Self {
        let path = std::env::temp_dir().join(format!("mika-computer-audio-{name}-{}", std::process::id()));
        std::fs::create_dir_all(&path).unwrap();
        Self(path)
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn store(dir: &TempDir) -> ConfigStore {
    let store = ConfigStore::open(&dir.0, crate::config::schemas::registry()).unwrap();
    store.set("voice.asrProvider", json!("browser")).unwrap();
    store
}

fn fixture(name: &str) -> Vec<f32> {
    let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../e2e/fixtures/voice").join(name);
    let mut reader = hound::WavReader::open(&path).unwrap_or_else(|e| panic!("{path:?}: {e}"));
    reader.samples::<i16>().map(|s| f32::from(s.unwrap()) / 32_768.0).collect()
}

#[tokio::test]
async fn someone_talking_is_named_and_goes_to_the_speech_to_text() {
    let dir = TempDir::new("speech");
    let heard = understand(&store(&dir), dir.0.clone(), fixture("fala-usuario-pt-br.wav"), || None).await.unwrap();
    assert!(heard.sounds.first() == Some(&"Speech") && !heard.through_music, "{heard:?}");
    assert!(matches!(heard.words, Some(Err(_))), "a speech-to-text that fails is told, not read as silence: {heard:?}");
}

/// Unlike the microphone, where a chorus must not become the owner's words, here the lyrics are the answer.
#[tokio::test]
async fn a_sung_chorus_is_music_and_its_lyrics_are_asked_for() {
    let dir = TempDir::new("song");
    let heard = understand(&store(&dir), dir.0.clone(), fixture("music/refrao-yeah-en.wav"), || None).await.unwrap();
    assert!(heard.words.is_some() && heard.through_music, "{heard:?}");
}

#[tokio::test]
async fn a_sound_that_is_neither_voice_nor_music_wakes_no_speech_to_text() {
    let dir = TempDir::new("fan");
    let heard = understand(&store(&dir), dir.0.clone(), fixture("noise/fan-room-tone.wav"), || None).await.unwrap();
    assert!(!heard.sounds.is_empty() && heard.words.is_none(), "{heard:?}");
}

#[tokio::test]
async fn a_quiet_computer_is_silence_and_wakes_no_model() {
    let dir = TempDir::new("silence");
    for samples in [vec![], vec![0.0; 16_000], vec![0.001; 16_000]] {
        assert_eq!(understand(&store(&dir), dir.0.clone(), samples, || None).await, Err(Deaf::Silence));
    }
}

#[tokio::test]
async fn off_by_default_and_says_so() {
    let dir = TempDir::new("off");
    assert_eq!(heard(&store(&dir), Duration::from_secs(30)).await, Err(Deaf::Off));
}

#[tokio::test]
async fn paused_while_she_was_still_listening_nothing_goes_to_the_speech_to_text() {
    let dir = TempDir::new("paused");
    let heard = understand(&store(&dir), dir.0.clone(), fixture("fala-usuario-pt-br.wav"), || Some(Deaf::Paused)).await;
    assert_eq!(heard, Err(Deaf::Paused));
}
