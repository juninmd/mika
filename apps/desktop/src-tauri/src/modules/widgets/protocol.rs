//! The agent side of A2UI 1.0 (<https://a2ui.org/specification/v1.0-a2ui/>): the messages Mika sends to
//! the renderer in the widgets window. The renderer is `src/renderer/src/components/widgets/`.

use serde_json::{json, Value};

pub(super) const VERSION: &str = "1.0";
/// What the model composes with: the catalog of the specification, nothing of our own.
pub(super) const BASIC_CATALOG: &str = "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json";
/// The basic catalog plus what the action cards need (`catalog.tsx`).
pub(super) const DESKTOP_CATALOG: &str = "https://github.com/juninmd/mika/a2ui/catalogs/desktop/v1";

pub(super) fn create_surface(id: &str, catalog: &str, components: &Value, data: &Value) -> Value {
    json!({
        "version": VERSION,
        "createSurface": { "surfaceId": id, "catalogId": catalog, "components": components, "dataModel": data },
    })
}

pub(super) fn update_data(id: &str, path: &str, value: &Value) -> Value {
    json!({ "version": VERSION, "updateDataModel": { "surfaceId": id, "path": path, "value": value } })
}

pub(super) fn delete_surface(id: &str) -> Value {
    json!({ "version": VERSION, "deleteSurface": { "surfaceId": id } })
}
