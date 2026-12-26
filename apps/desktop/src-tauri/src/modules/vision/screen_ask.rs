//! "Pergunte sobre a tela": a tela é capturada UMA vez e fica só na memória; o usuário escolhe um
//! recorte e cobre com tarjas o que não quer mandar (senha, conversa, nome). Só o recorte, já com
//! as tarjas pintadas de preto, sai para o modelo de visão — o resto do quadro nunca sai da máquina.
//! A resposta vem pela Mika (turno proativo com a pergunta e a leitura do recorte), na voz dela.

use std::sync::Mutex;

use image::{DynamicImage, Rgba, RgbaImage};
use serde_json::{json, Value};

use super::{llm_client, screen_capture};
use crate::config::store::ConfigStore;

const PREVIEW_MAX_SIDE: f64 = 1600.0;
const MAX_REDACTIONS: usize = 24;
const MAX_QUESTION_CHARS: usize = 500;

static FRAME: Mutex<Option<DynamicImage>> = Mutex::new(None);

/// Retângulo normalizado (0..1) sobre o quadro inteiro.
#[derive(Debug, Clone, Copy, PartialEq)]
pub(crate) struct Rect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

impl Rect {
    fn parse(value: &Value) -> Result<Self, String> {
        let num = |key: &str| value.get(key).and_then(Value::as_f64).filter(|n| n.is_finite()).ok_or(format!("retângulo sem {key}"));
        let rect = Self { x: num("x")?, y: num("y")?, w: num("w")?, h: num("h")? };
        let inside = |v: f64| (0.0..=1.0).contains(&v);
        if !(inside(rect.x) && inside(rect.y) && rect.w > 0.0 && rect.h > 0.0 && rect.x + rect.w <= 1.0001 && rect.y + rect.h <= 1.0001) {
            return Err("retângulo fora do quadro".into());
        }
        Ok(rect)
    }

    /// Em pixels, preso ao quadro e com pelo menos 1 px.
    fn pixels(&self, width: u32, height: u32) -> (u32, u32, u32, u32) {
        let px = |v: f64, size: u32| ((v * f64::from(size)).round() as u32).min(size.saturating_sub(1));
        let (x, y) = (px(self.x, width), px(self.y, height));
        let w = ((self.w * f64::from(width)).round() as u32).clamp(1, width - x);
        let h = ((self.h * f64::from(height)).round() as u32).clamp(1, height - y);
        (x, y, w, h)
    }
}

/// Pinta as tarjas (preto opaco) e depois recorta. Tarja antes do recorte: as coordenadas são do quadro inteiro.
pub(crate) fn redact_and_crop(frame: &DynamicImage, crop: Option<Rect>, redactions: &[Rect]) -> RgbaImage {
    let mut pixels = frame.to_rgba8();
    let (width, height) = pixels.dimensions();
    for rect in redactions {
        let (x, y, w, h) = rect.pixels(width, height);
        for py in y..y + h {
            for px in x..x + w {
                pixels.put_pixel(px, py, Rgba([0, 0, 0, 255]));
            }
        }
    }
    match crop {
        Some(rect) => {
            let (x, y, w, h) = rect.pixels(width, height);
            image::imageops::crop_imm(&pixels, x, y, w, h).to_image()
        }
        None => pixels,
    }
}

/// Lê `{question, crop, redactions}` do pedido da UI.
pub(crate) fn parse_request(payload: &Value) -> Result<(String, Option<Rect>, Vec<Rect>), String> {
    let question = payload.get("question").and_then(Value::as_str).map(str::trim).unwrap_or_default();
    if question.is_empty() || question.chars().count() > MAX_QUESTION_CHARS {
        return Err(format!("a pergunta precisa ter de 1 a {MAX_QUESTION_CHARS} caracteres"));
    }
    let crop = payload.get("crop").filter(|v| !v.is_null()).map(Rect::parse).transpose()?;
    let list = payload.get("redactions").and_then(Value::as_array).cloned().unwrap_or_default();
    if list.len() > MAX_REDACTIONS {
        return Err(format!("no máximo {MAX_REDACTIONS} tarjas"));
    }
    let redactions = list.iter().map(Rect::parse).collect::<Result<Vec<_>, _>>()?;
    Ok((question.to_string(), crop, redactions))
}

/// Captura o monitor em uso (mesmos portões de privacidade da visão) e guarda o quadro.
fn grab(store: &ConfigStore) -> Result<DynamicImage, String> {
    #[cfg(feature = "e2e")]
    if let Some(frame) = e2e_screen() {
        return Ok(frame);
    }
    let frames = screen_capture::capture_screen_frames(store).map_err(|refused| refused["error"].as_str().unwrap_or("captura recusada").to_string())?;
    frames.into_iter().next().ok_or_else(|| "nenhum monitor capturado".to_string())
}

/// Xvfb não captura tela: no build de E2E, `MIKA_E2E_SCREEN_PNG` faz as vezes do monitor.
#[cfg(feature = "e2e")]
fn e2e_screen() -> Option<DynamicImage> {
    if std::env::var("MIKA_E2E").ok().as_deref() != Some("1") {
        return None;
    }
    image::open(std::env::var("MIKA_E2E_SCREEN_PNG").ok()?).ok()
}

pub(crate) fn capture(store: &ConfigStore) -> Result<Value, String> {
    let frame = grab(store)?;
    let preview = crate::images::fit_longest_side(frame.clone(), PREVIEW_MAX_SIDE).0.to_rgb8();
    let data_url = crate::images::jpeg_data_url(&preview, 80)?;
    let (width, height) = (frame.width(), frame.height());
    *FRAME.lock().unwrap_or_else(|e| e.into_inner()) = Some(frame);
    Ok(json!({ "preview": data_url, "width": width, "height": height }))
}

pub(crate) fn discard() {
    *FRAME.lock().unwrap_or_else(|e| e.into_inner()) = None;
}

/// Lê o recorte tarjado no modelo de visão, focado na pergunta. O quadro é descartado ao final.
pub(crate) async fn read_crop(store: &ConfigStore, question: &str, crop: Option<Rect>, redactions: &[Rect]) -> Result<String, String> {
    let frame = FRAME.lock().unwrap_or_else(|e| e.into_inner()).take().ok_or("não há captura de tela aberta")?;
    let shot = DynamicImage::ImageRgba8(redact_and_crop(&frame, crop, redactions));
    let images = llm_client::prepare_frames(store, vec![shot], 90).await.map_err(|e| e.to_string())?;
    let vars = std::collections::HashMap::from([("question".to_string(), question.to_string())]);
    let prompt = crate::modules::chat::load_prompt_no_handle("brain", "screen-ask-vision", &vars)?;
    let prompt = super::self_view::image_prompt(store, &prompt);
    llm_client::analyze(store, "vision:screen-ask", &prompt, &images).await.map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn white(w: u32, h: u32) -> DynamicImage {
        DynamicImage::ImageRgba8(RgbaImage::from_pixel(w, h, Rgba([255, 255, 255, 255])))
    }

    /// O que a tarja cobre chega preto ao modelo; o resto do recorte fica intacto.
    #[test]
    fn redactions_are_painted_before_the_crop_in_full_frame_coordinates() {
        let crop = Rect { x: 0.5, y: 0.0, w: 0.5, h: 1.0 };
        let redaction = Rect { x: 0.5, y: 0.0, w: 0.25, h: 0.5 };
        let out = redact_and_crop(&white(100, 100), Some(crop), &[redaction]);
        assert_eq!(out.dimensions(), (50, 100));
        assert_eq!(out.get_pixel(0, 0), &Rgba([0, 0, 0, 255]), "covered corner");
        assert_eq!(out.get_pixel(24, 49), &Rgba([0, 0, 0, 255]), "last covered pixel");
        assert_eq!(out.get_pixel(25, 0), &Rgba([255, 255, 255, 255]));
        assert_eq!(out.get_pixel(0, 50), &Rgba([255, 255, 255, 255]));
    }

    #[test]
    fn without_a_crop_the_whole_frame_goes_with_its_redactions() {
        let out = redact_and_crop(&white(10, 10), None, &[Rect { x: 0.0, y: 0.0, w: 1.0, h: 1.0 }]);
        assert_eq!(out.dimensions(), (10, 10));
        assert!(out.pixels().all(|p| p == &Rgba([0, 0, 0, 255])));
    }

    /// Coordenadas vêm da UI: fora do quadro, NaN, pergunta vazia ou tarjas demais são recusadas.
    #[test]
    fn requests_outside_the_frame_or_without_a_question_are_refused() {
        let ok = json!({"question": "o que é isso?", "crop": {"x": 0.1, "y": 0.1, "w": 0.5, "h": 0.5}, "redactions": []});
        assert_eq!(parse_request(&ok).unwrap().1, Some(Rect { x: 0.1, y: 0.1, w: 0.5, h: 0.5 }));
        assert!(parse_request(&json!({"question": "  "})).is_err());
        assert!(parse_request(&json!({"question": "a", "crop": {"x": 0.8, "y": 0.0, "w": 0.5, "h": 0.5}})).is_err());
        assert!(parse_request(&json!({"question": "a", "crop": {"x": -0.1, "y": 0.0, "w": 0.5, "h": 0.5}})).is_err());
        let many: Vec<Value> = (0..=MAX_REDACTIONS).map(|_| json!({"x": 0, "y": 0, "w": 0.1, "h": 0.1})).collect();
        assert!(parse_request(&json!({"question": "a", "redactions": many})).is_err());
    }

    #[test]
    fn pixel_rects_never_leave_the_frame() {
        assert_eq!(Rect { x: 0.99, y: 0.99, w: 0.01, h: 0.01 }.pixels(10, 10), (9, 9, 1, 1));
        assert_eq!(Rect { x: 0.0, y: 0.0, w: 1.0, h: 1.0 }.pixels(7, 3), (0, 0, 7, 3));
    }

    #[test]
    fn asking_without_a_capture_fails_instead_of_reading_a_stale_frame() {
        discard();
        let store_dir = std::env::temp_dir().join(format!("mika-screen-ask-{}", uuid::Uuid::new_v4()));
        let store = ConfigStore::open(&store_dir, crate::config::registry::SchemaRegistry::new(vec![])).unwrap();
        let result = tauri::async_runtime::block_on(read_crop(&store, "q", None, &[]));
        let _ = std::fs::remove_dir_all(&store_dir);
        assert!(result.unwrap_err().contains("captura"));
    }
}
