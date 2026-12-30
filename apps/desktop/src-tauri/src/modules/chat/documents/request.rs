//! The PDFs of a `mika:chat-send` payload. A file picked or dropped comes as its path; one that was
//! pasted has no path and comes as base64.

use std::path::{Path, PathBuf};

use base64::Engine as _;
use serde_json::Value;

/// Same limit as `CHAT_MAX_PDF_BYTES` in the Zod contract.
pub(super) const MAX_PDF_BYTES: usize = 30 * 1024 * 1024;
const MAX_NAME_CHARS: usize = 120;

#[derive(Debug, Clone, PartialEq, Eq)]
pub(in crate::modules::chat) struct PdfFile {
    pub(super) name: String,
    pub(super) source: Source,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum Source {
    Path(PathBuf),
    Bytes(Vec<u8>),
}

pub(in crate::modules::chat) fn is_pdf(item: &Value) -> bool {
    item.get("type").and_then(Value::as_str) == Some("pdf")
}

/// How many attachments a message takes is checked with the images (`attachments::parse_attachments`).
pub(in crate::modules::chat) fn parse(payload: &Value) -> Result<Vec<PdfFile>, String> {
    let items = payload.get("attachments").and_then(Value::as_array).into_iter().flatten();
    items.filter(|item| is_pdf(item)).map(parse_one).collect()
}

fn parse_one(item: &Value) -> Result<PdfFile, String> {
    let field = |name: &str| item.get(name).and_then(Value::as_str).unwrap_or_default();
    if !field("path").is_empty() {
        return from_path(Path::new(field("path")));
    }
    let data = field("data");
    if data.is_empty() {
        return Err("O PDF anexado está vazio.".into());
    }
    if data.len() > MAX_PDF_BYTES.div_ceil(3) * 4 {
        return Err(super::extract::PdfError::TooLarge.message(&clean_name(field("name"))));
    }
    let bytes = base64::engine::general_purpose::STANDARD.decode(data).map_err(|_| "O PDF anexado não está em base64 válido.".to_string())?;
    Ok(PdfFile { name: clean_name(field("name")), source: Source::Bytes(bytes) })
}

/// The window sends the path: only a `.pdf` with a full path, so this route does not read any other file.
fn from_path(path: &Path) -> Result<PdfFile, String> {
    let is_pdf = path.extension().is_some_and(|extension| extension.eq_ignore_ascii_case("pdf"));
    if !path.is_absolute() || !is_pdf {
        return Err("Só é possível anexar imagens e PDFs à conversa.".into());
    }
    let name = path.file_name().unwrap_or_default().to_string_lossy();
    Ok(PdfFile { name: clean_name(&name), source: Source::Path(path.to_path_buf()) })
}

fn clean_name(name: &str) -> String {
    let name: String = name.chars().filter(|c| !c.is_control()).take(MAX_NAME_CHARS).collect();
    if name.trim().is_empty() { "documento.pdf".into() } else { name.trim().to_string() }
}

/// What the history says when a file came with no words. The composer already sends a sentence.
pub(in crate::modules::chat) fn resolve_user_text(message: &str, files: &[PdfFile]) -> String {
    match files.first() {
        Some(file) if message.is_empty() => format!("Resuma o PDF \"{}\".", file.name),
        _ => message.to_string(),
    }
}

#[cfg(test)]
#[path = "request_tests.rs"]
mod tests;
