//! `find` and `click_element` over the list of elements the OS module reads from a window.

use std::time::{Duration, Instant};

use super::super::cursor_overlay::{self, CursorAction};
use super::super::foreground_guard;
use super::super::element_match::{self, Bounds, Candidate, Choice};
use super::super::input_backend::{InputBackend, MouseButton};
use super::super::window_focus::{self, Target};
use crate::modules::tools::untrusted_lock_risk::Screen;
use super::*;

/// How long an element may take to show up (the app is still drawing its window).
const SEARCH_TIMEOUT: Duration = Duration::from_millis(2000);
const POLL: Duration = Duration::from_millis(150);
/// The pointer has to be seen on each button of a sequence, and the app needs time to react.
const SETTLE: Duration = Duration::from_millis(120);
const MAX_FIND_RESULTS: usize = 60;
const MAX_SUGGESTIONS: usize = 40;
const MAX_VALUE_CHARS: usize = 200;

/// One element of a window, as the OS module reads it.
pub(super) struct Node {
    pub element: os::Element,
    /// The app's own id, which does not change with the language.
    pub id: String,
    pub role: &'static str,
    pub enabled: bool,
    /// What the element holds (a display, a text field). Never the content of a password field.
    pub value: String,
}

/// What came of asking a control to act.
pub(super) enum Press {
    Done,
    /// The request went out and the app gave no answer: a button that opens a dialog often holds it back.
    Unconfirmed,
    NotOffered,
}

struct Snapshot {
    nodes: Vec<Node>,
    candidates: Vec<Candidate>,
}

/// A text with no name of its own is known by what it says; `value` stays only when it adds something.
fn named(mut node: Node, mut candidate: Candidate) -> (Node, Candidate) {
    if candidate.name.trim().is_empty() && node.role == "text" {
        candidate.name = std::mem::take(&mut node.value);
    }
    if node.value.trim() == candidate.name.trim() {
        node.value.clear();
    }
    (node, candidate)
}

fn snapshot(target: &Target, role: Option<&str>) -> Result<Snapshot, Value> {
    let (nodes, candidates) =
        os::read(target)?.into_iter().filter(|(node, _)| role.is_none_or(|role| node.role == role)).map(|(node, candidate)| named(node, candidate)).unzip();
    Ok(Snapshot { nodes, candidates })
}

fn parse_role(role: Option<&str>) -> Result<Option<&'static str>, Value> {
    match role.map(str::trim).filter(|r| !r.is_empty()) {
        Some(role) => canonical_role(role).map(Some).ok_or_else(|| error_result(format!("unknown role '{role}'"), "invalid_role")),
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
    let (node, candidate) = (&snapshot.nodes[index], &snapshot.candidates[index]);
    let mut out = json!({ "name": candidate.name, "role": node.role, "automationId": node.id });
    if !node.value.trim().is_empty() {
        out["value"] = json!(node.value.chars().take(MAX_VALUE_CHARS).collect::<String>());
    }
    if let Some((x, y)) = candidate.bounds.filter(|_| window_focus::knows_screen_positions()).map(|bounds| bounds.center()) {
        out["x"] = json!(x);
        out["y"] = json!(y);
    }
    if !node.enabled {
        out["enabled"] = json!(false);
    }
    out
}

/// What can be clicked right now, with the app's own ids: enough for the model to tell which one
/// the user meant when the window names it differently ("Sete" for 7).
fn available(snapshot: &Snapshot) -> Vec<Value> {
    let mut seen: Vec<&str> = Vec::new();
    let mut out: Vec<Value> = Vec::new();
    for (node, candidate) in snapshot.nodes.iter().zip(&snapshot.candidates) {
        let name = candidate.name.trim();
        if out.len() < MAX_SUGGESTIONS && candidate.clickable && candidate.bounds.is_some() && !name.is_empty() && !seen.contains(&name) {
            seen.push(name);
            out.push(json!({ "name": name, "automationId": node.id }));
        }
    }
    out
}

/// Everything worth telling: what has a name or holds something, what is on screen and clickable first.
fn listed(snapshot: &Snapshot) -> Vec<usize> {
    let says_something = |i: &usize| !snapshot.candidates[*i].name.trim().is_empty() || !snapshot.nodes[*i].value.trim().is_empty();
    let mut indexes: Vec<usize> = (0..snapshot.nodes.len()).filter(says_something).collect();
    // What the window shows as a result comes before its buttons: a long page would cut it off.
    indexes.sort_by_key(|i| (snapshot.candidates[*i].bounds.is_none(), snapshot.nodes[*i].value.is_empty(), !snapshot.candidates[*i].clickable));
    indexes
}

pub fn find(name: Option<&str>, role: Option<&str>, window: Option<&str>) -> Value {
    let search = || -> Result<Value, Value> {
        let role = parse_role(role)?;
        let target = resolve_window(window)?;
        let snapshot = snapshot(&target, role)?;
        let indexes = match name.map(str::trim).filter(|n| !n.is_empty()) {
            Some(name) => element_match::matches(name, &snapshot.candidates),
            None => listed(&snapshot),
        };
        let elements: Vec<Value> = indexes.iter().take(MAX_FIND_RESULTS).map(|i| summary(&snapshot, *i)).collect();
        let mut out = json!({
            "success": true, "window": target.title, "count": elements.len(),
            "truncated": indexes.len() > MAX_FIND_RESULTS, "elements": elements,
        });
        if indexes.is_empty() {
            out["available"] = json!(available(&snapshot));
        }
        Ok(out)
    };
    search().unwrap_or_else(|error| error)
}

/// Looks for the element until it shows up; an answer other than "not there yet" ends the wait.
fn locate(target: &Target, name: &str, role: Option<&str>) -> Result<(Snapshot, usize), Value> {
    let started = Instant::now();
    loop {
        let snapshot = snapshot(target, role)?;
        match element_match::choose(name, &snapshot.candidates, role.is_some()) {
            Choice::One(index) => return Ok((snapshot, index)),
            Choice::Ambiguous(indexes) => {
                let names: Vec<&str> = indexes.iter().map(|i| snapshot.candidates[*i].name.as_str()).collect();
                return Err(json!({
                    "success": false, "found": false, "errorCode": "ambiguous", "candidates": names,
                    "error": format!("more than one element matches '{name}'; call again with one of the candidates"),
                }));
            }
            Choice::None | Choice::OnlyText if started.elapsed() >= SEARCH_TIMEOUT => {
                return Err(json!({
                    "success": false, "found": false, "errorCode": "not_found", "window": target.title,
                    "error": format!("nothing clickable is named '{name}' in this window; call again with the exact name, from available, of the one the user meant"),
                    "available": available(&snapshot),
                }));
            }
            Choice::None | Choice::OnlyText => std::thread::sleep(POLL),
        }
    }
}

/// Activating the control is exact at any size, scale or monitor; the real mouse is only for the
/// controls that offer no such action.
fn press(target: &Target, node: &Node, bounds: Option<Bounds>, backend: &dyn InputBackend) -> Result<Press, Value> {
    let bounds = bounds.filter(|_| window_focus::knows_screen_positions());
    if let Some((x, y)) = bounds.map(|bounds| bounds.center()) {
        cursor_overlay::show(x, y, CursorAction::Click);
    }
    match os::activate(&node.element) {
        Press::NotOffered => {}
        // Never the mouse on top of a press that may have worked: it would hit the dialog it opened.
        pressed => return Ok(pressed),
    }
    let fail = |message: String, code: &str| json!({ "success": false, "found": true, "error": message, "errorCode": code });
    // Scrolls it into view where the app supports that; a control without focus is still clickable.
    os::focus(&node.element);
    std::thread::sleep(SETTLE);
    let (x, y) = os::click_point(target, &node.element, bounds).ok_or_else(|| fail("the element accepts no press and its place on the screen is unknown".into(), "no_click_point"))?;
    if foreground_guard::lands_on_own_window((x, y), backend) || !window_focus::belongs_to_window(x, y, target) {
        return Err(fail("another window covers the element".into(), "covered"));
    }
    backend.move_to(x, y).and_then(|()| backend.click(MouseButton::Left)).map_err(|error| fail(error, "input_failed"))?;
    Ok(Press::NotOffered)
}

/// The button or link under a point of the window the user is in, and that window's title.
pub fn under_point(point: Option<(i32, i32)>) -> Screen {
    let Ok(target) = window_focus::foreground_target() else { return Screen::default() };
    let on_target = |(x, y): &(i32, i32)| window_focus::knows_screen_positions() && window_focus::belongs_to_window(*x, *y, &target);
    let element = point.filter(on_target).and_then(|point| {
        let snapshot = snapshot(&target, None).ok()?;
        element_match::at_point(point, &snapshot.candidates).map(|candidate| candidate.name.trim().to_string())
    });
    Screen { element, window: Some(target.title) }
}

pub fn click_element(name: &str, role: Option<&str>, window: Option<&str>, backend: &dyn InputBackend) -> Value {
    let click = || -> Result<Value, Value> {
        let role = parse_role(role)?;
        let target = resolve_window(window)?;
        let (snapshot, index) = locate(&target, name, role)?;
        let (node, candidate) = (&snapshot.nodes[index], &snapshot.candidates[index]);
        if !node.enabled {
            return Err(json!({
                "success": false, "found": true, "name": candidate.name, "errorCode": "element_disabled",
                "error": format!("'{}' is there but disabled right now", candidate.name),
            }));
        }
        target.bring_to_front();
        let press = press(&target, node, candidate.bounds, backend)?;
        std::thread::sleep(SETTLE);
        let invoked = !matches!(press, Press::NotOffered);
        let mut out = json!({ "success": true, "found": true, "invoked": invoked, "name": candidate.name, "role": node.role, "window": target.title });
        if matches!(press, Press::Unconfirmed) {
            out["note"] = json!("the press was sent and the app has not answered yet, maybe because it opened a dialog: look at its windows before pressing again");
        }
        Ok(out)
    };
    click().unwrap_or_else(|error| error)
}
