//! PDFs the user sends in the chat (`mika:chat-send`). The history stores only what was SAID, so the
//! text of a file stays here, by conversation, and every turn gets what bears on its question
//! ([`context`]): "resume" and, ten minutes later, "e qual é a multa?" are answered from the same file.
//!
//! In RAM only, like `tool_recall`: a contract or an exam is more than the history should store. It dies
//! with the conversation, when the app closes, or when newer files push it out.
//!
//! The file is hostile input: closed type, size limit, own thread with a time limit ([`extract`]), and its
//! words reach the model labelled as text from outside.

mod excerpt;
mod extract;
mod request;
mod scanned;

use std::collections::VecDeque;
use std::sync::Mutex;

use excerpt::Document;

pub(super) use request::{is_pdf, parse, resolve_user_text};

use crate::config::store::ConfigStore;
use crate::modules::brain::tools::prompts;
use crate::modules::browser::label_untrusted_content;
use crate::modules::tools::long_text;

const ORIGIN: &str = "PDF";
/// Files kept, counting every conversation.
const KEEP: usize = 8;
/// Turns that did not touch the file before it goes from excerpt to a one-line mention.
const QUIET_TURNS: u8 = 3;

/// Characters of a file per turn. The turn that brings it reads more than the ones that ask about it.
const FIRST_READING: usize = 48_000;
const FOLLOW_UP: usize = 16_000;
const UNKNOWN_WINDOW: usize = 12_000;
/// Part of the model's window, in percent, that files may take.
const WINDOW_SHARE: usize = 30;
/// Cautious for Portuguese, which takes more tokens than English.
const CHARS_PER_TOKEN: usize = 3;

struct Open {
    session: String,
    document: Document,
    /// Turns since the file was sent or last bore on the question; `None` before its first turn.
    quiet: Option<u8>,
}

#[derive(Default)]
struct Shelf(VecDeque<Open>);

static SHELF: Mutex<Shelf> = Mutex::new(Shelf(VecDeque::new()));

fn shelf() -> std::sync::MutexGuard<'static, Shelf> {
    SHELF.lock().unwrap_or_else(|e| e.into_inner())
}

/// Reads the files and keeps them for this conversation. The error is ready for the user.
pub(super) async fn open(store: &ConfigStore, app: Option<&tauri::AppHandle>, session: &str, files: Vec<request::PdfFile>) -> Result<(), String> {
    let mut read = Vec::new();
    for file in files {
        read.push(read_one(store, app, file).await?);
    }
    let mut shelf = shelf();
    read.into_iter().for_each(|document| shelf.put(session, document));
    Ok(())
}

async fn read_one(store: &ConfigStore, app: Option<&tauri::AppHandle>, file: request::PdfFile) -> Result<Document, String> {
    let name = file.name.clone();
    let extracted = extract::read(file).await.map_err(|error| error.message(&name))?;
    let extracted = if extracted.is_scanned() { scanned::transcribe(store, app, &name, extracted).await? } else { extracted };
    log::info!("[chat] PDF lido: {} de {} páginas", extracted.pages.len(), extracted.total_pages);
    Ok(Document::new(name, extracted.pages, extracted.total_pages))
}

/// How many characters of files fit in a turn of this model.
pub(super) async fn budget(store: &ConfigStore, provider: &str, model: &str) -> usize {
    match crate::modules::llm::model_profile::effective_context_window(store, provider, model).await.filter(|window| *window > 0) {
        Some(window) => window as usize * WINDOW_SHARE / 100 * CHARS_PER_TOKEN,
        None => UNKNOWN_WINDOW,
    }
}

/// The files of this conversation, as the turn that asks `question` should see them.
pub(super) fn context(session: &str, question: &str, budget: usize) -> Option<String> {
    let documents = shelf().context(session, question, budget)?;
    Some(prompts::render(prompts::OPEN_DOCUMENTS, &[("documents", &label_untrusted_content(ORIGIN, &documents))]))
}

pub(super) fn any(session: &str) -> bool {
    shelf().0.iter().any(|open| open.session == session)
}

pub(super) fn forget(session: &str) {
    shelf().0.retain(|open| open.session != session);
}

pub(super) fn forget_all() {
    shelf().0.clear();
}

impl Shelf {
    /// The same file sent again replaces the old reading.
    fn put(&mut self, session: &str, document: Document) {
        self.0.retain(|open| open.session != session || open.document.name != document.name);
        if self.0.len() == KEEP {
            self.0.pop_front();
        }
        self.0.push_back(Open { session: session.to_string(), document, quiet: None });
    }

    fn context(&mut self, session: &str, question: &str, budget: usize) -> Option<String> {
        let mut open: Vec<&mut Open> = self.0.iter_mut().filter(|open| open.session == session).collect();
        open.iter_mut().for_each(|open| open.hear(question));
        let reading = open.iter().filter(|open| open.is_active()).count().max(1);
        let described: Vec<String> = open.iter().map(|open| open.describe(question, budget / reading)).collect();
        (!described.is_empty()).then(|| described.join("\n\n"))
    }
}

impl Open {
    fn hear(&mut self, question: &str) {
        self.quiet = match self.quiet {
            None => Some(0),
            Some(_) if self.document.bears_on(question) => Some(1),
            Some(turns) => Some(turns.saturating_add(1)),
        };
    }

    fn is_active(&self) -> bool {
        self.quiet.is_none_or(|turns| turns <= QUIET_TURNS)
    }

    fn describe(&self, question: &str, budget: usize) -> String {
        let budget = budget.min(if self.quiet == Some(0) { FIRST_READING } else { FOLLOW_UP });
        let document = &self.document;
        if self.is_active() && document.length() <= budget {
            return format!("{}\n{}", document.title(), document.text());
        }
        let place = long_text::first_piece(ORIGIN, document.text(), 0).more.map(|more| more["id"].clone()).unwrap_or_default();
        let whole = format!("The whole text: {{\"tool\":\"{}\",\"id\":{place},\"from\":0}}.", long_text::READ_MORE_TOOL);
        if !self.is_active() {
            return format!("{} Not shown now. {whole}", document.title());
        }
        format!("{} ONLY EXCERPTS below, not the whole file. {whole}\n{}", document.title(), document.excerpts(question, budget))
    }
}

#[cfg(test)]
mod test_pdf;
#[cfg(test)]
mod tests;
