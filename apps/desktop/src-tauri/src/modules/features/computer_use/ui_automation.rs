//! `find`/`click_element`: the elements a window declares to assistive technology, and pressing one
//! of them by name. The flow (which element, waiting for it, what to answer) is the same on every OS
//! and lives in [`tree`]; each OS only knows how to read a window and press an element:
//! UI Automation on Windows ([`os`] = `ui_windows.rs`), the Accessibility API on macOS
//! (`ui_macos.rs`) and AT-SPI on Linux (`ui_linux.rs`).
//!
//! **Two pure decisions live here:** [`canonical_role`] (one role vocabulary for the three systems, so
//! an unknown role is a named `invalid_role` error instead of an empty search) and
//! [`refuse_if_password`] (the gate before `type_text` reaches the focused control). The OS calls are
//! proven against real desktops by `e2e/specs/computer-control.spec.ts`.
//!
//! **Mika's own windows are never searched**: `window_focus` leaves them out when it picks the target
//! window, and when hers is in front (the user just typed to her) it takes the one behind it.
//! `click{x,y}` has its own check, `foreground_guard::lands_on_own_window` (the window AT the point);
//! `type_text`/`key` have no coordinates, so they keep the foreground-only probe, which is correct
//! for keyboard input (it always lands on whatever has focus).

use serde_json::{json, Value};

/// The roles `find` reports and `click_element` accepts, the same on every OS. The OS's own name
/// ("botão", "AXButton", "push button") never reaches the model: it came back as `invalid_role`.
const ROLES: [&str; 26] = [
    "button", "checkbox", "combobox", "edit", "text", "hyperlink", "image", "listitem", "list", "menu", "menubar", "menuitem",
    "radiobutton", "splitbutton", "dataitem", "slider", "spinner", "tab", "tabitem", "tree", "treeitem", "window", "pane", "group",
    "table", "toolbar",
];

pub fn canonical_role(role: &str) -> Option<&'static str> {
    let role = role.trim().to_ascii_lowercase();
    let role = match role.as_str() {
        "textbox" | "input" => "edit",
        "label" => "text",
        "link" => "hyperlink",
        "radio" => "radiobutton",
        "cell" => "dataitem",
        other => other,
    };
    ROLES.into_iter().find(|known| *known == role)
}

/// Pure gate for `type_text`. `Some(true)` (positively confirmed password field) refuses;
/// `Some(false)` or `None` (not a password field, or the platform/control couldn't tell us)
/// allows: "can't verify" is a capability gap, not a demonstrated risk.
pub fn refuse_if_password(is_password: Option<bool>) -> Option<&'static str> {
    (is_password == Some(true)).then_some("refused: the focused field is a password field")
}

fn error_result(message: impl std::fmt::Display, error_code: &str) -> Value {
    json!({ "success": false, "error": message.to_string(), "errorCode": error_code })
}

#[cfg(target_os = "windows")]
#[path = "ui_windows.rs"]
mod os;
#[cfg(target_os = "macos")]
#[path = "ui_macos.rs"]
mod os;
#[cfg(target_os = "linux")]
#[path = "ui_linux.rs"]
mod os;

#[path = "ui_tree.rs"]
mod tree;

pub use os::focused_element_is_password;
pub use tree::{click_element, find, under_point};

// Suíte em arquivo separado só pela regra de 300 linhas do AGENTS.md — mesmo padrão de
// `tool.rs`/`tool_tests.rs`. Continua sendo o mesmo módulo `ui_automation::tests`.
#[cfg(test)]
#[path = "ui_automation_tests.rs"]
mod tests;
