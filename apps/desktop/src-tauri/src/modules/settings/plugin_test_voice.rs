//! The `mika.voice` branch of `mika:plugin-test`: speech (TTS) and listening (STT).

use std::path::Path;

use base64::Engine as _;
use serde_json::{json, Value};

use super::plugin_test::{cfg_str, named_fail, named_ok};
use crate::config::store::ConfigStore;
use crate::modules::voice::transcribe;
use crate::modules::voice::tts::abort_registry;
use crate::modules::voice::tts::dispatch as tts_dispatch;
use crate::modules::voice::tts::state::TtsState;

const DEFAULT_WHISPER_MODEL: &str = "onnx-community/whisper-base";
const TTS_TEST_PHRASE_KEY: &str = "speech.voiceTest";
const STT_SAMPLE_RATE: u32 = 16_000;

/// One second of a quiet 220 Hz tone. Its only job is to make the engine load the weights and run:
/// silence would be trimmed, and a clip under 100 ms returns before the model is even opened.
fn probe_pcm() -> Vec<u8> {
    let step = std::f32::consts::TAU * 220.0 / STT_SAMPLE_RATE as f32;
    (0..STT_SAMPLE_RATE).flat_map(|i| (((i as f32 * step).sin() * 4_000.0) as i16).to_le_bytes()).collect()
}

/// Runs the engine the microphone uses, so a missing or broken model fails here and not mid-speech.
async fn test_local_stt(provider: &str, whisper_model: &str, data_dir: &Path) -> Value {
    let label = match provider {
        "nemotron" => "Nemotron".to_string(),
        "parakeet" => "Parakeet".to_string(),
        _ => format!("Whisper ({whisper_model})"),
    };
    match transcribe::transcribe_local(provider, whisper_model, data_dir.to_path_buf(), probe_pcm(), STT_SAMPLE_RATE, None).await {
        Ok(_) => named_ok(format!("{label} carregou e processou um áudio de teste nesta máquina.")),
        Err(error) => named_fail(format!("{label}: {error}")),
    }
}

/// `cache_dir` is the TTS cache, `<app_data>/supertonic`; the STT models live beside it.
pub(super) async fn test_stt_provider(store: &ConfigStore, cache_dir: &Path, combined: &Value) -> Value {
    let provider = cfg_str(combined, store, "asrProvider")
        .or_else(|| cfg_str(combined, store, "voice.asrProvider"))
        .unwrap_or_else(|| "nemotron".to_string());

    match provider.as_str() {
        "nemotron" | "parakeet" | "electron" | "local-whisper" => {
            let model = cfg_str(combined, store, "whisperModel")
                .or_else(|| cfg_str(combined, store, "voice.whisperModel"))
                .unwrap_or_else(|| DEFAULT_WHISPER_MODEL.to_string());
            test_local_stt(&provider, &model, cache_dir.parent().unwrap_or(cache_dir)).await
        }
        "browser" if crate::modules::privacy::is_offline_mode_enabled(store) => {
            named_fail("O reconhecimento pelo navegador precisa de internet, e o modo offline está ligado.".to_string())
        }
        // Only the window knows whether its webview ships the Web Speech API.
        "browser" if combined["browserRecognition"] == json!(false) => {
            named_fail("Esta janela não tem reconhecimento de fala do navegador. Escolha um motor local.".to_string())
        }
        "browser" => named_ok("O reconhecimento pelo navegador não usa modelo nem chave: confira falando no microfone.".to_string()),
        // `validate_credentials` devolve `None` para id que não seja de nuvem, e é ela quem sabe
        // endpoint e caminho de chave — esta tela nunca aprende a URL do provedor.
        other => match crate::modules::voice::stt_cloud::validate_credentials(store, other).await {
            Some(result) => result,
            None => named_fail(format!("Provedor STT \"{other}\" não reconhecido.")),
        },
    }
}

/// ElevenLabs falls back to the local voice (WAV) when the key, quota or voice is refused; the audio
/// plays either way, but the provider under test did not pass.
pub(super) fn tts_verdict(provider: &str, mime_type: &str) -> (bool, String) {
    match provider {
        "supertonic" | "phonon" | "piper" | "pocket" | "kokoro" => (true, format!("Voz local ({provider}) gerada com sucesso, tudo rodando na sua máquina!")),
        "elevenlabs" if mime_type != "audio/mpeg" => (
            false,
            "O ElevenLabs não gerou a voz (chave, cota ou voz do plano). O que você ouviu foi a voz local reserva.".to_string(),
        ),
        _ => (true, format!("Voz gerada com sucesso por {provider}, na nuvem.")),
    }
}

pub(super) async fn test_tts_connection(store: &ConfigStore, cache_dir: &Path, combined: &Value) -> Value {
    let provider = cfg_str(combined, store, "voice.ttsProvider")
        .or_else(|| cfg_str(combined, store, "ttsProvider"))
        .unwrap_or_else(|| "supertonic".to_string());

    // Igual ao TS: `system` é um provedor real (fala silenciada de propósito), não um corte.
    if provider == "system" {
        return named_ok("Modo Sistema ativado: sintetizador de voz silenciado por configuração (não gera áudio).".to_string());
    }

    let mut state = TtsState::from_config(store);
    state.provider = provider.clone();
    if let Some(voice) = cfg_str(combined, store, "voice.supertonicVoice").or_else(|| cfg_str(combined, store, "supertonicVoice")) {
        state.supertonic_voice = voice;
    }
    if let Some(model) = cfg_str(combined, store, "voice.phononModel") {
        state.phonon_model = model;
    }
    if let Some(voice) = cfg_str(combined, store, "voice.phononVoice") {
        state.phonon_voice = voice;
    }
    if let Some(model) = cfg_str(combined, store, "voice.pocketModel") {
        state.pocket_model = model;
    }
    if let Some(voice) = cfg_str(combined, store, "voice.pocketVoice") {
        state.pocket_voice = voice;
    }

    let guard = abort_registry::global().register_active();
    let cancel = guard.handle();
    let phrase = super::t(TTS_TEST_PHRASE_KEY, &crate::config::locale::app_locale(store));
    let result = tts_dispatch::generate_with_provider(&state, &phrase, cache_dir, store, &cancel).await;
    drop(guard);

    match result {
        // `provider != "system"` está garantido pelo `return` antecipado acima — nenhum outro
        // provedor devolve `Ok(None)` (ver o cabeçalho de `dispatch.rs`), mas o tipo exige o ramo.
        Ok(None) => named_fail("provedor não gerou áudio".to_string()),
        Ok(Some(audio)) => {
            let (ok, message) = tts_verdict(&provider, audio.mime_type);
            json!({ "ok": ok, "message": message, "audio": base64::engine::general_purpose::STANDARD.encode(&audio.audio) })
        }
        Err(err) if provider == "supertonic" => named_fail(format!("A síntese local (Supertonic) falhou: {err}")),
        // Provedor desconhecido ou falha do motor: `generate_with_provider` já nomeia a causa.
        Err(err) => named_fail(err),
    }
}

pub(super) async fn test_voice_connection(store: &ConfigStore, cache_dir: &Path, tab_id: Option<&str>, transient: &Value) -> Value {
    let mut combined = transient.clone();
    if tab_id == Some("stt") {
        match &mut combined {
            Value::Object(map) => {
                map.insert("testType".to_string(), json!("stt"));
            }
            _ => combined = json!({ "testType": "stt" }),
        }
    }

    if combined.get("testType").and_then(Value::as_str) == Some("stt") {
        test_stt_provider(store, cache_dir, &combined).await
    } else {
        test_tts_connection(store, cache_dir, &combined).await
    }
}
