//! Fachada do provedor Kokoro: a voz Dora (`pf_dora`), feminina, em português do Brasil.
//!
//! O provedor esteve fora do app porque a fonemização vinha do eSpeak NG (GPL). [`phonemes`] é a
//! substituta própria; o modelo (Apache-2.0) roda no ONNX Runtime que o app já tem, nos três sistemas.

mod assets;
mod model;
mod phonemes;
mod vocab;

use std::path::PathBuf;

use crate::config::store::ConfigStore;
use crate::modules::voice::tts::abort_registry::CancelHandle;
use crate::modules::voice::tts::providers::local_speech;

pub(crate) use model::{evict_if_idle, status};

const ENGINE: &str = "Kokoro";

pub struct KokoroOptions {
    pub speed: f32,
    pub language: String,
    pub cache_dir: PathBuf,
}

/// Corta os fonemas para caber no contexto do modelo: na última pausa que cabe, senão entre palavras.
fn split_for_context(phonemes: &str, max: usize) -> Vec<&str> {
    let mut out = Vec::new();
    let mut rest = phonemes.trim();
    while let Some((limit, _)) = rest.char_indices().nth(max) {
        let head = &rest[..limit];
        let pause = head.rfind(['.', '!', '?', ';', ':', ',']).map(|at| at + 1);
        let cut = pause.or_else(|| head.rfind(' ')).filter(|at| *at > 0).unwrap_or(limit);
        out.push(rest[..cut].trim());
        rest = rest[cut..].trim_start();
    }
    if !rest.is_empty() {
        out.push(rest);
    }
    out
}

/// Gera WAV PCM16 mono a 24 kHz.
pub async fn generate(text: &str, opts: &KokoroOptions, store: &ConfigStore, cancel: &CancelHandle) -> Result<Vec<u8>, String> {
    let locale = local_speech::ui_locale(store);
    let text = local_speech::portuguese_text(text, &opts.language, ENGINE, &locale)?;
    let phonemes = vocab::split_tilde(&phonemes::phonemize(&text));
    let chunks: Vec<Vec<i64>> =
        split_for_context(&phonemes, vocab::MAX_SYMBOLS).into_iter().map(vocab::ids).filter(|ids| !ids.is_empty()).collect();
    let files = assets::ensure_files(&opts.cache_dir, store, &locale).await?;
    let samples = model::synthesize(files, chunks, opts.speed, cancel.clone())
        .await
        .map_err(|detail| local_speech::synthesis_error(ENGINE, &locale, detail))?;
    local_speech::wav(&samples, model::SAMPLE_RATE, ENGINE, &locale)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::modules::voice::tts::providers::test_support::{cancel_handle, offline_store, real_speech_store, report_speed};

    /// Passar do contexto derruba a síntese inteira; cortar no meio de uma palavra a estraga.
    #[test]
    fn long_text_is_cut_at_pauses_then_at_words_and_loses_nothing() {
        assert_eq!(split_for_context("aa bb. cc dd", 8), ["aa bb.", "cc dd"]);
        assert_eq!(split_for_context("aa bb cc", 5), ["aa", "bb cc"]);
        assert_eq!(split_for_context("ʃʃʃʃʃʃ", 4), ["ʃʃʃʃ", "ʃʃ"]);
        assert_eq!(split_for_context(" ", 4), Vec::<&str>::new());
    }

    #[tokio::test]
    async fn portuguese_reaches_the_download_and_other_languages_do_not() {
        let (store, dir) = offline_store("kokoro");
        for (language, expected) in [("pt", "offline"), ("en", "português")] {
            let opts = KokoroOptions { speed: 1.0, language: language.into(), cache_dir: dir.clone() };
            let error = generate("oi", &opts, &store, &cancel_handle()).await.unwrap_err();
            assert!(error.to_lowercase().contains(expected), "{language}: {error}");
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Smoke REAL, manual: baixa o modelo, fala e mede.
    ///   MIKA_VOICES_DIR=/cache cargo test --release --lib kokoro -- --ignored --nocapture
    #[tokio::test]
    #[ignore = "baixa o Kokoro e sintetiza de verdade"]
    async fn the_real_dora_speaks() {
        let (store, dir) = real_speech_store();
        report_speed("kokoro-dora", &dir, |text| {
            let (opts, store) = (KokoroOptions { speed: 1.0, language: "pt".into(), cache_dir: dir.clone() }, &store);
            async move { generate(text, &opts, store, &cancel_handle()).await }
        })
        .await;
    }
}
