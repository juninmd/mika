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

const TICK: Duration = Duration::from_millis(500);
const RETRY_AFTER: Duration = Duration::from_secs(10);

static RECENT: Mutex<Option<Recent>> = Mutex::new(None);
static PROBLEM: Mutex<Option<String>> = Mutex::new(None);
/// An app of the privacy list is in focus.
static PRIVATE: AtomicBool = AtomicBool::new(false);

fn lock<T>(slot: &'static Mutex<T>) -> MutexGuard<'static, T> {
    slot.lock().unwrap_or_else(|e| e.into_inner())
}

/// Sound of the last `window`, 16 kHz mono.
pub(super) fn last(window: Duration) -> Vec<f32> {
    lock(&RECENT).as_ref().map(|recent| recent.last(Instant::now(), window)).unwrap_or_default()
}

pub(super) fn problem() -> Option<String> {
    lock(&PROBLEM).clone()
}

pub(super) fn is_private() -> bool {
    PRIVATE.load(Ordering::Relaxed)
}

fn keep(samples: &[f32]) {
    let now = Instant::now();
    if is_private() || senses::paused() || (!capture::LEAVES_MIKA_OUT && own_voice::audible(now)) {
        return;
    }
    if let Some(recent) = lock(&RECENT).as_mut() {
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
        let stop = Arc::new(AtomicBool::new(false));
        let asked_to_stop = Arc::clone(&stop);
        let record = move || {
            let result = capture::record(&asked_to_stop, keep);
            if let Err(error) = result {
                log::warn!("[computer audio] {error}");
                *lock(&PROBLEM) = Some(error);
            }
        };
        let thread = std::thread::Builder::new().name("computer-audio".into()).spawn(record).map_err(|e| e.to_string())?;
        log::info!("[computer audio] listening to what the computer plays");
        Ok(Self { stop, thread })
    }

    fn end(self) {
        self.stop.store(true, Ordering::Relaxed);
        if self.thread.join().is_err() {
            log::warn!("[computer audio] the recording thread panicked");
        }
        *lock(&RECENT) = None;
        log::info!("[computer audio] stopped, and what was heard is gone");
    }
}

/// One look at the switch and at the privacy list.
fn follow(store: &ConfigStore, recording: &mut Option<Recording>, retry_at: &mut Instant) {
    let wanted = super::enabled(store);
    if wanted {
        PRIVATE.store(crate::modules::vision::is_private_app_in_focus(store), Ordering::Relaxed);
        if let Some(recent) = lock(&RECENT).as_mut() {
            recent.forget_older_than(Instant::now(), KEPT);
        }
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
            // Off the async workers: ending a recording waits for its thread.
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
