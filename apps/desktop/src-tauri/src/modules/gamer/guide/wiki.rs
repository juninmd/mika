//! The wikis players write about a game, read through the public API that every MediaWiki has. The API, not
//! the page: it is made for programs, and it answers one that says who it is.

use std::collections::HashMap;
use std::sync::{LazyLock, Mutex};
use std::time::{Duration, Instant};

use futures::future::join_all;
use serde_json::Value;
use url::Url;

use super::directory::{self, NoList};
use super::names::{is_about, names_on_farms, shorter_names, plain_words, without_one};
use super::titles;
use super::web::{is_of_farm, Web, FARMS};

/// Where MediaWiki sites keep their API, most common first.
const API_PATHS: [&str; 4] = ["/api.php", "/w/api.php", "/mediawiki/api.php", "/mw/api.php"];
/// One wiki with the way through each chapter of many games, on pages named `Game/Chapter`.
const WALKTHROUGHS: &str = "https://strategywiki.org/w/api.php";
const HOSTS_TRIED: usize = 6;
/// One that takes longer to say its name would take much longer to give a page.
const PROBE_TIME: Duration = Duration::from_secs(6);
const ASK_AGAIN_AFTER: Duration = Duration::from_secs(10 * 60);
const WIKIS_KEPT: usize = 3;
const PAGES_PER_SEARCH: usize = 3;
/// Looked at to find the one named after the very game.
const PAGES_SEEN: usize = 12;
const MAP_FILES: usize = 2;

#[derive(Debug, Clone, PartialEq)]
pub(super) struct Wiki {
    pub(super) api: Url,
    /// Number of the namespace of interactive maps, where the wiki has one.
    pub(super) maps: Option<i64>,
    /// Where it says it lives: two addresses may lead to the same one.
    home: Option<String>,
    /// Kept by the players or the studio, and not a copy that stayed on a farm.
    pub(super) is_own: bool,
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

    /// The one with the walkthroughs, for a game that has them there.
    pub(super) fn of_walkthroughs() -> Self {
        Self { api: Url::parse(WALKTHROUGHS).expect("written here"), maps: None, home: None, is_own: false }
    }

    /// A page with the very name of the game, or a redirect from it.
    async fn has_page_of(&self, web: &dyn Web, game: &str) -> bool {
        let title = game.split(" (").next().unwrap_or(game);
        let page = self.ask(web, &[("action", "query"), ("titles", title), ("redirects", "1")]).await;
        page.is_some_and(|page| page["query"]["pages"][0]["pageid"].is_u64())
    }

    /// The page of the chapter `words` name. It searches the names of all the games: one of another is no answer.
    pub(super) async fn chapter(&self, web: &dyn Web, game: &str, words: &str) -> Vec<Page> {
        let is_of_game = |page: &Page| page.title.split_once('/').is_some_and(|(of, _)| plain_words(of) == plain_words(without_one(game)));
        self.search(web, &format!("{} {words}", without_one(game))).await.into_iter().find(is_of_game).into_iter().collect()
    }

    /// The pages that best match, best first. A wiki of a series writes of all its games: the page named after
    /// this one ("Half-Life 2 Achievements") is worth one of the places.
    /// The page of pictures of a thing has no text to answer with.
    pub(super) async fn find(&self, web: &dyn Web, game: &str, words: &str, with_galleries: bool) -> Vec<Page> {
        let mut pages = self.search(web, words).await;
        pages.retain(|page| !titles::is_no_answer(&page.title) && (with_galleries || !page.title.ends_with("/Gallery")));
        pages.sort_by_key(|page| titles::distance(&page.title, words, game));
        let game = plain_words(game);
        let is_of_game = |page: &Page| plain_words(&page.title).starts_with(&game) && plain_words(&page.title).len() > game.len();
        if let Some(at) = pages.iter().position(is_of_game).filter(|at| *at >= PAGES_PER_SEARCH) {
            pages.swap(PAGES_PER_SEARCH - 1, at);
        }
        pages.truncate(PAGES_PER_SEARCH);
        pages
    }

    async fn search(&self, web: &dyn Web, words: &str) -> Vec<Page> {
        let limit = PAGES_SEEN.to_string();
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
    let own = own_of(web, game).await;
    // The search is slow, and looks for what is known already.
    let found = if matches!(own, Ok(Some(_))) { Vec::new() } else { web.search(&format!("{game} game wiki")).await };
    let hosts = hosts_to_try(&found, game);
    let answers = join_all(hosts.iter().map(|host| tokio::time::timeout(PROBE_TIME, probe(web, host, game)))).await;
    let until = (own.is_err() || web.was_turned_down() || answers.iter().any(Result::is_err)).then(|| Instant::now() + ASK_AGAIN_AFTER);
    let mut wikis: Vec<Wiki> = Vec::new();
    for wiki in own.ok().flatten().into_iter().chain(answers.into_iter().flatten().flatten()) {
        if wikis.len() < WIKIS_KEPT && (wiki.home.is_none() || wikis.iter().all(|one| one.home != wiki.home)) {
            wikis.push(wiki);
        }
    }
    if wikis.is_empty() {
        wikis.extend(of_series(web, game).await);
    }
    if !wikis.is_empty() {
        KNOWN.lock().unwrap_or_else(|e| e.into_inner()).insert(key, Known { wikis: wikis.clone(), until });
    }
    wikis
}

/// The wiki of a series whose name nothing in the name of the game sets apart: "Monster Hunter Wilds". A shorter
/// name may be of anything, so it has to have a page of this very game.
async fn of_series(web: &dyn Web, game: &str) -> Option<Wiki> {
    let hosts: Vec<String> = shorter_names(game).into_iter().map(|name| format!("{name}.fandom.com")).collect();
    let probes = hosts.iter().map(|host| async move {
        let (wiki, _) = ask_its_name(web, host, API_PATHS[0]).await?;
        wiki.has_page_of(web, game).await.then_some(wiki)
    });
    tokio::time::timeout(PROBE_TIME, join_all(probes)).await.ok()?.into_iter().flatten().next()
}

/// The one of its players, or of its studio. `Err` when it is not known whether there is one.
async fn own_of(web: &dyn Web, game: &str) -> Result<Option<Wiki>, NoList> {
    let Some(found) = directory::wiki_of(web, game).await? else { return Ok(None) };
    let (mut wiki, _) = tokio::time::timeout(PROBE_TIME, ask_its_name(web, &found.host, &found.api_path)).await.ok().flatten().ok_or(NoList)?;
    if !found.is_certain && !tokio::time::timeout(PROBE_TIME, wiki.has_page_of(web, game)).await.map_err(|_| NoList)? {
        return Ok(None);
    }
    wiki.is_own = true;
    Ok(Some(wiki))
}

fn hosts_to_try(found: &[String], game: &str) -> Vec<String> {
    let of_search = found.iter().filter_map(|url| Url::parse(url).ok()?.host_str().map(str::to_string));
    let of_farms = names_on_farms(game).into_iter().flat_map(|name| FARMS.map(|farm| format!("{name}.{farm}")));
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

async fn probe(web: &dyn Web, host: &str, game: &str) -> Option<Wiki> {
    for path in &API_PATHS[..if is_of_farm(host) { 1 } else { API_PATHS.len() }] {
        let Some((wiki, name)) = ask_its_name(web, host, path).await else { continue };
        return is_about(game, &name, host).then_some(wiki);
    }
    None
}

async fn ask_its_name(web: &dyn Web, host: &str, path: &str) -> Option<(Wiki, String)> {
    let candidate = Wiki { api: Url::parse(&format!("https://{host}{path}")).ok()?, maps: None, home: None, is_own: false };
    let answer = candidate.ask(web, &[("action", "query"), ("meta", "siteinfo"), ("siprop", "general|namespaces")]).await?;
    let name = answer["query"]["general"]["sitename"].as_str()?.to_string();
    let home = answer["query"]["general"]["server"].as_str().map(str::to_string);
    Some((Wiki { home, maps: map_namespace(&answer["query"]["namespaces"]), ..candidate }, name))
}

fn map_namespace(namespaces: &Value) -> Option<i64> {
    namespaces.as_object()?.values().find(|space| space["canonical"] == "Map").and_then(|space| space["id"].as_i64())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn the_search_never_pushes_the_farms_out() {
        let found: Vec<String> = (0..9).map(|n| format!("https://site{n}.example/a")).collect();
        let hosts = hosts_to_try(&found, "Hollow Knight");
        assert_eq!(hosts.len(), HOSTS_TRIED);
        assert_eq!(hosts_to_try(&found, "Half-Life 2").len(), HOSTS_TRIED - FARMS.len() + 6, "nor the other way");
        assert!(hosts.ends_with(&["hollowknight.wiki.gg".into(), "hollowknight.fandom.com".into()]));
        assert_eq!(hosts_to_try(&["https://hollowknight.fandom.com/wiki/A".into()], "Hollow Knight").len(), 2, "each once");
    }

    #[test]
    fn maps_are_found_by_the_name_of_their_namespace() {
        assert_eq!(map_namespace(&json!({ "0": { "id": 0 }, "2900": { "id": 2900, "canonical": "Map", "name": "Mapa" } })), Some(2900));
        assert_eq!(map_namespace(&json!({ "0": { "id": 0 } })), None);
    }
}
