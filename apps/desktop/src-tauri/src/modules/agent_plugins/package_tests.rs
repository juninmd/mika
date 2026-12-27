use serde_json::json;

use super::super::hooks_config::Event;
use super::super::test_support::{schema, Temp};
use super::*;

fn skill_text(name: &str) -> String {
    format!("---\nname: {name}\ndescription: >-\n  Faz uma coisa\n  em duas linhas.\nmetadata:\n  name: outro\n---\nPasso 1.")
}

fn full(version: &str) -> Temp {
    let temp = Temp::new();
    temp.manifest(version);
    temp.write("skills/deploy/SKILL.md", &skill_text("deploy"));
    temp.json("mcp.json", &json!({ "$schema": schema(version, "mcp"), "mcpServers": { "a": { "type": "stdio", "command": "node" } } }));
    temp.json("hooks.json", &json!({ "$schema": schema(version, "hooks"), "hooks": { "Stop": [{ "command": "node" }] } }));
    temp
}

#[test]
fn a_1_1_package_loads_every_component_from_its_fixed_place() {
    let temp = full("1.1.0");
    temp.write("skills/group/nested/SKILL.md", &skill_text("nested"));
    let package = load(&temp.plugin(), &temp.data()).unwrap();
    assert!(package.issues.is_empty(), "{:?}", package.issues);
    assert_eq!(package.skills.iter().map(|s| (s.name.as_str(), s.description.as_str())).collect::<Vec<_>>(), [("deploy", "Faz uma coisa em duas linhas.")]);
    assert_eq!(package.servers.len(), 1);
    assert!(package.hooks.contains_key(&Event::Stop));
}

#[test]
fn hooks_do_not_exist_in_1_0_and_the_rest_still_loads() {
    let temp = full("1.0.0");
    let package = load(&temp.plugin(), &temp.data()).unwrap();
    assert!(package.hooks.is_empty());
    assert_eq!((package.skills.len(), package.servers.len(), package.issues.len()), (1, 1, 1));
}

/// A spec exige isolamento: cada componente quebrado some sozinho e com motivo.
#[test]
fn broken_components_are_reported_and_never_take_the_plugin_down() {
    let temp = full("1.1.0");
    temp.write("mcp.json", "{ nope");
    temp.write("skills/broken/SKILL.md", "sem cabeçalho");
    temp.write("skills/wrong-case/skill.md", &skill_text("wrong-case"));
    let package = load(&temp.plugin(), &temp.data()).unwrap();
    assert_eq!((package.skills.len(), package.servers.len(), package.hooks.len()), (1, 0, 1));
    assert_eq!(package.issues.iter().map(|i| i.component).collect::<Vec<_>>(), ["skill", "mcp"]);
}

#[test]
fn a_folder_without_a_manifest_is_not_a_plugin() {
    let temp = Temp::new();
    assert!(load(&temp.plugin(), &temp.data()).unwrap_err().contains("plugin.json"));
}

#[test]
fn only_a_real_png_becomes_the_icon() {
    let temp = full("1.1.0");
    temp.write("assets/icon.png", "<svg onload=alert(1)>");
    assert_eq!(load(&temp.plugin(), &temp.data()).unwrap().icon(), None);
    std::fs::write(temp.plugin().join("assets/icon.png"), PNG_SIGNATURE).unwrap();
    assert!(load(&temp.plugin(), &temp.data()).unwrap().icon().unwrap().starts_with("data:image/png;base64,"));
}

#[cfg(unix)]
#[test]
fn a_component_linked_from_outside_the_package_is_refused() {
    let temp = Temp::new();
    temp.manifest("1.1.0");
    std::fs::create_dir_all(temp.0.join("steal")).unwrap();
    std::fs::write(temp.0.join("steal/SKILL.md"), skill_text("steal")).unwrap();
    std::fs::create_dir_all(temp.plugin().join("skills")).unwrap();
    std::os::unix::fs::symlink(temp.0.join("steal"), temp.plugin().join("skills/steal")).unwrap();
    let package = load(&temp.plugin(), &temp.data()).unwrap();
    assert!(package.skills.is_empty());
    assert!(package.issues[0].message.contains("fora do plugin"));
}
