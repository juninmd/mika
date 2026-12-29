//! The requests to the wikis, patient with a farm that asks to wait.

use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use async_trait::async_trait;
use url::Url;

use crate::config::store::ConfigStore;
use crate::modules::browser::{self, BrowserError};

/// Farms that give each game an address with its name: tried when the search did not lead to a wiki.
pub(super) const FARMS: [&str; 2] = ["wiki.gg", "fandom.com"];
const BEFORE_ASKING_AGAIN: [Duration; 2] = [Duration::from_millis(500), Duration::from_millis(2500)];

/// The web as this folder needs it, so the tests answer without one.
#[async_trait]
pub(super) trait Web: Send + Sync {
    async fn search(&self, query: &str) -> Vec<String>;
    async fn get(&self, url: &str) -> Option<Vec<u8>>;
    /// A wiki turned a request down for now: what is missing may be there in a minute.
    fn was_turned_down(&self) -> bool {
        false
    }
    /// What it brought is the same for everyone who asks later.
    fn keeps_answers(&self) -> bool {
        false
    }
}

pub(super) struct LiveWeb<'a> {
    store: &'a ConfigStore,
    turned_down: AtomicBool,
}

impl<'a> LiveWeb<'a> {
    pub(super) fn new(store: &'a ConfigStore) -> Self {
        Self { store, turned_down: AtomicBool::new(false) }
    }
}

#[async_trait]
impl Web for LiveWeb<'_> {
    async fn search(&self, query: &str) -> Vec<String> {
        match browser::search(self.store, query, browser::AUTO_ENGINE).await {
            Ok(results) => results.into_iter().map(|result| result.url).collect(),
            Err(error) => {
                log::warn!("game guide: the search did not answer: {error:?}");
                Vec::new()
            }
        }
    }

    async fn get(&self, url: &str) -> Option<Vec<u8>> {
        let mut answer = browser::fetch_api_bytes(self.store, url).await;
        // An answer takes a dozen of requests, and one that stumbles would cost all of it.
        for wait in BEFORE_ASKING_AGAIN {
            if !answer.as_ref().is_err_and(is_passing) {
                break;
            }
            tokio::time::sleep(wait).await;
            answer = browser::fetch_api_bytes(self.store, url).await;
        }
        if matches!(answer, Err(BrowserError::BadStatus(status)) if is_for_now(status)) && is_of_a_wiki(url) {
            self.turned_down.store(true, Ordering::Relaxed);
        }
        answer.inspect_err(|error| log::debug!("game guide: a page did not answer: {error:?}")).ok()
    }

    fn was_turned_down(&self) -> bool {
        self.turned_down.load(Ordering::Relaxed)
    }

    fn keeps_answers(&self) -> bool {
        true
    }
}

/// Fandom answers 429 to who asks a lot in a short time.
fn is_for_now(status: u16) -> bool {
    matches!(status, 429 | 500..)
}

/// And not of a site that the search brought and was only asked who it is.
fn is_of_a_wiki(url: &str) -> bool {
    !url.contains("meta=siteinfo") || Url::parse(url).ok().and_then(|url| url.host_str().map(is_of_farm)).unwrap_or(false)
}

pub(super) fn is_of_farm(host: &str) -> bool {
    FARMS.iter().any(|farm| host.ends_with(&format!(".{farm}")))
}

fn is_passing(error: &BrowserError) -> bool {
    matches!(error, BrowserError::Network(_)) || matches!(error, BrowserError::BadStatus(status) if is_for_now(*status))
}
