//! Two questions to the GraphQL of AniList: one anime by its name, and what airs between two instants.

use chrono::{DateTime, Local, TimeZone};
use serde::Deserialize;
use serde_json::{json, Value};

use crate::config::store::ConfigStore;
use crate::modules::browser::{self, BrowserError};
use crate::modules::memory::text::strip_diacritics;

const API: &str = "https://graphql.anilist.co/";
const MAX_TITLE: usize = 100;
const BY_TITLE: &str = "query($title:String){Page(perPage:25){media(search:$title,type:ANIME,isAdult:false,sort:SEARCH_MATCH){id title{romaji english}synonyms status episodes averageScore seasonYear siteUrl nextAiringEpisode{airingAt episode}coverImage{large}externalLinks{site url type}relations{edges{relationType(version:2)node{id}}}}}}";
const BY_TIME: &str = "query($from:Int,$to:Int,$page:Int){Page(page:$page,perPage:50){pageInfo{hasNextPage}airingSchedules(airingAt_greater:$from,airingAt_lesser:$to,sort:TIME){episode airingAt media{title{romaji english}isAdult popularity siteUrl}}}}";
/// Fifty each: a day has about sixty.
const MAX_PAGES: u32 = 4;

#[derive(Debug, PartialEq)]
pub(super) enum FeedError {
    Offline(String),
    Unavailable(String),
}

#[derive(Debug, Clone, Default, Deserialize)]
pub(super) struct Title {
    romaji: Option<String>,
    english: Option<String>,
}

impl Title {
    pub(super) fn text(&self) -> &str {
        self.english.as_deref().or(self.romaji.as_deref()).unwrap_or_default()
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Episode {
    airing_at: i64,
    pub(super) episode: u32,
}

impl Episode {
    pub(super) fn airs_at(&self) -> Option<DateTime<Local>> {
        Local.timestamp_opt(self.airing_at, 0).earliest()
    }
}

#[derive(Debug, Clone, Deserialize)]
pub(super) struct Link {
    pub(super) site: String,
    pub(super) url: Option<String>,
    #[serde(rename = "type")]
    pub(super) kind: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub(super) struct Cover {
    pub(super) large: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
struct Relations {
    edges: Vec<Relation>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Relation {
    relation_type: Option<String>,
    node: Related,
}

#[derive(Debug, Clone, Deserialize)]
struct Related {
    id: u64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Anime {
    id: u64,
    pub(super) title: Title,
    #[serde(default)]
    synonyms: Vec<String>,
    pub(super) status: Option<String>,
    pub(super) episodes: Option<u32>,
    pub(super) average_score: Option<u32>,
    pub(super) season_year: Option<u32>,
    pub(super) site_url: Option<String>,
    pub(super) next_airing_episode: Option<Episode>,
    #[serde(default)]
    pub(super) cover_image: Cover,
    #[serde(default)]
    pub(super) external_links: Vec<Link>,
    #[serde(default)]
    relations: Relations,
}

impl Anime {
    fn is_continued_by(&self, other: &Self) -> bool {
        self.relations.edges.iter().any(|one| one.node.id == other.id && one.relation_type.as_deref() == Some("SEQUEL"))
    }

    /// How well one of its names fits what was asked: the very name, all the words, or not at all.
    fn likeness(&self, asked: &str) -> u8 {
        let wanted = words_of(asked);
        let names = [self.title.english.as_deref(), self.title.romaji.as_deref()].into_iter().flatten().chain(self.synonyms.iter().map(String::as_str));
        let like = |name: &str| {
            let name = words_of(name);
            if name == wanted { 2 } else { u8::from(wanted.iter().all(|word| name.contains(word))) }
        };
        names.map(like).max().unwrap_or(0)
    }
}

fn words_of(name: &str) -> Vec<String> {
    strip_diacritics(name).to_lowercase().split(|c: char| !c.is_alphanumeric()).filter(|word| !word.is_empty()).map(str::to_string).collect()
}

/// What was found by a name.
pub(super) struct Found {
    pub(super) anime: Anime,
    /// The season announced after it, when none is on.
    pub(super) announced: Option<String>,
    /// The source always answers with something close to the name.
    pub(super) is_the_asked: bool,
}

#[derive(Debug, Clone, Deserialize)]
pub(super) struct Airing {
    #[serde(flatten)]
    pub(super) at: Episode,
    media: Media,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Media {
    title: Title,
    #[serde(default)]
    is_adult: bool,
    #[serde(default)]
    popularity: u32,
    site_url: Option<String>,
}

impl Airing {
    pub(super) fn title(&self) -> &str {
        self.media.title.text()
    }

    pub(super) fn page(&self) -> Option<&str> {
        self.media.site_url.as_deref()
    }
}

#[derive(Deserialize)]
struct Answer {
    data: Data,
}

#[derive(Deserialize)]
struct Data {
    #[serde(rename = "Page")]
    page: Page,
}

#[derive(Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Page {
    media: Vec<Anime>,
    airing_schedules: Vec<Airing>,
    page_info: PageInfo,
}

#[derive(Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct PageInfo {
    has_next_page: bool,
}

pub(super) async fn find(store: &ConfigStore, asked: &str) -> Result<Option<Found>, FeedError> {
    let title: String = asked.chars().take(MAX_TITLE).collect();
    Ok(choose(ask(store, BY_TITLE, json!({ "title": title })).await?.media, asked))
}

/// Each season is an anime of its own, and the best match is often the first one, long over. "When is the next
/// one" is about the season that is on, reached from there by its sequels, or about the one announced.
pub(super) fn choose(mut found: Vec<Anime>, asked: &str) -> Option<Found> {
    let likeness: Vec<u8> = found.iter().map(|one| one.likeness(asked)).collect();
    // Of the ones as alike, the first: the source puts the best match there.
    let start = (0..found.len()).max_by_key(|index| (likeness[*index], std::cmp::Reverse(*index)))?;
    let is_the_asked = likeness[start] > 0;
    let mut at = start;
    // A sequel is after what it continues only in the story: no more steps than animes, or two could go round.
    for _ in 0..found.len() {
        if found[at].next_airing_episode.is_some() {
            return Some(Found { anime: found.swap_remove(at), announced: None, is_the_asked });
        }
        let Some(next) = found.iter().position(|one| found[at].is_continued_by(one)) else { break };
        at = next;
    }
    let is_to_come = at != start && found[at].status.as_deref() == Some("NOT_YET_RELEASED");
    let announced = is_to_come.then(|| found[at].title.text().to_string());
    Some(Found { anime: found.swap_remove(start), announced, is_the_asked })
}

/// The best known of what airs from `from` to `to`, in the order it airs, and how many there are in all.
pub(super) async fn airing(store: &ConfigStore, from: DateTime<Local>, to: DateTime<Local>, most: usize) -> Result<(Vec<Airing>, usize), FeedError> {
    let mut found = Vec::new();
    for page in 1..=MAX_PAGES {
        // Both ends are left out by the source.
        let answer = ask(store, BY_TIME, json!({ "from": from.timestamp() - 1, "to": to.timestamp(), "page": page })).await?;
        found.extend(answer.airing_schedules);
        if !answer.page_info.has_next_page {
            break;
        }
    }
    found.retain(|one| !one.media.is_adult);
    let total = found.len();
    Ok((best_known(found, most), total))
}

pub(super) fn best_known(mut found: Vec<Airing>, most: usize) -> Vec<Airing> {
    found.sort_by_key(|one| std::cmp::Reverse(one.media.popularity));
    found.truncate(most);
    found.sort_by_key(|one| one.at.airing_at);
    found
}

async fn ask(store: &ConfigStore, query: &str, variables: Value) -> Result<Page, FeedError> {
    let question = json!({ "query": query, "variables": variables });
    let body = browser::ask_api_bytes(store, API, &question).await.map_err(failed)?;
    let answer: Answer = serde_json::from_slice(&body).map_err(|error| FeedError::Unavailable(format!("AniList changed its answer: {error}")))?;
    Ok(answer.data.page)
}

fn failed(error: BrowserError) -> FeedError {
    match error {
        BrowserError::Offline(message) => FeedError::Offline(message),
        BrowserError::BadStatus(status) => FeedError::Unavailable(format!("AniList answered HTTP {status}")),
        _ => FeedError::Unavailable("AniList did not answer".into()),
    }
}
