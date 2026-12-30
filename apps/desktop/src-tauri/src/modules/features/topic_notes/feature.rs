//! The "Fichas" tab for the `FeatureRegistry`, and the switch that turns every note off.

use serde_json::{json, Value};

use crate::config::store::ConfigStore;
use crate::feature_registry::{self, FeatureRegistration};

pub(super) const PLUGIN_ID: &str = "mika.topic-notes";

pub(super) fn master_enabled(store: &ConfigStore) -> bool {
    store.get("topic-notes.enabled").and_then(|v| v.as_bool()) != Some(false)
}

fn declaration() -> Value {
    json!({
        "tabId": "topic-notes",
        "tabLabel": "settings.topicNotes.tab.label",
        "tabIcon": "FileText",
        "tabGroup": "settings.topicNotes.tab.group",
        "tabDescription": "settings.topicNotes.tab.description",
        "accentColor": "violet",
        "component": "TopicNotesPanel",
        "enabledConfigPath": "topic-notes.enabled",
        "groups": [{
            "title": "settings.topicNotes.tab.label",
            "component": "TopicNotesPanel",
            "groupPrefix": "topic-notes",
            "columns": 2,
            "fields": [{
                "configPath": "topic-notes.enabled",
                "type": "boolean",
                "label": "settings.topicNotes.field.enabled",
                "description": "settings.topicNotes.field.enabled",
            }],
        }],
    })
}

pub(super) fn register_feature() {
    feature_registry::shared().register(PLUGIN_ID, FeatureRegistration { enabled: true, settings: vec![declaration()], ..Default::default() });
}
