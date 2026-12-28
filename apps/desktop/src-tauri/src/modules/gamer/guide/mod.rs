//! Help with a game from what its players wrote: the pages of its wikis, their pictures and the places
//! marked on their maps. [`wiki`] asks, [`article`] and [`atlas`] read, [`gallery`] fetches the pictures and
//! [`written`] is what the model makes of it. Everything here comes from outside, and whoever shows it says
//! where from.

mod article;
mod atlas;
mod gallery;
mod wiki;
mod written;

use std::future::Future;
use std::time::Duration;

use futures::future::join_all;
use serde_json::{json, Value};

use crate::config::store::ConfigStore;
use crate::modules::browser;
use article::{Article, Fact};
use atlas::Map;
use wiki::{LiveWeb, Page, Web, Wiki};
pub(crate) use wiki::forget_all;
use written::Written;

/// For the pages. What was read is an answer already: the pictures have a time of their own, after it.
const READING_TIME: Duration = Duration::from_secs(30);
const PICTURES_TIME: Duration = Duration::from_secs(12);
/// Of the page that answers, and of the ones beside it.
const MAIN_PAGE_CHARS: usize = 6000;
const SIDE_PAGE_CHARS: usize = 1500;
const ORIGIN: &str = "WIKI_DO_JOGO";

/// What part of it is wanted: the map alone does not read the pages, nor the pictures the maps.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Want {
    Answer,
    /// Text to make a nudge from, and whether there is a map: a picture or a number of it could be the answer.
    Nudge,
    Pictures,
    Map,
}

#[derive(Debug, Default)]
pub(super) struct Research {
    facts: Vec<Fact>,
    /// For the model, labelled as text from outside.
    text: String,
    sources: Vec<(String, String)>,
    /// Address on a card and caption of each.
    pictures: Vec<(String, String)>,
    /// For a place, or a wiki, without an interactive one.
    pictures_of_maps: Vec<(String, String)>,
    map: Option<(String, Map, bool)>,
    map_held_back: bool,
}

/// `None`: no wiki, or nothing in it about this. The web has to be on; who calls checks it.
pub(super) async fn research(store: &ConfigStore, game: &str, words: &str, want: Want) -> Option<Research> {
    research_on(&LiveWeb(store), game, words, want).await
}

struct Reading {
    wiki: Wiki,
    pages: Vec<Page>,
    articles: Vec<Article>,
    maps: Vec<Map>,
}

async fn research_on(web: &dyn Web, game: &str, words: &str, want: Want) -> Option<Research> {
    let read = async {
        let wikis = wiki::of_game(web, game).await;
        join_all(wikis.into_iter().map(|wiki| read_wiki(web, wiki, words, want))).await
    };
    let Ok(readings) = tokio::time::timeout(READING_TIME, read).await else {
        log::warn!("game guide: the wikis took too long");
        return None;
    };
    let main = most_useful(&readings, words).map(|index| &readings[index]);
    let mut found = main.map(|reading| text_of(reading, words)).unwrap_or_default();
    let page = main.map(|reading| reading.articles[0].lines.join("\n")).unwrap_or_default();
    let wants_map = matches!(want, Want::Answer | Want::Map);
    if want == Want::Nudge {
        found.map_held_back = readings.iter().any(|reading| atlas::about(&reading.maps, words, &page).is_some());
        found.facts.clear();
        return found.has_text().then_some(found);
    }
    let map = async { if wants_map { in_time(gallery::map_of(web, &readings, words, &page)).await } else { None } };
    let pictures = async {
        match main.filter(|_| want != Want::Map) {
            Some(reading) => gallery::of_pages(web, reading, want).await,
            None => Vec::new(),
        }
    };
    (found.map, found.pictures) = tokio::join!(map, pictures);
    if found.map.is_none() && wants_map {
        let (pictures, pages) = in_time(gallery::pictures_of_maps(web, &readings, words)).await;
        found.pictures_of_maps = pictures;
        if found.sources.is_empty() {
            found.sources = pages;
        }
    }
    let is_empty = found.text.is_empty() && found.pictures.is_empty() && found.pictures_of_maps.is_empty() && found.map.is_none();
    (!is_empty).then_some(found)
}

/// An image server that hangs costs the pictures, never the answer.
async fn in_time<T: Default>(work: impl Future<Output = T>) -> T {
    tokio::time::timeout(PICTURES_TIME, work).await.unwrap_or_default()
}

/// The wiki to answer from: one with a page of that very name, then one with a table of facts, then the
/// order of the search.
fn most_useful(readings: &[Reading], words: &str) -> Option<usize> {
    let worth = |reading: &Reading| (reading.pages[0].title.eq_ignore_ascii_case(words), !reading.articles[0].facts.is_empty());
    let with_pages = readings.iter().enumerate().filter(|(_, reading)| !reading.articles.is_empty());
    with_pages.max_by_key(|(index, reading)| (worth(reading), std::cmp::Reverse(*index))).map(|(index, _)| index)
}

async fn read_wiki(web: &dyn Web, wiki: Wiki, words: &str, want: Want) -> Reading {
    let pages_and_articles = async {
        let pages = if words.is_empty() { Vec::new() } else { wiki.find(web, words).await };
        let read = join_all(pages.iter().map(|page| async {
            let (html, base) = (wiki.html(web, page).await?, wiki.api.clone());
            tokio::task::spawn_blocking(move || article::read(&html, &base)).await.ok()
        }));
        pages.iter().cloned().zip(read.await).filter_map(|(page, read)| Some((page, read?))).unzip()
    };
    let maps = async { if want == Want::Pictures { Vec::new() } else { atlas::of_wiki(web, &wiki).await } };
    let ((pages, articles), maps) = tokio::join!(pages_and_articles, maps);
    Reading { wiki, pages, articles, maps }
}

/// All there is to answer with, before any picture.
fn text_of(reading: &Reading, words: &str) -> Research {
    let wanted = atlas::words_of(words);
    let texts = reading.pages.iter().zip(&reading.articles).enumerate().map(|(index, (page, article))| {
        let limit = if index == 0 { MAIN_PAGE_CHARS } else { SIDE_PAGE_CHARS };
        let facts: String = article.facts.iter().map(|fact| format!("{}: {}\n", fact.label, fact.value)).collect();
        format!("# {}\nTable of facts:\n{facts}Text:\n{}", page.title, article::excerpt(&article.lines, &wanted, limit))
    });
    Research {
        text: browser::label_untrusted_content(ORIGIN, &texts.collect::<Vec<_>>().join("\n\n")),
        facts: reading.articles[0].facts.clone(),
        sources: addresses_of(&reading.pages),
        ..Research::default()
    }
}

fn addresses_of(pages: &[Page]) -> Vec<(String, String)> {
    pages.iter().map(|page| (page.title.clone(), page.url.clone())).collect()
}

impl Research {
    pub(super) fn has_text(&self) -> bool {
        !self.text.is_empty()
    }

    /// Everything an answer may use.
    pub(super) fn text(&self) -> &str {
        &self.text
    }

    /// With what the model wrote; `None` when it wrote nothing that can be used, or the pages do not say.
    pub(super) fn into_answer(mut self, game: &str, words: &str, text: &str, help_level: &str, spoilers: bool) -> Option<Value> {
        let written = written::read(text).filter(|written| written.found)?.within(help_level);
        self.facts = written.named(self.facts, spoilers);
        if !spoilers {
            self.only_the_thing(words);
        }
        Some(self.into_data(game, words, Some(written)))
    }

    /// What the tool answers, and the card is drawn from.
    pub(super) fn into_look(mut self, game: &str, words: &str, spoilers: bool) -> Value {
        // Nobody read these to see what they give away.
        self.facts.clear();
        if !spoilers {
            self.only_the_thing(words);
        }
        self.into_data(game, words, None)
    }

    /// The first picture is of the thing itself; the others, and what is written under them, may be of how it ends.
    fn only_the_thing(&mut self, words: &str) {
        self.pictures.truncate(1);
        self.pictures.iter_mut().for_each(|(_, caption)| *caption = words.to_string());
    }

    fn into_data(mut self, game: &str, words: &str, written: Option<Written>) -> Value {
        // Said once for all the texts below, captions and names of places included.
        let about = browser::label_untrusted_content(ORIGIN, "every text here was written by the players of a wiki");
        if let Some((_, map, _)) = &self.map {
            if !self.sources.iter().any(|(_, url)| *url == map.url) {
                self.sources.push((map.title.clone(), map.url.clone()));
            }
        }
        let mut data = json!({
            "game": game,
            "query": words,
            "origin": about,
            "facts": self.facts.iter().map(|fact| json!({ "label": fact.label, "value": fact.value })).collect::<Vec<_>>(),
            "pictures": self.pictures.iter().chain(&self.pictures_of_maps).map(|(url, caption)| json!({ "url": url, "caption": caption })).collect::<Vec<_>>(),
            "sources": self.sources.iter().map(|(title, url)| json!({ "title": title, "url": url })).collect::<Vec<_>>(),
            "mapHidden": self.map_held_back,
            "map": self.map.map(|(image, map, mentioned)| json!({
                "title": map.title, "image": image, "url": map.url, "placesOfThePage": mentioned,
                "markers": map.markers.iter().map(|marker| json!({ "x": marker.x, "y": marker.y, "title": marker.title, "detail": marker.detail, "kind": marker.kind })).collect::<Vec<_>>(),
            })),
        });
        if let Some(written) = written {
            data["guide"] = json!(written.as_text());
            data["answer"] = json!(written.answer);
            data["steps"] = json!(written.steps);
            data["tips"] = json!(written.tips);
            data["spoiler"] = json!(written.spoiler);
            data["weakTo"] = json!(written.weak_to);
            data["resists"] = json!(written.resists);
        }
        data
    }
}

#[cfg(test)]
mod tests;
