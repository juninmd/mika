//! A scanned PDF has no text: the first pages go to the vision model the user chose, one by one, and come
//! back as text. It is the same path, and the same switch, as an image in the chat.

use base64::Engine as _;

use super::extract::Extracted;
use crate::config::store::ConfigStore;
use crate::modules::brain::tools::prompts;
use crate::modules::chat::{attachments, turn_error};
use crate::modules::vision;

pub(super) async fn transcribe(store: &ConfigStore, app: Option<&tauri::AppHandle>, name: &str, scan: Extracted) -> Result<Extracted, String> {
    if !attachments::vision_enabled(store) {
        return Err(format!("O PDF \"{name}\" é escaneado: as páginas são imagens. Ative em Configurações > Visão para eu conseguir ler."));
    }
    if scan.pictures.is_empty() {
        return Err(format!("O PDF \"{name}\" não tem texto que eu consiga ler."));
    }
    let mut pages = Vec::new();
    for picture in &scan.pictures {
        match read_page(store, app, picture).await {
            Ok(text) => pages.push(text),
            Err(error) if pages.is_empty() => return Err(refusal(store, name, &error)),
            // What was read so far is worth more than an error, and the title says how far it went.
            Err(error) => {
                log::warn!("[chat] leitura do PDF escaneado parou na página {}: {error}", pages.len() + 1);
                break;
            }
        }
    }
    Ok(Extracted { pages, total_pages: scan.total_pages, pictures: Vec::new() })
}

async fn read_page(store: &ConfigStore, app: Option<&tauri::AppHandle>, jpeg: &[u8]) -> Result<String, String> {
    let picture = format!("data:image/jpeg;base64,{}", base64::engine::general_purpose::STANDARD.encode(jpeg));
    vision::analyze_chat_images(store, app, prompts::SCANNED_PAGE, &[picture]).await
}

fn refusal(store: &ConfigStore, name: &str, error: &str) -> String {
    let (provider, model) = vision::attachment_health_key(store);
    let locale = crate::config::locale::app_locale(store);
    let advice = turn_error::with_advice(error, provider, "settings.vision.tab.label", &locale);
    format!("Não consegui ler o PDF escaneado \"{name}\" ({model}): {advice}")
}
