use std::path::PathBuf;

use super::*;

struct Folder(PathBuf);

impl Folder {
    fn new() -> Self {
        let path = std::env::temp_dir().join(format!("mika-routine-events-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&path).unwrap();
        Self(path)
    }

    fn write(&self, name: &str, text: &str) {
        std::fs::write(self.0.join(name), text).unwrap();
    }

    fn routine(&self) -> Vec<Routine> {
        vec![routine("folder", self.0.to_str().unwrap())]
    }
}

impl Drop for Folder {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn routine(kind: &str, target: &str) -> Routine {
    Routine {
        id: "r".into(), name: "n".into(), prompt: "p".into(), kind: kind.into(), interval_minutes: None, at_minutes: None, weekdays: None,
        target: Some(target.into()), enabled: true, next_run_at: None, last_run_at: None, last_status: None, run_count: 0, created_at: 0,
    }
}

fn open(names: &[String]) -> Result<Vec<bool>, String> {
    Ok(vec![true; names.len()])
}

fn closed(names: &[String]) -> Result<Vec<bool>, String> {
    Ok(vec![false; names.len()])
}

fn unreadable(_: &[String]) -> Result<Vec<bool>, String> {
    Err("no windows".into())
}

fn steam() -> Vec<Routine> {
    vec![routine("app", "Steam")]
}

#[test]
fn a_program_that_opens_sets_it_off_once() {
    let mut watch = Watch::default();
    assert!(watch.look(steam(), closed, 0).is_empty());
    let happened = watch.look(steam(), open, 20_000);
    assert_eq!(happened.len(), 1);
    assert!(happened[0].what.contains("Steam"));
    assert!(watch.look(steam(), open, 40_000).is_empty(), "still open is not news");
}

#[test]
fn a_program_that_was_open_before_the_routine_is_not_news() {
    let mut watch = Watch::default();
    assert!(watch.look(steam(), open, 0).is_empty());
    assert!(watch.look(steam(), open, 20_000).is_empty());
}

#[test]
fn a_program_that_flickers_speaks_again_only_after_a_while() {
    let mut watch = Watch::default();
    watch.look(steam(), closed, 0);
    assert_eq!(watch.look(steam(), open, 20_000).len(), 1);
    watch.look(steam(), closed, 40_000);
    assert!(watch.look(steam(), open, 60_000).is_empty());
    watch.look(steam(), closed, 80_000);
    assert_eq!(watch.look(steam(), open, 20_000 + GAP_MS).len(), 1);
}

/// Without this a hiccup of the window list reads as "closed" and every program "opens" after it.
#[test]
fn a_look_that_fails_closes_nothing() {
    let mut watch = Watch::default();
    watch.look(steam(), open, 0);
    assert!(watch.look(steam(), unreadable, 20_000).is_empty());
    assert!(watch.look(steam(), open, 40_000).is_empty());
}

#[test]
fn a_new_file_sets_it_off_when_it_stops_growing() {
    let folder = Folder::new();
    folder.write("antigo.pdf", "x");
    let mut watch = Watch::default();
    assert!(watch.look(folder.routine(), open, 0).is_empty());
    folder.write("boleto.pdf", "metade");
    assert!(watch.look(folder.routine(), open, 1).is_empty());
    folder.write("boleto.pdf", "metade e o resto");
    assert!(watch.look(folder.routine(), open, 2).is_empty());
    let happened = watch.look(folder.routine(), open, 3);
    assert_eq!(happened.len(), 1);
    assert!(happened[0].what.contains("boleto.pdf") && !happened[0].what.contains("antigo.pdf"));
    assert!(crate::modules::browser::has_untrusted_label(&happened[0].what), "the sender chose the name");
    assert!(watch.look(folder.routine(), open, 4).is_empty());
}

/// Two hundred photos coming in from a camera are not two hundred speeches.
#[test]
fn files_that_keep_coming_are_told_together() {
    let folder = Folder::new();
    let mut watch = Watch::default();
    let mut look = |at| watch.look(folder.routine(), open, at);
    look(0);
    folder.write("1.jpg", "x");
    look(1);
    assert_eq!(look(2).len(), 1);
    for (at, name) in [(3, "2.jpg"), (4, "3.jpg"), (5, "apagada.jpg")] {
        folder.write(name, "x");
        assert!(look(at).is_empty());
    }
    assert!(look(6).is_empty());
    std::fs::remove_file(folder.0.join("apagada.jpg")).unwrap();
    let happened = look(2 + GAP_MS);
    assert_eq!(happened.len(), 1);
    let what = &happened[0].what;
    assert!(what.contains("2 new file(s)") && what.contains("2.jpg") && what.contains("3.jpg"), "{what}");
}

#[test]
fn a_download_in_progress_and_a_hidden_file_are_not_files_yet() {
    let folder = Folder::new();
    let mut watch = Watch::default();
    watch.look(folder.routine(), open, 0);
    for name in ["filme.mkv.crdownload", "filme.PART", ".DS_Store", "~$planilha.xlsx"] {
        folder.write(name, "x");
    }
    for look in 1..4 {
        assert!(watch.look(folder.routine(), open, look).is_empty());
    }
}

#[test]
fn a_folder_that_vanishes_and_returns_does_not_announce_its_old_files() {
    let folder = Folder::new();
    folder.write("antigo.pdf", "x");
    let mut watch = Watch::default();
    watch.look(folder.routine(), open, 0);
    let away = folder.0.with_extension("fora");
    std::fs::rename(&folder.0, &away).unwrap();
    assert!(watch.look(folder.routine(), open, 1).is_empty());
    std::fs::rename(&away, &folder.0).unwrap();
    for look in 2..5 {
        assert!(watch.look(folder.routine(), open, look).is_empty());
    }
}

#[test]
fn a_routine_that_was_paused_starts_over() {
    let mut watch = Watch::default();
    watch.look(steam(), closed, 0);
    watch.look(Vec::new(), closed, 20_000);
    assert!(watch.look(steam(), open, 40_000).is_empty(), "it opened while she was not looking");
}
