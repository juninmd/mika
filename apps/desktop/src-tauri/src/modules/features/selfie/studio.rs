//! The main window has her model and a GPU: it is asked for a photo and answers through [`super::channel`].

use std::collections::HashMap;
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use serde_json::json;
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::oneshot;

pub(super) const REQUEST_EVENT: &str = "mika:event:selfie:request";
/// Loading a model takes a few seconds, and tens of them on a machine without a GPU.
const PATIENCE: Duration = Duration::from_secs(90);

/// The picture as a data URL, or why there is none.
pub(super) type Shot = Result<String, String>;

#[derive(Default)]
struct Waiting(Mutex<HashMap<String, oneshot::Sender<Shot>>>);

static WAITING: std::sync::LazyLock<Waiting> = std::sync::LazyLock::new(Waiting::default);

impl Waiting {
    fn all(&self) -> MutexGuard<'_, HashMap<String, oneshot::Sender<Shot>>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn ask(&self, id: &str) -> (oneshot::Receiver<Shot>, Asked<'_>) {
        let (sender, receiver) = oneshot::channel();
        self.all().insert(id.into(), sender);
        (receiver, Asked { waiting: self, id: id.into() })
    }

    /// `false`: nobody waits for this photo any more.
    fn deliver(&self, id: &str, shot: Shot) -> bool {
        self.all().remove(id).is_some_and(|sender| sender.send(shot).is_ok())
    }
}

/// A turn that is stopped drops the wait in the middle: its request must not stay behind.
struct Asked<'a> {
    waiting: &'a Waiting,
    id: String,
}

impl Drop for Asked<'_> {
    fn drop(&mut self) {
        self.waiting.all().remove(&self.id);
    }
}

pub(super) fn deliver(id: &str, shot: Shot) -> bool {
    WAITING.deliver(id, shot)
}

pub(super) async fn shoot(app: &AppHandle, scene: &str, pose: &str, mood: &str) -> Shot {
    if app.get_webview_window(crate::windows::MAIN).is_none() {
        return Err("Mika's window is closed, so there is nobody to photograph".into());
    }
    let id = uuid::Uuid::new_v4().to_string();
    let (photo, _asked) = WAITING.ask(&id);
    let request = json!({ "id": id, "scene": scene, "pose": pose, "mood": mood });
    app.emit_to(crate::windows::MAIN, REQUEST_EVENT, request).map_err(|error| error.to_string())?;
    match tokio::time::timeout(PATIENCE, photo).await {
        Ok(Ok(shot)) => shot,
        Ok(Err(_)) => Err("the photo was dropped".into()),
        Err(_) => Err("the photo took too long".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn each_photo_goes_to_who_asked_for_it() {
        let waiting = Waiting::default();
        let (first, _a) = waiting.ask("a");
        let (second, _b) = waiting.ask("b");
        assert!(waiting.deliver("b", Ok("photo b".into())));
        assert!(waiting.deliver("a", Err("no model".into())));
        assert_eq!(first.await.unwrap(), Err("no model".to_string()));
        assert_eq!(second.await.unwrap(), Ok("photo b".to_string()));
        assert!(!waiting.deliver("a", Ok("again".into())), "the same photo twice");
    }

    #[test]
    fn a_stopped_turn_leaves_no_request_behind() {
        let waiting = Waiting::default();
        drop(waiting.ask("a"));
        assert!(!waiting.deliver("a", Ok("late".into())));
    }
}
