use super::super::http::test_support;
use super::*;
use crate::config::registry::{Namespace, SchemaRegistry};
use crate::config::schema::boolean;
use crate::modules::voice::tts::abort_registry::AbortRegistry;

fn store(offline: bool) -> ConfigStore {
    let dir = std::env::temp_dir().join(format!("mika-gpt-sovits-test-{}-{:?}-{offline}", std::process::id(), std::thread::current().id()));
    std::fs::create_dir_all(&dir).unwrap();
    let schema = SchemaRegistry::new(vec![Namespace { name: "privacy", fields: vec![boolean("offlineMode", offline)] }]);
    ConfigStore::open(&dir, schema).unwrap()
}

fn cancel() -> CancelHandle {
    let registry = Box::leak(Box::new(AbortRegistry::new()));
    registry.register_active().handle()
}

fn opts(base_url: String) -> GptSovitsOptions {
    GptSovitsOptions {
        base_url,
        ref_audio_path: "D:/vozes/mika-ref.wav".into(),
        prompt_text: "Oi, eu sou a Mika.".into(),
        prompt_lang: "auto".into(),
        text_lang: "ja".into(),
        speed: 1.1,
        ..GptSovitsOptions::default()
    }
}

/// Body of the captured request: everything after the blank line that ends the headers.
fn body_json(request: &str) -> serde_json::Value {
    let body = request.split("\r\n\r\n").nth(1).unwrap_or_default();
    serde_json::from_str(body).unwrap_or_else(|e| panic!("corpo não é JSON ({e}): {request}"))
}

#[tokio::test]
async fn posts_the_api_v2_tts_request_and_returns_the_wav() {
    let mock = test_support::spawn(200, "audio/wav", b"RIFF....WAVE".to_vec());
    let audio = generate("Boa partida!", &opts(mock.base_url()), &store(false), &cancel()).await.unwrap();
    assert_eq!(audio, b"RIFF....WAVE".to_vec());

    let request = mock.request_text();
    assert!(request.starts_with("POST /tts "), "endpoint errado: {request}");
    let body = body_json(&request);
    assert_eq!(body["text"], "Boa partida!");
    assert_eq!(body["text_lang"], "ja");
    assert_eq!(body["ref_audio_path"], "D:/vozes/mika-ref.wav");
    assert_eq!(body["prompt_text"], "Oi, eu sou a Mika.");
    assert_eq!(body["prompt_lang"], "auto");
    assert_eq!(body["media_type"], "wav");
    assert_eq!(body["streaming_mode"], false);
    assert!((body["speed_factor"].as_f64().unwrap() - 1.1).abs() < 1e-6);
}

#[tokio::test]
async fn a_400_shows_the_server_message() {
    let mock = test_support::spawn(400, "application/json", br#"{"message":"ref_audio_path is required"}"#.to_vec());
    let err = generate("oi", &opts(mock.base_url()), &store(false), &cancel()).await.unwrap_err();
    assert!(err.contains("HTTP 400") && err.contains("ref_audio_path is required"), "mensagem do servidor sumiu: {err}");
}

#[tokio::test]
async fn without_a_reference_clip_nothing_is_sent() {
    let options = GptSovitsOptions { ref_audio_path: String::new(), ..opts("http://127.0.0.1:9".into()) };
    let err = generate("oi", &options, &store(false), &cancel()).await.unwrap_err();
    assert!(err.contains("áudio de referência"), "não pediu a referência: {err}");
}

#[tokio::test]
async fn a_local_server_still_speaks_in_offline_mode() {
    let mock = test_support::spawn(200, "audio/wav", vec![7]);
    let audio = generate("oi", &opts(mock.base_url()), &store(true), &cancel()).await.unwrap();
    assert_eq!(audio, vec![7]);
}

#[tokio::test]
async fn a_private_network_server_is_blocked_before_any_request() {
    let err = generate("oi", &opts("http://192.168.0.20:9880".into()), &store(false), &cancel()).await.unwrap_err();
    assert!(err.contains("SSRF"), "não bloqueou: {err}");
}

#[test]
fn an_unknown_language_falls_back_to_auto() {
    assert_eq!(language("JA"), "ja");
    assert_eq!(language("pt"), "auto");
}
