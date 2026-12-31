//! The "Crônicas" tab for the `FeatureRegistry`, and the master switch behind every RPC.

use serde_json::{json, Value};

use crate::config::store::ConfigStore;
use crate::feature_registry::{self, FeatureRegistration};

pub(super) const PLUGIN_ID: &str = "mika.chronicles";

pub(super) fn master_enabled(store: &ConfigStore) -> bool {
    store.get("chronicles.enabled").and_then(|v| v.as_bool()) != Some(false)
}

fn declaration() -> Value {
    json!({
        "tabId": "chronicles",
        "tabLabel": "settings.chronicles.tab.label",
        "tabIcon": "BookOpen",
        "tabGroup": "settings.chronicles.tab.group",
        "tabDescription": "settings.chronicles.tab.description",
        "accentColor": "amber",
        "component": "ChroniclesPanel",
        "enabledConfigPath": "chronicles.enabled",
        "groups": [{
            "title": "settings.chronicles.tab.label",
            "component": "ChroniclesPanel",
            "groupPrefix": "chronicles",
            "columns": 2,
            "fields": [{
                "configPath": "chronicles.enabled",
                "type": "boolean",
                "label": "settings.chronicles.field.enabled",
                "description": "settings.chronicles.field.enabled",
            }],
        }],
    })
}

pub(super) fn register_feature() {
    feature_registry::shared().register(PLUGIN_ID, FeatureRegistration { enabled: true, settings: vec![declaration()], ..Default::default() });
}
