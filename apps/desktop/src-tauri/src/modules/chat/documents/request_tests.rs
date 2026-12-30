use super::*;
use serde_json::json;

fn payload(item: Value) -> Value {
    json!({ "message": "", "attachments": [item] })
}

#[test]
fn a_picked_file_comes_by_path_and_a_pasted_one_by_its_bytes() {
    let path = std::env::temp_dir().join("Contrato Final.PDF");
    let picked = parse(&payload(json!({ "type": "pdf", "name": "outro nome", "path": path }))).unwrap();
    assert_eq!(picked, vec![PdfFile { name: "Contrato Final.PDF".into(), source: Source::Path(path) }]);

    let pasted = parse(&payload(json!({ "type": "pdf", "name": "nota\n.pdf", "data": "JVBERg==" }))).unwrap();
    assert_eq!(pasted, vec![PdfFile { name: "nota.pdf".into(), source: Source::Bytes(b"%PDF".to_vec()) }]);
}

#[test]
fn the_route_does_not_read_other_files_of_the_computer() {
    let key = std::env::temp_dir().join("id_rsa");
    for path in [key.to_string_lossy().as_ref(), "contrato.pdf", "../contrato.pdf"] {
        assert!(parse(&payload(json!({ "type": "pdf", "name": "a.pdf", "path": path }))).is_err(), "{path}");
    }
}

#[test]
fn empty_malformed_and_oversized_files_are_refused_before_decoding() {
    let huge = "A".repeat(MAX_PDF_BYTES.div_ceil(3) * 4 + 4);
    for (data, says) in [("", "vazio"), ("%%%", "base64"), (huge.as_str(), "30 MB")] {
        let error = parse(&payload(json!({ "type": "pdf", "name": "a.pdf", "data": data }))).unwrap_err();
        assert!(error.contains(says), "{error}");
    }
}

#[test]
fn images_are_left_to_the_other_reader() {
    assert_eq!(parse(&payload(json!({ "type": "image", "data": "x" }))), Ok(vec![]));
    assert_eq!(parse(&json!({ "message": "oi" })), Ok(vec![]));
}

#[test]
fn a_file_with_no_words_becomes_a_request_that_names_it() {
    let files = parse(&payload(json!({ "type": "pdf", "name": "ata.pdf", "data": "JVBERg==" }))).unwrap();
    assert_eq!(resolve_user_text("", &files), "Resuma o PDF \"ata.pdf\".");
    assert_eq!(resolve_user_text("quem assinou?", &files), "quem assinou?");
    assert_eq!(resolve_user_text("", &[]), "");
}
