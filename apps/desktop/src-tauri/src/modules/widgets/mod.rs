//! Desktop widgets: cards beside Mika, in a window of their own, speaking A2UI 1.0 (Agent to UI).
//!
//! Seven things put a card there: the model's own actions ([`activity`], fed by
//! `EventKey::ActionProgress`), the plan of a longer task ([`steps`]), a question it needs answered to go on
//! ([`ask`]), a message it drafted for the owner ([`draft`]), whatever it composes with the `widget`
//! tool ([`tool`], checked by [`compose`]), what an MCP server sends with a result ([`connector`],
//! answered by [`connector_actions`]) and the app itself ([`own`]). [`board`] holds what is up; the window
//! ([`window`]) only draws it, and what the owner does there comes back through [`channel`].
//!
//! The rest of the app talks to this module only through the bus and the tool registry. The one thing it
//! asks for is the answer to a question (`brain::turn::interjection`).

mod activity;
mod ask;
mod board;
mod channel;
mod compose;
pub(crate) mod connector;
mod connector_actions;
mod draft;
pub(crate) mod own;
pub(crate) mod pictures;
mod pointer;
pub(crate) mod protocol;
mod records;
mod replies;
mod steps;
mod tool;
mod window;
mod window_show;

use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex, MutexGuard, OnceLock};
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use tauri::{AppHandle, Emitter};
use tokio::sync::Notify;

pub use channel::modules;

use crate::config::store::ConfigStore;
use crate::events::{bus, EventKey};
use board::{Board, Kind, Surface};

pub(crate) const ENABLED_PATH: &str = "app.desktopWidgets";
const MESSAGES_EVENT: &str = "mika:event:widgets:messages";
/// An empty window is a whole webview in memory; one that is needed again soon should not be rebuilt.
const KEEP_EMPTY: Duration = Duration::from_secs(120);

/// Enough for the click that asked for it; the cards come back by themselves.
const STEP_ASIDE: Duration = Duration::from_millis(1500);

#[derive(Default)]
struct State {
    board: Board,
    activity: activity::Activity,
    /// Numbers the batches, so a renderer that asked for a snapshot knows which ones it already has.
    seq: u64,
    empty_since: Option<Instant>,
    /// Until when the window stays hidden for a click of hers ([`clear_at`]).
    aside_until: Option<Instant>,
}

impl State {
    /// The window as the board asks for, unless it is standing aside.
    fn sync_window(&self, app: &AppHandle) {
        if self.aside_until.is_none() {
            window::sync(app, !self.board.is_empty(), self.board.takes_keyboard());
        }
    }

    fn batch(&self, messages: Vec<Value>) -> Value {
        json!({ "seq": self.seq, "messages": messages, "leaving": self.board.leaving(Instant::now()), "origins": self.board.origins(), "pinned": self.board.pinned() })
    }
}

struct Widgets {
    app: AppHandle,
    store: Arc<ConfigStore>,
    state: Mutex<State>,
    wake: Notify,
    /// The question left the desktop, by whatever way (`ask`).
    question_closed: Notify,
    /// Its card takes one click: the second of a double click would be a message of its own.
    question_open: AtomicBool,
}

static WIDGETS: OnceLock<Arc<Widgets>> = OnceLock::new();

fn widgets() -> Result<&'static Arc<Widgets>, String> {
    WIDGETS.get().ok_or_else(|| "widgets are not ready yet".to_string())
}

/// Second boot pass: registers the tool and starts listening. Subscribes before spawning, because the
/// bus does not replay what was published earlier.
pub fn register(app: &AppHandle, store: Arc<ConfigStore>) {
    let widgets = Arc::new(Widgets { app: app.clone(), store: Arc::clone(&store), state: Mutex::default(), wake: Notify::new(), question_closed: Notify::new(), question_open: AtomicBool::new(false) });
    if WIDGETS.set(Arc::clone(&widgets)).is_err() {
        return;
    }
    tool::register(Arc::clone(&widgets));
    ask::register(Arc::clone(&widgets));
    steps::register(Arc::clone(&widgets));
    let on_change = Arc::downgrade(&widgets);
    store.watch(Box::new(move |path, _| {
        if let Some(widgets) = on_change.upgrade().filter(|widgets| path == ENABLED_PATH && !widgets.enabled()) {
            widgets.change(|state| state.board.clear());
        }
    }));
    let mut events = bus().subscribe();
    let mut shutdown = crate::shutdown::subscribe();
    tauri::async_runtime::spawn(async move {
        loop {
            tokio::select! {
                () = crate::shutdown::until_triggered(&mut shutdown) => return,
                event = events.recv() => match event {
                    Some(event) if event.key == EventKey::ActionProgress => widgets.on_progress(&event.payload),
                    Some(event) if event.key == EventKey::ThinkingStop && !crate::modules::brain::post_turn::is_background_turn(&event.payload) => widgets.end_steps(),
                    Some(event) if event.key == EventKey::GoalReviewed => widgets.show_goal(&event.payload),
                    Some(_) => {}
                    None => return,
                },
                () = widgets.next_deadline() => widgets.tidy(),
            }
        }
    });
}

/// Gets the cards out of the way of a click Mika is about to make at a point of the screen: the
/// owner's app is what she means, and her own window there would swallow (and refuse) the click.
pub(crate) fn clear_at(x: i32, y: i32) {
    let Some(widgets) = WIDGETS.get() else { return };
    let mut state = widgets.lock();
    if window::step_aside(&widgets.app, x, y) {
        state.aside_until = Some(Instant::now() + STEP_ASIDE);
        widgets.wake.notify_one();
    }
}

impl Widgets {
    fn enabled(&self) -> bool {
        self.store.get(ENABLED_PATH).and_then(|value| value.as_bool()).unwrap_or(true)
    }

    fn translate(&self, key: &str) -> String {
        crate::modules::settings::t(key, &crate::config::locale::app_locale(&self.store))
    }

    fn lock(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// The one way anything on the desktop changes: the board, then the window, then the renderer. All
    /// under the lock, or two threads could deliver their batches out of order.
    fn change(&self, update: impl FnOnce(&mut State) -> Vec<Value>) {
        let mut state = self.lock();
        let messages = update(&mut state);
        if messages.is_empty() {
            return;
        }
        if state.board.kind(ask::SURFACE_ID).is_none() {
            self.question_closed.notify_waiters();
        }
        state.empty_since = state.board.is_empty().then(Instant::now);
        state.sync_window(&self.app);
        self.publish(state, messages);
    }

    /// Takes the lock with it: whatever waits for the next deadline has to be able to read the board.
    fn publish(&self, mut state: MutexGuard<'_, State>, messages: Vec<Value>) {
        state.seq += 1;
        let batch = state.batch(messages);
        if let Err(error) = self.app.emit_to(crate::windows::WIDGETS, MESSAGES_EVENT, batch) {
            log::warn!("widgets: the window did not get a batch: {error}");
        }
        drop(state);
        self.wake.notify_one();
    }

    fn on_progress(&self, event: &Value) {
        if !self.enabled() {
            return;
        }
        let t = |key: &str| self.translate(key);
        self.change(|state| {
            if !state.activity.observe(event, &t) {
                return Vec::new();
            }
            let stay = state.activity.stay(Instant::now());
            let data = state.activity.data(&t);
            if state.board.kind(activity::SURFACE_ID).is_some() {
                return state.board.set_data(activity::SURFACE_ID, data, stay);
            }
            state.board.put(Surface {
                id: activity::SURFACE_ID.into(),
                kind: Kind::Activity,
                components: activity::components(),
                data,
                stay,
                held_until: None,
                pinned: false,
                source: None,
                presses: Vec::new(),
            })
        });
    }

    fn hold(&self, id: &str, held: bool) {
        let mut state = self.lock();
        state.board.hold(id, held, Instant::now());
        self.publish(state, Vec::new());
    }

    fn pin(&self, id: &str, pinned: bool) {
        let mut state = self.lock();
        state.board.pin(id, pinned);
        self.publish(state, Vec::new());
    }

    fn dismiss(&self, id: &str) {
        self.change(|state| {
            if id == activity::SURFACE_ID {
                state.activity.clear();
            }
            state.board.remove(id).into_iter().collect()
        });
    }

    async fn next_deadline(&self) {
        let deadline = {
            let state = self.lock();
            let empty = state.empty_since.map(|since| since + KEEP_EMPTY);
            state.board.next_expiry().into_iter().chain(empty).chain(state.aside_until).min()
        };
        let sleep = async {
            match deadline {
                Some(at) => tokio::time::sleep_until(at.into()).await,
                None => std::future::pending().await,
            }
        };
        tokio::select! {
            () = sleep => {}
            () = self.wake.notified() => {}
        }
    }

    fn tidy(&self) {
        self.change(|state| {
            let messages = state.board.expire(Instant::now());
            if state.board.kind(activity::SURFACE_ID).is_none() {
                state.activity.clear();
            }
            messages
        });
        let mut state = self.lock();
        if state.aside_until.take_if(|until| *until <= Instant::now()).is_some() {
            state.sync_window(&self.app);
        }
        if state.empty_since.is_some_and(|since| since.elapsed() >= KEEP_EMPTY) {
            state.empty_since = None;
            window::close(&self.app);
        }
    }

    fn snapshot(&self) -> Value {
        let state = self.lock();
        state.batch(state.board.snapshot())
    }
}
