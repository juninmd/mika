//! Text of a PDF, page by page, and the picture of a page that is only an image.
//!
//! Each file is read on a thread of its own: a parser fed by strangers may recurse deep, panic or take
//! forever, and none of that can reach the turn. A thread that passes the limit is left behind; the
//! deadline inside the page loops makes it end soon after.

use std::time::{Duration, Instant};

use pdf_oxide::rendering::{render_page_fit, ImageFormat, RenderOptions};
use pdf_oxide::PdfDocument;

use super::request::{PdfFile, Source, MAX_PDF_BYTES};

/// For the page loops: what was read by then is used.
const READING_TIME: Duration = Duration::from_secs(40);
/// For everything, when one page alone hangs.
const TIME_LIMIT: Duration = Duration::from_secs(60);
const STACK: usize = 32 * 1024 * 1024;
const MAX_CHARS: usize = 3_000_000;
/// Fewer readable characters per page than this, on average: the page is a picture.
const SCANNED_BELOW: usize = 25;
/// Pages read by the vision model: each one is a call to it.
const SCANNED_PAGES: usize = 5;
const SCANNED_SIDE: u32 = 1_600;

pub(super) struct Extracted {
    pub(super) pages: Vec<String>,
    pub(super) total_pages: usize,
    /// JPEG of the first pages, only when the file is a scan.
    pub(super) pictures: Vec<Vec<u8>>,
}

impl Extracted {
    pub(super) fn is_scanned(&self) -> bool {
        looks_scanned(&self.pages)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum PdfError {
    Missing,
    TooLarge,
    Locked,
    Broken,
    Slow,
}

impl PdfError {
    pub(super) fn message(self, name: &str) -> String {
        match self {
            Self::Missing => format!("Não encontrei o arquivo \"{name}\". Ele pode ter sido movido ou apagado."),
            Self::TooLarge => format!("O PDF \"{name}\" passa de {} MB.", MAX_PDF_BYTES / 1024 / 1024),
            Self::Locked => format!("O PDF \"{name}\" tem senha. Salve uma cópia sem senha e envie de novo."),
            Self::Broken => format!("Não consegui abrir \"{name}\": o arquivo está corrompido ou não é um PDF."),
            Self::Slow => format!("O PDF \"{name}\" demorou demais para abrir. Tente enviar só as páginas que importam."),
        }
    }
}

pub(super) async fn read(file: PdfFile) -> Result<Extracted, PdfError> {
    let (sender, receiver) = tokio::sync::oneshot::channel();
    let reader = move || {
        let _ = sender.send(load(file.source).and_then(extract));
    };
    std::thread::Builder::new().name("pdf-reader".into()).stack_size(STACK).spawn(reader).map_err(|_| PdfError::Broken)?;
    match tokio::time::timeout(TIME_LIMIT, receiver).await {
        // The sender is gone without an answer: the parser panicked.
        Ok(answer) => answer.unwrap_or(Err(PdfError::Broken)),
        Err(_) => Err(PdfError::Slow),
    }
}

fn load(source: Source) -> Result<Vec<u8>, PdfError> {
    let path = match source {
        Source::Bytes(bytes) => return Ok(bytes),
        Source::Path(path) => path,
    };
    let size = std::fs::metadata(&path).ok().filter(|found| found.is_file()).ok_or(PdfError::Missing)?.len();
    if size > MAX_PDF_BYTES as u64 {
        return Err(PdfError::TooLarge);
    }
    std::fs::read(&path).map_err(|_| PdfError::Missing)
}

fn extract(bytes: Vec<u8>) -> Result<Extracted, PdfError> {
    let pdf = PdfDocument::from_bytes(bytes).map_err(broken)?;
    if !pdf.is_authenticated() {
        return Err(PdfError::Locked);
    }
    let total_pages = pdf.page_count().map_err(broken)?;
    if total_pages == 0 {
        return Err(PdfError::Broken);
    }
    let until = Instant::now() + READING_TIME;
    let pages = page_texts(&pdf, total_pages, until);
    let pictures = if looks_scanned(&pages) { page_pictures(&pdf, total_pages, until) } else { Vec::new() };
    Ok(Extracted { pages, total_pages, pictures })
}

fn broken(error: pdf_oxide::Error) -> PdfError {
    log::warn!("[chat] PDF recusado: {error}");
    PdfError::Broken
}

fn page_texts(pdf: &PdfDocument, total: usize, until: Instant) -> Vec<String> {
    let mut left = MAX_CHARS;
    let mut pages = Vec::new();
    for page in 0..total {
        if left == 0 || Instant::now() > until {
            break;
        }
        let text = pdf.extract_text(page).unwrap_or_else(|error| {
            log::warn!("[chat] página {} do PDF ilegível: {error}", page + 1);
            String::new()
        });
        let text: String = tidy(&text).chars().take(left).collect();
        left -= text.chars().count();
        pages.push(text);
    }
    pages
}

fn page_pictures(pdf: &PdfDocument, total: usize, until: Instant) -> Vec<Vec<u8>> {
    let mut options = RenderOptions::default();
    options.format = ImageFormat::Jpeg;
    let draw = |page| render_page_fit(pdf, page, SCANNED_SIDE, SCANNED_SIDE, &options);
    // Stops at the first page that does not draw: the pages read keep their numbers.
    let in_time = (0..total.min(SCANNED_PAGES)).take_while(|_| Instant::now() < until);
    in_time.map_while(|page| draw(page).ok()).map(|picture| picture.data).collect()
}

/// Layout spaces and blank lines cost tokens and say nothing.
fn tidy(text: &str) -> String {
    let lines = text.lines().map(|line| line.split_whitespace().collect::<Vec<_>>().join(" "));
    lines.filter(|line| !line.is_empty()).map(|line| line + "\n").collect()
}

fn looks_scanned(pages: &[String]) -> bool {
    // Some files map letters to private or replacement characters: that is not text either.
    let readable: usize = pages.iter().map(|page| page.chars().filter(|c| c.is_alphanumeric()).count()).sum();
    readable < pages.len() * SCANNED_BELOW
}

#[cfg(test)]
#[path = "extract_tests.rs"]
mod tests;
