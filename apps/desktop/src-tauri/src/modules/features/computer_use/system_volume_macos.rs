//! Core Audio's "virtual main volume" of the default output: the slider of the menu bar, also on
//! devices that only have a volume per channel.

use std::ffi::c_void;
use std::mem::size_of;
use std::ptr::{null, NonNull};

use objc2_core_audio::{
    kAudioDevicePropertyMute, kAudioObjectPropertyScopeOutput, kAudioHardwarePropertyDefaultOutputDevice, kAudioObjectPropertyElementMain,
    kAudioObjectPropertyScopeGlobal, kAudioObjectSystemObject, AudioObjectGetPropertyData, AudioObjectID, AudioObjectPropertyAddress,
    AudioObjectSetPropertyData,
};

use super::{Change, Volume};

/// `kAudioHardwareServiceDeviceProperty_VirtualMainVolume`, which only AudioToolbox's header names.
const VIRTUAL_MAIN_VOLUME: u32 = u32::from_be_bytes(*b"vmvc");

fn address(selector: u32, scope: u32) -> AudioObjectPropertyAddress {
    AudioObjectPropertyAddress { mSelector: selector, mScope: scope, mElement: kAudioObjectPropertyElementMain }
}

fn get<T: Default>(object: AudioObjectID, selector: u32, scope: u32) -> Result<T, String> {
    let (mut address, mut size, mut value) = (address(selector, scope), size_of::<T>() as u32, T::default());
    // SAFETY: every pointer is to a local that outlives the call, and `size` is the size of `value`.
    let status = unsafe {
        AudioObjectGetPropertyData(object, NonNull::from(&mut address), 0, null(), NonNull::from(&mut size), NonNull::from(&mut value).cast::<c_void>())
    };
    if status == 0 { Ok(value) } else { Err(format!("this sound output has no volume control (Core Audio {status})")) }
}

fn set<T>(object: AudioObjectID, selector: u32, mut value: T) -> Result<(), String> {
    let mut address = address(selector, kAudioObjectPropertyScopeOutput);
    // SAFETY: as in `get`; Core Audio copies the value before returning.
    let status = unsafe {
        AudioObjectSetPropertyData(object, NonNull::from(&mut address), 0, null(), size_of::<T>() as u32, NonNull::from(&mut value).cast::<c_void>())
    };
    if status == 0 { Ok(()) } else { Err(format!("this sound output refused the change (Core Audio {status})")) }
}

fn output() -> Result<AudioObjectID, String> {
    match get::<AudioObjectID>(kAudioObjectSystemObject as AudioObjectID, kAudioHardwarePropertyDefaultOutputDevice, kAudioObjectPropertyScopeGlobal)? {
        0 => Err("there is no sound output".into()),
        device => Ok(device),
    }
}

pub fn read() -> Result<Volume, String> {
    let device = output()?;
    let level: f32 = get(device, VIRTUAL_MAIN_VOLUME, kAudioObjectPropertyScopeOutput)?;
    // Some outputs have a volume and no mute.
    let muted: u32 = get(device, kAudioDevicePropertyMute, kAudioObjectPropertyScopeOutput).unwrap_or(0);
    Ok(Volume { level: (level * 100.0).round().clamp(0.0, 100.0) as u8, muted: muted != 0 })
}

pub fn apply(change: Change) -> Result<(), String> {
    let device = output()?;
    if let Some(level) = change.level {
        set(device, VIRTUAL_MAIN_VOLUME, f32::from(level) / 100.0)?;
    }
    if let Some(muted) = change.muted {
        set(device, kAudioDevicePropertyMute, u32::from(muted))?;
    }
    Ok(())
}
