//! Fachada do provedor Pocket TTS (Kyutai): voz neural local em português, em Rust puro (`ptts`), só
//! no processador, igual no Windows, no Linux e no macOS.
//!
//! Nada é embarcado: pesos, tokenizador e a voz escolhida vêm do Hugging Face na primeira fala, da
//! revisão fixa do [`catalog`] e com o hash conferido. O modelo fica vivo entre as falas e sai da
//! memória quando ocioso, como o Supertonic.

pub mod catalog;
mod engine;
mod voice_state;

use std::path::{Path, PathBuf};
use std::sync::Arc;

use tokio::sync::Mutex;

use crate::config::store::ConfigStore;
use crate::modules::inference::{evict_async_if_idle, status_of_async, Lease, ModelStatus};
use crate::modules::settings::tf;
use crate::modules::voice::tts::abort_registry::CancelHandle;
use crate::modules::voice::tts::providers::{local_speech, pinned_file};

use catalog::{FileSpec, PocketModel, PocketVoice};
use engine::Engine;
use voice_state::VoiceState;

pub use catalog::{DEFAULT_MODEL, DEFAULT_VOICE};

const ENGINE: &str = "Pocket TTS";

pub struct PocketOptions {
    pub model: String,
    pub voice: String,
    pub language: String,
    pub cache_dir: PathBuf,
}

struct Loaded {
    model: &'static str,
    voice_key: &'static str,
    engine: Arc<Engine>,
    voice: Arc<VoiceState>,
}

static SHARED: Mutex<Option<Loaded>> = Mutex::const_new(None);
static LEASE: Lease = Lease::new();

pub(crate) fn evict_if_idle(max_idle: std::time::Duration, now_ms: u64) -> bool {
    evict_async_if_idle(&SHARED, &LEASE, max_idle, now_ms)
}

pub(crate) fn status(now_ms: u64) -> ModelStatus {
    status_of_async("pocket", &SHARED, &LEASE, now_ms)
}

async fn ensure_file(model: &PocketModel, file: &FileSpec, dir: &Path, store: &ConfigStore, locale: &str) -> Result<PathBuf, String> {
    let target = dir.join(&file.name);
    let pinned = pinned_file::PinnedFile { url: model.url(file), target: &target, integrity: file.integrity, purpose: "pocket-tts", token: "" };
    pinned_file::ensure(&pinned, store).await.map_err(|error| error.message(ENGINE, &file.name, locale))?;
    Ok(target)
}

async fn blocking<T: Send + 'static>(locale: &str, load: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    let result = tokio::task::spawn_blocking(load).await.unwrap_or_else(|e| Err(e.to_string()));
    result.map_err(|detail| local_speech::load_error(ENGINE, locale, detail))
}

/// O modelo e a voz pedidos. Trocar só a voz não recarrega o modelo; trocar o modelo solta o antigo
/// antes de carregar o novo, para não ter os dois na memória.
async fn loaded(
    model: &'static PocketModel,
    voice: &'static PocketVoice,
    dir: &Path,
    store: &ConfigStore,
    locale: &str,
) -> Result<(Arc<Engine>, Arc<VoiceState>), String> {
    let mut shared = SHARED.lock().await;
    LEASE.touch();
    if let Some(current) = shared.as_ref().filter(|current| current.model == model.key && current.voice_key == voice.key) {
        return Ok((Arc::clone(&current.engine), Arc::clone(&current.voice)));
    }
    let weights = ensure_file(model, &model.weights(), dir, store, locale).await?;
    let tokenizer = ensure_file(model, &model.tokenizer(), dir, store, locale).await?;
    let voice_file = ensure_file(model, &voice.file(), dir, store, locale).await?;
    let layers = model.layers;
    let state = Arc::new(blocking(locale, move || voice_state::read(&voice_file, layers)).await?);
    let reusable = shared.take().filter(|current| current.model == model.key).map(|current| current.engine);
    let engine = match reusable {
        Some(engine) => engine,
        None => Arc::new(blocking(locale, move || Engine::load(&weights, &tokenizer, layers)).await?),
    };
    *shared = Some(Loaded { model: model.key, voice_key: voice.key, engine: Arc::clone(&engine), voice: Arc::clone(&state) });
    Ok((engine, state))
}

/// Gera WAV PCM16 mono. Texto, idioma, modelo e voz são conferidos antes de qualquer download.
pub async fn generate(text: &str, opts: &PocketOptions, store: &ConfigStore, cancel: &CancelHandle) -> Result<Vec<u8>, String> {
    let locale = local_speech::ui_locale(store);
    let text = local_speech::portuguese_text(text, &opts.language, ENGINE, &locale)?;
    let missing = |key: &str| tf("voice.tts.localModel.notInCatalog", &locale, &[("engine", ENGINE), ("key", key)]);
    let model = catalog::model(opts.model.trim()).ok_or_else(|| missing(&opts.model))?;
    let voice = model.voice(opts.voice.trim()).ok_or_else(|| missing(&opts.voice))?;
    let dir = opts.cache_dir.join("pocket").join(model.key);
    let (engine, state) = loaded(model, voice, &dir, store, &locale).await?;
    let (sample_rate, cancel) = (engine.sample_rate(), cancel.clone());
    let samples = tokio::task::spawn_blocking(move || engine.speak(&state, &text, &cancel))
        .await
        .unwrap_or_else(|e| Err(e.to_string()))
        .map_err(|detail| local_speech::synthesis_error(ENGINE, &locale, detail))?;
    local_speech::wav(&samples, sample_rate, ENGINE, &locale)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::modules::voice::tts::providers::test_support::{cancel_handle, offline_store, real_speech_store, report_speed};

    fn options(model: &str, voice: &str, dir: &Path) -> PocketOptions {
        PocketOptions { model: model.into(), voice: voice.into(), language: "pt".into(), cache_dir: dir.to_path_buf() }
    }

    /// Modelo ou voz desconhecidos param no catálogo; os conhecidos chegam ao download (que o modo
    /// offline recusa). Nenhum caminho troca a voz escolhida por outra em silêncio.
    #[tokio::test]
    async fn only_catalog_voices_reach_the_download() {
        let (store, dir) = offline_store("pocket-catalog");
        for (model, voice, expected) in
            [("inventado", "vera", "inventado"), (DEFAULT_MODEL, "clone", "clone"), (DEFAULT_MODEL, "eve", "offline"), ("portuguese_24l", "anna", "offline")]
        {
            let error = generate("oi", &options(model, voice, &dir), &store, &cancel_handle()).await.unwrap_err();
            assert!(error.to_lowercase().contains(expected), "{model}/{voice}: {error}");
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Smoke REAL, manual: baixa os modelos, fala com cada voz e mede.
    ///   MIKA_VOICES_DIR=/cache cargo test --release --lib pocket -- --ignored --nocapture
    #[tokio::test]
    #[ignore = "baixa os modelos do Pocket TTS e sintetiza de verdade"]
    async fn real_voices_speak() {
        let (store, dir) = real_speech_store();
        for model in &catalog::MODELS {
            for voice in &model.voices {
                let name = format!("pocket-{}-{}", model.key, voice.key);
                report_speed(&name, &dir, |text| {
                    let (opts, store) = (options(model.key, voice.key, &dir), &store);
                    async move { generate(text, &opts, store, &cancel_handle()).await }
                })
                .await;
            }
        }
    }
}
