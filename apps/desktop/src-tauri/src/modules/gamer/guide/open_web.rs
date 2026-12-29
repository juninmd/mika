//! What other sites say about a game, for when its wikis say nothing: guides, forums, a wiki that lives elsewhere.

use futures::future::join_all;

use super::{article, atlas, Research};
use crate::config::store::ConfigStore;
use crate::modules::browser::{self, SearchResult};

const ORIGIN: &str = "PAGINA_WEB";
const PAGES_READ: usize = 3;
const PAGE_CHARS: usize = 4000;
/// A page comes as one long text, menus included: in pieces, the ones that speak of it can be told apart.
const PIECE_WORDS: usize = 45;

/// The web has to be on; who calls checks it.
pub(in crate::modules::gamer) async fn read(store: &ConfigStore, game: &str, words: &str) -> Option<Research> {
    let found = browser::search(store, &format!("{game} {words}"), &browser::chosen_engine(store)).await.inspect_err(|error| log::warn!("game guide: the search did not answer: {error:?}")).ok()?;
    let read = join_all(found.into_iter().take(PAGES_READ).map(|result| async move {
        let page = super::in_time(async { browser::fetch_page(store, &result.url).await.ok() }).await?;
        Some((result, page.text))
    }));
    put_together(read.await.into_iter().flatten().collect(), game, words)
}

fn put_together(pages: Vec<(SearchResult, String)>, game: &str, words: &str) -> Option<Research> {
    let wanted = atlas::words_of(words);
    let about: Vec<(SearchResult, String)> = pages.into_iter().filter_map(|(result, text)| Some((result, excerpt(&text, game, &wanted)?))).collect();
    let texts: Vec<String> = about.iter().map(|(result, text)| format!("# {}\n{text}", result.title)).collect();
    (!about.is_empty()).then(|| Research {
        text: browser::label_untrusted_content(ORIGIN, &texts.join("\n\n")),
        sources: about.into_iter().map(|(result, _)| (result.title, result.url)).collect(),
        ..Research::default()
    })
}

/// `None`: the page does not speak of it, whatever its title says.
fn excerpt(text: &str, game: &str, wanted: &[String]) -> Option<String> {
    let lowered = text.to_lowercase();
    if !wanted.iter().any(|word| lowered.contains(word)) {
        return None;
    }
    let words: Vec<&str> = text.split_whitespace().collect();
    let pieces: Vec<String> = words.chunks(PIECE_WORDS).map(|piece| piece.join(" ")).collect();
    Some(article::excerpt(&pieces, game, wanted, PAGE_CHARS))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_pages_that_speak_of_it_are_read_and_cited() {
        let page = |title: &str, text: String| (SearchResult { title: title.into(), url: format!("https://x.example/{title}"), snippet: String::new() }, text);
        let long = format!("{} Anubis waits in the Twilight Dunes. {}", "menu ".repeat(2000), "footer ".repeat(2000));
        let found = put_together(vec![page("guia", long), page("loja", "Buy the game".into())], "Palworld", "Anubis").unwrap();
        assert!(found.text().contains("Twilight Dunes") && browser::has_untrusted_label(found.text()));
        assert!(found.text().chars().count() < PAGE_CHARS + 200, "the menus of a page do not fill the message");
        assert_eq!(found.sources, [("guia".to_string(), "https://x.example/guia".to_string())]);
        assert!(put_together(vec![page("loja", "Buy the game".into())], "Palworld", "Anubis").is_none());
    }
}
