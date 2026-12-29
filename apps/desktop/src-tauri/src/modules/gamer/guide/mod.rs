//! Help with a game from what its players wrote: the pages of its wikis, their pictures and the places
//! marked on their maps. [`wiki`] asks through
//! [`web`], [`reading`] puts it together, [`article`] and [`atlas`] read, [`gallery`] fetches the pictures and
//! [`written`] is what the model makes of it. Everything here comes from outside, and whoever shows it says
//! where from.

mod article;
mod atlas;
mod directory;
mod facts;
mod gallery;
mod names;
pub(super) mod open_web;
mod reading;
mod titles;
mod web;
mod wiki;
mod written;

use std::future::Future;
use std::time::Duration;

use futures::future::join_all;
use serde_json::{json, Value};

use crate::config::store::ConfigStore;
use crate::modules::browser;
use facts::Fact;
use atlas::Map;
use reading::{read_chapter, read_wiki, Reading};
use web::{LiveWeb, Web};
use wiki::Page;
pub(crate) use wiki::forget_all;
pub(super) use names::{plain_words, without_one};
use written::Written;

/// For the pages. What was read is an answer already: the pictures have a time of their own, after it.
const READING_TIME: Duration = Duration::from_secs(30);
const PICTURES_TIME: Duration = Duration::from_secs(12);
/// Of the page that answers, and of the ones beside it.
const MAIN_PAGE_CHARS: usize = 6000;
const SIDE_PAGE_CHARS: usize = 1500;
/// Of a chapter: the way through it is long, and half of it leaves the owner in the middle.
const CHAPTER_CHARS: usize = 10_000;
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

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Miss {
    /// No wiki, or nothing in it about this.
    Nothing,
    /// They turned the requests down for now: it says nothing about what they have.
    Busy,
}

/// The web has to be on; who calls checks it.
pub(super) async fn research(store: &ConfigStore, game: &str, words: &str, want: Want) -> Result<Research, Miss> {
    let web = LiveWeb::new(store);
    research_on(&web, game, words, want).await.ok_or_else(|| miss(&web))
}

fn miss(web: &dyn Web) -> Miss {
    if web.was_turned_down() { Miss::Busy } else { Miss::Nothing }
}

async fn research_on(web: &dyn Web, game: &str, words: &str, want: Want) -> Option<Research> {
    let read = async {
        let wikis = wiki::of_game(web, game).await;
        let of_wikis = join_all(wikis.into_iter().map(|wiki| read_wiki(web, wiki, game, words, want)));
        let (mut readings, chapter) = tokio::join!(of_wikis, read_chapter(web, game, words, want));
        readings.extend(chapter);
        readings
    };
    let Ok(readings) = tokio::time::timeout(READING_TIME, read).await else {
        log::warn!("game guide: the wikis took too long");
        return None;
    };
    let main = most_useful(&readings, words).map(|index| &readings[index]);
    let chapter = readings.iter().find(|reading| reading.is_chapter && !reading.articles.is_empty());
    let mut found = main.map(|reading| text_of(reading, chapter.filter(|_| !reading.is_chapter), game, words)).unwrap_or_default();
    // A page about something else, or about a whole chapter, names places where the thing is not.
    let is_the_thing = |reading: &&Reading| !reading.is_chapter && reading.is_exact(words);
    let page = main.filter(is_the_thing).map(|reading| reading.articles[0].lines.join("\n")).unwrap_or_default();
    let wants_map = matches!(want, Want::Answer | Want::Map);
    if want == Want::Nudge {
        found.map_held_back = readings.iter().any(|reading| atlas::about(&reading.maps, words, &page).is_some());
        found.facts.clear();
        return found.has_text().then_some(found);
    }
    let map = async { if wants_map { in_time(gallery::map_of(web, &readings, words, &page)).await } else { None } };
    let pictures = async {
        // Asked only for pictures, the ones of the pages beside it are welcome too.
        let is_of_it = |reading: &&Reading| want == Want::Pictures || reading.is_about(words);
        match main.filter(is_of_it).or(chapter).filter(|_| want != Want::Map) {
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

/// The wiki to answer from: one with a page of that very name, then the one the players keep now, then one with
/// a table of facts, then the order they were found in.
fn most_useful(readings: &[Reading], words: &str) -> Option<usize> {
    let worth = |reading: &Reading| (reading.nearness(words), reading.wiki.is_own, !reading.articles[0].facts.is_empty());
    let with_pages = readings.iter().enumerate().filter(|(_, reading)| !reading.articles.is_empty());
    with_pages.max_by_key(|(index, reading)| (worth(reading), std::cmp::Reverse(*index))).map(|(index, _)| index)
}

/// All there is to answer with, before any picture: of the wiki, and of the chapter with the same name.
fn text_of(reading: &Reading, chapter: Option<&Reading>, game: &str, words: &str) -> Research {
    let wanted = atlas::words_of(words);
    let of_wiki = reading.pages.iter().zip(&reading.articles).enumerate().map(|(index, one)| (one, if index == 0 { MAIN_PAGE_CHARS } else { SIDE_PAGE_CHARS }));
    let of_chapter = chapter.into_iter().flat_map(|chapter| chapter.pages.iter().zip(&chapter.articles)).map(|one| (one, CHAPTER_CHARS));
    let texts = of_wiki.chain(of_chapter).map(|((page, article), limit)| {
        let limit = if reading.is_chapter { CHAPTER_CHARS } else { limit };
        let facts: String = article.facts.iter().map(|fact| format!("{}: {}\n", fact.label, fact.value)).collect();
        format!("# {}\nTable of facts:\n{facts}Text:\n{}", page.title, article::excerpt(&article.lines, game, &wanted, limit))
    });
    // The card has room for a few: the chapter that gave the steps comes before the pages beside the first.
    let (first, beside) = reading.pages.split_at(1);
    let of_chapter = chapter.into_iter().flat_map(|chapter| &chapter.pages);
    Research {
        text: browser::label_untrusted_content(ORIGIN, &texts.collect::<Vec<_>>().join("\n\n")),
        facts: reading.articles[0].facts.clone(),
        sources: first.iter().chain(of_chapter).chain(beside).map(address_of).collect(),
        ..Research::default()
    }
}

fn addresses_of(pages: &[Page]) -> Vec<(String, String)> {
    pages.iter().map(address_of).collect()
}

fn address_of(page: &Page) -> (String, String) {
    (page.title.clone(), page.url.clone())
}

impl Research {
    pub(super) fn has_text(&self) -> bool {
        !self.text.is_empty()
    }

    /// Address on a card and caption of each, and the page they are of.
    pub(super) fn into_pictures(self) -> (Vec<(String, String)>, String) {
        (self.pictures, self.sources.into_iter().next().map(|(_, url)| url).unwrap_or_default())
    }

    /// Everything an answer may use.
    pub(super) fn text(&self) -> &str {
        &self.text
    }

    /// With what the model wrote; `None` when it wrote nothing that can be used, or the pages do not say.
    pub(super) fn into_answer(mut self, game: &str, words: &str, text: &str, help_level: &str, spoilers: bool) -> Option<Value> {
        let written = written::read(text).filter(|written| written.found)?.within(help_level).only_traits_of(&self.text);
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
        let about = browser::label_untrusted_content(ORIGIN, "every text here was written by players, on a wiki or on another site");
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
#[cfg(test)]
mod varied_games_tests;
