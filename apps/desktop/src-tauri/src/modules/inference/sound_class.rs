//! YAMNet (Google, Apache-2.0; ONNX conversion `zeropointnine/yamnet-onnx` at revision
//! `ac2ca3bd45d12ec1f19f1144205ea529b4e9dedf`) over `ort`: how much of a clip is speech and how much
//! is music, from the raw 16 kHz waveform (the graph does its own log-mel).
//!
//! Why a classifier and not one more threshold: sung vocals are voiced, periodic and low-band, so
//! Silero and `speech_gate.rs` take a chorus for a person talking. Measured on 64 GTZAN clips (8
//! genres) and 81 FLEURS/fixture utterances (pt, en, es, ja), alone and under music at -10/-15 dB:
//! the rule in `voice/music_gate.rs` dropped 62 of 64 songs and none of the 162 utterances. Energy,
//! low-energy ratio and pitch stability overlapped completely. Synthetic keyboard clicks also score
//! as music and mask a voice under them, so the gate defers to the typing detector (`transcribe.rs`).
//!
//! Bundled like Silero (16 MB, checked by SHA-256 before filling the cache); one session per process.

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use ort::session::Session;
use ort::value::Tensor;

use super::accel::Model;

const MODEL_BYTES: &[u8] = include_bytes!("../../../models/yamnet.onnx");
const MODEL_SHA256: &str = "1510041dce24a2e9e84ec546807ac408ae496da6d1ed41bc3ccba649623f8e19";
const MODEL_FILE: &str = "yamnet.onnx";

/// Rows of `yamnet_class_map.csv` (AudioSet ontology).
const SPEECH: usize = 0;
const MUSIC: usize = 132;
const CLASSES: usize = 521;
/// `display_name` of `yamnet_class_map.csv`, one per line, in the order of the model's output.
const CLASS_NAMES: &str = include_str!("../../../models/yamnet_classes.txt");

/// Over the clip's 0.96 s patches: the clearest `Speech` patch (one spoken word is enough) and the
/// mean `Music` (a song fills the whole clip).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Scores {
    pub speech_peak: f32,
    pub music: f32,
}

pub fn model_path(data_dir: &Path) -> PathBuf {
    data_dir.join("yamnet-cache").join(MODEL_FILE)
}

/// Writes the bundled model to the cache once; a file with another digest is replaced.
pub fn ensure_model(data_dir: &Path) -> Result<PathBuf, String> {
    static CACHE_LOCK: Mutex<()> = Mutex::new(());
    let _guard = CACHE_LOCK.lock().map_err(|e| e.to_string())?;
    let path = model_path(data_dir);
    if crate::modules::desktop::file_matches_sha256(&path, MODEL_SHA256) {
        return Ok(path);
    }
    crate::modules::desktop::ensure_parent_dir(&path)?;
    crate::modules::desktop::write_model_file_atomic(&path, MODEL_BYTES)?;
    Ok(path)
}

fn session(data_dir: &Path) -> Result<Arc<Mutex<Session>>, String> {
    static SESSION: Mutex<Option<Arc<Mutex<Session>>>> = Mutex::new(None);
    let mut cache = SESSION.lock().map_err(|_| "cache da sessão do YAMNet envenenado".to_string())?;
    if let Some(session) = cache.as_ref() {
        return Ok(Arc::clone(session));
    }
    let path = ensure_model(data_dir)?;
    // ~10 ms for a 4 s clip on one core: GPU would only add copies.
    let (session, _) = super::session::load(Model::Yamnet, &path, Some(1)).map_err(|e| format!("ort não carregou o YAMNet: {e}"))?;
    let session = Arc::new(Mutex::new(session));
    *cache = Some(Arc::clone(&session));
    Ok(session)
}

/// Synchronous like `Session::run`: async callers wrap it in `spawn_blocking`.
pub fn classify(data_dir: &Path, samples_16k: &[f32]) -> Result<Scores, String> {
    scores(&run(data_dir, samples_16k)?)
}

/// Every sound above `floor` in some patch, the clearest first: a shot lasts one patch, a song all of them.
pub fn name_sounds(data_dir: &Path, samples_16k: &[f32], floor: f32) -> Result<Vec<(&'static str, f32)>, String> {
    named(&run(data_dir, samples_16k)?, floor)
}

fn run(data_dir: &Path, samples_16k: &[f32]) -> Result<Vec<f32>, String> {
    if samples_16k.is_empty() {
        return Err("YAMNet sem áudio".into());
    }
    let session = session(data_dir)?;
    let mut session = session.lock().map_err(|_| "sessão do YAMNet envenenada".to_string())?;
    let input = Tensor::from_array(([samples_16k.len()], samples_16k.to_vec())).map_err(|e| e.to_string())?;
    let outputs = session.run(ort::inputs!["waveform" => input]).map_err(|e| format!("inferência do YAMNet falhou: {e}"))?;
    let (_, data) = outputs["output_0"].try_extract_tensor::<f32>().map_err(|e| e.to_string())?;
    Ok(data.to_vec())
}

fn patches(data: &[f32]) -> Result<usize, String> {
    match data.len() / CLASSES {
        patches if patches > 0 && data.len() % CLASSES == 0 => Ok(patches),
        _ => Err(format!("YAMNet devolveu {} valores, esperado múltiplo de {CLASSES}", data.len())),
    }
}

fn named(data: &[f32], floor: f32) -> Result<Vec<(&'static str, f32)>, String> {
    patches(data)?;
    let peak = |class: usize| data.chunks_exact(CLASSES).map(|row| row[class]).fold(0.0, f32::max);
    let mut sounds: Vec<_> = CLASS_NAMES.lines().enumerate().map(|(class, name)| (name, peak(class))).filter(|(_, score)| *score >= floor).collect();
    sounds.sort_by(|a, b| b.1.total_cmp(&a.1));
    Ok(sounds)
}

fn scores(data: &[f32]) -> Result<Scores, String> {
    let patches = patches(data)?;
    let column = |class: usize| data.chunks_exact(CLASSES).map(move |row| row[class]);
    Ok(Scores {
        speech_peak: column(SPEECH).fold(0.0, f32::max),
        music: column(MUSIC).sum::<f32>() / patches as f32,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bundled_model_matches_the_pinned_digest() {
        assert_eq!(crate::modules::desktop::sha256_hex(MODEL_BYTES), MODEL_SHA256);
    }

    #[test]
    fn speech_is_the_clearest_patch_and_music_the_mean() {
        let mut data = vec![0.0f32; CLASSES * 2];
        (data[SPEECH], data[MUSIC]) = (0.2, 1.0);
        (data[CLASSES + SPEECH], data[CLASSES + MUSIC]) = (0.4, 0.5);
        let result = scores(&data).unwrap();
        assert!((result.speech_peak - 0.4).abs() < 1e-6 && (result.music - 0.75).abs() < 1e-6, "{result:?}");
        assert!(scores(&data[..CLASSES - 1]).is_err(), "saída truncada é erro, não zero");
    }

    #[test]
    fn a_sound_of_one_patch_is_named_and_the_clearest_comes_first() {
        let mut data = vec![0.0f32; CLASSES * 3];
        (data[SPEECH], data[CLASSES + MUSIC], data[2 * CLASSES + 1]) = (0.4, 0.9, 0.1);
        assert_eq!(named(&data, 0.3).unwrap(), vec![("Music", 0.9), ("Speech", 0.4)]);
        assert_eq!(CLASS_NAMES.lines().count(), CLASSES, "a missing line would shift every name after it");
    }
}
