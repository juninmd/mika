//! `chronicles.json`: the whole chapter chain in memory, rewritten on each change. One instance
//! per process: two writers over the same file would resurrect what the other erased.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, MutexGuard, OnceLock};

use serde::{Deserialize, Serialize};
use tauri::AppHandle;

use super::model::{Chapter, MAX_CHAPTERS};

/// Relative to `<app_data>`; wiped by `clear_history`.
pub(crate) const CHRONICLES_FILE: &str = "chronicles.json";

#[derive(Default, Serialize, Deserialize)]
struct ChroniclesFile {
    version: u32,
    chapters: Vec<Chapter>,
}

pub(crate) struct ChronicleStore {
    path: PathBuf,
    chapters: Mutex<Vec<Chapter>>,
    /// The file is there and could not be read: saving would erase it.
    unreadable: AtomicBool,
}

impl ChronicleStore {
    pub fn open(path: &Path) -> Result<Self, String> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| format!("could not create {}: {e}", parent.display()))?;
        }
        let (chapters, unreadable) = match read(path) {
            Ok(chapters) => (chapters, false),
            Err(error) => {
                log::error!("chronicles: {error}; nothing will be saved over it");
                (Vec::new(), true)
            }
        };
        Ok(Self { path: path.to_path_buf(), chapters: Mutex::new(chapters), unreadable: AtomicBool::new(unreadable) })
    }

    fn lock(&self) -> MutexGuard<'_, Vec<Chapter>> {
        self.chapters.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn readable(&self) -> bool {
        !self.unreadable.load(Ordering::Relaxed)
    }

    pub fn list(&self) -> Vec<Chapter> {
        self.lock().clone()
    }

    pub fn get(&self, id: &str) -> Option<Chapter> {
        self.lock().iter().find(|chapter| chapter.id == id).cloned()
    }

    fn change<T>(&self, edit: impl FnOnce(&mut Vec<Chapter>) -> Result<T, String>) -> Result<T, String> {
        if !self.readable() {
            return Err("unreadable_file".into());
        }
        let mut chapters = self.lock();
        let mut next = chapters.clone();
        let result = edit(&mut next)?;
        while next.len() > MAX_CHAPTERS {
            let removed = next.remove(0);
            for chapter in &mut next {
                if chapter.parent_id.as_deref() == Some(removed.id.as_str()) {
                    chapter.parent_id = None;
                }
            }
        }
        let file = ChroniclesFile { version: 1, chapters: next };
        let json = serde_json::to_vec_pretty(&file).map_err(|e| e.to_string())?;
        crate::config::atomic::write_atomic(&self.path, &json)
            .map_err(|e| format!("could not write {}: {e}", self.path.display()))?;
        *chapters = file.chapters;
        Ok(result)
    }

    /// Appends one chapter, dropping the oldest when the book is full.
    pub fn append(&self, chapter: Chapter) -> Result<Chapter, String> {
        self.change(|chapters| {
            if chapters.iter().any(|known| known.id == chapter.id) {
                return Err("duplicate_chapter".into());
            }
            chapters.push(chapter.clone());
            Ok(chapter)
        })
    }

    /// Marks the chosen choice on the parent; one linear path per chapter.
    #[cfg(test)]
    pub fn record_choice(&self, chapter_id: &str, choice_id: &str) -> Result<Chapter, String> {
        self.change(|chapters| {
            let chapter = chapters.iter_mut().find(|known| known.id == chapter_id).ok_or("not_found")?;
            mark_choice(chapter, choice_id)
        })
    }

    /// Records the parent's choice and appends its child in one atomic write: a failed append never
    /// leaves the parent marked as chosen without a continuation.
    pub fn record_choice_and_append(&self, chapter_id: &str, choice_id: &str, child: Chapter) -> Result<(Chapter, Chapter), String> {
        self.change(|chapters| {
            let parent = chapters.iter_mut().find(|known| known.id == chapter_id).ok_or("not_found")?;
            if parent.chosen_choice_id.is_some() {
                return Err("already_chosen".into());
            }
            let parent = mark_choice(parent, choice_id)?;
            if chapters.iter().any(|known| known.id == child.id) {
                return Err("duplicate_chapter".into());
            }
            chapters.push(child.clone());
            Ok((parent, child))
        })
    }

    /// "Delete everything": also when the file could not be read, since it is the user's story all the same.
    pub fn clear_all(&self) -> Result<(), String> {
        let mut chapters = self.lock();
        match std::fs::remove_file(&self.path) {
            Err(error) if error.kind() != std::io::ErrorKind::NotFound => return Err(error.to_string()),
            _ => chapters.clear(),
        }
        self.unreadable.store(false, Ordering::Relaxed);
        Ok(())
    }
}

fn mark_choice(chapter: &mut Chapter, choice_id: &str) -> Result<Chapter, String> {
    let choice = chapter.choices.iter().find(|choice| choice.id == choice_id).ok_or("invalid_choice")?;
    chapter.chosen_choice_id = Some(choice.id.clone());
    chapter.chosen_text = Some(choice.text.clone());
    Ok(chapter.clone())
}

fn read(path: &Path) -> Result<Vec<Chapter>, String> {
    let bytes = match std::fs::read(path) {
        Ok(bytes) => bytes,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => return Err(format!("could not read {}: {error}", path.display())),
    };
    let file: ChroniclesFile = serde_json::from_slice(&bytes).map_err(|e| format!("{} is not valid: {e}", path.display()))?;
    Ok(file.chapters)
}

static STORE: OnceLock<ChronicleStore> = OnceLock::new();

/// The process' store, opened on first use.
pub(crate) fn chronicle_store(app: &AppHandle) -> Result<&'static ChronicleStore, String> {
    if STORE.get().is_none() {
        let dir = crate::state::app_data_dir(app).map_err(|e| e.to_string())?;
        let _ = STORE.set(ChronicleStore::open(&dir.join(CHRONICLES_FILE))?);
    }
    STORE.get().ok_or_else(|| "chronicle store unavailable".into())
}

#[cfg(test)]
#[path = "store_tests.rs"]
mod tests;
