//! Core Audio (`IAudioEndpointVolume`) of the default output, the same slider the task bar shows.

use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
use windows::Win32::Media::Audio::{eConsole, eRender, IMMDeviceEnumerator, MMDeviceEnumerator};
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED};

use super::{Change, Volume};

fn endpoint() -> windows::core::Result<IAudioEndpointVolume> {
    unsafe {
        // Already initialized on this thread is fine; the blocking pool keeps its threads.
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        devices.GetDefaultAudioEndpoint(eRender, eConsole)?.Activate(CLSCTX_ALL, None)
    }
}

pub fn read() -> Result<Volume, String> {
    let read = || -> windows::core::Result<Volume> {
        let endpoint = endpoint()?;
        let level = unsafe { endpoint.GetMasterVolumeLevelScalar() }?;
        Ok(Volume { level: (level * 100.0).round() as u8, muted: unsafe { endpoint.GetMute() }?.as_bool() })
    };
    read().map_err(|error| error.to_string())
}

pub fn apply(change: Change) -> Result<(), String> {
    let apply = || -> windows::core::Result<()> {
        let endpoint = endpoint()?;
        if let Some(level) = change.level {
            unsafe { endpoint.SetMasterVolumeLevelScalar(f32::from(level) / 100.0, std::ptr::null()) }?;
        }
        if let Some(muted) = change.muted {
            unsafe { endpoint.SetMute(muted, std::ptr::null()) }?;
        }
        Ok(())
    };
    apply().map_err(|error| error.to_string())
}
