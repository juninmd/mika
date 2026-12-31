use super::*;
use crate::modules::features::chronicles::model::{Choice, Draft};

struct Scratch(PathBuf);
impl Scratch {
    fn new() -> Self {
        Self(std::env::temp_dir().join(format!("mika-chronicles-store-{}", uuid::Uuid::new_v4())))
    }
    fn file(&self) -> PathBuf {
        self.0.join("chronicles.json")
    }
    fn store(&self) -> ChronicleStore {
        ChronicleStore::open(&self.file()).unwrap()
    }
}
impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn draft(title: &str, choices: &[&str]) -> Draft {
    Draft { title: title.into(), scene: format!("Cena de {title}."), choices: choices.iter().map(|c| c.to_string()).collect() }
}

fn chapter(title: &str, now: i64) -> Chapter {
    Chapter::new(draft(title, &["Lutar", "Fugir", "Conversar"]), "session-1", "Malenia", None, now)
}

#[test]
fn chapters_survive_a_restart_and_choices_are_recorded_on_the_parent() {
    let dir = Scratch::new();
    let store = dir.store();
    let parent = store.append(chapter("A Dança das Asas", 1)).unwrap();
    assert_eq!(parent.choices.len(), 3);
    let recorded = store.record_choice(&parent.id, "c2").unwrap();
    assert_eq!((recorded.chosen_choice_id.as_deref(), recorded.chosen_text.as_deref()), (Some("c2"), Some("Fugir")));

    let again = dir.store().get(&parent.id).unwrap();
    assert_eq!(again.chosen_text.as_deref(), Some("Fugir"));
    assert_eq!(again.choices.iter().map(|c| c.id.as_str()).collect::<Vec<_>>(), ["c1", "c2", "c3"]);
    assert_eq!(store.record_choice(&parent.id, "c9"), Err("invalid_choice".into()));
    assert_eq!(store.record_choice("missing", "c1"), Err("not_found".into()));
}

#[test]
fn a_chapter_keeps_one_chosen_path_and_a_retry_cannot_branch_it_twice() {
    let dir = Scratch::new();
    let store = dir.store();
    let parent = store.append(chapter("A Dança das Asas", 1)).unwrap();
    let mut child = chapter("O Salto", 2);
    child.parent_id = Some(parent.id.clone());
    let (marked, appended) = store.record_choice_and_append(&parent.id, "c2", child).unwrap();
    assert_eq!(marked.chosen_text.as_deref(), Some("Fugir"));
    assert_eq!(appended.parent_id.as_deref(), Some(parent.id.as_str()));

    let mut retry = chapter("Outro caminho", 3);
    retry.parent_id = Some(parent.id.clone());
    assert_eq!(store.record_choice_and_append(&parent.id, "c1", retry), Err("already_chosen".into()));
    assert_eq!(store.list().len(), 2, "the rejected retry appended nothing");
    assert_eq!(store.get(&parent.id).unwrap().chosen_text.as_deref(), Some("Fugir"));
}

#[test]
fn a_child_keeps_its_parent_and_the_oldest_chapter_makes_room_at_the_cap() {
    let dir = Scratch::new();
    let store = dir.store();
    let first = store.append(chapter("Capítulo 0", 0)).unwrap();
    let mut last = first.clone();
    for i in 1..=MAX_CHAPTERS {
        let mut next = chapter(&format!("Capítulo {i}"), i as i64);
        next.parent_id = Some(last.id.clone());
        last = store.append(next).unwrap();
    }
    let chapters = store.list();
    assert_eq!(chapters.len(), MAX_CHAPTERS);
    assert!(chapters.iter().all(|c| c.id != first.id), "the oldest chapter must leave the book");
    assert_eq!(chapters.last().unwrap().parent_id.as_deref(), chapters.get(chapters.len() - 2).map(|c| c.id.as_str()));
    assert_eq!(store.get(&last.id).unwrap().title, format!("Capítulo {MAX_CHAPTERS}"));
}

#[test]
fn a_file_that_does_not_read_is_never_written_over_but_can_be_wiped() {
    let dir = Scratch::new();
    std::fs::create_dir_all(&dir.0).unwrap();
    std::fs::write(dir.file(), "{ quebrado").unwrap();
    let store = dir.store();
    assert!(!store.readable());
    assert_eq!(store.append(chapter("a", 1)), Err("unreadable_file".into()));
    assert_eq!(std::fs::read_to_string(dir.file()).unwrap(), "{ quebrado");
    store.clear_all().unwrap();
    assert!(!dir.file().exists());
    assert!(store.readable());
    assert!(store.append(chapter("a", 2)).is_ok(), "a clean start does not need a restart");
}

#[test]
fn a_chapter_draft_is_capped_to_three_choices_and_safe_ids() {
    let chapter = Chapter::new(draft("Título", &["um", "dois", "três", "quatro"]), "s", "Conversa", Some("parent".into()), 7);
    assert_eq!(chapter.choices.len(), 3);
    assert_eq!(chapter.choices.iter().map(|c| c.id.as_str()).collect::<Vec<_>>(), ["c1", "c2", "c3"]);
    assert_eq!(chapter.parent_id.as_deref(), Some("parent"));
    assert_eq!(chapter.source_title, "Conversa");
    assert!(chapter.id.starts_with("ch_"));
}

#[allow(dead_code)]
fn _choice_shape(choice: Choice) -> (String, String) {
    (choice.id, choice.text)
}
