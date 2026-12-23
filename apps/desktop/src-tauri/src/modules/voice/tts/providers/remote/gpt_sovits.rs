//! GPT-SoVITS (`api_v2.py`, `POST /tts`): voice cloning that the user runs on their own PC. The
//! server clones the timbre of a short reference clip (`ref_audio_path`, a path on the server's own
//! disk) and its transcript (`prompt_text`). Success is a WAV body; failure is HTTP 400 with a JSON
//! `message`. No account and no per-character billing: nothing goes to `provider_billing`.
//!
//! **SSRF.** Same chokepoint as the OpenAI-compatible provider (`assert_user_endpoint_allowed`):
//! loopback goes straight through, any other host must be public.

use crate::config::store::ConfigStore;
use crate::modules::privacy::assert_user_endpoint_allowed;
use crate::modules::voice::tts::abort_registry::CancelHandle;

use super::http::{race_cancel, redact, request_client};

/// Languages `api_v2.py` accepts for `text_lang`/`prompt_lang` in every model version.
pub const GPT_SOVITS_LANGUAGES: &[&str] = &["auto", "zh", "en", "ja", "ko", "yue"];

#[derive(Clone)]
pub struct GptSovitsOptions {
    pub base_url: String,
    pub ref_audio_path: String,
    pub prompt_text: String,
    pub prompt_lang: String,
    pub text_lang: String,
    pub speed: f32,
    pub timeout_ms: u32,
}

impl Default for GptSovitsOptions {
    fn default() -> Self {
        Self {
            base_url: "http://127.0.0.1:9880".into(),
            ref_audio_path: String::new(),
            prompt_text: String::new(),
            prompt_lang: "auto".into(),
            text_lang: "auto".into(),
            speed: 1.0,
            // Local GPU inference of one sentence; a cold model takes longer than a cloud API.
            timeout_ms: 60_000,
        }
    }
}

impl GptSovitsOptions {
    pub fn from_config(store: &ConfigStore) -> Self {
        let d = Self::default();
        let text = |path: &str, fallback: &str| {
            store.get(path).and_then(|v| v.as_str().map(|s| s.trim().to_string())).filter(|s| !s.is_empty()).unwrap_or_else(|| fallback.to_string())
        };
        Self {
            base_url: text("voice.gptSovitsBaseUrl", &d.base_url),
            ref_audio_path: text("voice.gptSovitsRefAudioPath", ""),
            prompt_text: text("voice.gptSovitsPromptText", ""),
            prompt_lang: language(&text("voice.gptSovitsPromptLang", &d.prompt_lang)),
            text_lang: language(&text("voice.gptSovitsTextLang", &d.text_lang)),
            speed: store.get("voice.gptSovitsSpeed").and_then(|v| v.as_f64()).map_or(d.speed, |v| v.clamp(0.5, 2.0) as f32),
            timeout_ms: d.timeout_ms,
        }
    }
}

fn language(raw: &str) -> String {
    let lower = raw.to_lowercase();
    if GPT_SOVITS_LANGUAGES.contains(&lower.as_str()) { lower } else { "auto".into() }
}

/// The body `api_v2.py::TTS_Request` reads. `cut5` splits on punctuation, the server default.
fn request_body(text: &str, opts: &GptSovitsOptions) -> serde_json::Value {
    serde_json::json!({
        "text": text,
        "text_lang": opts.text_lang,
        "ref_audio_path": opts.ref_audio_path,
        "prompt_text": opts.prompt_text,
        "prompt_lang": opts.prompt_lang,
        "text_split_method": "cut5",
        "speed_factor": opts.speed,
        "media_type": "wav",
        "streaming_mode": false,
    })
}

/// `api_v2.py` answers 400 with `{"message": "..."}`; anything else is shown as the raw body.
fn server_message(body: &str) -> String {
    serde_json::from_str::<serde_json::Value>(body)
        .ok()
        .and_then(|v| v.get("message").and_then(|m| m.as_str()).map(str::to_string))
        .unwrap_or_else(|| body.chars().take(200).collect())
}

pub async fn generate(text: &str, opts: &GptSovitsOptions, store: &ConfigStore, cancel: &CancelHandle) -> Result<Vec<u8>, String> {
    if opts.ref_audio_path.is_empty() {
        return Err("GPT-SoVITS: escolha o áudio de referência (caminho no PC do servidor) antes de falar".into());
    }
    let url = format!("{}/tts", opts.base_url.trim_end_matches('/'));
    assert_user_endpoint_allowed(store, &url, "tts:gpt-sovits").map_err(redact)?;
    let request = request_client(opts.timeout_ms).post(&url).json(&request_body(text, opts));

    let res = race_cancel(request.send(), cancel)
        .await
        .ok_or_else(|| "cancelado".to_string())?
        .map_err(|e| redact(format!("GPT-SoVITS falhou (o servidor api_v2 está rodando?): {e}")))?;

    if !res.status().is_success() {
        let status = res.status().as_u16();
        let body = res.text().await.unwrap_or_default();
        return Err(redact(format!("GPT-SoVITS (HTTP {status}): {}", server_message(&body))));
    }
    let bytes = res.bytes().await.map_err(|e| redact(format!("GPT-SoVITS: leitura do áudio falhou: {e}")))?;
    Ok(bytes.to_vec())
}

#[cfg(test)]
#[path = "gpt_sovits_tests.rs"]
mod tests;
