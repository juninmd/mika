//! Wikipedia through its public API, which is made for programs: it answers when the engines do not, and has a
//! picture for most things with a name.

use serde_json::Value;

use super::{encode_uri_component, fetch_api_bytes, BrowserError};
use crate::config::store::ConfigStore;

const ARTICLES: usize = 5;
const PICTURE_WIDTH: usize = 800;

#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct Article {
    pub(super) title: String,
    pub(super) url: String,
    pub(super) opening: String,
    pub(super) picture: Option<String>,
}

/// `language`: "pt" of "pt-BR".
pub(super) async fn find(store: &ConfigStore, language: &str, query: &str) -> Result<Vec<Article>, BrowserError> {
    let url = format!(
        "https://{language}.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&generator=search&gsrlimit={ARTICLES}&gsrsearch={}\
         &prop=info%7Cextracts%7Cpageimages&inprop=url&exintro=1&explaintext=1&exsentences=2&exlimit=max&piprop=thumbnail&pithumbsize={PICTURE_WIDTH}&pilicense=any",
        encode_uri_component(query)
    );
    Ok(read(&serde_json::from_slice(&fetch_api_bytes(store, &url).await?).unwrap_or_default()))
}

fn read(answer: &Value) -> Vec<Article> {
    let mut pages: Vec<&Value> = answer["query"]["pages"].as_array().into_iter().flatten().collect();
    pages.sort_by_key(|page| page["index"].as_u64().unwrap_or(u64::MAX));
    let article = |page: &Value| {
        Some(Article {
            title: page["title"].as_str()?.to_string(),
            url: page["fullurl"].as_str()?.to_string(),
            opening: page["extract"].as_str().unwrap_or_default().trim().to_string(),
            picture: page["thumbnail"]["source"].as_str().map(str::to_string),
        })
    };
    pages.into_iter().filter_map(article).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn the_articles_come_in_the_order_of_the_search_with_their_picture() {
        let page = |index: u8, title: &str| json!({ "index": index, "title": title, "fullurl": format!("https://pt.wikipedia.org/wiki/{title}"), "extract": " É um roedor. " });
        let mut first = page(1, "Capivara");
        first["thumbnail"] = json!({ "source": "https://upload.wikimedia.org/capivara.jpg" });
        let found = read(&json!({ "query": { "pages": [page(2, "Rio"), first, { "index": 3, "title": "sem endereço" }] } }));
        assert_eq!(found.iter().map(|one| one.title.as_str()).collect::<Vec<_>>(), ["Capivara", "Rio"]);
        assert_eq!((found[0].picture.as_deref(), found[0].opening.as_str(), &found[1].picture), (Some("https://upload.wikimedia.org/capivara.jpg"), "É um roedor.", &None));
        assert_eq!(read(&json!({ "batchcomplete": true })), []);
    }
}
