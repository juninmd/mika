//! Routines set off by what happens on the computer: a program that opened, a new file in a folder.
//! Read by comparing two looks, 20 s apart, so it works the same on every system. The first look at a
//! routine only learns how things are: what was already open or already there is not news.

use std::collections::{BTreeSet, HashMap, HashSet};
use std::path::Path;

use super::model::{Routine, MIN_INTERVAL_MINUTES};

/// A program that crashes and reopens does not make her repeat herself, and photos that arrive one by one
/// are told together.
const GAP_MS: i64 = MIN_INTERVAL_MINUTES * 60_000;
const NAMED_FILES: usize = 5;
/// What browsers call a download that is not finished.
const UNFINISHED: &[&str] = &["crdownload", "part", "partial", "download", "tmp"];

/// Which of the programs are open; the real one is `desktop::close::which_are_open`.
pub(super) type OpenApps = fn(&[String]) -> Result<Vec<bool>, String>;

enum Seen {
    App { open: bool, fired_at: Option<i64> },
    Folder(FolderSeen),
}

#[derive(Default)]
struct FolderSeen {
    known: HashSet<String>,
    growing: HashMap<String, u64>,
    /// Arrived, and not told yet.
    untold: BTreeSet<String>,
    fired_at: Option<i64>,
}

/// What the last look saw, by routine and target: a routine that is paused or edited starts over.
#[derive(Default)]
pub(super) struct Watch {
    seen: HashMap<(String, String), Seen>,
}

/// A routine to run and, for its prompt, what set it off.
#[derive(Debug, PartialEq)]
pub(super) struct Happened {
    pub routine: Routine,
    pub what: String,
}

impl Watch {
    pub fn look(&mut self, routines: Vec<Routine>, open_apps: OpenApps, now_ms: i64) -> Vec<Happened> {
        let targets: HashSet<(String, String)> = routines.iter().filter_map(key).collect();
        self.seen.retain(|key, _| targets.contains(key));
        let open = apps_now(&routines, open_apps);
        routines.into_iter().filter_map(|routine| self.look_at(routine, &open, now_ms)).collect()
    }

    fn look_at(&mut self, routine: Routine, open: &HashMap<String, bool>, now_ms: i64) -> Option<Happened> {
        let key = key(&routine)?;
        let target = key.1.clone();
        let what = match routine.kind.as_str() {
            "app" => app_opened(self.seen.entry(key), *open.get(&target)?, now_ms).then(|| format!("the program \"{target}\" was just opened."))?,
            _ => arrived(&target, &new_files(self.seen.entry(key), Path::new(&target), now_ms)?),
        };
        Some(Happened { routine, what })
    }
}

type Slot<'a> = std::collections::hash_map::Entry<'a, (String, String), Seen>;

fn key(routine: &Routine) -> Option<(String, String)> {
    Some((routine.id.clone(), routine.target.clone()?))
}

/// Empty when the windows could not be read: nothing is known, so nothing opened or closed.
fn apps_now(routines: &[Routine], open_apps: OpenApps) -> HashMap<String, bool> {
    let names: Vec<String> = routines.iter().filter(|r| r.kind == "app").filter_map(|r| r.target.clone()).collect();
    if names.is_empty() {
        return HashMap::new();
    }
    match open_apps(&names) {
        Ok(open) => names.into_iter().zip(open).collect(),
        Err(error) => {
            log::warn!("rotinas por programa: {error}");
            HashMap::new()
        }
    }
}

fn app_opened(slot: Slot<'_>, open_now: bool, now_ms: i64) -> bool {
    let Seen::App { open, fired_at } = slot.or_insert(Seen::App { open: open_now, fired_at: None }) else { return false };
    let opened = open_now && !*open && gap_is_over(*fired_at, now_ms);
    *open = open_now;
    if opened {
        *fired_at = Some(now_ms);
    }
    opened
}

fn gap_is_over(fired_at: Option<i64>, now_ms: i64) -> bool {
    fired_at.is_none_or(|at| now_ms - at >= GAP_MS)
}

/// Files that were not there and stopped growing between two looks. `None` when there is nothing to tell now.
fn new_files(slot: Slot<'_>, folder: &Path, now_ms: i64) -> Option<Vec<String>> {
    let now = files_in(folder)?;
    let Seen::Folder(seen) = slot.or_insert_with(|| Seen::Folder(FolderSeen { known: now.clone(), ..FolderSeen::default() })) else { return None };
    seen.take_in(folder, now);
    if seen.untold.is_empty() || !gap_is_over(seen.fired_at, now_ms) {
        return None;
    }
    seen.fired_at = Some(now_ms);
    Some(std::mem::take(&mut seen.untold).into_iter().collect())
}

impl FolderSeen {
    fn take_in(&mut self, folder: &Path, now: HashSet<String>) {
        let before = std::mem::take(&mut self.growing);
        for name in now.difference(&self.known) {
            let Ok(size) = folder.join(name).metadata().map(|file| file.len()) else { continue };
            if before.get(name) == Some(&size) {
                self.untold.insert(name.clone());
            } else {
                self.growing.insert(name.clone(), size);
            }
        }
        self.untold.retain(|name| now.contains(name));
        // A file that left and comes back is new again; one still growing is not known yet.
        self.known = now.into_iter().filter(|name| !self.growing.contains_key(name)).collect();
    }
}

/// `None` when the folder cannot be read (an unplugged drive): its files did not leave.
fn files_in(folder: &Path) -> Option<HashSet<String>> {
    let entries = std::fs::read_dir(folder).inspect_err(|error| log::info!("rotina: {} não abriu: {error}", folder.display())).ok()?;
    let files = entries.flatten().filter(|entry| entry.file_type().is_ok_and(|kind| kind.is_file()));
    Some(files.map(|entry| entry.file_name().to_string_lossy().into_owned()).filter(|name| is_finished(name)).collect())
}

fn is_finished(name: &str) -> bool {
    let extension = name.rsplit_once('.').map(|(_, end)| end.to_lowercase()).unwrap_or_default();
    !name.starts_with(['.', '~']) && !UNFINISHED.contains(&extension.as_str())
}

/// Whoever sent the file chose its name.
fn arrived(folder: &str, files: &[String]) -> String {
    let names = files.iter().take(NAMED_FILES).cloned().collect::<Vec<_>>().join("\n");
    let names = crate::modules::browser::label_untrusted_content("NOMES_DE_ARQUIVO", &names);
    format!("{} new file(s) in the folder \"{folder}\". Their names:\n{names}", files.len())
}

#[cfg(test)]
#[path = "events_tests.rs"]
mod tests;
