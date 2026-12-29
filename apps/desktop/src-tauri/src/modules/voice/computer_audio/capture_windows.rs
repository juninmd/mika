//! WASAPI process loopback (Windows 10 2004 and later): everything the computer plays except one process and
//! its children. That process is Mika, and WebView2, which plays her voice, is her child: the owner hears her
//! over the video, and the recording has only the video. It follows the default output by itself.

use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, Ordering};

use wasapi::{AudioClient, Direction, SampleType, StreamMode, WaveFormat};

use super::resample::Resampler;

pub(super) const LEAVES_MIKA_OUT: bool = true;
const RATE: u32 = 48_000;
const CHANNELS: u16 = 2;
const STEP_MS: u32 = 200;

fn failed(error: impl std::fmt::Display) -> String {
    format!("Windows does not give the computer's sound (it needs Windows 10 version 2004 or later): {error}")
}

/// Blocks until `stop`.
pub(super) fn record(stop: &AtomicBool, opened: impl FnOnce(), mut on_audio: impl FnMut(&[f32])) -> Result<(), String> {
    windows_core_101::init_mta().map_err(failed)?;
    let include_tree = false;
    let mut client = AudioClient::new_application_loopback_client(std::process::id(), include_tree).join().map_err(failed)?;
    let format = WaveFormat::new(32, 32, SampleType::Float, RATE as usize, CHANNELS as usize, None);
    let mode = StreamMode::EventsShared { autoconvert: true, buffer_duration_hns: 0 };
    client.initialize_client(&format, Direction::Capture, mode, None).map_err(failed)?;
    let ready = client.set_get_eventhandle().map_err(failed)?;
    let capture = client.get_audiocaptureclient().map_err(failed)?;
    client.start_stream().map_err(failed)?;
    opened();

    let mut resampler = Resampler::new(RATE, CHANNELS as usize);
    let mut bytes = VecDeque::new();
    while !stop.load(Ordering::Relaxed) {
        // A timeout is a quiet computer, not an error.
        let _quiet = ready.wait_for_event(STEP_MS);
        while capture.get_next_packet_size().map_err(failed)?.unwrap_or(0) > 0 {
            capture.read_from_device_to_deque(&mut bytes).map_err(failed)?;
        }
        let samples: Vec<f32> = bytes.make_contiguous().chunks_exact(4).map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]])).collect();
        bytes.clear();
        if !samples.is_empty() {
            on_audio(&resampler.feed(&samples));
        }
    }
    client.stop_stream().map_err(failed)
}
