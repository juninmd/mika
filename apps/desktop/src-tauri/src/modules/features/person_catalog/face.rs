//! Rosto achado na tela vira a foto da ficha: `imageUrl = "mika-face:<arquivo>.jpg"`.
//!
//! O modelo de visão devolve, por pessoa, `face: {image, box: [x0, y0, x1, y1]}` em 0..=1000 da
//! imagem que ELE viu. O recorte sai dessa mesma imagem (o JPEG já reduzido que foi ao LLM), então as
//! coordenadas batem sem conversão. O arquivo mora em `person-images/`, ao lado de `catalog.json`: a
//! pasta que `privacy::clear_ext` já apaga no "limpar dados".

use std::path::{Path, PathBuf};

use image::DynamicImage;
use serde_json::Value;

use super::store::CatalogStore;
use super::types::PersonRecord;

pub(crate) const FACE_URL_PREFIX: &str = "mika-face:";
const SCALE: f64 = 1000.0;
/// Menos que isso na imagem do LLM é um borrão: melhor o ícone do tipo que um rosto ilegível.
const MIN_FACE_PX: f64 = 24.0;
const THUMB_WIDTH: u32 = 320;
const JPEG_QUALITY: u8 = 85;

/// Caixa do rosto em 0..=1000 da imagem `image` (índice na lista que foi ao modelo).
#[derive(Debug, Clone, Copy, PartialEq)]
pub(crate) struct FaceBox {
    image: usize,
    x0: f64,
    y0: f64,
    x1: f64,
    y1: f64,
}

/// `None` para qualquer caixa fora do formato: coordenada fora de 0..=1000, invertida ou vazia.
pub(crate) fn parse_face_box(value: Option<&Value>) -> Option<FaceBox> {
    let face = value?;
    let coords = face.get("box")?.as_array()?;
    let in_range = |v: &Value| v.as_f64().filter(|n| (0.0..=SCALE).contains(n));
    let [x0, y0, x1, y1] = [in_range(coords.first()?)?, in_range(coords.get(1)?)?, in_range(coords.get(2)?)?, in_range(coords.get(3)?)?];
    if coords.len() != 4 || x1 <= x0 || y1 <= y0 {
        return None;
    }
    let image = face.get("image").and_then(Value::as_u64).unwrap_or(0) as usize;
    Some(FaceBox { image, x0, y0, x1, y1 })
}

/// Região 4:3 (a proporção do card) centrada no rosto, com folga para cabelo e queixo, presa à
/// imagem. `None` quando o rosto é pequeno demais para valer uma foto.
fn crop_region(width: u32, height: u32, face: FaceBox) -> Option<(u32, u32, u32, u32)> {
    let (w, h) = (f64::from(width), f64::from(height));
    let (x0, x1) = (face.x0 / SCALE * w, face.x1 / SCALE * w);
    let (y0, y1) = (face.y0 / SCALE * h, face.y1 / SCALE * h);
    if x1 - x0 < MIN_FACE_PX || y1 - y0 < MIN_FACE_PX {
        return None;
    }
    let crop_h = ((y1 - y0) * 1.8).max((x1 - x0) * 1.8 * 3.0 / 4.0).min(h).min(w * 3.0 / 4.0);
    let crop_w = crop_h * 4.0 / 3.0;
    let left = ((x0 + x1) / 2.0 - crop_w / 2.0).clamp(0.0, w - crop_w);
    let top = ((y0 + y1) / 2.0 - crop_h / 2.0).clamp(0.0, h - crop_h);
    Some((left as u32, top as u32, crop_w as u32, crop_h as u32))
}

pub(crate) fn crop_face_jpeg(image: &DynamicImage, face: FaceBox) -> Option<Vec<u8>> {
    let (x, y, w, h) = crop_region(image.width(), image.height(), face)?;
    let thumb = image.crop_imm(x, y, w, h).thumbnail(THUMB_WIDTH, THUMB_WIDTH).to_rgb8();
    let mut out = Vec::new();
    image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, JPEG_QUALITY).encode_image(&thumb).ok()?;
    Some(out)
}

pub(crate) fn faces_dir(catalog_path: &Path) -> PathBuf {
    catalog_path.parent().unwrap_or(Path::new(".")).join("person-images")
}

/// Nome de arquivo de um `mika-face:`; o campo `imageUrl` também é editável pelo usuário, então
/// nada que não seja `face-<hex>.jpg` (sem barra, sem `..`) chega perto do disco.
fn face_file(url: &str) -> Option<&str> {
    let name = url.strip_prefix(FACE_URL_PREFIX)?;
    let stem = name.strip_prefix("face-")?.strip_suffix(".jpg")?;
    (!stem.is_empty() && stem.len() <= 32 && stem.bytes().all(|b| b.is_ascii_hexdigit())).then_some(name)
}

/// `None` quando `url` não é um rosto local (o chamador segue para a rede).
pub(crate) fn read_face(dir: &Path, url: &str) -> Option<Result<Vec<u8>, String>> {
    if !url.starts_with(FACE_URL_PREFIX) {
        return None;
    }
    let Some(name) = face_file(url) else { return Some(Err("Invalid face image name.".into())) };
    Some(std::fs::read(dir.join(name)).map_err(|_| "Face image not found.".to_string()))
}

fn save_face(dir: &Path, jpeg: &[u8]) -> Result<String, String> {
    std::fs::create_dir_all(dir).map_err(|e| format!("criar pasta de rostos: {e}"))?;
    let name = format!("face-{}.jpg", uuid::Uuid::new_v4().simple());
    crate::config::atomic::write_atomic(&dir.join(&name), jpeg).map_err(|e| format!("gravar rosto: {e}"))?;
    Ok(format!("{FACE_URL_PREFIX}{name}"))
}

/// Apaga o arquivo de um rosto que nenhuma ficha usa mais. Falha de disco não importa: a pasta
/// inteira some no "limpar dados".
pub(crate) fn remove_unreferenced(dir: &Path, persons: &[PersonRecord], url: Option<&str>) {
    let Some(name) = url.and_then(face_file) else { return };
    if !persons.iter().any(|p| p.image_url.as_deref() == url) {
        let _ = std::fs::remove_file(dir.join(name));
    }
}

/// O rosto de `name` recortado das `images` que o modelo viu (data URLs), salvo e pronto para
/// `UpsertInput.image_url`. Só quando a ficha ainda não tem foto: Wikipedia, o usuário ou um rosto
/// anterior nunca são trocados por um recorte novo.
pub(crate) fn capture_face(store: &CatalogStore, name: &str, face: Option<FaceBox>, images: &[String]) -> Option<String> {
    let face = face?;
    if store.find_by_alias(name).is_some_and(|p| p.image_url.is_some()) {
        return None;
    }
    let image = crate::images::decode_data_url(images.get(face.image)?)?;
    let jpeg = crop_face_jpeg(&image, face)?;
    save_face(&store.faces_dir(), &jpeg).inspect_err(|error| log::debug!("catálogo: rosto não salvo ({error})")).ok()
}

/// Upsert que não ficou com o rosto (nome bloqueado, outra foto chegou antes): o arquivo sai.
pub(crate) fn discard_if_unused(store: &CatalogStore, url: Option<&str>, person: Option<&PersonRecord>) {
    if person.and_then(|p| p.image_url.as_deref()) != url {
        remove_unreferenced(&store.faces_dir(), &[], url);
    }
}

#[cfg(test)]
#[path = "face_tests.rs"]
mod tests;
