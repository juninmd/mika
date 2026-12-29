//! One question to a public site about games, and what to say when it does not answer.

use serde_json::{json, Value};

use crate::config::store::ConfigStore;
use crate::modules::browser::{self, BrowserError};

const WEB_IS_OFF: &str = "web access is off in Settings, Browser: the user has to turn it on";

pub(super) async fn get(store: &ConfigStore, site: &str, address: &str) -> Result<Value, Value> {
    if !browser::web_enabled(store) {
        return Err(fail("not_configured", WEB_IS_OFF));
    }
    let body = browser::fetch_api_bytes(store, address).await.map_err(|error| match error {
        BrowserError::Offline(message) => fail("not_configured", message),
        BrowserError::BadStatus(status) => fail("unavailable", format!("{site} answered HTTP {status}")),
        _ => fail("unavailable", format!("{site} did not answer")),
    })?;
    serde_json::from_slice(&body).map_err(|error| fail("unavailable", format!("{site} changed its answer: {error}")))
}

pub(super) fn fail(code: &str, message: impl Into<String>) -> Value {
    json!({ "success": false, "error": message.into(), "errorCode": code })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::modules::gamer::test_support::ScratchDir;

    #[tokio::test]
    async fn with_the_web_off_nothing_is_asked_and_the_owner_hears_why() {
        let scratch = ScratchDir::new("web-facts-off");
        let store = ConfigStore::open(scratch.path(), crate::config::schemas::registry()).unwrap();
        store.set("browser.enabled", json!(false)).unwrap();
        for answer in [crate::modules::gamer::free_games::answer(&store).await, crate::modules::gamer::speedrun::answer(&store, "Celeste").await] {
            assert_eq!(answer["errorCode"], "not_configured", "{answer}");
        }
    }

    /// Against the real sites: `cargo test --lib -- --ignored the_real_sites --nocapture`.
    #[tokio::test]
    #[ignore = "needs the internet"]
    async fn the_real_sites_answer() {
        let scratch = ScratchDir::new("web-facts-live");
        let store = ConfigStore::open(scratch.path(), crate::config::schemas::registry()).unwrap();
        store.set("browser.enabled", json!(true)).unwrap();
        let free = crate::modules::gamer::free_games::answer(&store).await;
        println!("{free:#}");
        assert!(free["data"]["games"].as_array().is_some_and(|games| !games.is_empty()));
        for game in ["Celeste", "Portal 2", "half-life 1", "Elden Ring", "Hollow Knight"] {
            let records = crate::modules::gamer::speedrun::answer(&store, game).await;
            println!("{records:#}");
            assert!(records["data"]["records"].as_array().is_some_and(|list| !list.is_empty()) && records["data"]["warning"].is_null(), "{game}");
        }
    }
}
