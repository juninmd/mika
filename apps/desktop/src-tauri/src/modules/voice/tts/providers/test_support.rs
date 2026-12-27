//! Apoio dos testes de Pocket TTS e Kokoro: store temporário e a medição das vozes reais.

use std::future::Future;
use std::path::{Path, PathBuf};
use std::time::Instant;

use crate::config::registry::{Namespace, SchemaRegistry};
use crate::config::schema::boolean;
use crate::config::store::ConfigStore;
use crate::modules::voice::tts::abort_registry::{AbortRegistry, CancelHandle};

pub fn cancel_handle() -> CancelHandle {
    Box::leak(Box::new(AbortRegistry::new())).register_active().handle()
}

fn store(dir: &Path, offline: bool) -> ConfigStore {
    std::fs::create_dir_all(dir).unwrap();
    let fields = vec![boolean("offlineMode", offline), boolean("screenCapture", false)];
    ConfigStore::open(dir, SchemaRegistry::new(vec![Namespace { name: "privacy", fields }])).unwrap()
}

/// Modo offline prova, sem rede, que o caminho chegou ao download real do modelo.
pub fn offline_store(name: &str) -> (ConfigStore, PathBuf) {
    let dir = std::env::temp_dir().join(format!("mika-{name}-{}", std::process::id()));
    (store(&dir, true), dir)
}

/// `MIKA_VOICES_DIR` guarda os modelos entre rodadas e recebe os WAVs.
pub fn real_speech_store() -> (ConfigStore, PathBuf) {
    let dir = std::env::var("MIKA_VOICES_DIR").map_or_else(|_| std::env::temp_dir().join("mika-real-voices"), PathBuf::from);
    (store(&dir, false), dir)
}

/// Fala duas vezes (a primeira carrega o modelo), grava o WAV da segunda e exige voz audível.
pub async fn report_speed<'a, F, Fut>(name: &str, dir: &Path, speak: F)
where
    F: Fn(&'a str) -> Fut,
    Fut: Future<Output = Result<Vec<u8>, String>>,
{
    speak("Oi!").await.expect("primeira síntese");
    let started = Instant::now();
    let wav = speak("Prontinho! A calculadora está aberta e o volume baixou para 30%.").await.expect("síntese");
    let elapsed = started.elapsed().as_secs_f32();
    std::fs::write(dir.join(format!("{name}.wav")), &wav).unwrap();
    let mut reader = hound::WavReader::new(std::io::Cursor::new(wav)).expect("WAV válido");
    let rate = reader.spec().sample_rate as f32;
    let samples: Vec<f32> = reader.samples::<i16>().map(|s| f32::from(s.expect("amostra")) / 32768.0).collect();
    let seconds = samples.len() as f32 / rate;
    let rms = (samples.iter().map(|x| x * x).sum::<f32>() / samples.len() as f32).sqrt();
    println!("{name}: {seconds:.1} s de áudio em {elapsed:.1} s ({:.1}x o tempo real)", seconds / elapsed);
    assert!((2.0..12.0).contains(&seconds), "{name}: duração implausível {seconds:.1} s");
    assert!((0.01..0.5).contains(&rms), "{name}: volume implausível, RMS {rms:.4}");
}
