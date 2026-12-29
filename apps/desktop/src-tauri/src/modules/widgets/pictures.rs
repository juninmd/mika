//! Pictures from the internet on a card. The window never loads an address: the app fetches the picture
//! behind its own guards, redraws it here and hands the pixels over by a name that means nothing outside.
//! A card asks for it with `mika-picture:<number>` where A2UI has an address.

use std::collections::VecDeque;
use std::io::Cursor;
use std::sync::Mutex;
use std::time::Duration;

use base64::Engine as _;
use image::{DynamicImage, ImageFormat, ImageReader, Limits};

use crate::config::store::ConfigStore;
use crate::images::{fit_longest_side, jpeg_data_url};
use crate::modules::browser::{self, BrowserError};

const SCHEME: &str = "mika-picture:";
/// A game card stays up while others are asked for, and its gallery reads each picture only when it is turned to.
const KEPT: usize = 60;
/// A map is read by zooming in; the drawing of an item is not.
const MAX_SIDE: f64 = 1600.0;
const MAX_SIDE_WITH_ALPHA: f64 = 640.0;
const MAX_SOURCE_SIDE: u32 = 8_000;
const MAX_DECODED_BYTES: u64 = 128 * 1024 * 1024;
const JPEG_QUALITY: u8 = 82;
/// One that hangs costs itself, never the others.
const TIME_FOR_ONE: Duration = Duration::from_secs(8);

#[derive(Default)]
struct Shelf {
    last: u64,
    pictures: VecDeque<(u64, String)>,
}

static SHELF: Mutex<Shelf> = Mutex::new(Shelf { last: 0, pictures: VecDeque::new() });

impl Shelf {
    fn put(&mut self, picture: String) -> String {
        self.last += 1;
        self.pictures.push_back((self.last, picture));
        if self.pictures.len() > KEPT {
            self.pictures.pop_front();
        }
        format!("{SCHEME}{}", self.last)
    }

    fn get(&self, address: &str) -> Option<&str> {
        let number: u64 = address.strip_prefix(SCHEME)?.parse().ok()?;
        self.pictures.iter().find(|(known, _)| *known == number).map(|(_, picture)| picture.as_str())
    }
}

/// The address a card can use for a picture that was fetched. Blocks: decoding takes a while, and one at a
/// time, since a small file may open into all the memory it is allowed.
pub(crate) fn keep(bytes: &[u8]) -> Result<String, String> {
    static DECODING: Mutex<()> = Mutex::new(());
    let picture = {
        let _one_at_a_time = DECODING.lock().unwrap_or_else(|e| e.into_inner());
        redrawn(bytes)?
    };
    Ok(SHELF.lock().unwrap_or_else(|e| e.into_inner()).put(picture))
}

/// [`keep`] for a picture of the internet. `None`: the card goes without it.
pub(crate) async fn fetch(store: &ConfigStore, address: &str) -> Option<String> {
    let bytes = browser::fetch_api_bytes(store, address).await.inspect_err(|error| log::debug!("widgets: a picture did not come: {error:?}")).ok()?;
    let kept = tokio::task::spawn_blocking(move || keep(&bytes)).await.ok()?;
    kept.inspect_err(|error| log::debug!("widgets: a picture could not be read: {error}")).ok()
}

/// A picture of the internet, ready for a card, with the page it came from.
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct Kept {
    pub(crate) address: String,
    pub(crate) title: String,
    pub(crate) page: String,
}

/// Pictures of anything, by its name and what it is `from`. An error: nobody answered. Empty: there is none.
pub(crate) async fn of(store: &ConfigStore, name: &str, from: &str, most: usize) -> Result<Vec<Kept>, BrowserError> {
    let found = browser::search_images(store, name, from).await?;
    let fetched = found.into_iter().take(most).map(|image| async move {
        let address = tokio::time::timeout(TIME_FOR_ONE, fetch(store, &image.address)).await.ok()??;
        Some(Kept { address, title: image.title, page: image.page })
    });
    Ok(futures::future::join_all(fetched).await.into_iter().flatten().collect())
}

/// `None`: never was, or already made room for others.
pub(super) fn data_url(address: &str) -> Option<String> {
    SHELF.lock().unwrap_or_else(|e| e.into_inner()).get(address).map(str::to_string)
}

/// Everything the owner asked to erase.
pub(super) fn forget_all() {
    SHELF.lock().unwrap_or_else(|e| e.into_inner()).pictures.clear();
}

/// Only the pixels go on: whatever else the file carried (scripts of an SVG, where a photo was taken) stays.
fn redrawn(bytes: &[u8]) -> Result<String, String> {
    let mut reader = ImageReader::new(Cursor::new(bytes)).with_guessed_format().map_err(|error| error.to_string())?;
    let mut limits = Limits::default();
    limits.max_image_width = Some(MAX_SOURCE_SIDE);
    limits.max_image_height = Some(MAX_SOURCE_SIDE);
    limits.max_alloc = Some(MAX_DECODED_BYTES);
    reader.limits(limits);
    let picture = fit_longest_side(reader.decode().map_err(|error| error.to_string())?, MAX_SIDE).0;
    if !has_transparency(&picture) {
        return jpeg_data_url(&picture.to_rgb8(), JPEG_QUALITY);
    }
    let mut png = Cursor::new(Vec::new());
    let small = fit_longest_side(picture, MAX_SIDE_WITH_ALPHA).0.to_rgba8();
    small.write_to(&mut png, ImageFormat::Png).map_err(|error| error.to_string())?;
    Ok(format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(png.into_inner())))
}

/// Many opaque pictures are saved with an alpha channel that says nothing.
fn has_transparency(picture: &DynamicImage) -> bool {
    picture.color().has_alpha() && picture.to_rgba8().pixels().any(|pixel| pixel.0[3] < 255)
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{Rgba, RgbaImage};

    fn file(width: u32, height: u32, alpha: u8, format: ImageFormat) -> Vec<u8> {
        let mut bytes = Cursor::new(Vec::new());
        RgbaImage::from_pixel(width, height, Rgba([200, 40, 40, alpha])).write_to(&mut bytes, format).unwrap();
        bytes.into_inner()
    }

    fn drawn(data_url: &str) -> DynamicImage {
        crate::images::decode_data_url(data_url).unwrap()
    }

    #[test]
    fn a_big_picture_shrinks_and_a_cut_out_one_keeps_its_background_clear() {
        let map = redrawn(&file(3200, 1600, 255, ImageFormat::Png)).unwrap();
        assert!(map.starts_with("data:image/jpeg;"), "an alpha channel that says nothing is dropped");
        assert_eq!((drawn(&map).width(), drawn(&map).height()), (1600, 800));
        let item = redrawn(&file(1280, 1280, 0, ImageFormat::Png)).unwrap();
        assert!(item.starts_with("data:image/png;"));
        assert_eq!(drawn(&item).width(), 640);
    }

    /// The servers of the wikis answer in WebP whatever the name of the file says.
    #[test]
    fn webp_is_read() {
        assert!(redrawn(&file(20, 20, 255, ImageFormat::WebP)).is_ok());
    }

    #[test]
    fn what_is_not_a_picture_is_refused() {
        for bytes in [&b"<svg onload=\"alert(1)\"/>"[..], b"<html></html>", b""] {
            assert!(redrawn(bytes).is_err());
        }
        let mut huge = file(1, 1, 255, ImageFormat::Png);
        huge[16..20].copy_from_slice(&60_000u32.to_be_bytes());
        assert!(redrawn(&huge).is_err(), "it says it is 60000 wide");
    }

    #[test]
    fn the_oldest_make_room() {
        let mut shelf = Shelf::default();
        let first = shelf.put("a".into());
        let addresses: Vec<String> = (0..KEPT).map(|_| shelf.put("b".into())).collect();
        assert_eq!(shelf.get(&first), None);
        assert_eq!(shelf.get(&addresses[0]), Some("b"));
        assert_eq!(shelf.get("https://game.example/a.png"), None);
    }
}
