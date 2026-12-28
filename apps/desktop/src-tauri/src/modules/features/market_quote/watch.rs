//! "Acompanha o dólar pra mim": the quotes the owner follows. They share a card with fresh numbers
//! (one each would fill the desktop) and, when a price passes a limit the owner gave, it says so once. They live in a file, so they survive a restart.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;

use futures::future::join_all;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use super::feed::{self, Quote};
use super::watch_card;
use crate::config::store::ConfigStore;
use crate::events::{bus, EventKey};
use crate::modules::widgets::own;

const FILE_NAME: &str = "followed-quotes.json";
/// The source has no documented limit; five requests every five minutes are what a person reloading a page does.
const INTERVAL: Duration = Duration::from_secs(5 * 60);
pub(super) const MAX_WATCHES: usize = 5;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub(super) struct Watch {
    pub(super) symbol: String,
    #[serde(default)]
    pub(super) title: String,
    /// Tells once and is gone: a price going back and forth over it would not stop talking.
    pub(super) above: Option<f64>,
    pub(super) below: Option<f64>,
}

impl Watch {
    /// The limit the price has passed, taken out of the watch.
    fn take_crossed(&mut self, price: f64) -> Option<Crossed> {
        let above = self.above.take_if(|limit| price >= *limit).map(Crossed::Above);
        above.or_else(|| self.below.take_if(|limit| price <= *limit).map(Crossed::Below))
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub(super) enum Crossed {
    Above(f64),
    Below(f64),
}

/// A followed quote with what the source last said. The limit that was passed stays on the card until the
/// owner follows it again, stops it or the app restarts: a warning that leaves after five minutes goes unseen.
#[derive(Debug, Clone, PartialEq)]
pub(super) struct Followed {
    pub(super) watch: Watch,
    pub(super) quote: Quote,
    pub(super) crossed: Option<Crossed>,
}

#[derive(Default)]
struct State {
    list: Vec<Watch>,
    news: HashMap<String, (Quote, Option<Crossed>)>,
}

pub(super) struct Watches {
    path: PathBuf,
    state: Mutex<State>,
}

static WATCHES: OnceLock<Watches> = OnceLock::new();

pub(super) fn watches() -> Option<&'static Watches> {
    WATCHES.get()
}

impl Watches {
    fn open(path: PathBuf) -> Self {
        let list = match std::fs::read(&path) {
            Ok(bytes) => serde_json::from_slice(&bytes).unwrap_or_else(|error| {
                log::warn!("market_quote: {FILE_NAME} does not read, nothing is followed: {error}");
                Vec::new()
            }),
            Err(_) => Vec::new(),
        };
        Self { path, state: Mutex::new(State { list, news: HashMap::new() }) }
    }

    fn state(&self) -> std::sync::MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    pub(super) fn all(&self) -> Vec<Watch> {
        self.state().list.clone()
    }

    /// The ones the source has answered about.
    pub(super) fn followed(&self) -> Vec<Followed> {
        let state = self.state();
        let one = |watch: &Watch| state.news.get(&watch.symbol).map(|(quote, crossed)| Followed { watch: watch.clone(), quote: quote.clone(), crossed: *crossed });
        state.list.iter().filter_map(one).collect()
    }

    fn save(&self, state: &mut State, next: Vec<Watch>) -> Result<(), String> {
        if next != state.list {
            let bytes = serde_json::to_vec(&next).map_err(|error| error.to_string())?;
            crate::config::atomic::write_atomic(&self.path, &bytes).map_err(|error| format!("could not save the followed quotes: {error}"))?;
            state.list = next;
        }
        Ok(())
    }

    /// All of them or none. Following one again changes its limits.
    pub(super) fn follow(&self, watches: Vec<Watch>) -> Result<(), String> {
        let mut state = self.state();
        let mut next = state.list.clone();
        for watch in watches {
            next.retain(|known| known.symbol != watch.symbol);
            state.news.remove(&watch.symbol);
            next.push(watch);
        }
        if next.len() > MAX_WATCHES {
            return Err(format!("only {MAX_WATCHES} quotes can be followed at once: stop one first"));
        }
        self.save(&mut state, next)
    }

    /// The symbols that were followed and no longer are. None given: all of them.
    pub(super) fn stop(&self, symbols: &[&str]) -> Result<Vec<String>, String> {
        let spellings: Vec<String> = symbols.iter().flat_map(|symbol| feed::spellings(symbol)).collect();
        let mut state = self.state();
        let (stopped, kept): (Vec<Watch>, Vec<Watch>) = state.list.clone().into_iter().partition(|watch| symbols.is_empty() || spellings.contains(&watch.symbol));
        self.save(&mut state, kept)?;
        Ok(stopped.into_iter().map(|watch| watch.symbol).collect())
    }

    /// Takes the new prices; answers with the ones that have just passed a limit.
    fn learn(&self, quotes: Vec<Quote>) -> Result<Vec<Followed>, String> {
        let mut state = self.state();
        let mut next = state.list.clone();
        let mut passed = Vec::new();
        for quote in quotes {
            // Stopped while the source was answering.
            let Some(watch) = next.iter_mut().find(|watch| watch.symbol == quote.symbol) else { continue };
            let now = watch.take_crossed(quote.price);
            let before = state.news.get(&quote.symbol).and_then(|(_, crossed)| *crossed);
            if now.is_some() {
                passed.push(Followed { watch: watch.clone(), quote: quote.clone(), crossed: now });
            }
            state.news.insert(quote.symbol.clone(), (quote, now.or(before)));
        }
        self.save(&mut state, next)?;
        Ok(passed)
    }
}

/// Erases what is followed, for `features/privacy`.
pub(crate) fn clear_all(data_dir: &Path) -> Result<(), String> {
    if let Some(watches) = watches() {
        watches.stop(&[])?;
        own::close(watch_card::ID);
    }
    match std::fs::remove_file(data_dir.join(FILE_NAME)) {
        Err(error) if error.kind() != std::io::ErrorKind::NotFound => Err(format!("{FILE_NAME}: {error}")),
        _ => Ok(()),
    }
}

/// New prices of followed quotes. `appear`: the card goes up; otherwise it only changes if it is there, or one
/// the owner closed would come back every five minutes. A limit that was passed always brings it up.
pub(super) fn tell(store: &ConfigStore, quotes: Vec<Quote>, appear: bool) {
    let Some(watches) = watches() else { return };
    let passed = watches.learn(quotes).unwrap_or_else(|error| {
        log::warn!("market_quote: {error}");
        Vec::new()
    });
    draw(store, watches, appear || !passed.is_empty());
    let locale = crate::config::locale::app_locale(store);
    let t = |key: &str| crate::modules::settings::t(key, &locale);
    for message in passed.iter().filter_map(|one| watch_card::crossed_text(one, &t)) {
        bus().publish(EventKey::Notification, json!({ "type": "info", "source": t("widgets.quote.title"), "message": message }));
    }
}

fn draw(store: &ConfigStore, watches: &Watches, appear: bool) {
    let followed = watches.followed();
    if followed.is_empty() {
        return own::close(watch_card::ID);
    }
    let locale = crate::config::locale::app_locale(store);
    let card = watch_card::draw(&followed, &|key| crate::modules::settings::t(key, &locale));
    if let Err(error) = if appear { own::show(card) } else { own::refresh(card) } {
        log::warn!("market_quote: no card: {error}");
    }
}

/// After one was stopped: the card goes on with the others.
pub(super) fn redraw(store: &ConfigStore) {
    if let Some(watches) = watches() {
        draw(store, watches, false);
    }
}

/// Starts looking at the followed quotes. The card goes up again after a restart.
pub(super) fn spawn(store: Arc<ConfigStore>) {
    if WATCHES.set(Watches::open(store.data_dir().join(FILE_NAME))).is_err() {
        return;
    }
    tauri::async_runtime::spawn(async move {
        let mut interval = tokio::time::interval(INTERVAL);
        interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
        let mut shutdown = crate::shutdown::subscribe();
        let mut appear = true;
        loop {
            tokio::select! {
                () = crate::shutdown::until_triggered(&mut shutdown) => return,
                _ = interval.tick() => appear &= !look(&store, appear).await,
            }
        }
    });
}

/// `false`: nothing was read, so the card of the start is still owed.
async fn look(store: &ConfigStore, appear: bool) -> bool {
    if !crate::modules::browser::web_enabled(store) {
        return false;
    }
    let symbols: Vec<String> = watches().map(Watches::all).unwrap_or_default().into_iter().map(|watch| watch.symbol).collect();
    let answers = join_all(symbols.iter().map(|symbol| feed::quote(store, symbol))).await;
    let quotes: Vec<Quote> = answers.into_iter().filter_map(|answer| answer.inspect_err(|error| log::debug!("market_quote: not read: {error:?}")).ok()).collect();
    let read = !quotes.is_empty();
    if read {
        tell(store, quotes, appear);
    }
    read
}

pub(super) fn limits(watch: &Watch) -> Value {
    json!({ "above": watch.above, "below": watch.below })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn watch(symbol: &str, above: Option<f64>, below: Option<f64>) -> Watch {
        Watch { symbol: symbol.into(), title: String::new(), above, below }
    }

    fn scratch(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("mika-quotes-{name}-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        dir.join(FILE_NAME)
    }

    /// The price dances around the limit all day; the owner is told once.
    #[test]
    fn a_limit_tells_once_and_the_other_one_still_holds() {
        let mut dollar = watch("USDBRL=X", Some(5.70), Some(5.40));
        assert_eq!(dollar.take_crossed(5.60), None);
        assert_eq!(dollar.take_crossed(5.71), Some(Crossed::Above(5.70)));
        assert_eq!(dollar.take_crossed(5.72), None);
        assert_eq!(dollar.take_crossed(5.40), Some(Crossed::Below(5.40)));
    }

    #[test]
    fn what_is_followed_survives_a_restart_and_stops_by_any_spelling() {
        let path = scratch("restart");
        Watches::open(path.clone()).follow(vec![watch("USDBRL=X", Some(6.0), None)]).unwrap();
        let after = Watches::open(path.clone());
        assert_eq!(after.all(), [watch("USDBRL=X", Some(6.0), None)]);
        assert_eq!(after.stop(&["usd/brl"]).unwrap(), ["USDBRL=X"]);
        assert!(Watches::open(path).all().is_empty());
    }

    #[test]
    fn following_the_same_again_changes_its_limits_and_too_many_save_none() {
        let watches = Watches::open(scratch("full"));
        watches.stop(&[]).unwrap();
        let four = ["A", "B", "C", "D"].map(|symbol| watch(symbol, None, None)).to_vec();
        watches.follow(four).unwrap();
        watches.follow(vec![watch("A", Some(2.0), None)]).unwrap();
        assert_eq!(watches.all().len(), 4);
        assert!(watches.follow(vec![watch("E", None, None), watch("F", None, None)]).is_err());
        assert_eq!(watches.all().len(), 4, "half of what was asked is not what was asked");
        watches.stop(&[]).unwrap();
    }

    #[test]
    fn a_limit_that_was_passed_stays_on_the_card_and_is_told_once() {
        let watches = Watches::open(scratch("passed"));
        watches.stop(&[]).unwrap();
        watches.follow(vec![watch("A", Some(6.0), None), watch("B", None, None)]).unwrap();
        let price = |price| watch_card::tests::quote("A", price);
        assert_eq!(watches.learn(vec![price(6.1), watch_card::tests::quote("Z", 1.0)]).unwrap().len(), 1);
        assert!(watches.learn(vec![price(6.2)]).unwrap().is_empty());
        let followed = watches.followed();
        assert_eq!((followed.len(), followed[0].quote.price, followed[0].crossed), (1, 6.2, Some(Crossed::Above(6.0))), "B has no price yet");
        watches.stop(&[]).unwrap();
    }
}
