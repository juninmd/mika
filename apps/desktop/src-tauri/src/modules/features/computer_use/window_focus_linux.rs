//! X11 half of [`super`], over EWMH: the hints every window manager speaks. On Wayland there is no
//! such query, so the list comes from the accessibility bus (`atspi.rs`) and the focus stays put:
//! only the compositor may move it.

use std::error::Error;
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use x11rb::connection::Connection;
use x11rb::protocol::xproto::{Atom, AtomEnum, ClientMessageEvent, ConnectionExt as _, EventMask, Window};
use x11rb::rust_connection::RustConnection;

use super::super::atspi;
use super::{OpenWindow, Target};

const FOCUS_TIMEOUT: Duration = Duration::from_millis(800);
const FOCUS_POLL: Duration = Duration::from_millis(20);
const MAX_WINDOWS: u32 = 1024;

#[derive(Debug, Clone)]
pub enum Handle {
    X11(Window),
    /// A window known only by what its app tells assistive technology.
    Accessible(atspi::Object),
}

type Probe<T> = Result<T, Box<dyn Error>>;

struct X11 {
    conn: RustConnection,
    root: Window,
}

impl X11 {
    fn open() -> Probe<Self> {
        let (conn, screen) = x11rb::connect(None)?;
        let root = conn.setup().roots.get(screen).ok_or("no such screen")?.root;
        Ok(Self { conn, root })
    }

    fn atom(&self, name: &str) -> Probe<Atom> {
        Ok(self.conn.intern_atom(false, name.as_bytes())?.reply()?.atom)
    }

    fn numbers(&self, window: Window, property: &str) -> Probe<Vec<u32>> {
        let reply = self.conn.get_property(false, window, self.atom(property)?, AtomEnum::ANY, 0, MAX_WINDOWS)?.reply()?;
        Ok(reply.value32().map(|values| values.collect()).unwrap_or_default())
    }

    fn text(&self, window: Window, property: Atom) -> Probe<String> {
        let reply = self.conn.get_property(false, window, property, AtomEnum::ANY, 0, 1024)?.reply()?;
        Ok(String::from_utf8_lossy(&reply.value).into_owned())
    }

    fn title(&self, window: Window) -> Probe<String> {
        let title = self.text(window, self.atom("_NET_WM_NAME")?)?;
        if title.is_empty() { self.text(window, AtomEnum::WM_NAME.into()) } else { Ok(title) }
    }

    fn pid(&self, window: Window) -> Probe<u32> {
        Ok(self.numbers(window, "_NET_WM_PID")?.first().copied().unwrap_or(0))
    }

    /// Bottom to top, as the window manager stacks them.
    fn clients(&self) -> Probe<Vec<Window>> {
        let stacked = self.numbers(self.root, "_NET_CLIENT_LIST_STACKING")?;
        if stacked.is_empty() { self.numbers(self.root, "_NET_CLIENT_LIST") } else { Ok(stacked) }
    }

    fn active(&self) -> Probe<Option<Window>> {
        Ok(self.numbers(self.root, "_NET_ACTIVE_WINDOW")?.first().copied().filter(|window| *window != 0))
    }

    fn describe(&self, window: Window) -> Probe<OpenWindow> {
        let hidden = self.atom("_NET_WM_STATE_HIDDEN")?;
        let class = self.text(window, AtomEnum::WM_CLASS.into())?;
        Ok(OpenWindow {
            title: self.title(window)?,
            app: class.split('\0').filter(|part| !part.is_empty()).last().unwrap_or_default().to_string(),
            pid: self.pid(window)?,
            on_screen: !self.numbers(window, "_NET_WM_STATE")?.contains(&hidden),
        })
    }

    /// The child of the root that holds `window`: itself, or the frame the window manager put around it.
    fn top_level(&self, mut window: Window) -> Probe<Window> {
        loop {
            let parent = self.conn.query_tree(window)?.reply()?.parent;
            if parent == self.root || parent == 0 {
                return Ok(window);
            }
            window = parent;
        }
    }

    /// The top-level a click at this point goes to. The server leaves out windows (and parts of a
    /// window, like the clear area around Mika) that let clicks through.
    fn top_level_at(&self, x: i32, y: i32) -> Probe<Window> {
        Ok(self.conn.translate_coordinates(self.root, self.root, i16::try_from(x)?, i16::try_from(y)?)?.reply()?.child)
    }

    fn activate(&self, window: Window) -> Probe<bool> {
        const FROM_A_PAGER: u32 = 2; // a "normal app" request may only flash the task bar
        let event = ClientMessageEvent::new(32, window, self.atom("_NET_ACTIVE_WINDOW")?, [FROM_A_PAGER, 0, 0, 0, 0]);
        self.conn.send_event(false, self.root, EventMask::SUBSTRUCTURE_REDIRECT | EventMask::SUBSTRUCTURE_NOTIFY, event)?;
        self.conn.flush()?;
        let started = Instant::now();
        while started.elapsed() < FOCUS_TIMEOUT {
            if self.active()? == Some(window) {
                return Ok(true);
            }
            std::thread::sleep(FOCUS_POLL);
        }
        Ok(false)
    }
}

/// `None` on Wayland too: XWayland would answer for X clients only, and wrongly for the others.
fn x11<T>(ask: impl FnOnce(&X11) -> Probe<T>) -> Option<T> {
    if !crate::modules::system_signals::active_window::is_supported() {
        return None;
    }
    X11::open().and_then(|x11| ask(&x11)).inspect_err(|error| log::debug!("computer_use: X11: {error}")).ok()
}

pub fn windows_front_to_back() -> Result<(Vec<Handle>, Vec<OpenWindow>), Value> {
    let listed = x11(|x11| {
        // A window that closes while the list is read is skipped, not an error.
        let windows = x11.clients()?.into_iter().rev().filter_map(|window| Some((Handle::X11(window), x11.describe(window).ok()?)));
        Ok(windows.unzip())
    });
    if let Some(windows) = listed {
        return Ok(windows);
    }
    let windows = atspi::windows().map_err(|error| json!({ "success": false, "error": error, "errorCode": "internal" }))?;
    Ok(windows.into_iter().map(|(object, window)| (Handle::Accessible(object), window)).unzip())
}

pub fn foreground() -> Option<Target> {
    x11(|x11| {
        let Some(window) = x11.active()? else { return Ok(None) };
        Ok(Some(Target { handle: Handle::X11(window), title: x11.title(window)?, pid: x11.pid(window)? }))
    })?
}

pub fn foreground_pid() -> Option<u32> {
    foreground().map(|front| front.pid).filter(|pid| *pid != 0)
}

pub fn pid_at(x: i32, y: i32) -> Option<u32> {
    x11(|x11| {
        let at_point = x11.top_level_at(x, y)?;
        let owner = x11.clients()?.into_iter().find(|window| x11.top_level(*window).is_ok_and(|top| top == at_point));
        x11.pid(owner.unwrap_or(at_point))
    })
    .filter(|pid| *pid != 0)
}

pub fn belongs_to_window(x: i32, y: i32, target: &Target) -> bool {
    let Handle::X11(window) = target.handle else { return false };
    x11(|x11| Ok(x11.top_level_at(x, y)? == x11.top_level(window)?)).unwrap_or(false)
}

/// Where the window's content starts on the screen.
pub fn origin(target: &Target) -> Option<(i32, i32)> {
    let Handle::X11(window) = target.handle else { return None };
    x11(|x11| {
        let at = x11.conn.translate_coordinates(window, x11.root, 0, 0)?.reply()?;
        // An app that draws its own shadow counts from inside it.
        let shadow = x11.numbers(window, "_GTK_FRAME_EXTENTS")?;
        let side = |index: usize| shadow.get(index).copied().unwrap_or(0) as i32;
        Ok((i32::from(at.dst_x) + side(0), i32::from(at.dst_y) + side(2)))
    })
}

pub fn cannot_focus() -> Option<&'static str> {
    (!crate::modules::system_signals::active_window::is_supported())
        .then_some("this Linux session runs on Wayland, which does not let an app bring another one to the front; click_element still works there")
}

pub fn bring_to_front(target: &Target) -> bool {
    let Handle::X11(window) = target.handle else { return false };
    x11(|x11| if x11.active()? == Some(window) { Ok(true) } else { x11.activate(window) }).unwrap_or(false)
}
