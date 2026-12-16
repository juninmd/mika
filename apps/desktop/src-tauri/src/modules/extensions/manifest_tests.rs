use super::*;

fn with(edit: impl FnOnce(&mut Value)) -> Vec<u8> {
    let mut value: Value = serde_json::from_str(TEST_MANIFEST).unwrap();
    edit(&mut value);
    serde_json::to_vec(&value).unwrap()
}

#[test]
fn the_published_tts_edge_manifest_is_accepted_and_its_server_is_installable() {
    let manifest = parse(TEST_MANIFEST.as_bytes()).expect("manifesto real da loja");
    let described = describe(&manifest);
    assert_eq!(described["contributions"][0]["installable"], true);
    assert_eq!(described["contributions"][0]["commandLine"], "uv run --quiet python server.py");
}

#[test]
fn a_contribution_cannot_ask_for_more_than_the_extension_declares() {
    let bytes = with(|v| v["contributions"][0]["permissions"] = json!(["process:spawn", "fs:home"]));
    assert!(parse(&bytes).unwrap_err().contains("fs:home"));
}

#[test]
fn a_stdio_server_without_process_spawn_is_refused() {
    let bytes = with(|v| {
        v["permissions"] = json!([]);
        v["contributions"][0]["permissions"] = json!([]);
    });
    assert!(parse(&bytes).unwrap_err().contains("process:spawn"));
}

#[test]
fn an_unknown_schema_version_or_api_is_refused_instead_of_guessed() {
    assert!(parse(&with(|v| v["schemaVersion"] = json!(2))).is_err());
    assert!(parse(&with(|v| v["mikaApi"] = json!("^2.0.0"))).is_err());
    assert!(parse(&with(|v| v["mikaApi"] = json!(">=1.2"))).is_ok());
}

#[test]
fn an_id_that_could_escape_the_extensions_folder_is_refused() {
    for id in ["../evil.x", "Juninmd.tts", "juninmd/tts.x", "semponto"] {
        assert!(parse(&with(|v| v["id"] = json!(id))).is_err(), "{id} passou");
    }
}

#[test]
fn checksum_paths_must_stay_inside_the_extension() {
    let digest = "a".repeat(64);
    for path in ["../server.py", "/etc/passwd", "C:\\x.py", "a/../../b", "./x"] {
        let bytes = with(|v| v["checksums"] = json!({ "algorithm": "sha256", "files": { path: digest } }));
        assert!(parse(&bytes).is_err(), "{path} passou");
    }
    let ok = with(|v| v["checksums"] = json!({ "algorithm": "sha256", "files": { "src/server.py": digest } }));
    assert!(parse(&ok).is_ok());
}

#[test]
fn other_contribution_types_are_read_but_not_installable_yet() {
    let bytes = with(|v| v["contributions"][0] = json!({ "id": "board", "type": "view", "title": "Tabuleiro", "permissions": [] }));
    let described = describe(&parse(&bytes).unwrap());
    assert_eq!(described["contributions"][0]["installable"], false);
}
