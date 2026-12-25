//! `mika:plugin-test` for the vision tab. It sends an image to the model the watcher uses and only
//! passes when the answer proves the model saw it: a text-only model also answers HTTP 200.
//!
//! The image is synthetic. The settings window is in front while the button runs, and
//! `capture_gate` refuses to capture Mika's own window, so a real screenshot can never be the probe.

use std::sync::Arc;

use async_trait::async_trait;
use serde_json::{json, Value};

use super::{clipboard_watch, llm_client, screen_capture};
use crate::config::store::ConfigStore;
use crate::modules::privacy;
use crate::modules::settings::plugin_test::{registry, TestConnection};
use crate::modules::settings::test_redaction::mask_secret;

const PROMPT: &str = "This image is filled with one single colour. Which colour is it? Answer with one word.";
const SIDE: u32 = 256;

struct ProbeColor {
    rgba: [u8; 4],
    /// Shown to the user (pt-BR, like every message of this channel).
    label: &'static str,
    /// Words a model may answer with, whatever language it picks.
    names: &'static [&'static str],
}

const COLORS: [ProbeColor; 4] = [
    ProbeColor { rgba: [225, 20, 20, 255], label: "vermelho", names: &["red", "vermelho", "vermelha", "rojo", "rouge"] },
    ProbeColor { rgba: [0, 160, 40, 255], label: "verde", names: &["green", "verde", "vert"] },
    ProbeColor { rgba: [20, 50, 230, 255], label: "azul", names: &["blue", "azul", "bleu"] },
    ProbeColor { rgba: [250, 220, 0, 255], label: "amarelo", names: &["yellow", "amarelo", "amarela", "amarillo", "jaune"] },
];

/// Changes between clicks, so a model that always guesses the same colour does not pass forever.
fn probe_color() -> &'static ProbeColor {
    let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.subsec_micros());
    &COLORS[nanos as usize % COLORS.len()]
}

fn probe_image(color: &ProbeColor) -> Option<String> {
    clipboard_watch::encode_rgba_as_png_data_url(&color.rgba.repeat((SIDE * SIDE) as usize), SIDE, SIDE)
}

/// The expected colour and no other: "red, green or blue" is a guess, not a sighting.
fn names_only(answer: &str, expected: &ProbeColor) -> bool {
    let answer = answer.to_lowercase();
    let mentions = |color: &ProbeColor| answer.split(|c: char| !c.is_alphabetic()).any(|word| color.names.contains(&word));
    mentions(expected) && COLORS.iter().filter(|color| color.label != expected.label).all(|color| !mentions(color))
}

/// What stops (or allows) the capture itself. `Err` only when nothing could ever be captured.
fn capture_state(store: &ConfigStore) -> Result<String, String> {
    if !screen_capture::is_vision_enabled(store) {
        return Ok("A visão está desligada: ligue nesta aba para a Mika ver a tela.".into());
    }
    if !privacy::is_screen_capture_allowed(store) {
        return Ok("A captura de tela está bloqueada em Privacidade.".into());
    }
    // No thumbnail requested: only counts monitors, no pixel is read.
    match crate::capture::get_sources(&json!({ "types": ["screen"] })) {
        Ok(Value::Array(monitors)) if !monitors.is_empty() => Ok(format!("Captura de tela liberada em {} monitor(es).", monitors.len())),
        Ok(_) => Err("Nenhum monitor foi encontrado para capturar.".into()),
        Err(error) => Err(format!("A captura de tela falhou: {error}")),
    }
}

async fn run(store: &ConfigStore, app: Option<&tauri::AppHandle>, color: &ProbeColor) -> Result<String, String> {
    let image = probe_image(color).ok_or("não consegui montar a imagem de teste")?;
    let (provider, model) = llm_client::resolve_health_key(store);
    let outcome = llm_client::analyze_with_usage(store, "settings:test:vision", PROMPT, &[image])
        .await
        .map_err(|error| {
            let advice = crate::modules::chat::turn_error::with_advice(&error.to_string(), &provider, "settings.vision.tab.label", &crate::config::locale::app_locale(store));
            format!("{model} ({provider}) não analisou a imagem de teste: {advice}")
        })?;
    llm_client::record_usage(store, app, &outcome);
    if !names_only(&outcome.text, color) {
        let answer: String = outcome.text.trim().chars().take(160).collect();
        return Err(format!(
            "{model} ({provider}) respondeu, mas não enxergou a imagem de teste ({}). Escolha um modelo com visão. Resposta: \"{answer}\"",
            color.label
        ));
    }
    let seen = format!("{model} ({provider}) enxergou a imagem de teste ({}).", color.label);
    match capture_state(store) {
        Ok(state) => Ok(format!("{seen} {state}")),
        Err(problem) => Err(format!("{seen} {problem}")),
    }
}

struct VisionTestConnection {
    store: Arc<ConfigStore>,
    app: Option<tauri::AppHandle>,
}

#[async_trait]
impl TestConnection for VisionTestConnection {
    async fn call(&self, _prompt: Option<&str>) -> Value {
        let result = run(&self.store, self.app.as_ref(), probe_color()).await;
        let ok = result.is_ok();
        json!({ "ok": ok, "message": mask_secret(result.unwrap_or_else(|error| error), &self.store) })
    }
}

/// Called by `super::register`, the only production caller.
pub(super) fn register(store: Arc<ConfigStore>, app: Option<tauri::AppHandle>) {
    registry().register("mika.vision", Arc::new(VisionTestConnection { store, app }));
}

#[cfg(test)]
mod tests {
    use super::*;

    struct TempDir(std::path::PathBuf);
    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    /// Ollama stand-in that answers `reply` to every request and hands back the bodies it received.
    fn model_answering(tag: &str, reply: &'static str) -> (ConfigStore, TempDir, Arc<std::sync::Mutex<Vec<String>>>) {
        use std::io::{BufRead, BufReader, Read, Write};
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        let bodies = Arc::new(std::sync::Mutex::new(Vec::new()));
        let seen = Arc::clone(&bodies);
        std::thread::spawn(move || {
            for mut stream in listener.incoming().flatten() {
                let mut reader = BufReader::new(stream.try_clone().unwrap());
                let mut length = 0;
                let mut line = String::new();
                while reader.read_line(&mut line).unwrap_or(0) > 0 && line != "\r\n" {
                    if let Some(value) = line.to_ascii_lowercase().strip_prefix("content-length:") {
                        length = value.trim().parse().unwrap();
                    }
                    line.clear();
                }
                let mut request = vec![0; length];
                reader.read_exact(&mut request).unwrap();
                seen.lock().unwrap().push(String::from_utf8_lossy(&request).into_owned());
                let body = json!({ "model": "m", "created_at": "2026-01-01T00:00:00Z", "done": true, "message": { "role": "assistant", "content": reply } }).to_string();
                let _ = write!(stream, "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
            }
        });

        let dir = TempDir(std::env::temp_dir().join(format!("mika-vision-plugin-test-{tag}-{}", std::process::id())));
        std::fs::create_dir_all(&dir.0).unwrap();
        let store = ConfigStore::open(&dir.0, crate::config::schemas::registry()).unwrap();
        store.set("apiKeys.ollamaBaseUrl", json!(url)).unwrap();
        store.set("vision.provider", json!("ollama")).unwrap();
        store.set("vision.model", json!("gemma4")).unwrap();
        store.set("vision.enabled", json!(false)).unwrap();
        (store, dir, bodies)
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn passes_when_the_model_names_the_colour_it_was_sent() {
        let (store, _dir, bodies) = model_answering("sees", "Blue.");
        let message = run(&store, None, &COLORS[2]).await.unwrap();
        assert!(message.contains("gemma4") && message.contains("azul"), "{message}");
        assert!(message.contains("visão está desligada"), "o estado da captura tem de aparecer: {message}");
        assert!(bodies.lock().unwrap().iter().any(|body| body.contains("iVBORw0KGgo")), "a imagem não foi enviada ao modelo");
    }

    /// NEGATIVE: the case the button exists for. A text-only model answers fine and sees nothing.
    #[tokio::test(flavor = "multi_thread")]
    async fn fails_when_the_model_answers_without_seeing() {
        let (store, _dir, _bodies) = model_answering("blind", "I cannot see images.");
        let error = run(&store, None, &COLORS[0]).await.unwrap_err();
        assert!(error.contains("não enxergou") && error.contains("I cannot see images."), "{error}");
    }

    #[test]
    fn a_list_of_guesses_or_a_word_containing_the_colour_is_not_a_sighting() {
        assert!(names_only("The image is **red**", &COLORS[0]));
        assert!(names_only("Vermelho", &COLORS[0]));
        assert!(!names_only("red, green or blue", &COLORS[0]));
        assert!(!names_only("it is colored", &COLORS[0]));
        assert!(!names_only("", &COLORS[0]));
    }
}
