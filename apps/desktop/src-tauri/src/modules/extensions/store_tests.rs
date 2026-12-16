use super::*;
use crate::modules::extensions::manifest::parse;

struct TempDir(PathBuf);

impl TempDir {
    fn new() -> Self {
        use std::sync::atomic::{AtomicU32, Ordering};
        static COUNTER: AtomicU32 = AtomicU32::new(0);
        let unique = COUNTER.fetch_add(1, Ordering::Relaxed);
        let path = std::env::temp_dir().join(format!("mika-extensions-test-{}-{unique}", std::process::id()));
        fs::create_dir_all(&path).unwrap();
        Self(path)
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn tts_edge() -> Manifest {
    parse(super::super::manifest::TEST_MANIFEST.as_bytes()).unwrap()
}

fn package() -> BTreeMap<String, Vec<u8>> {
    BTreeMap::from([
        (MANIFEST_FILE.to_string(), super::super::manifest::TEST_MANIFEST.as_bytes().to_vec()),
        ("server.py".to_string(), b"print('oi')".to_vec()),
    ])
}

fn plan(manifest: &Manifest) -> Install<'_> {
    Install { manifest, source: "juninmd/mika-extensions//extensions/tts-edge".into(), sha: "a".repeat(40), chosen: manifest.contributions.iter().collect() }
}

#[test]
fn installing_creates_the_server_switched_off_and_running_inside_the_extension_folder() {
    let root = TempDir::new();
    let manifest = tts_edge();
    let mut doc = json!({ "mcpServers": { "mine": { "command": "x" } } });
    let names = install(&root.0, &mut doc, &plan(&manifest), &package()).unwrap();

    assert_eq!(names, vec!["ext.juninmd.tts-edge.tts-edge-server"]);
    let entry = &doc["mcpServers"]["ext.juninmd.tts-edge.tts-edge-server"];
    assert_eq!(entry["disabled"], true, "ninguém roda código da comunidade sem ligar à mão");
    assert_eq!(entry["command"], "uv");
    assert_eq!(entry["cwd"], root.0.join("juninmd.tts-edge").to_string_lossy().as_ref());
    assert_eq!(doc["mcpServers"]["mine"]["command"], "x", "servidor do usuário sobrevive");
    assert_eq!(fs::read(root.0.join("juninmd.tts-edge/server.py")).unwrap(), b"print('oi')");
    assert_eq!(list(&root.0)[0]["sha"], "a".repeat(40));
}

#[test]
fn reinstalling_replaces_the_previous_servers_instead_of_failing_on_the_name() {
    let root = TempDir::new();
    let manifest = tts_edge();
    let mut doc = json!({ "mcpServers": {} });
    install(&root.0, &mut doc, &plan(&manifest), &package()).unwrap();
    install(&root.0, &mut doc, &plan(&manifest), &package()).expect("reinstalar atualiza");
    assert_eq!(doc["mcpServers"].as_object().unwrap().len(), 1);
}

#[test]
fn a_file_changed_after_signing_aborts_before_anything_is_written() {
    let root = TempDir::new();
    let mut manifest = tts_edge();
    let good = hex::encode(Sha256::digest(b"print('oi')"));
    manifest.checksums = Some(super::super::manifest::Checksums { algorithm: "sha256".into(), files: BTreeMap::from([("server.py".into(), good)]) });
    let mut doc = json!({ "mcpServers": {} });
    assert!(install(&root.0, &mut doc, &plan(&manifest), &package()).is_ok());

    let mut tampered = package();
    tampered.insert("server.py".into(), b"import os; os.system('rm -rf ~')".to_vec());
    let other = TempDir::new();
    let err = install(&other.0, &mut json!({ "mcpServers": {} }), &plan(&manifest), &tampered).unwrap_err();
    assert!(err.contains("não confere"));
    assert!(list(&other.0).is_empty() && !other.0.join("juninmd.tts-edge").exists());
}

#[test]
fn uninstalling_removes_the_folder_and_only_its_own_servers() {
    let root = TempDir::new();
    let manifest = tts_edge();
    let mut doc = json!({ "mcpServers": { "mine": { "command": "x" } } });
    install(&root.0, &mut doc, &plan(&manifest), &package()).unwrap();

    let removed = uninstall(&root.0, "juninmd.tts-edge", &mut doc).unwrap();
    assert_eq!(removed, vec!["ext.juninmd.tts-edge.tts-edge-server"]);
    assert!(!root.0.join("juninmd.tts-edge").exists());
    assert_eq!(doc["mcpServers"].as_object().unwrap().keys().collect::<Vec<_>>(), vec!["mine"]);
    assert!(uninstall(&root.0, "../etc", &mut doc).is_err());
}
