//! Imagens anexadas a um pedido feito na tela. Vão para o agente como blocos `image` do ACP; a
//! conversa guarda só a miniatura, para não gastar o limite de memória do histórico.

use base64::Engine;
use serde::Deserialize;
use serde_json::{json, Value};

const MIME_TYPES: [&str; 4] = ["image/png", "image/jpeg", "image/webp", "image/gif"];
pub const MAX_IMAGES: usize = 5;
pub const MAX_IMAGE_BYTES: usize = 5 * 1024 * 1024;
const MAX_PREVIEW_CHARS: usize = 128 * 1024;

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PromptImage {
    pub mime_type: String,
    /// Conteúdo do arquivo em base64.
    pub data: String,
    /// Miniatura em `data:`, exibida na conversa.
    #[serde(default)]
    pub preview: String,
}

impl PromptImage {
    fn validate(&self) -> Result<(), String> {
        if !MIME_TYPES.contains(&self.mime_type.as_str()) {
            return Err(format!("tipo de imagem não aceito: {}", self.mime_type));
        }
        // Confere o tamanho antes de decodificar: base64 ocupa 4 caracteres a cada 3 bytes.
        if self.data.is_empty() || self.data.len() > MAX_IMAGE_BYTES.div_ceil(3) * 4 {
            return Err("cada imagem precisa ter até 5 MB".into());
        }
        if base64::engine::general_purpose::STANDARD.decode(&self.data).is_err() {
            return Err("imagem em base64 inválido".into());
        }
        if self.preview.len() > MAX_PREVIEW_CHARS || !(self.preview.is_empty() || self.preview.starts_with("data:image/")) {
            return Err("miniatura de imagem inválida".into());
        }
        Ok(())
    }
}

pub fn validate(images: &[PromptImage], capabilities: &Value) -> Result<(), String> {
    if images.is_empty() {
        return Ok(());
    }
    if capabilities["promptCapabilities"]["image"] != json!(true) {
        return Err("este agente não recebe imagens".into());
    }
    if images.len() > MAX_IMAGES {
        return Err(format!("envie até {MAX_IMAGES} imagens por pedido"));
    }
    images.iter().try_for_each(PromptImage::validate)
}

pub fn prompt_blocks(text: &str, images: &[PromptImage]) -> Vec<Value> {
    let attached = images.iter().map(|image| json!({ "type": "image", "mimeType": image.mime_type, "data": image.data }));
    std::iter::once(json!({ "type": "text", "text": text })).chain(attached).collect()
}

pub fn previews(images: &[PromptImage]) -> Vec<&str> {
    images.iter().map(|image| image.preview.as_str()).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_real_images_an_agent_can_read_get_through() {
        let reads = json!({ "promptCapabilities": { "image": true } });
        let image = |mime: &str, data: &str, preview: &str| PromptImage { mime_type: mime.into(), data: data.into(), preview: preview.into() };
        let good = image("image/png", "AAAA", "data:image/webp;base64,AAAA");
        assert!(validate(&[good.clone()], &reads).is_ok());
        assert!(validate(&[good.clone()], &json!({})).is_err());
        assert!(validate(&[], &json!({})).is_ok());
        assert!(validate(&vec![good; MAX_IMAGES + 1], &reads).is_err());
        let largest = "A".repeat(MAX_IMAGE_BYTES.div_ceil(3) * 4);
        assert!(validate(&[image("image/png", &largest, "")], &reads).is_ok());
        for bad in [
            image("image/svg+xml", "AAAA", ""),
            image("image/png", "", ""),
            image("image/png", "não é base64", ""),
            image("image/png", &format!("{largest}AAAA"), ""),
            image("image/png", "AAAA", "https://example.com/a.png"),
        ] {
            assert!(validate(&[bad], &reads).is_err());
        }
    }
}
