//! A captura chega ao corpo HTTP que sai para o provedor, seja qual for o nome do modelo. O
//! "provedor" é um `TcpListener` local: o corpo conferido é o real, montado pelo `rig-core`.

use super::*;
use serde_json::{json, Value};
use std::io::{Read, Write};

/// Responde um pedido de chat e devolve `(caminho, corpo JSON)` que chegou.
fn one_reply_server() -> (std::net::SocketAddr, std::thread::JoinHandle<Value>) {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let addr = listener.local_addr().unwrap();
    let handle = std::thread::spawn(move || loop {
        let (mut stream, _) = listener.accept().unwrap();
        stream.set_read_timeout(Some(std::time::Duration::from_secs(5))).unwrap();
        let (head, body) = read_request(&mut stream);
        let is_chat = head.starts_with("POST /v1/chat/completions ");
        let reply = if is_chat {
            json!({ "id": "c1", "object": "chat.completion", "created": 1, "model": "m",
                    "choices": [{ "index": 0, "message": { "role": "assistant", "content": "um jogo" }, "finish_reason": "stop" }] })
        } else {
            json!({})
        };
        let reply = reply.to_string();
        let _ = write!(stream, "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{reply}", reply.len());
        if is_chat {
            return serde_json::from_str(&body).unwrap();
        }
    });
    (addr, handle)
}

fn read_request(stream: &mut std::net::TcpStream) -> (String, String) {
    let mut raw = Vec::new();
    let mut buf = [0u8; 8192];
    loop {
        let n = stream.read(&mut buf).unwrap_or(0);
        raw.extend_from_slice(&buf[..n]);
        let text = String::from_utf8_lossy(&raw).to_string();
        let (head, body) = text.split_once("\r\n\r\n").unwrap_or((&text, ""));
        let length = head.lines().find_map(|l| l.to_ascii_lowercase().strip_prefix("content-length:").and_then(|v| v.trim().parse::<usize>().ok()));
        if n == 0 || (text.contains("\r\n\r\n") && body.len() >= length.unwrap_or(0)) {
            return (head.to_string(), body.to_string());
        }
    }
}

/// `gpt-4` e `o3-mini` são nomes que o `rig-core` tem como "só texto": um proxy pode servir com eles
/// um modelo que lê imagem, e a captura virava `(image omitted: ...)`.
#[tokio::test]
async fn the_screenshot_leaves_the_app_whatever_the_model_is_called() {
    for model in ["deepseek/deepseek-v4.1-flash", "gpt-4", "o3-mini", "acme-unknown"] {
        let (addr, server) = one_reply_server();
        let (store, _dir) = super::tests::store();
        store.set("vision.provider", json!("openaiCompatible")).unwrap();
        store.set("vision.model", json!(model)).unwrap();
        store.set("apiKeys.openaiCompatibleBaseUrl", json!(format!("http://{addr}/v1"))).unwrap();

        let outcome = analyze_remote(&store, "openaiCompatible", "O que há na tela?", &["QUJD".to_string()]).await;
        assert_eq!(outcome.expect("resposta do servidor").text, "um jogo", "{model}");

        let body = server.join().unwrap().to_string();
        assert!(body.contains("data:image/jpeg;base64,QUJD"), "{model}: a captura sumiu do pedido: {body}");
    }
}

/// O defeito relatado, no dialeto do OpenRouter: `rig-core` recusava imagem a tudo que começa com
/// `deepseek/` e não está no catálogo embutido dele, como a versão datada. A URL do OpenRouter é fixa, então só a base é trocada pelo servidor local.
#[tokio::test]
async fn openrouter_gets_the_screenshot_for_a_deepseek_model() {
    use rig_core::providers::openai::{wire::OPENROUTER, OpenAIConfig};
    let (addr, server) = one_reply_server();
    let config = OpenAIConfig::with_key(&OPENROUTER, "chave-de-teste").with_base_url(format!("http://{addr}/v1"));
    let model = llm_provider::vision_model(config, "openrouter", "deepseek/deepseek-v4.1-flash-1214");
    model.call(CompletionRequest::new(build_user_message("O que há na tela?", &["QUJD".to_string()]))).await.expect("resposta");
    let body = server.join().unwrap().to_string();
    assert!(body.contains("data:image/jpeg;base64,QUJD"), "a captura sumiu do pedido: {body}");
}

/// O caminho real dos anexos do chat: a imagem é validada, recompactada e chega ao provedor
/// configurado de visão, cuja análise volta para o turno.
#[tokio::test]
async fn chat_attachment_facade_sends_the_prepared_image_and_returns_the_reading() {
    use base64::Engine as _;
    use image::{ExtendedColorType, ImageEncoder};
    let pixels = image::RgbaImage::from_pixel(8, 8, image::Rgba([220, 20, 20, 255]));
    let mut png = Vec::new();
    image::codecs::png::PngEncoder::new(&mut png)
        .write_image(pixels.as_raw(), 8, 8, ExtendedColorType::Rgba8)
        .unwrap();
    let image = format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(&png));

    let (addr, server) = one_reply_server();
    let (store, _dir) = super::tests::store();
    store.set("vision.provider", json!("openaiCompatible")).unwrap();
    store.set("vision.model", json!("m")).unwrap();
    store.set("apiKeys.openaiCompatibleBaseUrl", json!(format!("http://{addr}/v1"))).unwrap();

    let text = super::super::analyze_chat_images(&store, None, "o que há nesta imagem?", &[image]).await.unwrap();
    assert_eq!(text, "um jogo");
    let body = server.join().unwrap().to_string();
    assert!(body.contains("data:image/jpeg;base64,"), "a imagem preparada chegou ao provedor: {body}");
    assert!(body.contains("o que há nesta imagem?"), "o prompt do anexo chegou ao provedor: {body}");
}

#[test]
fn a_model_the_provider_denies_vision_is_refused_and_an_undeclared_one_is_not() {
    let declared = |image_input| ModelProfile { image_input, ..ModelProfile::default() };
    assert!(matches!(ensure_reads_images("x/y", &declared(Some(false))), Err(VisionLlmError::NoImageInput(model)) if model == "x/y"));
    assert!(ensure_reads_images("x/y", &declared(Some(true))).is_ok());
    assert!(ensure_reads_images("x/y", &declared(None)).is_ok(), "servidor que não declara nada não é recusa");
}
