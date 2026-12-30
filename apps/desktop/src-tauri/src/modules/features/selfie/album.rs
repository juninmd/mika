//! Her photos on disk. The folder is hers alone and goes away with "clear my data" (`privacy::clear_ext`).

use std::path::Path;
use std::time::SystemTime;

use base64::Engine as _;

pub(crate) const ALBUM_DIR: &str = "selfies";
const ADDRESS_PREFIX: &str = "mika-selfie:";
/// About 200 KB each. An older photo leaves its message without the picture, never without the words.
const MOST_KEPT: usize = 200;
const MAX_SIDE: f64 = 1200.0;
const JPEG_QUALITY: u8 = 88;

/// The address is stored in the history and comes back from a window: nothing but a name written here
/// (`selfie-<hex>.jpg`) gets near the disk.
fn file_of(address: &str) -> Option<&str> {
    let name = address.strip_prefix(ADDRESS_PREFIX)?;
    let stem = name.strip_prefix("selfie-")?.strip_suffix(".jpg")?;
    (stem.len() == 32 && stem.bytes().all(|byte| byte.is_ascii_hexdigit())).then_some(name)
}

/// Drawn again as a JPEG, so what is kept is a picture and nothing else. Returns its address.
pub(super) fn keep(album: &Path, data_url: &str) -> Result<String, String> {
    let picture = crate::images::decode_data_url(data_url).ok_or("the photo is not an image")?;
    let small = crate::images::fit_longest_side(picture, MAX_SIDE).0.to_rgb8();
    let mut jpeg = Vec::new();
    image::codecs::jpeg::JpegEncoder::new_with_quality(&mut jpeg, JPEG_QUALITY).encode_image(&small).map_err(|error| error.to_string())?;
    std::fs::create_dir_all(album).map_err(|error| error.to_string())?;
    let name = format!("selfie-{}.jpg", uuid::Uuid::new_v4().simple());
    crate::config::atomic::write_atomic(&album.join(&name), &jpeg).map_err(|error| error.to_string())?;
    drop_oldest(album, MOST_KEPT);
    Ok(format!("{ADDRESS_PREFIX}{name}"))
}

/// `None`: not an address of hers, or a photo that is gone.
pub(crate) fn read(album: &Path, address: &str) -> Option<Vec<u8>> {
    std::fs::read(album.join(file_of(address)?)).ok()
}

pub(super) fn data_url(album: &Path, address: &str) -> Option<String> {
    let jpeg = read(album, address)?;
    Some(format!("data:image/jpeg;base64,{}", base64::engine::general_purpose::STANDARD.encode(jpeg)))
}

fn drop_oldest(album: &Path, most: usize) {
    let Ok(entries) = std::fs::read_dir(album) else { return };
    let mut photos: Vec<_> = entries
        .flatten()
        .filter_map(|entry| Some((entry.metadata().ok()?.modified().unwrap_or(SystemTime::UNIX_EPOCH), entry.path())))
        .collect();
    let extra = photos.len().saturating_sub(most);
    photos.sort();
    for (_, path) in photos.into_iter().take(extra) {
        if let Err(error) = std::fs::remove_file(&path) {
            log::debug!("selfie: an old photo stayed: {error}");
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    struct TempDir(PathBuf);

    impl TempDir {
        fn new() -> Self {
            let path = std::env::temp_dir().join(format!("mika-selfie-{}", uuid::Uuid::new_v4()));
            std::fs::create_dir_all(&path).unwrap();
            Self(path)
        }
    }

    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    fn photo(width: u32, height: u32) -> String {
        crate::images::jpeg_data_url(&image::RgbImage::from_pixel(width, height, image::Rgb([200, 80, 120])), 80).unwrap()
    }

    #[test]
    fn a_kept_photo_comes_back_by_its_address_and_no_larger_than_a_photo_needs() {
        let album = TempDir::new();
        let address = keep(&album.0, &photo(1800, 2400)).unwrap();
        let back = image::load_from_memory(&read(&album.0, &address).unwrap()).unwrap();
        assert_eq!((back.width(), back.height()), (900, 1200));
        assert!(data_url(&album.0, &address).unwrap().starts_with("data:image/jpeg;base64,"));
    }

    #[test]
    fn what_is_not_an_image_is_refused_and_leaves_nothing_behind() {
        let album = TempDir::new();
        assert!(keep(&album.0, "data:image/png;base64,bm90IGFuIGltYWdl").is_err());
        assert_eq!(std::fs::read_dir(&album.0).unwrap().count(), 0);
    }

    #[test]
    fn no_address_reaches_a_file_outside_the_album() {
        let root = TempDir::new();
        let album = root.0.join(ALBUM_DIR);
        std::fs::create_dir_all(&album).unwrap();
        std::fs::write(root.0.join("config.json"), b"{}").unwrap();
        std::fs::write(album.join("config.json"), b"{}").unwrap();
        for address in ["config.json", "mika-selfie:config.json", "mika-selfie:../config.json", "mika-selfie:selfie-../../config.jpg", "mika-selfie:selfie-.jpg", ""] {
            assert_eq!(read(&album, address), None, "{address}");
        }
    }

    #[test]
    fn a_full_album_loses_the_oldest_photos_first() {
        let album = TempDir::new();
        for (name, age) in [("old", 300), ("older", 400), ("new", 1)] {
            let file = std::fs::File::create(album.0.join(name)).unwrap();
            file.set_modified(SystemTime::now() - std::time::Duration::from_secs(age)).unwrap();
        }
        drop_oldest(&album.0, 1);
        let left: Vec<_> = std::fs::read_dir(&album.0).unwrap().map(|entry| entry.unwrap().file_name()).collect();
        assert_eq!(left, ["new"]);
    }
}
