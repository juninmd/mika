//! Core Audio process tap (macOS 14.2 and later): a mono mix of what every program plays, whatever the output
//! device. The system asks the owner once (`NSAudioCaptureUsageDescription`); refused, it delivers silence.
//!
//! The app also runs on older systems, which do not have the two functions below: linked the usual way they
//! would keep it from even opening there, so they are looked up when the owner turns this on.

use std::ffi::{c_void, CStr};
use std::mem::{size_of, transmute};
use std::ptr::{null, NonNull};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{channel, RecvTimeoutError, Sender};
use std::time::{Duration, Instant};

use objc2::rc::Retained;
use objc2::runtime::AnyClass;
use objc2::AnyThread;
use objc2_core_audio::{
    kAudioAggregateDeviceIsPrivateKey, kAudioAggregateDeviceNameKey, kAudioAggregateDeviceTapAutoStartKey, kAudioAggregateDeviceTapListKey,
    kAudioAggregateDeviceUIDKey, kAudioObjectPropertyElementMain, kAudioObjectPropertyScopeGlobal, kAudioSubTapUIDKey, kAudioTapPropertyFormat,
    AudioDeviceCreateIOProcID, AudioDeviceDestroyIOProcID, AudioDeviceIOProcID, AudioDeviceStart, AudioDeviceStop, AudioHardwareCreateAggregateDevice,
    AudioHardwareDestroyAggregateDevice, AudioObjectGetPropertyData, AudioObjectID, AudioObjectPropertyAddress, CATapDescription,
};
use objc2_core_audio_types::{AudioBufferList, AudioStreamBasicDescription, AudioTimeStamp};
use objc2_core_foundation::{CFArray, CFBoolean, CFDictionary, CFRetained, CFString, CFType};
use objc2_foundation::NSArray;

use super::resample::Resampler;

pub(super) const LEAVES_MIKA_OUT: bool = false;
const STEP: Duration = Duration::from_millis(200);
const FORMAT_CHECK: Duration = Duration::from_secs(1);

type CreateTap = unsafe extern "C-unwind" fn(*const CATapDescription, *mut AudioObjectID) -> i32;
type DestroyTap = unsafe extern "C-unwind" fn(AudioObjectID) -> i32;

fn check(what: &str, status: i32) -> Result<(), String> {
    if status == 0 { Ok(()) } else { Err(format!("macOS does not give the computer's sound: {what} (Core Audio {status})")) }
}

fn function(name: &CStr) -> Result<NonNull<c_void>, String> {
    // SAFETY: the name is a C string, and Core Audio, already loaded, never leaves the process.
    let found = unsafe { libc::dlsym(libc::RTLD_DEFAULT, name.as_ptr()) };
    NonNull::new(found).ok_or_else(|| "hearing the computer needs macOS 14.2 or later".to_string())
}

struct Tap {
    id: AudioObjectID,
    uid: String,
    destroy: DestroyTap,
}

impl Tap {
    fn new() -> Result<Self, String> {
        let (create, destroy) = (function(c"AudioHardwareCreateProcessTap")?, function(c"AudioHardwareDestroyProcessTap")?);
        // SAFETY: the signatures are the ones of `CoreAudio/AudioHardwareTapping.h`.
        let (create, destroy) = unsafe { (transmute::<NonNull<c_void>, CreateTap>(create), transmute::<NonNull<c_void>, DestroyTap>(destroy)) };
        if AnyClass::get(c"CATapDescription").is_none() {
            return Err("hearing the computer needs macOS 14.2 or later".into());
        }
        // SAFETY: the class exists (above), and `id` outlives the call.
        unsafe {
            let description: Retained<CATapDescription> = CATapDescription::initMonoGlobalTapButExcludeProcesses(CATapDescription::alloc(), &NSArray::new());
            description.setPrivate(true);
            let mut id: AudioObjectID = 0;
            check("the tap was refused", create(Retained::as_ptr(&description), &mut id))?;
            Ok(Self { id, uid: description.UUID().UUIDString().to_string(), destroy })
        }
    }

    fn format(&self) -> Result<AudioStreamBasicDescription, String> {
        let address = AudioObjectPropertyAddress { mSelector: kAudioTapPropertyFormat, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain };
        // SAFETY: a plain C struct of numbers.
        let mut format: AudioStreamBasicDescription = unsafe { std::mem::zeroed() };
        let mut size = size_of::<AudioStreamBasicDescription>() as u32;
        // SAFETY: every pointer is to a local that outlives the call, and `size` is the size of `format`.
        let status = unsafe { AudioObjectGetPropertyData(self.id, NonNull::from(&address), 0, null(), NonNull::from(&mut size), NonNull::from(&mut format).cast()) };
        check("the tap has no format", status)?;
        Ok(format)
    }
}

impl Drop for Tap {
    fn drop(&mut self) {
        // SAFETY: created by `new`, destroyed once.
        let _status = unsafe { (self.destroy)(self.id) };
    }
}

fn text(value: &CStr) -> CFRetained<CFString> {
    CFString::from_str(&value.to_string_lossy())
}

fn dictionary(entries: &[(&CStr, &CFType)]) -> CFRetained<CFDictionary<CFString, CFType>> {
    let keys: Vec<_> = entries.iter().map(|(key, _)| text(key)).collect();
    let keys: Vec<&CFString> = keys.iter().map(|key| &**key).collect();
    let values: Vec<&CFType> = entries.iter().map(|(_, value)| *value).collect();
    CFDictionary::from_slices(&keys, &values)
}

/// A tap is only readable through a device: this one is private to the app and has nothing else in it.
struct Device(AudioObjectID);

impl Device {
    fn new(tap: &Tap) -> Result<Self, String> {
        let yes = CFBoolean::new(true);
        let uid = CFString::from_str(&tap.uid);
        let taps = CFArray::from_retained_objects(&[dictionary(&[(kAudioSubTapUIDKey, &uid)])]);
        let (name, own_uid) = (CFString::from_static_str("Mika"), CFString::from_str(&format!("com.mika.computer-audio.{}", tap.uid)));
        let description = dictionary(&[
            (kAudioAggregateDeviceNameKey, &name),
            (kAudioAggregateDeviceUIDKey, &own_uid),
            (kAudioAggregateDeviceIsPrivateKey, yes),
            (kAudioAggregateDeviceTapAutoStartKey, yes),
            (kAudioAggregateDeviceTapListKey, taps.as_opaque()),
        ]);
        let mut id: AudioObjectID = 0;
        // SAFETY: the keys and the types of the values are the ones that `AudioHardware.h` documents.
        check("no device for the tap", unsafe { AudioHardwareCreateAggregateDevice(description.as_opaque(), NonNull::from(&mut id)) })?;
        Ok(Self(id))
    }
}

impl Drop for Device {
    fn drop(&mut self) {
        // SAFETY: created by `new`, destroyed once.
        let _status = unsafe { AudioHardwareDestroyAggregateDevice(self.0) };
    }
}

/// On Core Audio's own thread: copies the block and leaves.
unsafe extern "C-unwind" fn on_block(
    _: AudioObjectID,
    _: NonNull<AudioTimeStamp>,
    input: NonNull<AudioBufferList>,
    _: NonNull<AudioTimeStamp>,
    _: NonNull<AudioBufferList>,
    _: NonNull<AudioTimeStamp>,
    blocks: *mut c_void,
) -> i32 {
    // SAFETY: `blocks` is the sender that `Running` keeps alive until the device stopped. The mix is mono, so
    // the list has one buffer, of `mDataByteSize` bytes of f32.
    unsafe {
        let buffer = (*input.as_ptr()).mBuffers[0];
        if !buffer.mData.is_null() {
            let samples = std::slice::from_raw_parts(buffer.mData.cast::<f32>(), buffer.mDataByteSize as usize / size_of::<f32>());
            let _receiver_gone = (*blocks.cast::<Sender<Vec<f32>>>()).send(samples.to_vec());
        }
    }
    0
}

struct Running<'a> {
    device: &'a Device,
    proc_id: AudioDeviceIOProcID,
    _blocks: Box<Sender<Vec<f32>>>,
}

impl<'a> Running<'a> {
    fn start(device: &'a Device, blocks: Sender<Vec<f32>>) -> Result<Self, String> {
        let blocks = Box::new(blocks);
        let mut proc_id: AudioDeviceIOProcID = None;
        // SAFETY: the box does not move and outlives the callback (see `drop`).
        check("the device does not read", unsafe {
            AudioDeviceCreateIOProcID(device.0, Some(on_block), (&raw const *blocks).cast_mut().cast(), NonNull::from(&mut proc_id))
        })?;
        let running = Self { device, proc_id, _blocks: blocks };
        // SAFETY: `proc_id` was created just above.
        check("the device does not start", unsafe { AudioDeviceStart(device.0, proc_id) })?;
        Ok(running)
    }
}

impl Drop for Running<'_> {
    fn drop(&mut self) {
        // SAFETY: after both calls Core Audio no longer runs `on_block`, and only then is the sender dropped.
        unsafe {
            let _status = AudioDeviceStop(self.device.0, self.proc_id);
            let _status = AudioDeviceDestroyIOProcID(self.device.0, self.proc_id);
        }
    }
}

/// Blocks until `stop`. `opened` runs once the owner answered the system's question: until then `AudioDeviceStart`
/// does not return, for up to three minutes.
pub(super) fn record(stop: &AtomicBool, opened: impl FnOnce(), mut on_audio: impl FnMut(&[f32])) -> Result<(), String> {
    let tap = Tap::new()?;
    let mut format = tap.format()?;
    let device = Device::new(&tap)?;
    let mut resampler = Resampler::new(format.mSampleRate as u32, format.mChannelsPerFrame as usize);
    let (sender, blocks) = channel();
    let _running = Running::start(&device, sender)?;
    opened();
    let mut format_read_at = Instant::now();
    while !stop.load(Ordering::Relaxed) {
        // A headset that enters call mode changes the rate of the mix.
        if format_read_at.elapsed() > FORMAT_CHECK {
            let now = tap.format()?;
            if now.mSampleRate != format.mSampleRate || now.mChannelsPerFrame != format.mChannelsPerFrame {
                resampler = Resampler::new(now.mSampleRate as u32, now.mChannelsPerFrame as usize);
                format = now;
            }
            format_read_at = Instant::now();
        }
        match blocks.recv_timeout(STEP) {
            Ok(block) => on_audio(&resampler.feed(&block)),
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => return Err("macOS stopped giving the computer's sound".into()),
        }
    }
    Ok(())
}
