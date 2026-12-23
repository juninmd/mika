use super::*;

fn event(at_ms: u64, kind: &str, description: &str) -> GameEvent {
    GameEvent::new(at_ms, kind, description, None)
}

#[test]
fn a_saved_moment_round_trips_and_the_same_event_is_never_saved_twice() {
    let db = SessionDb::open_in_memory().unwrap();
    let first = add(&db, "Hollow Knight", &event(1_000, "achievement", "Derrotou o Hornet")).unwrap();
    let again = add(&db, "Hollow Knight", &event(1_000, "achievement", "Derrotou o Hornet")).unwrap();
    assert_eq!(first.id, again.id);
    assert_eq!(list(&db).unwrap(), vec![first]);
}

#[test]
fn the_album_lists_the_latest_moment_first_by_when_it_happened() {
    let db = SessionDb::open_in_memory().unwrap();
    add(&db, "Hades", &event(5_000, "victory", "Saiu do Tártaro")).unwrap();
    add(&db, "Hades", &event(1_000, "death", "Morreu pro Meg")).unwrap();
    let order: Vec<String> = list(&db).unwrap().into_iter().map(|m| m.description).collect();
    assert_eq!(order, vec!["Saiu do Tártaro", "Morreu pro Meg"]);
}

#[test]
fn the_caption_is_trimmed_to_the_card_limit_and_a_missing_card_reports_false() {
    let db = SessionDb::open_in_memory().unwrap();
    let moment = add(&db, "Hades", &event(1_000, "death", "Morreu pro Meg")).unwrap();
    assert!(set_caption(&db, &moment.id, &format!("  {}  ", "a".repeat(400))).unwrap());
    assert_eq!(get(&db, &moment.id).unwrap().unwrap().caption.chars().count(), MAX_CAPTION_CHARS);
    assert!(!set_caption(&db, "inexistente", "oi").unwrap());
    assert!(remove(&db, &moment.id).unwrap());
    assert!(list(&db).unwrap().is_empty());
}

struct Fixed(Result<String, String>, std::sync::Mutex<Option<String>>);
#[async_trait::async_trait]
impl CommentGenerator for Fixed {
    async fn generate(&self, prompt: &str) -> Result<String, String> {
        *self.1.lock().unwrap() = Some(prompt.to_string());
        self.0.clone()
    }
}

fn store() -> ConfigStore {
    let dir = std::env::temp_dir().join(format!("mika-album-{}-{:?}", std::process::id(), std::thread::current().id()));
    std::fs::create_dir_all(&dir).unwrap();
    ConfigStore::open(&dir, crate::config::schemas::registry()).unwrap()
}

#[tokio::test]
async fn mika_writes_the_caption_from_the_moment_and_an_empty_reply_is_an_error_not_a_made_up_caption() {
    let db = SessionDb::open_in_memory().unwrap();
    let moment = add(&db, "Hollow Knight", &event(1_000, "achievement", "Derrotou o Hornet")).unwrap();
    let writer = Fixed(Ok("\"A Hornet nunca mais vai esquecer aquele parry.\"".into()), Default::default());
    let caption = narrate(&store(), &writer, &moment).await.unwrap();
    assert_eq!(caption, "A Hornet nunca mais vai esquecer aquele parry.");
    let prompt = writer.1.lock().unwrap().clone().unwrap();
    assert!(prompt.contains("Hollow Knight") && prompt.contains("Derrotou o Hornet"), "{prompt}");

    let silent = Fixed(Ok("   ".into()), Default::default());
    assert!(narrate(&store(), &silent, &moment).await.is_err());
}
