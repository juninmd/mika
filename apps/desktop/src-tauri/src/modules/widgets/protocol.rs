//! The agent side of A2UI 1.0 (<https://a2ui.org/specification/v1.0-a2ui/>): the messages Mika sends to
//! the renderer in the widgets window. The renderer is `src/renderer/src/components/widgets/`.

use serde_json::{json, Value};

pub(super) const VERSION: &str = "1.0";
/// The catalog of the specification plus our own components (`widget-catalog.ts`).
const CATALOG: &str = "https://github.com/juninmd/mika/a2ui/catalogs/desktop/v1";
/// The catalog an MCP server is most likely to know; ours has all of it.
const BASIC_CATALOG: &str = "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json";
/// What a card of an MCP server may be written with, told to it when it connects.
pub(crate) const SERVER_CATALOGS: [&str; 2] = [BASIC_CATALOG, CATALOG];

pub(super) fn create_surface(id: &str, components: &Value, data: &Value) -> Value {
    json!({
        "version": VERSION,
        "createSurface": { "surfaceId": id, "catalogId": CATALOG, "components": components, "dataModel": data },
    })
}

pub(super) fn update_components(id: &str, components: Vec<Value>) -> Value {
    json!({ "version": VERSION, "updateComponents": { "surfaceId": id, "components": components } })
}

pub(super) fn update_data(id: &str, path: &str, value: &Value) -> Value {
    json!({ "version": VERSION, "updateDataModel": { "surfaceId": id, "path": path, "value": value } })
}

/// A write as a server sent it: without a value it removes.
pub(super) fn update_data_model(id: &str, path: &str, value: Option<&Value>) -> Value {
    let mut message = update_data(id, path, &Value::Null);
    match value {
        Some(value) => message["updateDataModel"]["value"] = value.clone(),
        None => drop(message["updateDataModel"].as_object_mut().and_then(|fields| fields.remove("value"))),
    }
    message
}

pub(super) fn delete_surface(id: &str) -> Value {
    json!({ "version": VERSION, "deleteSurface": { "surfaceId": id } })
}
