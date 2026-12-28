//! PipeWire: a capture stream on the monitor of the default output, which follows the output when the owner
//! changes it. PipeWire converts to 16 kHz by itself, but not to mono: a one-channel stream gets the left side
//! only, so both sides come in and are mixed here.

use std::cell::RefCell;
use std::rc::Rc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use pipewire as pw;
use pw::spa::param::audio::{AudioFormat, AudioInfoRaw};
use pw::spa::param::ParamType;
use pw::spa::pod::{serialize::PodSerializer, Object, Pod, Value};
use pw::spa::utils::{Direction, SpaTypes};
use pw::stream::{Stream, StreamBox, StreamFlags, StreamState};

use super::resample::Resampler;

pub(super) const LEAVES_MIKA_OUT: bool = false;
const CHANNELS: usize = 2;
const STEP: Duration = Duration::from_millis(200);

fn failed(error: impl std::fmt::Display) -> String {
    format!("PipeWire does not give the computer's sound: {error}")
}

fn wanted_format() -> Result<Vec<u8>, String> {
    let mut info = AudioInfoRaw::new();
    info.set_format(AudioFormat::F32LE);
    info.set_rate(super::SAMPLE_RATE as u32);
    info.set_channels(CHANNELS as u32);
    let mut position = [0; pw::spa::param::audio::MAX_CHANNELS];
    position[..CHANNELS].copy_from_slice(&[pw::spa::sys::SPA_AUDIO_CHANNEL_FL, pw::spa::sys::SPA_AUDIO_CHANNEL_FR]);
    info.set_position(position);
    let object = Object { type_: SpaTypes::ObjectParamFormat.as_raw(), id: ParamType::EnumFormat.as_raw(), properties: info.into() };
    let (cursor, _) = PodSerializer::serialize(std::io::Cursor::new(Vec::new()), &Value::Object(object)).map_err(failed)?;
    Ok(cursor.into_inner())
}

fn read(stream: &Stream, mut on_audio: impl FnMut(&[f32])) {
    let Some(mut buffer) = stream.dequeue_buffer() else { return };
    let Some(data) = buffer.datas_mut().first_mut() else { return };
    let (start, size) = (data.chunk().offset() as usize, data.chunk().size() as usize);
    if let Some(bytes) = data.data().and_then(|bytes| bytes.get(start..start + size)) {
        let samples: Vec<f32> = bytes.chunks_exact(4).map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]])).collect();
        on_audio(&samples);
    }
}

/// Blocks until `stop`.
pub(super) fn record(stop: &AtomicBool, opened: impl FnOnce(), mut on_audio: impl FnMut(&[f32]) + 'static) -> Result<(), String> {
    pw::init();
    let main_loop = pw::main_loop::MainLoopRc::new(None).map_err(failed)?;
    let context = pw::context::ContextRc::new(&main_loop, None).map_err(failed)?;
    let core = context.connect_rc(None).map_err(failed)?;
    let broken: Rc<RefCell<Option<String>>> = Rc::default();

    let on_core_error = Rc::clone(&broken);
    let _core = core
        .add_listener_local()
        .error(move |_, _, _, message| *on_core_error.borrow_mut() = Some(message.to_string()))
        .register();
    let properties = pw::properties::properties! {
        *pw::keys::MEDIA_TYPE => "Audio",
        *pw::keys::MEDIA_CATEGORY => "Capture",
        *pw::keys::MEDIA_ROLE => "Accessibility",
        *pw::keys::STREAM_CAPTURE_SINK => "true",
    };
    let stream = StreamBox::new(&core, "mika-computer-audio", properties).map_err(failed)?;
    let mut mix = Resampler::new(super::SAMPLE_RATE as u32, CHANNELS);
    let on_state = Rc::clone(&broken);
    let _stream = stream
        .add_local_listener::<()>()
        .state_changed(move |_, (), _, state| {
            if let StreamState::Error(error) = state {
                *on_state.borrow_mut() = Some(error);
            }
        })
        .process(move |stream, ()| read(stream, |both_sides| on_audio(&mix.feed(both_sides))))
        .register()
        .map_err(failed)?;
    let format = wanted_format()?;
    let mut params = [Pod::from_bytes(&format).ok_or("PipeWire refused the sound format")?];
    stream.connect(Direction::Input, None, StreamFlags::AUTOCONNECT | StreamFlags::MAP_BUFFERS, &mut params).map_err(failed)?;

    opened();
    while !stop.load(Ordering::Relaxed) {
        main_loop.loop_().iterate(pw::loop_::Timeout::Finite(STEP));
        if let Some(error) = broken.borrow_mut().take() {
            return Err(failed(error));
        }
    }
    Ok(())
}
