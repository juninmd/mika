//! The gate on real fixtures with the bundled YAMNet: songs are dropped, a voice is kept.

use std::path::{Path, PathBuf};

use serde_json::json;

use crate::config::store::ConfigStore;

use super::rejects;

struct TempDir(PathBuf);

impl TempDir {
    fn new() -> Self {
        use std::sync::atomic::{AtomicU32, Ordering};
        static COUNTER: AtomicU32 = AtomicU32::new(0);
        let unique = COUNTER.fetch_add(1, Ordering::Relaxed);
        let path = std::env::temp_dir().join(format!("mika-music-gate-{}-{unique}", std::process::id()));
        std::fs::create_dir_all(&path).unwrap();
        Self(path)
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn fixture(name: &str) -> Vec<u8> {
    let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../e2e/fixtures/voice").join(name);
    let mut reader = hound::WavReader::open(&path).unwrap_or_else(|e| panic!("{path:?}: {e}"));
    assert_eq!(reader.spec().sample_rate, 16_000);
    reader.samples::<i16>().flat_map(|s| s.unwrap().to_le_bytes()).collect()
}

async fn gate(file: &str, music_filter: Option<bool>) -> bool {
    let dir = TempDir::new();
    let store = ConfigStore::open(&dir.0, crate::config::schemas::registry()).unwrap();
    if let Some(on) = music_filter {
        store.set("voice.musicFilter", json!(on)).unwrap();
    }
    rejects(&store, &dir.0, "audio/pcm;rate=16000", &fixture(file)).await
}

/// The reported bug: a sung "Yeah, oh" became the user's message. Same for a chorus in French.
#[tokio::test]
async fn a_sung_chorus_is_music() {
    for file in ["music/refrao-yeah-en.wav", "music/refrao-fr.wav"] {
        assert!(gate(file, None).await, "{file} devia ser barrado");
    }
}

#[tokio::test]
async fn a_voice_is_kept_alone_or_over_music() {
    for file in ["music/fala-sobre-musica.wav", "fala-usuario-pt-br.wav", "noise/quiet-speech-with-fan.wav"] {
        assert!(!gate(file, None).await, "{file} é fala");
    }
}

#[tokio::test]
async fn turning_the_filter_off_lets_music_through() {
    assert!(!gate("music/refrao-yeah-en.wav", Some(false)).await);
}
