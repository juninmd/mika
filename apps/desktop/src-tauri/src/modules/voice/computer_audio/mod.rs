//! What the computer plays (a video, a game, a call, a song), for Mika to hear when it matters.
//!
//! Off until the owner turns `voice.computerAudio` on. Then [`recorder`] keeps the last minute of sound in
//! memory: no file, no transcription. While a player plays, [`song`] asks the sound classifier whether it is music, for
//! her to dance; in silence and in games no model runs. Only when someone asks
//! ([`heard`]: the tool `computer_audio`, or a reaction to the video in focus) is the end of that minute
//! named by the sound classifier and transcribed by the owner's speech-to-text. A model listening all the
//! time would take the processor from the game.
//!
//! What is never kept: anything while the senses are paused or while an app of the owner's privacy list is in
//! focus, and Mika's own voice. Where the system can leave one program out of the recording (Windows) her
//! voice never gets in; elsewhere [`own_voice`] drops the sound while she speaks.

mod own_voice;
mod recent;
mod recorder;
mod resample;
#[cfg(target_os = "linux")]
#[path = "capture_linux.rs"]
mod capture;
#[cfg(target_os = "macos")]
#[path = "capture_macos.rs"]
mod capture;
#[cfg(target_os = "windows")]
#[path = "capture_windows.rs"]
mod capture;
mod listen;
mod song;
mod tempo;
mod tool;

pub(crate) use listen::heard;
pub(super) use own_voice::note_playback;
pub(crate) use recorder::forget;

use std::path::PathBuf;
use std::sync::Arc;

use crate::config::store::ConfigStore;

pub(crate) const CFG_ENABLED: &str = "voice.computerAudio";
const SAMPLE_RATE: usize = 16_000;

fn enabled(store: &ConfigStore) -> bool {
    store.get(CFG_ENABLED).and_then(|v| v.as_bool()).unwrap_or(false)
}

/// Once at boot: the tool, the recorder that follows the switch, and what makes her dance.
pub(crate) fn register(store: Arc<ConfigStore>, data_dir: PathBuf) {
    listen::arm(data_dir);
    tool::register(Arc::clone(&store));
    recorder::spawn(Arc::clone(&store));
    song::spawn(store);
}
