use super::*;
use crate::modules::features::minecraft::scratch::Scratch;
use crate::modules::features::minecraft::player_process::built_here;

fn world(entries: &[(&str, Value)]) -> (Arc<World>, Scratch) {
    let dir = Scratch::new();
    let store = Arc::new(ConfigStore::open(dir.path(), crate::config::schemas::registry()).unwrap());
    for (path, value) in entries {
        store.set(path, value.clone()).unwrap();
    }
    (Arc::new(World::new(store, built_here())), dir)
}

/// With the bundled player itself: the closed world is the first thing that goes wrong for everybody.
#[tokio::test]
async fn a_closed_world_is_an_answer_and_leaves_nothing_behind() {
    let free_port = std::net::TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
    let (world, _dir) = world(&[("minecraft.port", json!(free_port))]);
    let failure = world.join().await.unwrap_err();
    assert_eq!(failure.code, "no_server", "{}", failure.message);
    assert_eq!(world.presence(), None);
    assert_eq!(world.ask("status", json!({})).await.unwrap_err().code, "not_joined");
    assert!(!world.leave().await);
}

#[tokio::test]
async fn the_offline_mode_keeps_her_off_servers_of_the_internet() {
    let (world, _dir) = world(&[("privacy.offlineMode", json!(true)), ("minecraft.host", json!("203.0.113.7"))]);
    assert_eq!(world.join().await.unwrap_err().code, "not_configured");
}
