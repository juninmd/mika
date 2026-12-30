//! `topic-notes.json`: the whole list in memory, rewritten on each change. One instance per process: a
//! second one would write its older copy over the first.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, MutexGuard, OnceLock};

use serde::{Deserialize, Serialize};
use tauri::AppHandle;

use super::model::{Note, NoteDraft, MAX_CONTENT, MAX_NOTES};

/// Relative to `<app_data>`; also what `update_backup` copies.
pub(crate) const NOTES_FILE: &str = "plugins/mika.topic-notes/topic-notes.json";

#[derive(Default, Serialize, Deserialize)]
struct NotesFile {
    version: u32,
    notes: Vec<Note>,
}

pub(crate) struct NoteStore {
    path: PathBuf,
    notes: Mutex<Vec<Note>>,
    /// The file is there and could not be read: saving would erase it.
    unreadable: AtomicBool,
}

#[derive(Debug, Default, PartialEq, Serialize)]
pub(crate) struct ImportReport {
    pub created: usize,
    pub updated: usize,
    /// Incomplete, or over the limit.
    pub skipped: usize,
}

impl NoteStore {
    pub fn open(path: &Path) -> Result<Self, String> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| format!("could not create {}: {e}", parent.display()))?;
        }
        let (notes, unreadable) = match read(path) {
            Ok(notes) => (notes, false),
            Err(error) => {
                log::error!("topic notes: {error}; nothing will be saved over it");
                (Vec::new(), true)
            }
        };
        Ok(Self { path: path.to_path_buf(), notes: Mutex::new(notes), unreadable: AtomicBool::new(unreadable) })
    }

    fn lock(&self) -> MutexGuard<'_, Vec<Note>> {
        self.notes.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn list(&self) -> Vec<Note> {
        self.lock().clone()
    }

    /// Works on a copy and keeps it only once it is on disk, so memory never says more than the file.
    fn change<T>(&self, edit: impl FnOnce(&mut Vec<Note>) -> Result<T, String>) -> Result<T, String> {
        if self.unreadable.load(Ordering::Relaxed) {
            return Err("unreadable_file".into());
        }
        let mut notes = self.lock();
        let mut next = notes.clone();
        let result = edit(&mut next)?;
        let file = NotesFile { version: 1, notes: next };
        let json = serde_json::to_vec_pretty(&file).map_err(|e| e.to_string())?;
        crate::config::atomic::write_atomic(&self.path, &json).map_err(|e| format!("could not write {}: {e}", self.path.display()))?;
        *notes = file.notes;
        Ok(result)
    }

    /// Creates (new notes come first) or, with an `id`, replaces.
    pub fn save(&self, draft: NoteDraft, now: i64) -> Result<Note, String> {
        let draft = draft.checked()?;
        self.change(|notes| {
            let Some(id) = draft.id.clone() else {
                room_for_one(notes)?;
                notes.insert(0, build(draft, new_id(), now));
                return Ok(notes[0].clone());
            };
            let slot = notes.iter_mut().find(|note| note.id == id).ok_or("not_found")?;
            let enabled = draft.enabled.or(Some(slot.enabled));
            *slot = build(NoteDraft { enabled, ..draft }, id, now);
            Ok(slot.clone())
        })
    }

    /// Mika writing it down: the note with that title grows; `rewrite` swaps its text.
    pub fn jot(&self, draft: NoteDraft, rewrite: bool, now: i64) -> Result<Note, String> {
        let title = draft.title.trim().to_lowercase();
        let Some(known) = self.list().into_iter().find(|note| note.character.is_none() && note.title.to_lowercase() == title) else {
            return self.save(draft, now);
        };
        let mut keys = known.keys;
        keys.extend(draft.keys);
        let addition = draft.content.trim();
        if addition.is_empty() {
            return Err("missing_content".into());
        }
        let content = if rewrite {
            addition.to_string()
        } else if known.content.to_lowercase().contains(&addition.to_lowercase()) {
            known.content
        } else {
            format!("{}\n{addition}", known.content)
        };
        if content.chars().count() > MAX_CONTENT {
            return Err("note_full".into());
        }
        self.save(NoteDraft { id: Some(known.id), title: known.title, keys, also_keys: known.also_keys, content, always: known.always, enabled: None, character: None }, now)
    }

    pub fn delete(&self, id: &str) -> Result<(), String> {
        self.change(|notes| {
            let before = notes.len();
            notes.retain(|note| note.id != id);
            if notes.len() == before { Err("not_found".into()) } else { Ok(()) }
        })
    }

    /// The notes of an imported character. Importing the same card again updates them instead of doubling.
    pub fn import(&self, character: &str, drafts: Vec<NoteDraft>, now: i64) -> Result<ImportReport, String> {
        self.change(|notes| {
            let mut report = ImportReport::default();
            let mut fresh = Vec::new();
            for draft in drafts {
                let draft = NoteDraft { id: None, character: Some(character.to_string()), ..draft };
                let Ok(draft) = draft.checked() else {
                    report.skipped += 1;
                    continue;
                };
                let same = |note: &&mut Note| note.character == draft.character && note.title == draft.title && note.keys == draft.keys;
                if let Some(slot) = notes.iter_mut().find(same) {
                    let enabled = Some(slot.enabled);
                    *slot = build(NoteDraft { enabled, ..draft }, slot.id.clone(), now);
                    report.updated += 1;
                } else if notes.len() + fresh.len() >= MAX_NOTES {
                    report.skipped += 1;
                } else {
                    fresh.push(build(draft, new_id(), now));
                    report.created += 1;
                }
            }
            fresh.append(notes);
            *notes = fresh;
            Ok(report)
        })
    }

    /// "Delete everything": also when the file could not be read, since it is the user's text all the same.
    pub fn clear_all(&self) -> Result<(), String> {
        let mut notes = self.lock();
        match std::fs::remove_file(&self.path) {
            Err(error) if error.kind() != std::io::ErrorKind::NotFound => return Err(error.to_string()),
            _ => notes.clear(),
        }
        self.unreadable.store(false, Ordering::Relaxed);
        Ok(())
    }
}

fn read(path: &Path) -> Result<Vec<Note>, String> {
    let bytes = match std::fs::read(path) {
        Ok(bytes) => bytes,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => return Err(format!("could not read {}: {error}", path.display())),
    };
    let file: NotesFile = serde_json::from_slice(&bytes).map_err(|e| format!("{} is not valid: {e}", path.display()))?;
    Ok(file.notes)
}

fn build(draft: NoteDraft, id: String, now: i64) -> Note {
    Note {
        id,
        title: draft.title,
        keys: draft.keys,
        also_keys: draft.also_keys,
        content: draft.content,
        always: draft.always,
        enabled: draft.enabled.unwrap_or(true),
        character: draft.character,
        updated_at: now,
    }
}

fn room_for_one(notes: &[Note]) -> Result<(), String> {
    if notes.len() >= MAX_NOTES { Err("too_many".into()) } else { Ok(()) }
}

fn new_id() -> String {
    format!("tn_{}", &uuid::Uuid::new_v4().simple().to_string()[..12])
}

static STORE: OnceLock<NoteStore> = OnceLock::new();

/// The process' store, opened on first use.
pub(crate) fn note_store(app: &AppHandle) -> Result<&'static NoteStore, String> {
    if STORE.get().is_none() {
        let dir = crate::state::app_data_dir(app).map_err(|e| e.to_string())?;
        let _ = STORE.set(NoteStore::open(&dir.join(NOTES_FILE))?);
    }
    STORE.get().ok_or_else(|| "topic notes store unavailable".into())
}

/// For the prompt, which has no `AppHandle`. `None` only before boot registers the feature.
pub(super) fn note_reader() -> Option<&'static NoteStore> {
    STORE.get()
}

#[cfg(test)]
#[path = "store_tests.rs"]
mod tests;
