//! Testes de `super` pelo despacho real de `mika:plugin-rpc` (mesma técnica de `rpc_tests.rs`).

use std::sync::Arc;

use serde_json::{json, Value};

use crate::config::store::ConfigStore;
use crate::modules::gamer::rpc::{register, TEST_LOCK};
use crate::modules::gamer::session_db::SessionDb;
use crate::modules::gamer::session_memory::SessionMemory;
use crate::modules::gamer::test_support::ScratchDir;
use crate::protocol::WindowType;

fn memory() -> Arc<SessionMemory> {
    Arc::new(SessionMemory::new(SessionDb::open_in_memory().unwrap()))
}

fn store(dir: &std::path::Path) -> Arc<ConfigStore> {
    Arc::new(ConfigStore::open(dir, crate::config::schemas::registry()).unwrap())
}

async fn call(method: &str, args: Value) -> Value {
    crate::modules::plugins::rpc::dispatch(
        WindowType::Main,
        None,
        &json!({ "pluginId": "mika.gamer-companion", "method": method, "args": args }),
    )
    .await
}

/// Mapa das descobertas: os jogos com local salvo e, por jogo, os locais na ordem em que foram
/// descobertos (o mais antigo primeiro), com conexões e itens — só o que a tool `game_knowledge` gravou.
#[tokio::test]
async fn discoveries_list_games_with_places_and_each_game_journey_in_discovery_order() {
    let _order = TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let scratch = ScratchDir::new("rpc-discoveries");
    let mem = memory();
    let to_vec = |items: &[&str]| items.iter().map(|s| s.to_string()).collect::<Vec<_>>();
    mem.save_location("Hollow Knight", "Forgotten Crossroads", "Primeira área.", &to_vec(&["Greenpath"]), &[], None).unwrap();
    mem.save_location("Hollow Knight", "Greenpath", "Mata cheia de musgo.", &to_vec(&["Forgotten Crossroads", "Fog Canyon"]), &to_vec(&["Mothwing Cloak"]), None).unwrap();
    mem.save_location("Hades", "Tartarus", "Primeiro bioma.", &[], &[], None).unwrap();
    register(Arc::clone(&mem), store(scratch.path()));

    let games = call("discoveries:games", Value::Null).await;
    assert_eq!(games["success"], json!(true));
    let names: Vec<&str> = games["data"].as_array().unwrap().iter().map(|g| g["game"].as_str().unwrap()).collect();
    assert_eq!(names, vec!["Hades", "Hollow Knight"], "o jogo do local mais recente vem primeiro");
    assert_eq!(games["data"][1]["places"], json!(2));

    let journey = call("discoveries:list", json!({ "game": "Hollow Knight" })).await;
    let places = journey["data"].as_array().expect("lista de locais");
    let order: Vec<&str> = places.iter().map(|p| p["locationName"].as_str().unwrap()).collect();
    assert_eq!(order, vec!["Forgotten Crossroads", "Greenpath"]);
    assert_eq!(places[1]["connections"], json!(["Forgotten Crossroads", "Fog Canyon"]));
    assert_eq!(places[1]["importantItems"], json!(["Mothwing Cloak"]));

    let missing = call("discoveries:list", json!({})).await;
    assert_eq!(missing["success"], json!(false), "sem jogo não há mapa");
}
