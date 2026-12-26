//! The live UI Automation calls behind `find`/`click_element` (Windows only). The whole window is
//! read in ONE cached request: the crate's own matcher walks element by element across processes
//! and stops at depth 7, which is slow and never reaches the buttons of a browser page.

use std::time::{Duration, Instant};

use uiautomation::patterns::UIInvokePattern;
use uiautomation::types::{TreeScope, UIProperty};
use uiautomation::{UIAutomation, UIElement};

use super::super::cursor_overlay::{self, CursorAction};
use super::super::element_match::{self, Candidate, Choice};
use super::super::input_backend::{InputBackend, MouseButton};
use super::super::window_focus::{self, Target};
use super::*;

/// How long an element may take to show up (the app is still drawing its window).
const SEARCH_TIMEOUT: Duration = Duration::from_millis(2000);
const POLL: Duration = Duration::from_millis(150);
/// The pointer has to be seen on each button of a sequence, and the app needs time to react.
const SETTLE: Duration = Duration::from_millis(120);
const MAX_FIND_RESULTS: usize = 60;
const MAX_SUGGESTIONS: usize = 40;

const CACHED: [UIProperty; 7] = [
    UIProperty::Name, UIProperty::AutomationId, UIProperty::ControlType, UIProperty::IsEnabled,
    UIProperty::IsOffscreen, UIProperty::BoundingRectangle, UIProperty::ProcessId,
];

struct Item {
    element: UIElement,
    role: &'static str,
    enabled: bool,
    center: Option<(i32, i32)>,
}

struct Snapshot {
    items: Vec<Item>,
    candidates: Vec<Candidate>,
}

fn read_item(element: UIElement) -> (Item, Candidate) {
    let role = element.get_cached_control_type().ok().and_then(control_type_to_role).unwrap_or_default();
    let center = element.get_cached_bounding_rectangle().ok().and_then(|rect| {
        let (width, height) = (rect.get_right() - rect.get_left(), rect.get_bottom() - rect.get_top());
        (width > 0 && height > 0).then(|| (rect.get_left() + width / 2, rect.get_top() + height / 2))
    });
    let candidate = Candidate {
        name: element.get_cached_name().unwrap_or_default(),
        automation_id: element.get_cached_automation_id().unwrap_or_default(),
        clickable: is_clickable_role(role),
        visible: center.is_some() && !element.is_cached_offscreen().unwrap_or(false),
    };
    let enabled = element.is_cached_enabled().unwrap_or(true);
    (Item { element, role, enabled, center }, candidate)
}

fn snapshot(automation: &UIAutomation, target: &Target, role: Option<ControlType>) -> Result<Snapshot, String> {
    let read = || -> uiautomation::Result<Vec<UIElement>> {
        let root = automation.element_from_handle(target.hwnd.into())?;
        let cache = automation.create_cache_request()?;
        for property in CACHED {
            cache.add_property(property)?;
        }
        root.find_all_build_cache(TreeScope::Descendants, &automation.create_true_condition()?, &cache)
    };
    let elements = read().map_err(|error| error.to_string())?;
    let (items, candidates) = elements
        .into_iter()
        .filter(|element| role.is_none() || element.get_cached_control_type().ok() == role)
        .map(read_item)
        .unzip();
    Ok(Snapshot { items, candidates })
}

fn parse_role(role: Option<&str>) -> Result<Option<ControlType>, Value> {
    match role.map(str::trim).filter(|r| !r.is_empty()) {
        Some(role) => role_to_control_type(role).map(Some).ok_or_else(|| error_result(format!("unknown role '{role}'"), "invalid_role")),
        None => Ok(None),
    }
}

fn resolve_window(window: Option<&str>) -> Result<Target, Value> {
    match window.map(str::trim).filter(|w| !w.is_empty()) {
        Some(title) => window_focus::target(title),
        None => window_focus::foreground_target(),
    }
}

fn summary(snapshot: &Snapshot, index: usize) -> Value {
    let (item, candidate) = (&snapshot.items[index], &snapshot.candidates[index]);
    let mut out = json!({ "name": candidate.name, "role": item.role, "automationId": candidate.automation_id });
    if let (true, Some((x, y))) = (candidate.visible, item.center) {
        out["x"] = json!(x);
        out["y"] = json!(y);
    }
    if !item.enabled {
        out["enabled"] = json!(false);
    }
    out
}

/// Names that can be asked for next, clickable and on screen only.
fn suggestions(snapshot: &Snapshot) -> Vec<&str> {
    let mut names: Vec<&str> = Vec::new();
    for candidate in snapshot.candidates.iter().filter(|c| c.clickable && c.visible) {
        let name = candidate.name.trim();
        if names.len() < MAX_SUGGESTIONS && !name.is_empty() && !names.contains(&name) {
            names.push(name);
        }
    }
    names
}

pub fn find(name: Option<&str>, role: Option<&str>, window: Option<&str>) -> Value {
    let search = || -> Result<Value, Value> {
        let role = parse_role(role)?;
        let automation = UIAutomation::new().map_err(|error| error_result(error, "internal"))?;
        let target = resolve_window(window)?;
        let snapshot = snapshot(&automation, &target, role).map_err(|error| error_result(error, "internal"))?;
        let indexes = match name.map(str::trim).filter(|n| !n.is_empty()) {
            Some(name) => element_match::matches(name, &snapshot.candidates),
            None => {
                let mut named: Vec<usize> = (0..snapshot.items.len()).filter(|i| !snapshot.candidates[*i].name.trim().is_empty()).collect();
                named.sort_by_key(|i| (!snapshot.candidates[*i].visible, !snapshot.candidates[*i].clickable));
                named
            }
        };
        let elements: Vec<Value> = indexes.iter().take(MAX_FIND_RESULTS).map(|i| summary(&snapshot, *i)).collect();
        let mut out = json!({
            "success": true, "window": target.title, "count": elements.len(),
            "truncated": indexes.len() > MAX_FIND_RESULTS, "elements": elements,
        });
        if indexes.is_empty() {
            out["available"] = json!(suggestions(&snapshot));
        }
        Ok(out)
    };
    search().unwrap_or_else(|error| error)
}

/// Looks for the element until it shows up; an answer other than "not there yet" ends the wait.
fn locate(automation: &UIAutomation, target: &Target, name: &str, role: Option<ControlType>) -> Result<(Snapshot, usize), Value> {
    let started = Instant::now();
    loop {
        let snapshot = snapshot(automation, target, role).map_err(|error| error_result(error, "internal"))?;
        match element_match::choose(name, &snapshot.candidates) {
            Choice::One(index) => return Ok((snapshot, index)),
            Choice::Ambiguous(indexes) => {
                let names: Vec<&str> = indexes.iter().map(|i| snapshot.candidates[*i].name.as_str()).collect();
                return Err(json!({
                    "success": false, "found": false, "errorCode": "ambiguous", "candidates": names,
                    "error": format!("more than one element matches '{name}'; call again with one of the candidates"),
                }));
            }
            Choice::None if started.elapsed() >= SEARCH_TIMEOUT => {
                return Err(json!({
                    "success": false, "found": false, "errorCode": "not_found", "window": target.title,
                    "error": format!("no element named '{name}' in this window; use a name from available"),
                    "available": suggestions(&snapshot),
                }));
            }
            Choice::None => std::thread::sleep(POLL),
        }
    }
}

/// Activating the control is exact at any size, scale or monitor; the real mouse is only for the
/// controls that offer no such action.
fn press(target: &Target, item: &Item, backend: &dyn InputBackend) -> Result<bool, Value> {
    if let Some((x, y)) = item.center {
        cursor_overlay::show(x, y, CursorAction::Click);
    }
    if item.element.get_pattern::<UIInvokePattern>().and_then(|pattern| pattern.invoke()).is_ok() {
        return Ok(true);
    }
    let fail = |message: String, code: &str| json!({ "success": false, "found": true, "error": message, "errorCode": code });
    // Scrolls it into view where the app supports that; a control without focus is still clickable.
    let _ = item.element.set_focus();
    std::thread::sleep(SETTLE);
    let point = item.element.get_click_point().map_err(|error| fail(error.to_string(), "no_click_point"))?;
    let (x, y) = (point.get_x(), point.get_y());
    if !window_focus::belongs_to_window(x, y, target.hwnd) {
        return Err(fail("another window covers the element".into(), "covered"));
    }
    backend.move_to(x, y).and_then(|()| backend.click(MouseButton::Left)).map_err(|error| fail(error, "input_failed"))?;
    Ok(false)
}

pub fn click_element(name: &str, role: Option<&str>, window: Option<&str>, backend: &dyn InputBackend) -> Value {
    let click = || -> Result<Value, Value> {
        let role = parse_role(role)?;
        let automation = UIAutomation::new().map_err(|error| error_result(error, "internal"))?;
        let target = resolve_window(window)?;
        let (snapshot, index) = locate(&automation, &target, name, role)?;
        let (item, candidate) = (&snapshot.items[index], &snapshot.candidates[index]);
        if !item.enabled {
            return Err(json!({
                "success": false, "found": true, "name": candidate.name, "errorCode": "element_disabled",
                "error": format!("'{}' is there but disabled right now", candidate.name),
            }));
        }
        target.bring_to_front();
        let invoked = press(&target, item, backend)?;
        std::thread::sleep(SETTLE);
        Ok(json!({ "success": true, "found": true, "invoked": invoked, "name": candidate.name, "role": item.role, "window": target.title }))
    };
    click().unwrap_or_else(|error| error)
}

pub fn focused_element_is_password() -> Option<bool> {
    UIAutomation::new().ok()?.get_focused_element().ok()?.is_password().ok()
}
