//! The wikis that players keep on their own, or with the studio: most big games left the farms for one, and the
//! copy that stayed there is old. The list is the one of Indie Wiki Buddy (MIT), brought whole: nobody is told
//! which game was asked about.

use std::sync::{Arc, LazyLock, Mutex};
use std::time::{Duration, Instant};

use serde::Deserialize;

use super::names::{as_number, plain_words};
use super::web::Web;

const LIST: &str = "https://raw.githubusercontent.com/IndieWikiBuddy/indie-wiki-buddy-data/dist/v1/en-data.json";
const KEPT_FOR: Duration = Duration::from_secs(24 * 3600);
/// Without the list the farms still answer.
const LIST_TIME: Duration = Duration::from_secs(6);
/// Around the name of the game in the name of a wiki.
const NOT_OF_THE_GAME: [&str; 16] = ["the", "and", "for", "a", "of", "wiki", "wikis", "wikia", "fandom", "fextra", "fextralife", "neoseeker", "official", "community", "encyclopedia", "database"];

#[derive(Debug, Clone, PartialEq, Deserialize)]
struct Site {
    #[serde(rename = "destination")]
    name: String,
    #[serde(rename = "destination_base_url")]
    host: String,
    #[serde(rename = "destination_platform", default)]
    platform: String,
    #[serde(rename = "destination_search_path", default)]
    search_path: String,
    #[serde(default)]
    origins: Vec<Origin>,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
struct Origin {
    #[serde(rename = "origin")]
    name: String,
}

#[derive(Deserialize)]
struct List {
    sites: Vec<serde_json::Value>,
}

static KNOWN: LazyLock<Mutex<Option<(Instant, Arc<Vec<Site>>)>>> = LazyLock::new(Mutex::default);

/// The list did not come: the game may be on it.
#[derive(Debug)]
pub(super) struct NoList;

pub(super) struct Found {
    pub(super) host: String,
    pub(super) api_path: String,
    /// It has the whole name of the game. With a part of it, it may be of another: "Blood Wiki" for "Blood Bowl 3".
    pub(super) is_certain: bool,
}

/// The wiki of the game, when it has one of its own.
pub(super) async fn wiki_of(web: &dyn Web, game: &str) -> Result<Option<Found>, NoList> {
    let sites = sites(web).await.ok_or(NoList)?;
    Ok(choose(&sites, game).map(|site| Found { host: site.host.clone(), api_path: site.api_path(), is_certain: site.worth(&Title::of(game)) == usize::MAX }))
}

async fn sites(web: &dyn Web) -> Option<Arc<Vec<Site>>> {
    let kept = KNOWN.lock().unwrap_or_else(|e| e.into_inner()).clone();
    if let Some((_, sites)) = kept.filter(|(since, _)| since.elapsed() < KEPT_FOR) {
        return Some(sites);
    }
    let sites = Arc::new(read(&tokio::time::timeout(LIST_TIME, web.get(LIST)).await.ok()??)?);
    if web.keeps_answers() {
        *KNOWN.lock().unwrap_or_else(|e| e.into_inner()) = Some((Instant::now(), sites.clone()));
    }
    Some(sites)
}

/// Only the ones with the API this folder speaks, at the root of a site.
fn read(bytes: &[u8]) -> Option<Vec<Site>> {
    let list: List = serde_json::from_slice(bytes).inspect_err(|error| log::warn!("game guide: the list of wikis changed: {error}")).ok()?;
    let sites = list.sites.into_iter().filter_map(|site| serde_json::from_value::<Site>(site).ok());
    Some(sites.filter(|site| site.platform == "mediawiki" && !site.host.contains('/')).collect())
}

impl Site {
    /// The search is on `/w/index.php`, or on `/en-us/` where the wiki hides the name of the file.
    fn api_path(&self) -> String {
        let folder = self.search_path.strip_suffix("index.php").unwrap_or(&self.search_path);
        format!("/{}/api.php", folder.trim_matches('/')).replace("//", "/")
    }

    /// How much of the name of the game is in its own, 0 when it is of another one.
    fn worth(&self, game: &Title) -> usize {
        std::iter::once(&self.name).chain(self.origins.iter().map(|origin| &origin.name)).map(|name| game.shared_with(name)).max().unwrap_or(0)
    }
}

fn choose<'a>(sites: &'a [Site], game: &str) -> Option<&'a Site> {
    let game = Title::of(game);
    sites.iter().map(|site| (site.worth(&game), site)).filter(|(worth, _)| *worth > 0).max_by_key(|(worth, site)| (*worth, std::cmp::Reverse(site.name.len()))).map(|(_, site)| site)
}

fn telling(text: &str) -> Vec<String> {
    plain_words(text).into_iter().filter(|word| !NOT_OF_THE_GAME.contains(&word.as_str())).map(|word| as_number(&word)).collect()
}

fn is_number(word: &str) -> bool {
    word.chars().all(|c| c.is_ascii_digit())
}

struct Title {
    whole: Vec<String>,
    /// Without the subtitle and the number: "Fallout" of "Fallout 4".
    series: Vec<String>,
    /// "Zelda" of "The Legend of Zelda".
    after_of: Vec<String>,
}

impl Title {
    fn of(game: &str) -> Self {
        let main = game.split([':', '–']).next().unwrap_or(game);
        let without_number = |text: &str| telling(text).into_iter().filter(|word| !is_number(word)).collect();
        Self { whole: telling(game), series: without_number(main), after_of: main.split_once(" of ").map(|(_, name)| without_number(name)).unwrap_or_default() }
    }

    /// A wiki of "Path of Exile 2" is not of the first one; the one without a number is of the whole series.
    fn shared_with(&self, wiki: &str) -> usize {
        let wiki = telling(wiki);
        if wiki.is_empty() || wiki.iter().any(|word| is_number(word) && !self.whole.contains(word)) {
            return 0;
        }
        if wiki == self.whole {
            return usize::MAX;
        }
        let name: Vec<String> = wiki.iter().filter(|word| !is_number(word)).cloned().collect();
        let is_of_series = !name.is_empty() && (self.series.starts_with(&name) || self.after_of == name || (name.len() > 1 && self.series.ends_with(&name)));
        if is_of_series { wiki.len() } else { 0 }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn site(name: &str, host: &str, search: &str, origin: &str) -> serde_json::Value {
        json!({ "destination": name, "destination_base_url": host, "destination_platform": "mediawiki", "destination_search_path": search, "origins": [{ "origin": origin }] })
    }

    fn list() -> Vec<Site> {
        let mut sites = vec![
            site("Bulbapedia", "bulbapedia.bulbagarden.net", "/w/index.php", "Pokemon Fandom Wiki"),
            site("Pokemon Infinity Wiki", "infinity.example", "/w/index.php", "Pokemon Infinity Fandom Wiki"),
            site("Zelda Wiki", "zeldawiki.wiki", "/w/index.php", "Zelda Fandom Wiki"),
            site("Zero Wiki", "zero.example", "/index.php", "Zero Fandom Wiki"),
            site("Truck Simulator Wiki", "trucks.example", "/index.php", "Truck Simulator Fandom Wiki"),
            site("Path of Exile Wiki", "www.poewiki.net", "/index.php", "Path of Exile Fandom Wiki"),
            site("Path of Exile 2 Wiki", "www.poe2wiki.net", "/index.php", "Path of Exile 2 Fextralife Wiki"),
            site("League of Legends Wiki", "wiki.leagueoflegends.com", "/en-us/", "League of Legends Fandom Wiki"),
            site("Minecraft Wiki", "minecraft.wiki", "/", "Minecraft Fandom Wiki"),
            site("Liquipedia Dota 2 Wiki", "liquipedia.net/dota2", "/index.php", "Dota 2 Fandom Wiki"),
        ];
        sites.push(json!({ "destination": "Broken" }));
        read(json!({ "schemaVersion": 1, "sites": sites }).to_string().as_bytes()).unwrap()
    }

    #[test]
    fn a_game_finds_its_wiki_and_never_the_one_of_another() {
        let list = list();
        let host = |game: &str| choose(&list, game).map(|site| site.host.as_str());
        assert_eq!(host("Pokémon Emerald"), Some("bulbapedia.bulbagarden.net"), "by the name of the wiki it left");
        assert_eq!(host("The Legend of Zelda: Tears of the Kingdom"), Some("zeldawiki.wiki"));
        assert_eq!((host("Path of Exile"), host("Path of Exile II")), (Some("www.poewiki.net"), Some("www.poe2wiki.net")));
        assert_eq!(host("Euro Truck Simulator 2"), Some("trucks.example"));
        assert_eq!((host("Zenless Zone Zero"), host("Elden Ring"), host("★")), (None, None, None));
        assert_eq!(host("Dota 2"), None, "a wiki inside another site has rules of its own");
    }

    #[test]
    fn the_api_is_beside_the_search() {
        let list = list();
        let path = |game: &str| choose(&list, game).unwrap().api_path();
        assert_eq!((path("Pokémon Emerald"), path("League of Legends"), path("Minecraft")), ("/w/api.php".into(), "/en-us/api.php".into(), "/api.php".into()));
    }
}
