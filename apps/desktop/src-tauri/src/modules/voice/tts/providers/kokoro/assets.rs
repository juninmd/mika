//! Pesos do Kokoro v1.0 (ONNX, Apache-2.0) e a voz Dora, de revisão fixa e com SHA-256 conferido.
//!
//! O arquivo é o de precisão cheia: na CPU os de 8 bits levaram mais tempo que a própria fala, e o de
//! 16 bits estourou numa frase comum e devolveu só ruído (medido em 2026-12-27).

use std::path::{Path, PathBuf};

use crate::config::store::ConfigStore;
use crate::modules::voice::tts::providers::pinned_file::{self, Integrity, PinnedFile};

const BASE: &str = "https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/1939ad2a8e416c0acfeecc08a694d14ef25f2231";
const MODEL: (&str, &str) = ("onnx/model.onnx", "8fbea51ea711f2af382e88c833d9e288c6dc82ce5e98421ea61c058ce21a34cb");
const DORA: (&str, &str) = ("voices/pf_dora.bin", "3da7b5b2d91847ebf5646f57631af6ececae3c29a89cd300f06edf9aa6cfe9ee");

#[derive(Clone)]
pub(super) struct Files {
    pub model: PathBuf,
    pub voice: PathBuf,
}

async fn ensure((name, sha256): (&str, &'static str), dir: &Path, store: &ConfigStore, locale: &str) -> Result<PathBuf, String> {
    let target = dir.join(name);
    let pinned = PinnedFile { url: format!("{BASE}/{name}"), target: &target, integrity: Integrity::Sha256(sha256), purpose: "kokoro-tts", token: "" };
    pinned_file::ensure(&pinned, store).await.map_err(|error| error.message(super::ENGINE, name, locale))?;
    Ok(target)
}

pub(super) async fn ensure_files(cache_dir: &Path, store: &ConfigStore, locale: &str) -> Result<Files, String> {
    let dir = cache_dir.join("kokoro");
    Ok(Files { model: ensure(MODEL, &dir, store, locale).await?, voice: ensure(DORA, &dir, store, locale).await? })
}
