//! Arquivos anexados a um pedido feito na tela. O agente recebe um `resource_link` com o endereço e
//! lê o arquivo com as próprias ferramentas; todo agente ACP é obrigado a aceitar esse bloco. O
//! conteúdo só passa por aqui no caso das imagens, para a tela mandar como `image`.

use std::path::Path;

use base64::Engine;
use serde::Serialize;
use serde_json::{json, Value};
use tauri::{DragDropEvent, Emitter, Url, WebviewWindow, WindowEvent};

use super::images::{MAX_IMAGES, MAX_IMAGE_BYTES};

/// Imagens que o agente não lê também chegam como arquivo, além dos 10 que a tela aceita.
const MAX_FILES: usize = 10 + MAX_IMAGES;
const DRAG_CHANNEL: &str = "mika:event:acp:files-dragged";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PickedFile {
    pub path: String,
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub image: Option<PickedImage>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PickedImage {
    pub mime_type: &'static str,
    pub data: String,
}

fn name_of(path: &Path) -> String {
    path.file_name().unwrap_or(path.as_os_str()).to_string_lossy().into_owned()
}

fn image_type(path: &Path) -> Option<&'static str> {
    match path.extension()?.to_str()?.to_ascii_lowercase().as_str() {
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "webp" => Some("image/webp"),
        "gif" => Some("image/gif"),
        _ => None,
    }
}

/// `None` também quando é grande demais ou não abre: aí segue como um arquivo qualquer.
fn read_image(path: &Path) -> Option<PickedImage> {
    let mime_type = image_type(path)?;
    let size = std::fs::metadata(path).ok()?.len();
    if size == 0 || size > MAX_IMAGE_BYTES as u64 {
        return None;
    }
    let data = base64::engine::general_purpose::STANDARD.encode(std::fs::read(path).ok()?);
    Some(PickedImage { mime_type, data })
}

/// Lê do disco: chame fora da thread da interface.
pub fn describe(paths: &[std::path::PathBuf]) -> Vec<PickedFile> {
    let mut room = MAX_IMAGES;
    let picked = paths.iter().filter(|path| path.exists()).map(|path| {
        let image = if room > 0 { read_image(path) } else { None };
        room -= usize::from(image.is_some());
        PickedFile { path: path.to_string_lossy().into_owned(), name: name_of(path), image }
    });
    picked.collect()
}

pub fn validate(files: &[String]) -> Result<(), String> {
    if files.len() > MAX_FILES {
        return Err(format!("envie até {MAX_FILES} arquivos por pedido"));
    }
    match files.iter().find(|file| !Path::new(file).is_absolute() || !Path::new(file).exists()) {
        Some(missing) => Err(format!("arquivo não encontrado: {missing}")),
        None => Ok(()),
    }
}

pub fn links(files: &[String]) -> Vec<Value> {
    let link = |file: &String| {
        let path = Path::new(file);
        let uri = Url::from_file_path(path).ok()?;
        let mut block = json!({ "type": "resource_link", "uri": uri.as_str(), "name": name_of(path) });
        if let Some(meta) = std::fs::metadata(path).ok().filter(|meta| meta.is_file()) {
            block["size"] = json!(meta.len());
        }
        Some(block)
    };
    files.iter().filter_map(link).collect()
}

pub fn names(files: &[String]) -> Vec<String> {
    files.iter().map(|file| name_of(Path::new(file))).collect()
}

/// O webview não entrega o caminho do que é solto nele; quem sabe é a janela.
pub fn watch_drops(window: &WebviewWindow) {
    let target = window.clone();
    window.on_window_event(move |event| {
        let WindowEvent::DragDrop(drag) = event else { return };
        match drag {
            DragDropEvent::Enter { .. } => announce(&target, "over", Vec::new()),
            DragDropEvent::Leave => announce(&target, "leave", Vec::new()),
            DragDropEvent::Drop { paths, .. } => {
                let (target, paths) = (target.clone(), paths.clone());
                tauri::async_runtime::spawn_blocking(move || announce(&target, "drop", describe(&paths)));
            }
            _ => {}
        }
    });
}

fn announce(window: &WebviewWindow, phase: &str, files: Vec<PickedFile>) {
    if let Err(error) = window.emit_to(window.label(), DRAG_CHANNEL, json!({ "phase": phase, "files": files })) {
        log::warn!("[acp] arquivos soltos na janela não chegaram à tela: {error}");
    }
}

#[cfg(test)]
mod tests {
    use super::super::tests::TestDir;
    use super::*;

    #[test]
    fn a_picked_file_reaches_the_agent_as_a_link_it_can_open() {
        let dir = TestDir::new("files");
        let notes = dir.path.join("notas do cliente.txt");
        let photo = dir.path.join("Foto.PNG");
        std::fs::write(&notes, "oi").unwrap();
        std::fs::write(&photo, [1, 2, 3]).unwrap();
        let huge = dir.path.join("grande.png");
        std::fs::File::create(&huge).unwrap().set_len(MAX_IMAGE_BYTES as u64 + 1).unwrap();

        let picked = describe(&[notes.clone(), photo, huge, dir.path.join("sumiu.txt")]);
        let kinds: Vec<_> = picked.iter().map(|file| (file.name.as_str(), file.image.as_ref().map(|image| image.data.as_str()))).collect();
        assert_eq!(kinds, [("notas do cliente.txt", None), ("Foto.PNG", Some("AQID")), ("grande.png", None)]);

        let files = vec![picked[0].path.clone()];
        assert!(validate(&files).is_ok());
        let link = &links(&files)[0];
        assert_eq!((&link["type"], &link["name"], &link["size"]), (&json!("resource_link"), &json!("notas do cliente.txt"), &json!(2)));
        let uri = Url::parse(link["uri"].as_str().unwrap()).unwrap();
        assert_eq!(uri.to_file_path().unwrap(), notes);

        assert!(validate(&["notas.txt".into()]).is_err());
        assert!(validate(&[dir.path.join("sumiu.txt").to_string_lossy().into_owned()]).is_err());
        assert!(validate(&vec![picked[0].path.clone(); MAX_FILES + 1]).is_err());
    }
}
