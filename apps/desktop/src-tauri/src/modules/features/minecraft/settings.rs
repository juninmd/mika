//! What the user chooses in Settings, Minecraft, and the tab itself.

use std::sync::Arc;

use serde_json::{json, Value};

use super::player_process::Failure;
use super::world::World;
use crate::config::store::ConfigStore;

pub(super) const PLUGIN_ID: &str = "mika.minecraft";
pub(super) const ENABLED: &str = "minecraft.enabled";
const DEFAULT_PORT: u64 = 25565;

#[derive(Debug, Clone, PartialEq)]
pub(super) struct Settings {
    pub(super) host: String,
    pub(super) port: u64,
    pub(super) nickname: String,
    /// Empty: whoever is the only other person in the world.
    pub(super) owner: String,
    pub(super) listens: bool,
    pub(super) defends: bool,
}

impl Settings {
    pub(super) fn read(store: &ConfigStore) -> Self {
        let text = |path: &str, default: &str| {
            let value = store.get(path).and_then(|value| value.as_str().map(|text| text.trim().to_string())).unwrap_or_default();
            if value.is_empty() { default.to_string() } else { value }
        };
        let switch = |path: &str| store.get(path) == Some(json!(true));
        Self {
            host: text("minecraft.host", "127.0.0.1"),
            port: store.get("minecraft.port").and_then(|value| value.as_u64()).unwrap_or(DEFAULT_PORT),
            nickname: text("minecraft.nickname", "Mika"),
            owner: text("minecraft.ownerNickname", ""),
            listens: switch("minecraft.listensToChat"),
            defends: switch("minecraft.defends"),
        }
    }

    pub(super) fn check(&self) -> Result<(), Failure> {
        if !is_nickname(&self.nickname) {
            return Err(Failure::new("not_configured", "her nickname in Settings, Minecraft has to be 3 to 16 letters, digits or _"));
        }
        if self.host.contains(|c: char| c.is_whitespace() || "/@?#".contains(c)) {
            return Err(Failure::new("not_configured", "the address in Settings, Minecraft has to be just the name or IP of the server"));
        }
        Ok(())
    }

    /// For the check of the offline mode, which knows addresses by their URL.
    pub(super) fn url(&self) -> String {
        let host = if self.host.contains(':') && !self.host.starts_with('[') { format!("[{}]", self.host) } else { self.host.clone() };
        format!("http://{host}:{}", self.port)
    }

    pub(super) fn to_join(&self) -> Value {
        json!({ "host": self.host, "port": self.port, "name": self.nickname, "ownerName": self.owner, "defends": self.defends })
    }
}

fn is_nickname(name: &str) -> bool {
    (3..=16).contains(&name.len()) && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
}

fn declare_settings(schema: &crate::config::registry::SchemaRegistry) -> Option<Value> {
    let label = "settings.minecraft.tab.label";
    let mut tab = super::super::settings_declaration::declare_namespace(schema, "minecraft", "minecraft", label, "Pickaxe", label)?;
    tab["groups"][0]["component"] = json!("MinecraftPanel");
    tab["tabDescription"] = json!("settings.minecraft.tab.description");
    tab["enabledConfigPath"] = json!(ENABLED);
    Some(tab)
}

pub(super) fn register_tool_and_tab(world: Arc<World>) {
    let tab = declare_settings(world.store().schema());
    super::plugin_test::register(Arc::clone(&world));
    super::tool::register(world);
    let Some(tab) = tab else {
        log::warn!("minecraft: namespace missing from the schema, no settings tab");
        return;
    };
    crate::feature_registry::shared().register(PLUGIN_ID, crate::feature_registry::FeatureRegistration { enabled: true, settings: vec![tab], ..Default::default() });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn settings(host: &str, nickname: &str) -> Settings {
        Settings { host: host.into(), port: 25565, nickname: nickname.into(), owner: String::new(), listens: false, defends: true }
    }

    #[test]
    fn a_nickname_the_game_refuses_is_caught_before_the_server_does_it() {
        for bad in ["Mi", "Mika Companheira", "Míka", "a_name_that_is_too_long"] {
            assert_eq!(settings("127.0.0.1", bad).check().unwrap_err().code, "not_configured", "{bad}");
        }
        assert!(settings("play.example.org", "Mika_2").check().is_ok());
    }

    /// The offline mode reads the address as a URL: one that says something else there would slip past it.
    #[test]
    fn an_address_cannot_pretend_to_be_this_computer() {
        for bad in ["localhost@evil.example", "localhost/x", "a b"] {
            assert!(settings(bad, "Mika").check().is_err(), "{bad}");
        }
        assert_eq!(settings("::1", "Mika").url(), "http://[::1]:25565");
    }

    #[test]
    fn the_tab_has_a_panel_a_switch_and_a_description() {
        let registry = include_str!("../../../../../src/renderer/src/components/settings/feature-components.tsx");
        assert!(registry.contains("MinecraftPanel: (props)"));
        let tab = declare_settings(&crate::config::schemas::registry()).expect("minecraft namespace");
        assert_eq!((&tab["tabId"], &tab["enabledConfigPath"]), (&json!("minecraft"), &json!(ENABLED)));
        let description = tab["tabDescription"].as_str().unwrap();
        assert_ne!(crate::modules::settings::t(description, "pt-BR"), description, "missing from pt-BR");
    }
}
