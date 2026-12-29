//! "Me dá uma imagem do G-Man": pictures of anything, by name. Of Bing, only the small copy it keeps itself: the
//! sites the pictures came from are not contacted.

use std::collections::HashSet;

use scraper::{Html, Selector};
use serde_json::Value;

use super::relevance::{is_about, is_named};
use super::{encode_uri_component, fetch_bytes, wikipedia, BrowserError};
use crate::config::store::ConfigStore;

/// `adlt=strict`: this goes to the desktop, where anyone may be looking.
const BING_IMAGES: &str = "https://www.bing.com/images/search?adlt=strict&q=";
const OF_WIKIPEDIA: usize = 2;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FoundImage {
    pub title: String,
    /// The page it is in.
    pub page: String,
    pub address: String,
}

/// Best first. `from`: the work a character is of, or "". An error only when nobody answered: empty is that there is none.
pub async fn search_images(store: &ConfigStore, name: &str, from: &str) -> Result<Vec<FoundImage>, BrowserError> {
    let whole = format!("{name} {from}");
    let query = whole.trim();
    let locale = crate::config::locale::app_locale(store);
    let (own, english, bing) = tokio::join!(of_wikipedia(store, super::language_of(&locale), query), of_wikipedia(store, "en", query), of_bing(store, query));
    if let (Err(error), Err(_), None | Some(Err(_))) = (&own, &english, &bing) {
        return Err(error.clone());
    }
    let encyclopedia = own.unwrap_or_default().into_iter().chain(english.unwrap_or_default()).filter(|image| is_of(name, from, &image.title)).take(OF_WIKIPEDIA);
    let of_bing = bing.and_then(Result::ok).unwrap_or_default().into_iter().filter(|image| is_of(name, from, &format!("{} {}", image.title, image.page)));
    let mut seen = HashSet::new();
    Ok(encyclopedia.chain(of_bing).filter(|image| seen.insert(image.address.clone())).collect())
}

/// The Anubis of Palworld is not the one of Egypt.
fn is_of(name: &str, from: &str, text: &str) -> bool {
    is_named(name, text) && (from.is_empty() || is_about(from, text))
}

/// `None`: the owner chose another engine, and this one is not told what they look for.
async fn of_bing(store: &ConfigStore, query: &str) -> Option<Result<Vec<FoundImage>, BrowserError>> {
    if !uses_bing(&super::chosen_engine(store)) {
        return None;
    }
    let page = fetch_bytes(store, &format!("{BING_IMAGES}{}", encode_uri_component(query))).await;
    Some(page.map(|page| read_bing(&String::from_utf8_lossy(&page))))
}

fn uses_bing(engine: &str) -> bool {
    matches!(engine, super::AUTO_ENGINE | "bing")
}

async fn of_wikipedia(store: &ConfigStore, language: &str, query: &str) -> Result<Vec<FoundImage>, BrowserError> {
    let articles = wikipedia::find(store, language, query).await?;
    Ok(articles.into_iter().filter_map(|article| Some(FoundImage { title: article.title, page: article.url, address: article.picture? })).collect())
}

/// Each result carries what it is as JSON in an attribute.
fn read_bing(html: &str) -> Vec<FoundImage> {
    let result = Selector::parse("a.iusc[m]").expect("a valid selector");
    let document = Html::parse_document(html);
    let read = |node: scraper::ElementRef| {
        let about: Value = serde_json::from_str(node.attr("m")?).ok()?;
        let text = |name: &str| about[name].as_str().filter(|text| !text.is_empty()).map(str::to_string);
        Some(FoundImage { title: text("t")?, page: text("purl")?, address: text("turl")? })
    };
    document.select(&result).filter_map(read).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_picture_of_bing_is_the_copy_it_keeps_and_the_page_it_came_from() {
        let html = r#"<a class="iusc" m="{&quot;t&quot;:&quot;The G-Man&quot;,&quot;purl&quot;:&quot;https://x.example/g-man&quot;,&quot;murl&quot;:&quot;https://x.example/big.png&quot;,&quot;turl&quot;:&quot;https://ts1.mm.bing.net/th?id=1&amp;pid=15.1&quot;}"></a>
            <a class="iusc" m="not json"></a><a class="iusc"></a>"#;
        assert_eq!(read_bing(html), [FoundImage { title: "The G-Man".into(), page: "https://x.example/g-man".into(), address: "https://ts1.mm.bing.net/th?id=1&pid=15.1".into() }]);
    }

    #[test]
    fn bing_is_not_asked_when_another_engine_was_chosen() {
        assert!(uses_bing("auto") && uses_bing("bing"));
        assert!(!uses_bing("duckduckgo") && !uses_bing("yahoo"));
    }

    #[test]
    fn a_picture_of_a_namesake_is_not_of_the_one_asked_for() {
        assert!(!is_of("Anubis", "Palworld", "Anubis ancient Egyptian god of death"));
        assert!(is_of("Anubis", "Palworld", "Anubis - The Palworld Wiki") && is_of("Anubis", "", "Anubis ancient Egyptian god of death"));
        assert!(!is_of("Naruto Uzumaki", "Naruto", "Naruto Brought Shonen's Best Villain"));
    }
}
