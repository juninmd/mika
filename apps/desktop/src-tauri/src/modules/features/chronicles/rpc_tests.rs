use super::*;
use crate::modules::features::chronicles::model::{Chapter, Draft};
use std::path::PathBuf;

struct Scratch(PathBuf);
impl Scratch {
    fn new() -> Self {
        Self(std::env::temp_dir().join(format!("mika-chronicles-rpc-{}", uuid::Uuid::new_v4())))
    }
    fn store(&self) -> ChronicleStore {
        ChronicleStore::open(&self.0.join("chronicles.json")).unwrap()
    }
    fn config(&self) -> ConfigStore {
        ConfigStore::open(&self.0, crate::config::schemas::registry()).unwrap()
    }
    fn chat_db(&self) -> PathBuf {
        self.0.join("chat.db")
    }
}
impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn chapter() -> Chapter {
    let draft = Draft { title: "A Dança das Asas".into(), scene: "Mika encara a Malenia.".into(), choices: vec!["Lutar".into(), "Estudar".into()] };
    Chapter::new(draft, "session-malenia", "Malenia", None, 10)
}

#[tokio::test]
async fn list_returns_saved_chapters_and_the_character_name() {
    let dir = Scratch::new();
    let store = dir.store();
    let saved = store.append(chapter()).unwrap();
    let config = dir.config();
    config.set("character.name", json!("Lyra")).unwrap();

    let out = answer(Method::List, &store, &config, &dir.chat_db(), &json!({})).await.unwrap();
    assert_eq!(out["character"], json!("Lyra"));
    assert_eq!(out["chapters"][0]["id"], json!(saved.id));
}

#[tokio::test]
async fn every_method_respects_the_switch_memory_toggle_and_passenger_mode() {
    let dir = Scratch::new();
    let store = dir.store();
    let config = dir.config();
    let db = dir.chat_db();

    config.set("chronicles.enabled", json!(false)).unwrap();
    for method in [Method::List, Method::Create, Method::Choose, Method::Speak] {
        assert_eq!(answer(method, &store, &config, &db, &json!({})).await, Err("disabled".into()));
    }
    config.set("chronicles.enabled", json!(true)).unwrap();

    config.set("memory.enabled", json!(false)).unwrap();
    assert_eq!(answer(Method::List, &store, &config, &db, &json!({})).await, Err("memory_disabled".into()));
    config.set("memory.enabled", json!(true)).unwrap();

    config.set("privacy.passengerMode", json!(true)).unwrap();
    assert_eq!(answer(Method::List, &store, &config, &db, &json!({})).await, Err("passenger_mode".into()));
}

#[tokio::test]
async fn create_refuses_a_missing_or_empty_conversation_before_any_llm_call() {

    let dir = Scratch::new();
    let store = dir.store();
    let config = dir.config();
    let db = dir.chat_db();
    assert_eq!(answer(Method::Create, &store, &config, &db, &json!({})).await, Err("missing_session".into()));
    assert_eq!(
        answer(Method::Create, &store, &config, &db, &json!({ "sessionId": "nao-existe" })).await,
        Err("missing_session".into())
    );

    let chat = crate::modules::chat::ChatDb::open(&db).unwrap();
    let session = chat.create_session("Vazia").unwrap();
    assert_eq!(
        answer(Method::Create, &store, &config, &db, &json!({ "sessionId": session.id })).await,
        Err("empty_session".into())
    );
}

#[tokio::test]
async fn choose_and_speak_refuse_unknown_chapters_and_choices_without_touching_the_store() {
    let dir = Scratch::new();
    let store = dir.store();
    let config = dir.config();
    let db = dir.chat_db();
    let saved = store.append(chapter()).unwrap();

    assert_eq!(
        answer(Method::Choose, &store, &config, &db, &json!({ "chapterId": "missing", "choice": 0 })).await,
        Err("not_found".into())
    );
    assert_eq!(
        answer(Method::Choose, &store, &config, &db, &json!({ "chapterId": saved.id, "choice": 9 })).await,
        Err("invalid_choice".into())
    );
    assert_eq!(answer(Method::Speak, &store, &config, &db, &json!({})).await, Err("not_found".into()));
    assert!(store.get(&saved.id).unwrap().chosen_text.is_none());
}

#[tokio::test]
async fn choose_refuses_a_chapter_that_already_has_a_chosen_path() {
    let dir = Scratch::new();
    let store = dir.store();
    let config = dir.config();
    let db = dir.chat_db();
    let saved = store.append(chapter()).unwrap();
    store.record_choice(&saved.id, "c1").unwrap();

    assert_eq!(
        answer(Method::Choose, &store, &config, &db, &json!({ "chapterId": saved.id, "choice": 1 })).await,
        Err("already_chosen".into())
    );
    assert_eq!(store.list().len(), 1);
    assert_eq!(store.get(&saved.id).unwrap().chosen_text.as_deref(), Some("Lutar"));
}

#[test]
fn the_speak_result_maps_success_and_every_refusal_to_the_rpc_codes() {
    assert_eq!(map_speak_result(Ok(json!({ "success": true, "data": { "spoken": true } }))), Ok(json!({ "spoken": true })));
    assert_eq!(map_speak_result(Ok(json!({ "success": false, "errorCode": "not_configured" }))), Err("tts_unavailable".into()));
    assert_eq!(map_speak_result(Err("tool missing".into())), Err("tts_unavailable".into()));
}

#[test]
fn a_choice_resolves_by_index_id_or_text_and_ignores_unknown_values() {
    let saved = chapter();
    assert_eq!(resolve_choice(&saved, &json!({ "choice": 1 })).map(|c| c.text), Some("Estudar".into()));
    assert_eq!(resolve_choice(&saved, &json!({ "choice": "c1" })).map(|c| c.id), Some("c1".into()));
    assert_eq!(resolve_choice(&saved, &json!({ "choice": "estudar" })).map(|c| c.id), Some("c2".into()));
    assert!(resolve_choice(&saved, &json!({ "choice": 5 })).is_none());
    assert!(resolve_choice(&saved, &json!({ "choice": "nada" })).is_none());
}
