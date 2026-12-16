use super::*;
use crate::modules::features::person_catalog::types::UpsertInput;
use serde_json::json;

struct TempDir(PathBuf);
impl TempDir {
    fn new() -> Self {
        use std::sync::atomic::{AtomicU32, Ordering};
        static COUNTER: AtomicU32 = AtomicU32::new(0);
        let unique = COUNTER.fetch_add(1, Ordering::Relaxed);
        let path = std::env::temp_dir().join(format!("mika-person-face-test-{}-{unique}", std::process::id()));
        std::fs::create_dir_all(&path).unwrap();
        Self(path)
    }
}
impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

/// Tela 1000x500 cinza com um "rosto" vermelho em x 400..500, y 100..200 (caixa 400,200,500,400).
fn screen_data_url() -> String {
    let mut img = image::RgbImage::from_pixel(1000, 500, image::Rgb([90, 90, 90]));
    for y in 100..200 {
        for x in 400..500 {
            img.put_pixel(x, y, image::Rgb([220, 30, 30]));
        }
    }
    crate::images::jpeg_data_url(&img, 95).unwrap()
}

fn face_value() -> Value {
    json!({ "image": 0, "box": [400, 200, 500, 400] })
}

#[test]
fn malformed_boxes_never_become_a_crop() {
    for bad in [json!({ "box": [500, 200, 400, 400] }), json!({ "box": [0, 0, 1200, 10] }), json!({ "box": [1, 2, 3] }), json!({ "box": "0,0,1,1" })] {
        assert_eq!(parse_face_box(Some(&bad)), None, "{bad}");
    }
    assert!(parse_face_box(Some(&json!({ "box": [10, 10, 900, 900] }))).is_some(), "sem `image` vale a primeira imagem");
}

#[test]
fn the_crop_is_4_by_3_around_the_face_and_stays_inside_the_screen() {
    let face = parse_face_box(Some(&face_value())).unwrap();
    let (x, y, w, h) = crop_region(1000, 500, face).unwrap();
    assert!((f64::from(w) / f64::from(h) - 4.0 / 3.0).abs() < 0.02, "4:3 como o card: {w}x{h}");
    assert!(x <= 400 && x + w >= 500 && y <= 100 && y + h >= 200, "o rosto inteiro cabe: {x},{y} {w}x{h}");

    let corner = parse_face_box(Some(&json!({ "box": [960, 900, 1000, 1000] }))).unwrap();
    let (x, y, w, h) = crop_region(1000, 500, corner).unwrap();
    assert!(x + w <= 1000 && y + h <= 500, "preso à imagem: {x},{y} {w}x{h}");
}

#[test]
fn a_face_too_small_to_read_keeps_the_type_icon() {
    let tiny = parse_face_box(Some(&json!({ "box": [500, 500, 510, 510] }))).unwrap();
    assert_eq!(crop_region(1000, 500, tiny), None);
}

#[test]
fn only_generated_face_names_reach_the_disk() {
    let dir = TempDir::new();
    for hostile in ["mika-face:../catalog.json", "mika-face:face-../../x.jpg", "mika-face:face-abc/../x.jpg", "mika-face:face-.jpg"] {
        assert!(read_face(&dir.0, hostile).unwrap().is_err(), "{hostile}");
    }
    assert!(read_face(&dir.0, "https://upload.wikimedia.org/a.jpg").is_none(), "URL web segue para a rede");
}

#[test]
fn a_new_person_seen_on_screen_gets_the_cropped_face_as_photo() {
    let dir = TempDir::new();
    let store = CatalogStore::open(&dir.0.join("catalog.json")).unwrap();
    let url = capture_face(&store, "Jill Valentine", parse_face_box(Some(&face_value())), &[screen_data_url()]).unwrap();

    let input = UpsertInput { name: "Jill Valentine".into(), image_url: Some(url.clone()), ..Default::default() };
    let person = store.upsert(input, 1000, 100).unwrap().person.unwrap();
    assert_eq!(person.image_url.as_deref(), Some(url.as_str()));

    let jpeg = read_face(&store.faces_dir(), &url).unwrap().unwrap();
    let thumb = image::load_from_memory(&jpeg).unwrap().to_rgb8();
    let center = thumb.get_pixel(thumb.width() / 2, thumb.height() / 2);
    assert!(center[0] > 150 && center[1] < 100, "o centro do recorte é o rosto, não o fundo: {center:?}");

    store.delete(&person.id).unwrap();
    assert!(read_face(&store.faces_dir(), &url).unwrap().is_err(), "apagar a ficha apaga o rosto");
}

#[test]
fn an_existing_photo_is_never_replaced_by_a_new_crop() {
    let dir = TempDir::new();
    let store = CatalogStore::open(&dir.0.join("catalog.json")).unwrap();
    let wiki = UpsertInput { name: "Ada Lovelace".into(), image_url: Some("https://upload.wikimedia.org/ada.jpg".into()), ..Default::default() };
    store.upsert(wiki, 1000, 100).unwrap();

    assert_eq!(capture_face(&store, "Ada Lovelace", parse_face_box(Some(&face_value())), &[screen_data_url()]), None);
    assert_eq!(capture_face(&store, "Outra", parse_face_box(Some(&json!({ "image": 3, "box": [1, 1, 900, 900] }))), &[screen_data_url()]), None, "imagem que o modelo não viu");
    assert!(!store.faces_dir().exists() || std::fs::read_dir(store.faces_dir()).unwrap().next().is_none());
}

#[test]
fn a_face_the_upsert_did_not_keep_is_deleted() {
    let dir = TempDir::new();
    let store = CatalogStore::open(&dir.0.join("catalog.json")).unwrap();
    let url = capture_face(&store, "Bloqueada", parse_face_box(Some(&face_value())), &[screen_data_url()]).unwrap();
    discard_if_unused(&store, Some(&url), None);
    assert!(read_face(&store.faces_dir(), &url).unwrap().is_err());
}
