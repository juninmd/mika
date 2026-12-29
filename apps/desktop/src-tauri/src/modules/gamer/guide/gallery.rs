//! The pictures of a page and of a map, fetched by the app: none reaches a card by its address.

use std::collections::HashMap;

use futures::future::join_all;

use super::article::Picture;
use super::atlas::{self, Map};
use super::web::Web;
use super::wiki::{file_key, Wiki};
use super::{addresses_of, in_time, Reading, Want};
use crate::modules::widgets::pictures;

const PICTURES_SHOWN: usize = 4;
const PICTURE_WIDTH: u32 = 1000;
const MAP_WIDTH: u32 = 1600;

/// The map with the thing marked; or else with the places its page names, which the card says it is.
pub(super) async fn map_of(web: &dyn Web, readings: &[Reading], words: &str, page: &str) -> Option<(String, Map, bool)> {
    for reading in readings {
        let Some((map, mentioned)) = atlas::about(&reading.maps, words, page) else { continue };
        let address = reading.wiki.files(web, std::slice::from_ref(&map.picture), MAP_WIDTH).await.remove(&file_key(&map.picture));
        if let Some(address) = address {
            if let Some(kept) = keep(web, &address).await {
                return Some((kept, map, mentioned));
            }
        }
    }
    None
}

pub(super) async fn of_pages(web: &dyn Web, reading: &Reading, want: Want) -> Vec<(String, String)> {
    kept(web, &reading.wiki, &chosen(reading, want), PICTURE_WIDTH).await
}

fn is_of(picture: &Picture, file: &str) -> bool {
    file_key(&picture.file) == file_key(file)
}

/// The picture the wiki chose for its page, then the ones in it. Asked only for pictures, the pages beside
/// it count too.
fn chosen(reading: &Reading, want: Want) -> Vec<Picture> {
    let pages = if want == Want::Pictures { reading.pages.len() } else { 1 };
    let mut chosen: Vec<Picture> = Vec::new();
    for (page, article) in reading.pages.iter().zip(&reading.articles).take(pages) {
        // With the caption the page gives it, where it is one of the page.
        let own = page.picture.iter().map(|file| match article.pictures.iter().find(|one| is_of(one, file)) {
            Some(known) => known.clone(),
            None => Picture { address: String::new(), file: file.clone(), caption: page.title.clone() },
        });
        for picture in own.chain(article.pictures.iter().cloned()) {
            if !chosen.iter().any(|one| is_of(one, &picture.file)) {
                chosen.push(picture);
            }
        }
    }
    chosen.truncate(PICTURES_SHOWN);
    chosen
}

/// Drawings of maps, and the pages of the wiki they came from.
pub(super) async fn pictures_of_maps(web: &dyn Web, readings: &[Reading], words: &str) -> (Vec<(String, String)>, Vec<(String, String)>) {
    for reading in readings {
        let files = reading.wiki.map_files(web, words).await;
        let maps: Vec<Picture> = files.into_iter().map(|file| Picture { address: String::new(), caption: file.rsplit_once('.').map_or(file.as_str(), |(name, _)| name).replace('_', " "), file }).collect();
        let kept = kept(web, &reading.wiki, &maps, MAP_WIDTH).await;
        if !kept.is_empty() {
            return (kept, addresses_of(&reading.pages));
        }
    }
    Default::default()
}

/// Address on a card and caption of each picture that came in time.
async fn kept(web: &dyn Web, wiki: &Wiki, chosen: &[Picture], width: u32) -> Vec<(String, String)> {
    let names: Vec<String> = chosen.iter().map(|picture| picture.file.clone()).collect();
    let sized: HashMap<String, String> = in_time(wiki.files(web, &names, width)).await;
    let fetched = chosen.iter().map(|picture| {
        // A file that lives outside the wiki is only known by the address in the page.
        let address = sized.get(&file_key(&picture.file)).unwrap_or(&picture.address);
        in_time(async move { Some((keep(web, address).await?, picture.caption.clone())) })
    });
    join_all(fetched).await.into_iter().flatten().collect()
}

async fn keep(web: &dyn Web, address: &str) -> Option<String> {
    let bytes = web.get(address).await?;
    let kept = tokio::task::spawn_blocking(move || pictures::keep(&bytes)).await.ok()?;
    kept.inspect_err(|error| log::debug!("game guide: a picture could not be read: {error}")).ok()
}
