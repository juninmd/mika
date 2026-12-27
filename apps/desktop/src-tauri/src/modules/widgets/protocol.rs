//! The agent side of A2UI 1.0 (<https://a2ui.org/specification/v1.0-a2ui/>): the messages Mika sends to
//! the renderer in the widgets window. The renderer is `src/renderer/src/components/widgets/`.

use serde_json::{json, Value};

pub(super) const VERSION: &str = "1.0";
/// The catalog of the specification plus our own components (`widget-catalog.ts`).
const CATALOG: &str = "https://github.com/juninmd/mika/a2ui/catalogs/desktop/v1";

pub(super) fn create_surface(id: &str, components: &Value, data: &Value) -> Value {
    json!({
        "version": VERSION,
        "createSurface": { "surfaceId": id, "catalogId": CATALOG, "components": components, "dataModel": data },
    })
}

pub(super) fn update_data(id: &str, path: &str, value: &Value) -> Value {
    json!({ "version": VERSION, "updateDataModel": { "surfaceId": id, "path": path, "value": value } })
}

pub(super) fn delete_surface(id: &str) -> Value {
    json!({ "version": VERSION, "deleteSurface": { "surfaceId": id } })
}
