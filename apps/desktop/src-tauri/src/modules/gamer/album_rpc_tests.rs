use serde_json::{json, Value};

use super::*;
use crate::modules::gamer::rpc::{register as register_rpc, TEST_LOCK};
use crate::modules::gamer::session_db::SessionDb;
use crate::modules::gamer::test_support::ScratchDir;
use crate::protocol::WindowType;

async fn call(method: &str, args: Value) -> Value {
    crate::modules::plugins::rpc::dispatch(
        WindowType::Main,
        None,
        &json!({ "pluginId": "mika.gamer-companion", "method": method, "args": args }),
    )
    .await
}

/// Do evento na tela ao cartão no álbum, pelo despacho real: guardar da sessão em andamento,
/// legenda do usuário, remover. Índice fora da sessão é erro, não cartão vazio.
#[tokio::test]
async fn an_event_of_the_running_session_becomes_an_editable_card() {
    let _order = TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let scratch = ScratchDir::new("rpc-album");
    let memory = Arc::new(SessionMemory::new(SessionDb::open_in_memory().unwrap()));
    memory.start_session("367520", "Hollow Knight").unwrap();
    memory.push_event(GameEvent::new(1_000, "achievement", "Derrotou o Hornet", None), 50);
    let session_id = memory.current_session().unwrap().id;
    register_rpc(Arc::clone(&memory), Arc::new(ConfigStore::open(scratch.path(), crate::config::schemas::registry()).unwrap()));

    let added = call("album:add", json!({ "sessionId": session_id, "index": 0 })).await;
    assert_eq!(added["success"], json!(true), "{added}");
    assert_eq!(added["data"]["description"], json!("Derrotou o Hornet"));
    let id = added["data"]["id"].as_str().unwrap().to_string();

    let captioned = call("album:caption", json!({ "id": id, "caption": "Primeira vitória contra a Hornet!" })).await;
    assert_eq!(captioned["data"]["caption"], json!("Primeira vitória contra a Hornet!"));
    assert_eq!(call("album:list", Value::Null).await["data"].as_array().unwrap().len(), 1);

    let out_of_range = call("album:add", json!({ "sessionId": session_id, "index": 9 })).await;
    assert_eq!(out_of_range["success"], json!(false));

    assert_eq!(call("album:remove", json!({ "id": id })).await["data"]["removed"], json!(true));
    assert!(call("album:list", Value::Null).await["data"].as_array().unwrap().is_empty());
}
