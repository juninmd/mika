//! The volume of the default sound output, read and set through the system's own mixer.
//!
//! The volume keys were not enough: they answered `success` with no sound card, on a Linux desktop
//! where nothing listens to them, and could never do "coloca em 30%". What Mika reports here is what
//! the system says after the change.

#[cfg(target_os = "windows")]
#[path = "system_volume_windows.rs"]
mod os;
#[cfg(target_os = "macos")]
#[path = "system_volume_macos.rs"]
mod os;
#[cfg(target_os = "linux")]
#[path = "system_volume_linux.rs"]
mod os;

/// `level` goes from 0 to 100, the scale the system shows. Linux may have amplified it past that.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Volume {
    pub level: u8,
    pub muted: bool,
}

/// What to change; the rest stays as it is.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Change {
    pub level: Option<u8>,
    pub muted: Option<bool>,
}

/// Injected into the `pc_control` handler, so its tests never change the volume of the machine.
pub trait Mixer: Send + Sync {
    fn read(&self) -> Result<Volume, String>;
    fn apply(&self, change: Change) -> Result<(), String>;
}

pub struct SystemMixer;

impl Mixer for SystemMixer {
    fn read(&self) -> Result<Volume, String> {
        os::read()
    }

    fn apply(&self, change: Change) -> Result<(), String> {
        os::apply(change)
    }
}
