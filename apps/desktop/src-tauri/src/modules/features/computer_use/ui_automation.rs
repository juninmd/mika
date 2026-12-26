//! `find`/`click_element` — Windows-only element lookup via UI Automation (crate `uiautomation`,
//! default features `input`+`control`, which pulls in `pattern` — see `Cargo.toml`). Every other OS
//! gets an explicit `"unsupported on this platform"` result, never a silent no-op: `desktop`'s
//! `window` action already sets the precedent of naming a platform gap instead of hiding it.
//!
//! **Two pure decisions live here, unit-tested without touching COM:** [`role_to_control_type`]
//! (string -> `ControlType`, so an unknown role is a named `invalid_role` error instead of an
//! empty/wrong search) and [`refuse_if_password`] (the `IsPassword` gate the brief requires before
//! `type_text` is allowed to reach the focused control). The live COM calls around them
//! (`find`/`click_element`/`focused_element_is_password`) are thin dispatch, same precedent as
//! `features::desktop::window::list_open_windows` — not unit-tested line by line, proven by
//! dispatching for real (`cargo test` on Windows) and by the pure functions they compose.
//!
//! **Mika's own windows are never searched**: `window_focus` leaves them out when it picks the target
//! window, and when hers is in front (the user just typed to her) it takes the one behind it.
//! `click{x,y}` has its own check, `foreground_guard::point_is_own_window` (the window AT the point);
//! `type_text`/`key` have no coordinates, so they keep the foreground-only probe, which is correct
//! for keyboard input (it always lands on whatever has focus).

use serde_json::{json, Value};
// `uiautomation` é dependência só de Windows (Cargo.toml): fora dele o import não resolve.
#[cfg(target_os = "windows")]
use uiautomation::types::ControlType;

#[cfg(not(target_os = "windows"))]
pub const UNSUPPORTED: &str = "unsupported on this platform";

/// `"button"` -> `ControlType::Button`, case-insensitive, covering the roles a `computer.find`
/// result names back to the model. `None` for anything not listed — the caller turns that into a
/// named `invalid_role` error instead of silently matching everything.
#[cfg(target_os = "windows")]
pub fn role_to_control_type(role: &str) -> Option<ControlType> {
    Some(match role.to_ascii_lowercase().as_str() {
        "button" => ControlType::Button,
        "checkbox" => ControlType::CheckBox,
        "combobox" => ControlType::ComboBox,
        "edit" | "textbox" | "input" => ControlType::Edit,
        "text" | "label" => ControlType::Text,
        "hyperlink" | "link" => ControlType::Hyperlink,
        "image" => ControlType::Image,
        "listitem" => ControlType::ListItem,
        "list" => ControlType::List,
        "menu" => ControlType::Menu,
        "menubar" => ControlType::MenuBar,
        "menuitem" => ControlType::MenuItem,
        "radiobutton" | "radio" => ControlType::RadioButton,
        "splitbutton" => ControlType::SplitButton,
        "dataitem" | "cell" => ControlType::DataItem,
        "slider" => ControlType::Slider,
        "spinner" => ControlType::Spinner,
        "tab" => ControlType::Tab,
        "tabitem" => ControlType::TabItem,
        "tree" => ControlType::Tree,
        "treeitem" => ControlType::TreeItem,
        "window" => ControlType::Window,
        "pane" => ControlType::Pane,
        "group" => ControlType::Group,
        "table" => ControlType::Table,
        "toolbar" => ControlType::ToolBar,
        _ => return None,
    })
}

/// Inverse of [`role_to_control_type`], for `find` results. The OS's localized name ("botão") went
/// back to the model, which passed it to `click_element` and got `invalid_role` (smoke 2026-09-27).
#[cfg(target_os = "windows")]
pub fn control_type_to_role(control_type: ControlType) -> Option<&'static str> {
    Some(match control_type {
        ControlType::Button => "button",
        ControlType::CheckBox => "checkbox",
        ControlType::ComboBox => "combobox",
        ControlType::Edit => "edit",
        ControlType::Text => "text",
        ControlType::Hyperlink => "hyperlink",
        ControlType::Image => "image",
        ControlType::ListItem => "listitem",
        ControlType::List => "list",
        ControlType::Menu => "menu",
        ControlType::MenuBar => "menubar",
        ControlType::MenuItem => "menuitem",
        ControlType::RadioButton => "radiobutton",
        ControlType::SplitButton => "splitbutton",
        ControlType::DataItem => "dataitem",
        ControlType::Slider => "slider",
        ControlType::Spinner => "spinner",
        ControlType::Tab => "tab",
        ControlType::TabItem => "tabitem",
        ControlType::Tree => "tree",
        ControlType::TreeItem => "treeitem",
        ControlType::Window => "window",
        ControlType::Pane => "pane",
        ControlType::Group => "group",
        ControlType::Table => "table",
        ControlType::ToolBar => "toolbar",
        _ => return None,
    })
}

/// Roles that take a click by themselves, as opposed to labels and containers.
#[cfg(target_os = "windows")]
fn is_clickable_role(role: &str) -> bool {
    const CLICKABLE: &[&str] = &[
        "button", "checkbox", "combobox", "dataitem", "edit", "hyperlink", "listitem", "menuitem", "radiobutton", "splitbutton",
        "tabitem", "treeitem",
    ];
    CLICKABLE.contains(&role)
}

/// Pure gate for `type_text`. `Some(true)` (positively confirmed password field) refuses;
/// `Some(false)` or `None` (not a password field, or the platform/control couldn't tell us)
/// allows — see the module header on why "can't verify" degrades to "allow", not "refuse", for a
/// capability gap rather than a demonstrated risk.
pub fn refuse_if_password(is_password: Option<bool>) -> Option<&'static str> {
    if is_password == Some(true) {
        Some("refused: the focused field is a password field")
    } else {
        None
    }
}

fn error_result(message: impl std::fmt::Display, error_code: &str) -> Value {
    json!({ "success": false, "error": message.to_string(), "errorCode": error_code })
}

#[cfg(target_os = "windows")]
#[path = "ui_automation_live.rs"]
mod live;

#[cfg(not(target_os = "windows"))]
mod live {
    use super::super::input_backend::InputBackend;

    pub fn find(_name: Option<&str>, _role: Option<&str>, _window: Option<&str>) -> super::Value {
        super::error_result(super::UNSUPPORTED, "unsupported")
    }

    pub fn click_element(_name: &str, _role: Option<&str>, _window: Option<&str>, _backend: &dyn InputBackend) -> super::Value {
        super::error_result(super::UNSUPPORTED, "unsupported")
    }

    pub fn focused_element_is_password() -> Option<bool> {
        None
    }
}

pub use live::{click_element, find, focused_element_is_password};

// Suíte em arquivo separado só pela regra de 300 linhas do AGENTS.md — mesmo padrão de
// `tool.rs`/`tool_tests.rs`. Continua sendo o mesmo módulo `ui_automation::tests`.
#[cfg(test)]
#[path = "ui_automation_tests.rs"]
mod tests;
