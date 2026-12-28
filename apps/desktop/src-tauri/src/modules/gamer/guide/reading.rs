//! What one wiki, or the site of the walkthroughs, has about what was asked.

use futures::future::join_all;

use super::article::{self, Article};
use super::atlas::{self, Map};
use super::names::plain_words;
use super::titles;
use super::web::Web;
use super::wiki::{Page, Wiki};
use super::Want;

/// A quote may come before the sentence that says what the page is about.
const LINES_THAT_DEFINE: usize = 4;

pub(super) struct Reading {
    pub(super) wiki: Wiki,
    /// The way through a chapter, step by step, instead of what a thing is.
    pub(super) is_chapter: bool,
    pub(super) pages: Vec<Page>,
    pub(super) articles: Vec<Article>,
    pub(super) maps: Vec<Map>,
}

impl Reading {
    /// Its page is named after the very thing. The one of a chapter is `Game/"Chapter"`.
    pub(super) fn is_exact(&self, words: &str) -> bool {
        let title = self.pages[0].title.as_str();
        let title = if self.is_chapter { title.split_once('/').map_or(title, |(_, chapter)| chapter) } else { title };
        titles::is_of(title, words)
    }

    /// The very thing before what the players' own wiki calls by a longer name, and that before anything else.
    pub(super) fn nearness(&self, words: &str) -> u8 {
        match self.is_exact(words) {
            true => 2,
            false => u8::from(self.wiki.is_own && titles::has_all_words_of(&self.pages[0].title, words)),
        }
    }

    /// Named after it, or saying at once that it is another name of the same thing. The pictures of a page that
    /// only mentions it (the whole story of the game) show something else.
    pub(super) fn is_about(&self, words: &str) -> bool {
        let opening = self.articles[0].lines.iter().take_while(|line| !line.starts_with("## ")).take(LINES_THAT_DEFINE);
        let opening: String = opening.flat_map(|line| [line.as_str(), " "]).collect();
        let asked = plain_words(words);
        !asked.is_empty() && [&self.pages[0].title, &opening].iter().any(|text| plain_words(text).windows(asked.len()).any(|part| part == asked))
    }
}

async fn read_pages(web: &dyn Web, wiki: &Wiki, pages: Vec<Page>, game: &str) -> (Vec<Page>, Vec<Article>) {
    let read = join_all(pages.iter().map(|page| async {
        let (html, base, game) = (wiki.html(web, page).await?, wiki.api.clone(), game.to_string());
        tokio::task::spawn_blocking(move || article::read(&html, &base, &game)).await.ok()
    }));
    let read = read.await;
    pages.into_iter().zip(read).filter_map(|(page, read)| Some((page, read?))).unzip()
}

/// The first page is the one the card is about. When none has the name asked, one that writes it is worth more
/// than the best match: the achievement "Lambda Locator" is in the list of them, not on "Lambda logo".
fn with_the_answer_first(mut pages: Vec<Page>, mut articles: Vec<Article>, words: &str) -> (Vec<Page>, Vec<Article>) {
    let asked = words.to_lowercase();
    // The search already put the page with the very name first.
    if pages.first().is_some_and(|page| titles::is_of(&page.title, words)) {
        return (pages, articles);
    }
    let says_it = |(page, article): (&Page, &Article)| page.title.to_lowercase().contains(&asked) || article.lines.iter().any(|line| line.to_lowercase().contains(&asked));
    if let Some(at) = pages.iter().zip(&articles).position(says_it) {
        pages[..=at].rotate_right(1);
        articles[..=at].rotate_right(1);
    }
    (pages, articles)
}

pub(super) async fn read_chapter(web: &dyn Web, game: &str, words: &str, want: Want) -> Option<Reading> {
    if words.is_empty() || want == Want::Map {
        return None;
    }
    let wiki = Wiki::of_walkthroughs();
    let (pages, articles) = read_pages(web, &wiki, wiki.chapter(web, game, words).await, game).await;
    (!pages.is_empty()).then_some(Reading { wiki, is_chapter: true, pages, articles, maps: Vec::new() })
}

pub(super) async fn read_wiki(web: &dyn Web, wiki: Wiki, game: &str, words: &str, want: Want) -> Reading {
    let pages_and_articles = async {
        let pages = if words.is_empty() { Vec::new() } else { wiki.find(web, game, words, want == Want::Pictures).await };
        let (pages, articles) = read_pages(web, &wiki, pages, game).await;
        with_the_answer_first(pages, articles, words)
    };
    let maps = async { if want == Want::Pictures { Vec::new() } else { atlas::of_wiki(web, &wiki).await } };
    let ((pages, articles), maps) = tokio::join!(pages_and_articles, maps);
    Reading { wiki, is_chapter: false, pages, articles, maps }
}
