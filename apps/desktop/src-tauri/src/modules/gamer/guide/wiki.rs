//! The wikis players write about a game, read through the public API that every MediaWiki has. The API, not
//! the page: it is made for programs, and it answers one that says who it is.

use std::collections::HashMap;
use std::sync::{LazyLock, Mutex};
use std::time::{Duration, Instant};

use async_trait::async_trait;
use futures::future::join_all;
use serde_json::Value;
use url::Url;

use crate::config::store::ConfigStore;
use crate::modules::browser::{self, BrowserError};
use crate::modules::memory::text::strip_diacritics;

/// Where MediaWiki sites keep their API, most common first.
const API_PATHS: [&str; 4] = ["/api.php", "/w/api.php", "/mediawiki/api.php", "/mw/api.php"];
/// Farms that give each game an address with its name: tried when the search did not lead to a wiki.
const FARMS: [&str; 2] = ["wiki.gg", "fandom.com"];
const HOSTS_TRIED: usize = 6;
/// One that takes longer to say its name would take much longer to give a page.
const PROBE_TIME: Duration = Duration::from_secs(6);
const BEFORE_ASKING_AGAIN: Duration = Duration::from_millis(500);
const ASK_AGAIN_AFTER: Duration = Duration::from_secs(10 * 60);
const WIKIS_KEPT: usize = 3;
const PAGES_PER_SEARCH: usize = 3;
const MAP_FILES: usize = 2;
/// In the names of sites without telling which game they are about.
const COMMON_WORDS: [&str; 14] = ["the", "and", "for", "game", "games", "edition", "online", "world", "wiki", "wikia", "official", "community", "driven", "encyclopedia"];

/// The web as this folder needs it, so the tests answer without one.
#[async_trait]
pub(super) trait Web: Send + Sync {
    async fn search(&self, query: &str) -> Vec<String>;
    async fn get(&self, url: &str) -> Option<Vec<u8>>;
}

pub(super) struct LiveWeb<'a>(pub(super) &'a ConfigStore);

#[async_trait]
impl Web for LiveWeb<'_> {
    async fn search(&self, query: &str) -> Vec<String> {
        match browser::search(self.0, query, browser::AUTO_ENGINE).await {
            Ok(results) => results.into_iter().map(|result| result.url).collect(),
            Err(error) => {
                log::warn!("game guide: the search did not answer: {error:?}");
                Vec::new()
            }
        }
    }

    async fn get(&self, url: &str) -> Option<Vec<u8>> {
        let mut answer = browser::fetch_api_bytes(self.0, url).await;
        // An answer takes a dozen of requests, and one that stumbles would cost all of it.
        if answer.as_ref().is_err_and(is_passing) {
            tokio::time::sleep(BEFORE_ASKING_AGAIN).await;
            answer = browser::fetch_api_bytes(self.0, url).await;
        }
        answer.inspect_err(|error| log::debug!("game guide: a page did not answer: {error:?}")).ok()
    }
}

fn is_passing(error: &BrowserError) -> bool {
    matches!(error, BrowserError::Network(_) | BrowserError::BadStatus(429 | 500..))
}

#[derive(Debug, Clone, PartialEq)]
pub(super) struct Wiki {
    pub(super) api: Url,
    /// Number of the namespace of interactive maps, where the wiki has one.
    pub(super) maps: Option<i64>,
}

#[derive(Debug, Clone, PartialEq)]
pub(super) struct Page {
    pub(super) id: i64,
    pub(super) title: String,
    pub(super) url: String,
    /// The picture the wiki itself chose for the page.
    pub(super) picture: Option<String>,
}

impl Wiki {
    pub(super) async fn ask(&self, web: &dyn Web, query: &[(&str, &str)]) -> Option<Value> {
        let mut url = self.api.clone();
        url.query_pairs_mut().extend_pairs(query).extend_pairs([("format", "json"), ("formatversion", "2")]);
        serde_json::from_slice(&web.get(url.as_str()).await?).ok()
    }

    /// The pages that best match, best first.
    pub(super) async fn find(&self, web: &dyn Web, words: &str) -> Vec<Page> {
        let limit = PAGES_PER_SEARCH.to_string();
        let query = [("action", "query"), ("generator", "search"), ("gsrsearch", words), ("gsrlimit", &limit), ("prop", "info|pageimages"), ("piprop", "name"), ("inprop", "url"), ("redirects", "1")];
        let Some(answer) = self.ask(web, &query).await else { return Vec::new() };
        let mut pages: Vec<(i64, Page)> = answer["query"]["pages"].as_array().into_iter().flatten().filter_map(|page| Some((page["index"].as_i64().unwrap_or(i64::MAX), read_page(page)?))).collect();
        pages.sort_by_key(|(index, _)| *index);
        pages.into_iter().map(|(_, page)| page).collect()
    }

    pub(super) async fn html(&self, web: &dyn Web, page: &Page) -> Option<String> {
        let id = page.id.to_string();
        let answer = self.ask(web, &[("action", "parse"), ("pageid", &id), ("prop", "text"), ("disableeditsection", "1"), ("disabletoc", "1")]).await?;
        answer["parse"]["text"].as_str().map(str::to_string)
    }

    /// Pictures of maps about `words`, for the wikis (and places) without an interactive one.
    pub(super) async fn map_files(&self, web: &dyn Web, words: &str) -> Vec<String> {
        let search = format!("{words} map");
        let answer = self.ask(web, &[("action", "query"), ("list", "search"), ("srnamespace", "6"), ("srsearch", &search), ("srlimit", "10")]).await.unwrap_or_default();
        let wanted = plain_words(words);
        let is_map_of = |name: &str| {
            let name = plain_words(name).concat();
            name.contains("map") && wanted.iter().all(|word| name.contains(word))
        };
        let files = answer["query"]["search"].as_array().into_iter().flatten().filter_map(|file| file["title"].as_str()?.split_once(':').map(|(_, name)| name.to_string()));
        files.filter(|name| is_map_of(name)).take(MAP_FILES).collect()
    }

    /// Addresses of files of the wiki, no wider than `width`, by name.
    pub(super) async fn files(&self, web: &dyn Web, names: &[String], width: u32) -> HashMap<String, String> {
        if names.is_empty() {
            return HashMap::new();
        }
        let titles = names.iter().map(|name| format!("File:{name}")).collect::<Vec<_>>().join("|");
        let width = width.to_string();
        let answer = self.ask(web, &[("action", "query"), ("titles", &titles), ("prop", "imageinfo"), ("iiprop", "url"), ("iiurlwidth", &width)]).await.unwrap_or_default();
        answer["query"]["pages"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|page| {
                let name = page["title"].as_str()?.split_once(':')?.1;
                let info = &page["imageinfo"][0];
                let address = info["thumburl"].as_str().or(info["url"].as_str())?;
                Some((file_key(name), self.api.join(address).ok()?.into()))
            })
            .collect()
    }
}

/// Wikis write the same file with spaces or underscores.
pub(super) fn file_key(name: &str) -> String {
    name.trim().replace('_', " ").to_lowercase()
}

fn read_page(page: &Value) -> Option<Page> {
    Some(Page {
        id: page["pageid"].as_i64()?,
        title: page["title"].as_str()?.to_string(),
        url: page["fullurl"].as_str()?.to_string(),
        picture: page["pageimage"].as_str().map(str::to_string),
    })
}

struct Known {
    wikis: Vec<Wiki>,
    /// One that did not answer in time may be the one with the maps: it is asked again after this.
    until: Option<Instant>,
}

static KNOWN: LazyLock<Mutex<HashMap<String, Known>>> = LazyLock::new(Mutex::default);

/// The games asked about, when the owner erases everything.
pub(crate) fn forget_all() {
    KNOWN.lock().unwrap_or_else(|e| e.into_inner()).clear();
}

/// The wikis of a game. They do not move, so they are asked once in the life of the app.
pub(super) async fn of_game(web: &dyn Web, game: &str) -> Vec<Wiki> {
    let key = game.trim().to_lowercase();
    if let Some(known) = KNOWN.lock().unwrap_or_else(|e| e.into_inner()).get(&key).filter(|known| known.until.is_none_or(|until| Instant::now() < until)) {
        return known.wikis.clone();
    }
    let found = web.search(&format!("{game} game wiki")).await;
    let hosts = hosts_to_try(&found, game);
    let answers = join_all(hosts.iter().map(|host| tokio::time::timeout(PROBE_TIME, probe(web, host, game)))).await;
    let until = answers.iter().any(Result::is_err).then(|| Instant::now() + ASK_AGAIN_AFTER);
    let wikis: Vec<Wiki> = answers.into_iter().flatten().flatten().take(WIKIS_KEPT).collect();
    if !wikis.is_empty() {
        KNOWN.lock().unwrap_or_else(|e| e.into_inner()).insert(key, Known { wikis: wikis.clone(), until });
    }
    wikis
}

fn hosts_to_try(found: &[String], game: &str) -> Vec<String> {
    let of_search = found.iter().filter_map(|url| Url::parse(url).ok()?.host_str().map(str::to_string));
    let slug: String = plain_words(game).concat();
    let of_farms = FARMS.iter().filter(|_| !slug.is_empty()).map(|farm| format!("{slug}.{farm}"));
    let mut hosts: Vec<String> = Vec::new();
    // The farms keep their places in the queue: they are the ones with maps.
    for host in of_search.take(10) {
        if hosts.len() < HOSTS_TRIED - FARMS.len() && !hosts.contains(&host) {
            hosts.push(host);
        }
    }
    of_farms.for_each(|host| if !hosts.contains(&host) { hosts.push(host) });
    hosts
}

fn plain_words(text: &str) -> Vec<String> {
    let simple = strip_diacritics(text).to_lowercase().replace(['\'', '’'], "");
    simple.split(|c: char| !c.is_alphanumeric()).filter(|word| !word.is_empty()).map(str::to_string).collect()
}

async fn probe(web: &dyn Web, host: &str, game: &str) -> Option<Wiki> {
    for path in API_PATHS {
        let Ok(api) = Url::parse(&format!("https://{host}{path}")) else { continue };
        let candidate = Wiki { api, maps: None };
        let Some(answer) = candidate.ask(web, &[("action", "query"), ("meta", "siteinfo"), ("siprop", "general|namespaces")]).await else { continue };
        let name = answer["query"]["general"]["sitename"].as_str()?;
        return is_about(game, name, host).then(|| Wiki { maps: map_namespace(&answer["query"]["namespaces"]), ..candidate });
    }
    None
}

/// An encyclopedia about everything is a MediaWiki too, and answers with the film and the soundtrack; and a
/// wiki of another game shares a word ("war") with this one. So the site has to be named after the game, or
/// have no word in its name that is not of the game: "Witcher Wiki" is, "Dark Souls Wiki" is not of "Ark".
fn is_about(game: &str, site: &str, host: &str) -> bool {
    let (game, site) = (plain_words(game), plain_words(site));
    let slug = game.concat();
    if slug.is_empty() {
        return false;
    }
    let telling: Vec<&String> = site.iter().filter(|word| word.len() > 2 && !COMMON_WORDS.contains(&word.as_str()) && !word.ends_with("pedia")).collect();
    let initials: String = game.iter().filter_map(|word| word.chars().next()).collect();
    let is_of_game = |word: &str| game.iter().any(|known| known == word) || word == slug || (word.len() > 2 && initials.starts_with(word));
    host.split('.').any(|label| label.replace('-', "") == slug) || (!telling.is_empty() && telling.iter().all(|word| is_of_game(word)))
}

fn map_namespace(namespaces: &Value) -> Option<i64> {
    namespaces.as_object()?.values().find(|space| space["canonical"] == "Map").and_then(|space| space["id"].as_i64())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_wiki_of_everything_is_not_the_one_of_the_game() {
        for (game, site, host) in [
            ("Elden Ring", "Elden Ring Wiki", "eldenring.wiki.fextralife.com"),
            ("The Witcher 3: Wild Hunt", "Witcher Wiki", "witcher.fandom.com"),
            ("Baldur's Gate 3", "Baldur's Gate 3 Wiki", "bg3.wiki"),
            ("Pokémon Emerald", "Bulbapedia, the community-driven Pokémon encyclopedia", "bulbapedia.bulbagarden.net"),
            ("Grand Theft Auto V", "GTA Wiki", "gta.fandom.com"),
        ] {
            assert!(is_about(game, site, host), "{game}");
        }
        assert!(!is_about("Elden Ring", "Wikipedia", "en.wikipedia.org"));
        assert!(!is_about("The World Ends with You", "The World Wiki", "world.example"));
        assert!(!is_about("God of War", "Warframe Wiki", "warframe.fandom.com") && !is_about("God of War", "War Thunder Wiki", "wiki.warthunder.com"));
        assert!(!is_about("Ark", "Dark Souls Wiki", "darksouls.fandom.com") && !is_about("★", "Wikipedia", "en.wikipedia.org"));
    }

    #[test]
    fn the_search_never_pushes_the_farms_out() {
        let found: Vec<String> = (0..9).map(|n| format!("https://site{n}.example/a")).collect();
        let hosts = hosts_to_try(&found, "Hollow Knight");
        assert_eq!(hosts.len(), HOSTS_TRIED);
        assert!(hosts.ends_with(&["hollowknight.wiki.gg".into(), "hollowknight.fandom.com".into()]));
        assert_eq!(hosts_to_try(&["https://hollowknight.fandom.com/wiki/A".into()], "Hollow Knight").len(), 2, "each once");
    }

    #[test]
    fn maps_are_found_by_the_name_of_their_namespace() {
        assert_eq!(map_namespace(&json!({ "0": { "id": 0 }, "2900": { "id": 2900, "canonical": "Map", "name": "Mapa" } })), Some(2900));
        assert_eq!(map_namespace(&json!({ "0": { "id": 0 } })), None);
    }
}
