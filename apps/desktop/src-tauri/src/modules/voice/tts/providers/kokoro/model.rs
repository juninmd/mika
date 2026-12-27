//! Sessão ONNX do Kokoro: ids dos fonemas + estilo da voz + velocidade → forma de onda de 24 kHz.

use std::path::Path;
use std::sync::Arc;

use ort::session::Session;
use ort::value::Tensor;
use tokio::sync::Mutex;

use crate::modules::inference::accel::{self, Model};
use crate::modules::inference::session::{self, Device};
use crate::modules::inference::{evict_async_if_idle, status_of_async, Lease, ModelStatus};
use crate::modules::voice::tts::abort_registry::CancelHandle;

use super::assets::Files;
use super::vocab;

pub(super) const SAMPLE_RATE: u32 = 24_000;
const STYLE_DIM: usize = 256;

struct Loaded {
    session: std::sync::Mutex<Session>,
    /// Um estilo por tamanho de texto: `[MAX_SYMBOLS][STYLE_DIM]`.
    styles: Vec<f32>,
}

static SHARED: Mutex<Option<(Device, Arc<Loaded>)>> = Mutex::const_new(None);
static LEASE: Lease = Lease::new();

pub(crate) fn evict_if_idle(max_idle: std::time::Duration, now_ms: u64) -> bool {
    evict_async_if_idle(&SHARED, &LEASE, max_idle, now_ms)
}

pub(crate) fn status(now_ms: u64) -> ModelStatus {
    status_of_async("kokoro", &SHARED, &LEASE, now_ms)
}

fn read_styles(path: &Path) -> Result<Vec<f32>, String> {
    let bytes = std::fs::read(path).map_err(|e| e.to_string())?;
    if bytes.len() != vocab::MAX_SYMBOLS * STYLE_DIM * 4 {
        return Err(format!("voz com {} bytes", bytes.len()));
    }
    Ok(bytes.chunks_exact(4).map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]])).collect())
}

fn build(files: &Files) -> Result<(Device, Loaded), String> {
    let threads = crate::modules::system::governor::onnx_threads();
    let (session, plan) = session::load(Model::Kokoro, &files.model, Some(threads)).map_err(|e| e.to_string())?;
    Ok((plan.device, Loaded { session: std::sync::Mutex::new(session), styles: read_styles(&files.voice)? }))
}

async fn shared(files: Files) -> Result<Arc<Loaded>, String> {
    let mut shared = SHARED.lock().await;
    LEASE.touch();
    let device = accel::plan(Model::Kokoro).device;
    if let Some((_, loaded)) = shared.as_ref().filter(|(loaded_on, _)| *loaded_on == device) {
        return Ok(Arc::clone(loaded));
    }
    *shared = None;
    let (device, loaded) = tokio::task::spawn_blocking(move || build(&files)).await.map_err(|e| e.to_string())??;
    let loaded = Arc::new(loaded);
    *shared = Some((device, Arc::clone(&loaded)));
    Ok(loaded)
}

impl Loaded {
    fn run(&self, ids: &[i64], speed: f32) -> Result<Vec<f32>, String> {
        let input = vocab::with_edges(ids);
        let row = (ids.len() - 1) * STYLE_DIM;
        let style = self.styles[row..row + STYLE_DIM].to_vec();
        let tensors = ort::inputs![
            "input_ids" => Tensor::from_array(([1, input.len() as i64], input)).map_err(|e| e.to_string())?,
            "style" => Tensor::from_array(([1, STYLE_DIM as i64], style)).map_err(|e| e.to_string())?,
            "speed" => Tensor::from_array(([1i64], vec![speed])).map_err(|e| e.to_string())?,
        ];
        let mut session = self.session.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        let outputs = session.run(tensors).map_err(|e| e.to_string())?;
        let (_, wav) = outputs[0].try_extract_tensor::<f32>().map_err(|e| e.to_string())?;
        Ok(wav.to_vec())
    }
}

/// Uma rodada por trecho; `cancel` é checado entre elas porque o `run` não tem ponto de parada.
pub(super) async fn synthesize(files: Files, chunks: Vec<Vec<i64>>, speed: f32, cancel: CancelHandle) -> Result<Vec<f32>, String> {
    let loaded = shared(files).await?;
    let speak = move || {
        let mut pcm = Vec::new();
        for ids in &chunks {
            if cancel.is_cancelled() {
                return Err("TTS cancelled".to_string());
            }
            pcm.extend(loaded.run(ids, speed)?);
        }
        Ok(pcm)
    };
    tokio::task::spawn_blocking(speak).await.map_err(|e| e.to_string())?
}
