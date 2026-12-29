//! Follows the switch: opens the system's sound when it goes on, closes it and forgets everything when it goes
//! off. A capture that fails (no sound server, permission denied) is tried again, and [`problem`] tells why.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

use super::recent::{Recent, KEPT};
use super::{capture, own_voice};
use crate::config::store::ConfigStore;
use crate::modules::privacy::senses;
use crate::modules::system_signals::active_window;

const TICK: Duration = Duration::from_millis(500);
const RETRY_AFTER: Duration = Duration::from_secs(10);

static RECENT: Mutex<Option<Recent>> = Mutex::new(None);
static PROBLEM: Mutex<Option<String>> = Mutex::new(None);
/// An app of the privacy list is in focus.
static PRIVATE: AtomicBool = AtomicBool::new(false);
static OPEN: AtomicBool = AtomicBool::new(false);

fn lock<T>(slot: &'static Mutex<T>) -> MutexGuard<'static, T> {
    slot.lock().unwrap_or_else(|e| e.into_inner())
}

/// Sound of the last `window`, 16 kHz mono.
pub(super) fn last(window: Duration) -> Vec<f32> {
    lock(&RECENT).as_ref().map(|recent| recent.last(Instant::now(), window)).unwrap_or_default()
}

/// The end of it without a hole, and when its last sample was heard.
pub(super) fn unbroken(window: Duration) -> Option<(Vec<f32>, Instant)> {
    lock(&RECENT).as_ref().and_then(|recent| recent.unbroken(Instant::now(), window))
}

pub(super) fn problem() -> Option<String> {
    lock(&PROBLEM).clone()
}

pub(super) fn is_private() -> bool {
    PRIVATE.load(Ordering::Relaxed)
}

/// Whether the system's sound is open. On a Mac it is not until the owner answers the system's question.
pub(super) fn is_open() -> bool {
    OPEN.load(Ordering::Relaxed)
}

/// The switch was just moved: off and on again within one [`TICK`] erases the sound too.
pub(crate) fn forget() {
    if let Some(recent) = lock(&RECENT).as_mut() {
        *recent = Recent::default();
    }
}

fn may_keep(private_app: bool, senses_paused: bool, her_voice: bool) -> bool {
    !private_app && !senses_paused && (capture::LEAVES_MIKA_OUT || !her_voice)
}

fn keep(stopped: &AtomicBool, samples: &[f32]) {
    let now = Instant::now();
    if !may_keep(is_private(), senses::paused(), own_voice::audible(now)) {
        return;
    }
    let mut recent = lock(&RECENT);
    // Looked at under the lock: a recording that ended late must not write into the next one's memory.
    if let Some(recent) = recent.as_mut().filter(|_| !stopped.load(Ordering::Relaxed)) {
        recent.push(now, samples);
    }
}

struct Recording {
    stop: Arc<AtomicBool>,
    thread: JoinHandle<()>,
}

impl Recording {
    fn start() -> Result<Self, String> {
        *lock(&RECENT) = Some(Recent::default());
        OPEN.store(false, Ordering::Relaxed);
        let stop = Arc::new(AtomicBool::new(false));
        let stopped = Arc::clone(&stop);
        let record = move || {
            let (on_open, on_audio) = (Arc::clone(&stopped), Arc::clone(&stopped));
            let opened = move || OPEN.store(!on_open.load(Ordering::Relaxed), Ordering::Relaxed);
            if let Err(error) = capture::record(&stopped, opened, move |samples| keep(&on_audio, samples)) {
                log::warn!("[computer audio] {error}");
                if !stopped.load(Ordering::Relaxed) {
                    *lock(&PROBLEM) = Some(error);
                }
            }
        };
        let thread = std::thread::Builder::new().name("computer-audio".into()).spawn(record).map_err(|e| e.to_string())?;
        log::info!("[computer audio] listening to what the computer plays");
        Ok(Self { stop, thread })
    }

    /// Does not wait for the thread, which on a Mac can be stuck in the system's question for minutes.
    fn end(self) {
        self.stop.store(true, Ordering::Relaxed);
        *lock(&RECENT) = None;
        OPEN.store(false, Ordering::Relaxed);
        if self.thread.is_finished() && self.thread.join().is_err() {
            *lock(&PROBLEM) = Some("the recording crashed; the app's log has the details".into());
        }
        log::info!("[computer audio] stopped, and what was heard is gone");
    }
}

/// Asks the system now: the snapshot that the rest of the app shares can be many seconds old.
fn look_at_the_window_in_focus(store: &ConfigStore) {
    let at = Instant::now();
    let private = active_window::look_now().is_some_and(|window| crate::modules::vision::is_private_app(store, &window));
    PRIVATE.store(private, Ordering::Relaxed);
    if let Some(recent) = lock(&RECENT).as_mut() {
        if private {
            recent.drop_unconfirmed();
        } else {
            recent.confirm(at);
        }
        recent.forget_older_than(at, KEPT);
    }
}

/// One look at the switch and at the privacy list.
fn follow(store: &ConfigStore, recording: &mut Option<Recording>, retry_at: &mut Instant) {
    let wanted = super::enabled(store);
    if wanted {
        look_at_the_window_in_focus(store);
    }
    let broke = recording.as_ref().is_some_and(|r| r.thread.is_finished());
    if !wanted || broke {
        if let Some(ended) = recording.take() {
            ended.end();
            *retry_at = Instant::now() + if broke { RETRY_AFTER } else { Duration::ZERO };
        }
        if !wanted {
            *lock(&PROBLEM) = None;
            *retry_at = Instant::now();
        }
    } else if recording.is_none() && Instant::now() >= *retry_at {
        *lock(&PROBLEM) = None;
        match Recording::start() {
            Ok(started) => *recording = Some(started),
            Err(error) => *lock(&PROBLEM) = Some(error),
        }
    }
}

pub(super) fn spawn(store: Arc<ConfigStore>) {
    tauri::async_runtime::spawn(async move {
        let mut shutdown = crate::shutdown::subscribe();
        let (mut recording, mut retry_at) = (None, Instant::now());
        loop {
            let store = Arc::clone(&store);
            // Off the async workers: asking for the window in focus blocks.
            let turn = tauri::async_runtime::spawn_blocking(move || {
                follow(&store, &mut recording, &mut retry_at);
                (recording, retry_at)
            });
            match turn.await {
                Ok(state) => (recording, retry_at) = state,
                Err(error) => return log::error!("[computer audio] the recorder stopped: {error}"),
            }
            tokio::select! {
                _ = crate::shutdown::until_triggered(&mut shutdown) => break,
                _ = tokio::time::sleep(TICK) => {}
            }
        }
        if let Some(recording) = recording {
            recording.stop.store(true, Ordering::Relaxed);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nothing_is_kept_in_a_private_app_or_with_the_senses_paused() {
        assert!(may_keep(false, false, false));
        assert!(!may_keep(true, false, false), "an app of the privacy list");
        assert!(!may_keep(false, true, false), "senses paused");
        assert_eq!(may_keep(false, false, true), capture::LEAVES_MIKA_OUT, "her own voice, where the system does not leave it out");
    }
}
