//! AT-SPI: GTK, Qt, Firefox, Chromium and Electron describe their windows there.

use std::collections::VecDeque;
use std::time::{Duration, Instant};

use futures::future::join_all;
use serde_json::Value;

use super::super::atspi::{Bus, Object, Rect, States};
use super::super::element_match::{Bounds, Candidate};
use super::super::window_focus::{self, Handle, Target};
use super::tree::{Node, Press};

pub(super) type Element = Object;

/// A page can hold tens of thousands of elements; what matters is near the top of the tree.
const MAX_ELEMENTS: usize = 4000;
const READ_TIMEOUT: Duration = Duration::from_millis(2500);
/// Questions in flight at once, so reading a window is not one round trip per element.
const IN_FLIGHT: usize = 64;
const FRAME_TIMEOUT: Duration = Duration::from_secs(8);
const WAKE_TRIES: u32 = 5;
const WAKE_PAUSE: Duration = Duration::from_millis(400);

const PASSWORD_TEXT: u32 = 40;

/// `AtspiRole` numbers (part of the protocol) in the vocabulary of `find`.
fn role_of(role: u32) -> &'static str {
    match role {
        // push button, toggle button, push button menu, switch
        43 | 62 | 129 | 130 => "button",
        7 | 8 => "checkbox",
        11 => "combobox",
        // password text, terminal, text, editbar, entry
        PASSWORD_TEXT | 60 | 61 | 77 | 79 => "edit",
        // label, status bar, paragraph, caption, heading, static
        29 | 54 | 73 | 81 | 83 | 116 => "text",
        88 => "hyperlink",
        26 | 27 => "image",
        32 => "listitem",
        31 | 98 => "list",
        33 | 41 => "menu",
        34 => "menubar",
        // menu item, radio menu item, tearoff menu item
        35 | 45 | 59 => "menuitem",
        44 => "radiobutton",
        // table cell, table row
        56 | 90 => "dataitem",
        51 => "slider",
        52 => "spinner",
        38 => "tab",
        37 => "tabitem",
        65 | 66 => "tree",
        91 => "treeitem",
        // alert, dialog, frame, window
        2 | 16 | 23 | 69 => "window",
        // filler, panel, scroll pane, viewport
        20 | 39 | 49 | 68 => "pane",
        // section, form, grouping
        85 | 87 | 99 => "group",
        55 => "table",
        63 => "toolbar",
        _ => "",
    }
}

/// How the app counts positions: from the corner of the screen, or only from its own window.
#[derive(Clone, Copy)]
enum Positions {
    Screen { scale: i32 },
    Window { left: i32, top: i32, scale: i32 },
    Unknown,
}

async fn positions(bus: &Bus, frame: &Object, target: &Target) -> Positions {
    let on_screen = bus.rect_on_screen(frame).await.map(|rect| (rect.x, rect.y));
    let Some(content) = window_focus::content(target) else { return Positions::Unknown };
    let told = bus.rect_in_window(frame).await.map_or(0, |rect| rect.width);
    let scale = scale_of(content.right - content.left, told);
    if on_screen.is_none_or(|at| at == (0, 0)) {
        // GTK 4 answers (0, 0) whatever the place of the window.
        return Positions::Window { left: content.left, top: content.top, scale };
    }
    Positions::Screen { scale }
}

/// On a high-density screen GTK counts in points of 2 or 3 pixels, and the mouse in pixels.
fn scale_of(pixels: i32, told: i32) -> i32 {
    if told <= 0 { 1 } else { (f64::from(pixels) / f64::from(told)).round().max(1.0) as i32 }
}

async fn bounds(bus: &Bus, object: &Object, positions: Positions) -> Option<Bounds> {
    let (rect, left, top, scale) = match positions {
        Positions::Screen { scale } => (bus.rect_on_screen(object).await?, 0, 0, scale),
        Positions::Window { left, top, scale } => (bus.rect_in_window(object).await?, left, top, scale),
        // Pressing by action needs no position, only to know that it is on screen.
        Positions::Unknown => (bus.rect_in_window(object).await?, 0, 0, 1),
    };
    let Rect { x, y, width, height } = Rect { x: rect.x * scale, y: rect.y * scale, width: rect.width * scale, height: rect.height * scale };
    Some(Bounds { left: left + x, top: top + y, right: left + x + width, bottom: top + y + height })
}

/// Qt lists giving the focus as an action, next to the real one.
fn main_action(actions: &[String]) -> Option<usize> {
    actions.iter().position(|name| !name.eq_ignore_ascii_case("setfocus"))
}

async fn read_element(bus: &Bus, element: Object, positions: Positions) -> (Node, Candidate, Vec<Object>) {
    let states = bus.states(&element).await;
    let (name, id, number) = futures::join!(bus.name(&element), bus.id(&element), bus.role(&element));
    let role = role_of(number);
    let showing = states.has(States::SHOWING);
    let holds_text = matches!(role, "edit" | "text" | "spinner") && number != PASSWORD_TEXT;
    let (actions, bounds, value, children) = futures::join!(
        bus.actions(&element),
        async { if showing { bounds(bus, &element, positions).await } else { None } },
        async { if holds_text { bus.text(&element).await } else { String::new() } },
        async { if showing || states.has(States::VISIBLE) { bus.children(&element).await.unwrap_or_default() } else { Vec::new() } },
    );
    // Labels and containers may list actions too (copy the text, close the window).
    let presses = !matches!(role, "text" | "window" | "pane" | "") && main_action(&actions).is_some();
    let candidate = Candidate { name, clickable: presses || states.has(States::EDITABLE), bounds };
    let enabled = states.has(States::SENSITIVE) || states.has(States::ENABLED);
    (Node { element, id, role, enabled, value }, candidate, children)
}

/// A window shows up on the screen before the app describes it: seconds before, on a busy PC.
async fn frame_soon(bus: &Bus, target: &Target) -> Result<Object, String> {
    let started = Instant::now();
    loop {
        let frame = frame_of(bus, target).await;
        if frame.is_ok() || started.elapsed() >= FRAME_TIMEOUT {
            return frame;
        }
        std::thread::sleep(WAKE_PAUSE);
    }
}

/// The app's own window for the one the user sees: same process, and the same title when it has several.
async fn frame_of(bus: &Bus, target: &Target) -> Result<Object, String> {
    if let Handle::Accessible(frame) = &target.handle {
        return Ok(frame.clone());
    }
    let mut frames = bus.windows(Some(target.pid)).await?;
    if frames.is_empty() {
        // In a sandbox (Flatpak, Snap) the two sides see different process numbers.
        frames = bus.windows(None).await?;
        frames.retain(|(_, window)| window.title == target.title);
    }
    let same_title = frames.iter().position(|(_, window)| window.title == target.title).unwrap_or(0);
    if frames.is_empty() {
        return Err(format!("the app of \"{}\" does not describe its window to assistive technology, so its buttons can't be found by name", target.title));
    }
    Ok(frames.swap_remove(same_title).0)
}

/// What is directly inside the window, after giving a browser that was asleep the time to describe it.
async fn top_level(bus: &Bus, frame: &Object) -> Result<Vec<Object>, String> {
    let found = bus.children(frame).await?;
    if !found.is_empty() {
        return Ok(found);
    }
    bus.wake(frame).await;
    for _ in 0..WAKE_TRIES {
        std::thread::sleep(WAKE_PAUSE);
        if !bus.children(frame).await?.is_empty() {
            // The page comes right after the bars of the browser.
            std::thread::sleep(WAKE_PAUSE);
            return bus.children(frame).await;
        }
    }
    Err("the app does not describe what is inside this window, so its buttons can't be found by name".into())
}

/// Small batches, so the time limit is looked at between them even in a very wide window.
fn next_batch(waiting: &mut VecDeque<Object>) -> impl Iterator<Item = Object> + '_ {
    let size = waiting.len().min(IN_FLIGHT);
    waiting.drain(..size)
}

async fn read_window(target: &Target) -> Result<Vec<(Node, Candidate)>, String> {
    let bus = Bus::open().await?;
    let frame = frame_soon(&bus, target).await?;
    let positions = positions(&bus, &frame, target).await;
    let mut waiting = VecDeque::from(top_level(&bus, &frame).await?);
    let started = Instant::now();
    let mut read = Vec::new();
    while !waiting.is_empty() && read.len() < MAX_ELEMENTS && started.elapsed() < READ_TIMEOUT {
        for (node, candidate, children) in join_all(next_batch(&mut waiting).map(|element| read_element(&bus, element, positions))).await {
            read.push((node, candidate));
            waiting.extend(children);
        }
    }
    Ok(read)
}

pub(super) fn read(target: &Target) -> Result<Vec<(Node, Candidate)>, Value> {
    zbus::block_on(read_window(target)).map_err(|error| super::error_result(error, "no_accessibility"))
}

/// The action of a text field is "send it" (Enter), never what a click there means.
pub(super) fn activate(element: &Element) -> Press {
    zbus::block_on(async {
        let bus = Bus::open().await?;
        if bus.states(element).await.has(States::EDITABLE) {
            return Ok(Press::NotOffered);
        }
        match main_action(&bus.actions(element).await) {
            Some(index) => Ok(match bus.do_action(element, index as i32).await {
                Ok(true) => Press::Done,
                Ok(false) => Press::NotOffered,
                Err(_) => Press::Unconfirmed,
            }),
            None => Ok::<Press, String>(Press::NotOffered),
        }
    })
    .unwrap_or(Press::NotOffered)
}

pub(super) fn focus(element: &Element) {
    let _ = zbus::block_on(async { Ok::<bool, String>(Bus::open().await?.grab_focus(element).await) });
}

/// Asked again: coming to the front and taking the focus may have moved or scrolled it.
pub(super) fn click_point(target: &Target, element: &Element, known: Option<Bounds>) -> Option<(i32, i32)> {
    let now = zbus::block_on(async {
        let bus = Bus::open().await.ok()?;
        let positions = positions(&bus, &frame_of(&bus, target).await.ok()?, target).await;
        if matches!(positions, Positions::Unknown) { None } else { bounds(&bus, element, positions).await }
    });
    now.or(known).map(|bounds| bounds.center())
}

/// `None` when the app in front does not say which of its fields has the focus.
pub fn focused_element_is_password() -> Option<bool> {
    let front = window_focus::foreground_target().ok()?;
    zbus::block_on(async {
        let bus = &Bus::open().await.ok()?;
        let mut waiting = VecDeque::from(top_level(bus, &frame_of(bus, &front).await.ok()?).await.ok()?);
        let started = Instant::now();
        while !waiting.is_empty() {
            if started.elapsed() >= READ_TIMEOUT {
                return None;
            }
            let asked = next_batch(&mut waiting).map(|element| async move {
                let states = bus.states(&element).await;
                let password = if states.has(States::FOCUSED) { Some(bus.role(&element).await == PASSWORD_TEXT) } else { None };
                let children = if states.has(States::SHOWING) || states.has(States::VISIBLE) { bus.children(&element).await.unwrap_or_default() } else { Vec::new() };
                (password, children)
            });
            let answers: Vec<_> = join_all(asked).await;
            // A focused document holds the focused field: the deepest one wins, so only a password ends it.
            if answers.iter().any(|(password, _)| *password == Some(true)) {
                return Some(true);
            }
            waiting.extend(answers.into_iter().flat_map(|(_, children)| children));
        }
        Some(false)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_role_is_one_that_find_and_click_element_know() {
        for number in 0..=130 {
            let role = role_of(number);
            assert!(role.is_empty() || super::super::canonical_role(role) == Some(role), "{number}");
        }
    }

    #[test]
    fn only_a_high_density_screen_multiplies_positions() {
        assert_eq!(scale_of(800, 400), 2);
        // The app may count its own shadow, or leave out a border.
        assert_eq!(scale_of(800, 452), 2);
        assert_eq!(scale_of(400, 398), 1);
        assert_eq!(scale_of(400, 452), 1);
        assert_eq!(scale_of(400, 0), 1);
    }

    #[test]
    fn giving_the_focus_is_never_taken_for_the_press() {
        let actions = |names: &[&str]| names.iter().map(|name| name.to_string()).collect::<Vec<_>>();
        assert_eq!(main_action(&actions(&["SetFocus", "Press"])), Some(1));
        assert_eq!(main_action(&actions(&["click"])), Some(0));
        assert_eq!(main_action(&actions(&["SetFocus"])), None);
    }
}
