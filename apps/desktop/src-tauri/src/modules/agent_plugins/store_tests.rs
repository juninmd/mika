use serde_json::json;

use super::super::test_support::{schema, Temp};
use super::*;

fn origin() -> Origin {
    Origin { label: "acme/demo".into(), sha: Some("a".repeat(40)) }
}

/// Um pacote com um servidor, preparado como `fetch` deixaria.
fn staged(temp: &Temp, store: &Store, text: &str) -> PathBuf {
    temp.manifest("1.1.0");
    temp.write("version.txt", text);
    temp.json("mcp.json", &json!({ "$schema": schema("1.1.0", "mcp"), "mcpServers": { "db": { "type": "stdio", "command": "node", "env": { "A": "1" } } } }));
    let staged = store.staging().join(uuid::Uuid::new_v4().to_string());
    super::super::fetch::copy_local(&temp.plugin(), &staged).unwrap();
    staged
}

#[test]
fn a_plugin_arrives_disabled_and_its_server_follows_the_toggle() {
    let temp = Temp::new();
    let store = Store::new(&temp.0);
    let mut doc = json!({ "mcpServers": { "mine": { "command": "x" } } });
    store.install(&staged(&temp, &store, "1"), "demo", &origin(), &mut doc).unwrap();
    assert!(!store.records().unwrap()["demo"].enabled);
    assert_eq!(doc["mcpServers"]["plugin.demo.db"]["disabled"], json!(true));

    assert_eq!(store.set_enabled("demo", true, &mut doc).unwrap(), ["plugin.demo.db"]);
    assert_eq!(doc["mcpServers"]["plugin.demo.db"].get("disabled"), None);
    assert_eq!(doc["mcpServers"]["plugin.demo.db"]["env"]["A"], json!("1"), "ligar não perde o env");

    store.uninstall("demo", &mut doc).unwrap();
    assert_eq!(doc, json!({ "mcpServers": { "mine": { "command": "x" } } }), "o servidor do usuário fica");
    assert!(!store.package_dir("demo").exists() && !store.data_dir("demo").exists());
}

/// Spec §9.1: `PLUGIN_DATA` atravessa a atualização. E código novo não herda o "ligado" do antigo.
#[test]
fn an_update_keeps_the_data_replaces_the_files_and_asks_to_be_enabled_again() {
    let temp = Temp::new();
    let store = Store::new(&temp.0);
    let mut doc = json!({});
    store.install(&staged(&temp, &store, "1"), "demo", &origin(), &mut doc).unwrap();
    store.set_enabled("demo", true, &mut doc).unwrap();
    std::fs::write(store.data_dir("demo").join("state"), "keep").unwrap();

    // Ainda ligada, a troca é recusada: uma queda no meio deixaria código novo rodando sem o usuário ligar.
    assert!(store.install(&staged(&temp, &store, "2"), "demo", &origin(), &mut doc).is_err());
    assert_eq!(std::fs::read_to_string(store.package_dir("demo").join("version.txt")).unwrap(), "1");
    store.set_enabled("demo", false, &mut doc).unwrap();
    store.install(&staged(&temp, &store, "2"), "demo", &origin(), &mut doc).unwrap();
    assert_eq!(std::fs::read_to_string(store.package_dir("demo").join("version.txt")).unwrap(), "2");
    assert_eq!(std::fs::read_to_string(store.data_dir("demo").join("state")).unwrap(), "keep");
    assert!(!store.records().unwrap()["demo"].enabled);
    assert_eq!(doc["mcpServers"]["plugin.demo.db"]["disabled"], json!(true));
}

/// O usuário já tem um servidor com esse nome: o dele fica, e a tela sabe por que o do plugin não entrou.
#[test]
fn a_server_that_does_not_fit_keeps_its_reason() {
    let temp = Temp::new();
    let store = Store::new(&temp.0);
    let mut doc = json!({ "mcpServers": { "plugin.demo.db": { "command": "mine" } } });
    store.install(&staged(&temp, &store, "1"), "demo", &origin(), &mut doc).unwrap();
    let record = &store.records().unwrap()["demo"];
    assert!(record.servers.is_empty() && !record.rejected["db"].is_empty());
    assert_eq!(doc["mcpServers"]["plugin.demo.db"]["command"], json!("mine"));
}

#[test]
fn server_names_fit_the_editor_and_never_merge_two_servers() {
    assert_eq!(mcp_name("acme.tools", "db"), "plugin.acme.tools.db");
    let long = "s".repeat(80);
    for (a, b) in [("my server", "my_server"), (long.as_str(), "x")] {
        let (first, second) = (mcp_name("p", a), mcp_name("p", b));
        assert_ne!(first, second);
        assert!(editor::parse_name(&json!(first)).is_ok(), "{first}");
    }
}

#[test]
fn an_unreadable_registry_is_never_overwritten() {
    let temp = Temp::new();
    let store = Store::new(&temp.0);
    let staged = staged(&temp, &store, "1");
    std::fs::write(store.dir.join(RECORDS_FILE), "{ broken").unwrap();
    assert!(store.install(&staged, "demo", &origin(), &mut json!({})).is_err());
    assert!(!store.package_dir("demo").exists());
}

/// A tela precisa mostrar TODO comando que o pacote roda, antes de instalar.
#[test]
fn the_description_lists_every_command_the_package_would_run() {
    let temp = Temp::new();
    temp.hook("check", "");
    temp.manifest("1.1.0");
    temp.json("mcp.json", &json!({ "$schema": schema("1.1.0", "mcp"), "mcpServers": { "r": { "type": "streamable-http", "url": "https://x.dev/mcp" } } }));
    temp.json("hooks.json", &json!({ "$schema": schema("1.1.0", "hooks"), "hooks": { "PreToolUse": [{ "command": "./hooks/check", "args": ["--strict"] }] } }));
    let described = describe(&package::load(&temp.plugin(), &temp.data()).unwrap());
    assert_eq!(described["servers"], json!([{ "name": "r", "runs": "https://x.dev/mcp" }]));
    let runs = described["hooks"][0]["runs"].as_str().unwrap();
    assert!(runs.contains("check") && runs.ends_with(" --strict"), "{runs}");
    assert_eq!(described["hooks"][0]["event"], json!("PreToolUse"));
}
