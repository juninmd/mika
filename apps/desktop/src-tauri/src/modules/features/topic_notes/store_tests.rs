use super::*;

struct Scratch(PathBuf);
impl Scratch {
    fn new() -> Self {
        Self(std::env::temp_dir().join(format!("mika-topic-notes-{}", uuid::Uuid::new_v4())))
    }
    fn file(&self) -> PathBuf {
        self.0.join("topic-notes.json")
    }
    fn store(&self) -> NoteStore {
        NoteStore::open(&self.file()).unwrap()
    }
}
impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn draft(title: &str, key: &str, content: &str) -> NoteDraft {
    NoteDraft { title: title.into(), keys: vec![key.into()], content: content.into(), ..Default::default() }
}

#[test]
fn notes_survive_a_restart_and_an_edit_keeps_the_switch() {
    let dir = Scratch::new();
    let store = dir.store();
    let saved = store.save(draft("Elden Ring", "malenia", "Travou."), 1).unwrap();
    store.save(NoteDraft { id: Some(saved.id.clone()), enabled: Some(false), ..draft("Elden Ring", "malenia", "Travou.") }, 2).unwrap();
    store.save(NoteDraft { id: Some(saved.id.clone()), ..draft("Elden Ring", "malenia", "Passou.") }, 3).unwrap();

    let again = dir.store().list();
    assert_eq!(again.len(), 1);
    assert_eq!((again[0].content.as_str(), again[0].enabled, again[0].updated_at), ("Passou.", false, 3));
    store.delete(&saved.id).unwrap();
    assert!(dir.store().list().is_empty());
    assert_eq!(store.delete(&saved.id), Err("not_found".into()));
}

#[test]
fn jotting_twice_grows_one_note_and_never_repeats_a_line() {
    let dir = Scratch::new();
    let store = dir.store();
    store.jot(draft("Elden Ring", "malenia", "Build de sangramento."), false, 1).unwrap();
    store.jot(draft("elden ring", "radahn", "Zerou o Radahn."), false, 2).unwrap();
    let note = store.jot(draft("ELDEN RING", "radahn", "zerou o radahn."), false, 3).unwrap();
    assert_eq!(note.content, "Build de sangramento.\nZerou o Radahn.");
    assert_eq!(note.keys, ["malenia", "radahn"]);

    let note = store.jot(draft("Elden Ring", "malenia", "Agora joga de magia."), true, 4).unwrap();
    assert_eq!(note.content, "Agora joga de magia.");
    assert_eq!(store.list().len(), 1);
    assert_eq!(store.jot(draft("Elden Ring", "x", &"a".repeat(MAX_CONTENT)), false, 5), Err("note_full".into()));
}

#[test]
fn importing_the_same_card_twice_updates_its_notes_and_leaves_the_others_alone() {
    let dir = Scratch::new();
    let store = dir.store();
    store.save(draft("Reino", "reino", "Meu."), 1).unwrap();
    let card = || vec![draft("Reino", "reino", "Dela."), draft("Espada", "espada", "Fria."), draft("Sem texto", "x", "")];
    assert_eq!(store.import("Áurea", card(), 2).unwrap(), ImportReport { created: 2, updated: 0, skipped: 1 });
    assert_eq!(store.import("Áurea", card(), 3).unwrap(), ImportReport { created: 0, updated: 2, skipped: 1 });

    let notes = store.list();
    let seen: Vec<_> = notes.iter().map(|n| (n.title.as_str(), n.character.as_deref(), n.content.as_str())).collect();
    assert_eq!(seen, [("Reino", Some("Áurea"), "Dela."), ("Espada", Some("Áurea"), "Fria."), ("Reino", None, "Meu.")]);
}

#[test]
fn a_file_that_does_not_read_is_never_written_over_but_can_be_wiped() {
    let dir = Scratch::new();
    std::fs::create_dir_all(&dir.0).unwrap();
    std::fs::write(dir.file(), "{ quebrado").unwrap();
    let store = dir.store();
    assert_eq!(store.save(draft("a", "b", "c"), 1), Err("unreadable_file".into()));
    assert_eq!(std::fs::read_to_string(dir.file()).unwrap(), "{ quebrado");
    store.clear_all().unwrap();
    assert!(!dir.file().exists());
    assert!(store.save(draft("a", "b", "c"), 2).is_ok(), "a clean start does not need a restart");
}
