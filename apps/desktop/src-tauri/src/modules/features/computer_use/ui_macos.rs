//! The Accessibility API: what VoiceOver reads is what `find` lists.

use std::collections::HashSet;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde_json::Value;

use super::super::ax::{self, Element as AxElement};
use super::super::element_match::{Bounds, Candidate};
use super::super::window_focus::Target;
use super::tree::Node;

pub(super) type Element = AxElement;

/// A page can hold tens of thousands of elements; what matters is near the top of the tree.
const MAX_ELEMENTS: usize = 4000;
const READ_TIMEOUT: Duration = Duration::from_millis(3000);
/// Browsers and Electron apps only build the tree of their pages once somebody asks for it.
const FIRST_LOOK: Duration = Duration::from_millis(900);
const SECURE_FIELD: &str = "AXSecureTextField";

const ATTRIBUTES: [&str; 11] = [
    "AXRole", "AXSubrole", "AXTitle", "AXDescription", "AXValue", "AXIdentifier", "AXEnabled", "AXPosition", "AXSize", "AXChildren", "AXHelp",
];

/// `AXRole` in the vocabulary of `find`.
fn role_of(role: &str) -> &'static str {
    match role {
        "AXButton" | "AXMenuButton" | "AXDisclosureTriangle" => "button",
        "AXCheckBox" => "checkbox",
        "AXComboBox" | "AXPopUpButton" => "combobox",
        "AXTextField" | "AXTextArea" => "edit",
        "AXStaticText" | "AXHeading" => "text",
        "AXLink" => "hyperlink",
        "AXImage" => "image",
        "AXRow" => "listitem",
        "AXList" => "list",
        "AXMenu" => "menu",
        "AXMenuBar" => "menubar",
        "AXMenuItem" | "AXMenuBarItem" => "menuitem",
        "AXRadioButton" => "radiobutton",
        "AXCell" => "dataitem",
        "AXSlider" => "slider",
        "AXIncrementor" => "spinner",
        "AXTabGroup" => "tab",
        "AXOutline" | "AXBrowser" => "tree",
        "AXWindow" | "AXSheet" | "AXDrawer" => "window",
        "AXScrollArea" | "AXSplitGroup" => "pane",
        "AXGroup" | "AXWebArea" => "group",
        "AXTable" => "table",
        "AXToolbar" => "toolbar",
        _ => "",
    }
}

fn read_element(element: AxElement, names: &objc2_core_foundation::CFArray) -> (Node, Candidate, Vec<AxElement>) {
    let read = element.attributes(names);
    let role = role_of(&read.text(0));
    let value = if read.text(1) == SECURE_FIELD { String::new() } else { read.text(4) };
    let name = [read.text(2), read.text(3), read.text(10)].into_iter().find(|name| !name.trim().is_empty()).unwrap_or_default();
    let bounds = read.point(7).zip(read.size(8)).filter(|(_, size)| size.width > 0.0 && size.height > 0.0).map(|(at, size)| Bounds {
        left: at.x.round() as i32,
        top: at.y.round() as i32,
        right: (at.x + size.width).round() as i32,
        bottom: (at.y + size.height).round() as i32,
    });
    let clickable = role == "edit" || (!matches!(role, "text" | "window" | "pane" | "") && element.actions().iter().any(|action| is_press(action)));
    let node = Node { id: read.text(5), role, enabled: read.flag(6).unwrap_or(true), value, element };
    (node, Candidate { name, clickable, bounds }, read.elements(9))
}

fn is_press(action: &str) -> bool {
    matches!(action, "AXPress" | "AXPick" | "AXOpen")
}

/// Tells the app that somebody is reading it, once per app.
fn wake_up(pid: u32) {
    static SEEN: Mutex<Option<HashSet<u32>>> = Mutex::new(None);
    if !SEEN.lock().unwrap_or_else(|e| e.into_inner()).get_or_insert_default().insert(pid) {
        return;
    }
    let app = AxElement::app(pid);
    // Chrome listens to the first, Electron to the second; apps that know neither refuse and move on.
    let _ = app.text("AXRole");
    if app.set_flag("AXManualAccessibility", true) || app.set_flag("AXEnhancedUserInterface", true) {
        std::thread::sleep(FIRST_LOOK);
    }
}

pub(super) fn read(target: &Target) -> Result<Vec<(Node, Candidate)>, Value> {
    ax::allowed()?;
    wake_up(target.pid);
    let names = ax::attribute_names(&ATTRIBUTES);
    let started = Instant::now();
    let mut read = Vec::new();
    let mut level = target.handle.elements("AXChildren");
    while !level.is_empty() {
        let mut next = Vec::new();
        for element in level {
            if read.len() >= MAX_ELEMENTS || started.elapsed() >= READ_TIMEOUT {
                return Ok(read);
            }
            let (node, candidate, children) = read_element(element, &names);
            read.push((node, candidate));
            next.extend(children);
        }
        level = next;
    }
    Ok(read)
}

pub(super) fn activate(element: &Element) -> bool {
    element.actions().iter().find(|action| is_press(action)).is_some_and(|action| element.perform(action))
}

pub(super) fn focus(element: &Element) {
    element.set_flag("AXFocused", true);
}

pub(super) fn click_point(_element: &Element, bounds: Option<Bounds>) -> Option<(i32, i32)> {
    bounds.map(|bounds| bounds.center())
}

/// `None` without the permission: then nothing can be typed either, and `enigo` says why.
pub fn focused_element_is_password() -> Option<bool> {
    AxElement::focused().map(|element| element.text("AXSubrole") == SECURE_FIELD)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_role_is_one_that_find_and_click_element_know() {
        for name in ["AXButton", "AXPopUpButton", "AXTextField", "AXStaticText", "AXLink", "AXRow", "AXTabGroup", "AXWebArea", "AXSheet"] {
            assert_eq!(super::super::canonical_role(role_of(name)), Some(role_of(name)), "{name}");
        }
    }
}
