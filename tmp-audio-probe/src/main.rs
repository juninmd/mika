pub const SAMPLE_RATE: usize = 16_000;
#[path = "../../apps/desktop/src-tauri/src/modules/voice/computer_audio/resample.rs"]
mod resample;
#[cfg(windows)]
#[path = "../../apps/desktop/src-tauri/src/modules/voice/computer_audio/capture_windows.rs"]
mod capture;
#[cfg(target_os = "macos")]
#[path = "../../apps/desktop/src-tauri/src/modules/voice/computer_audio/capture_macos.rs"]
mod capture;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

fn main() {
    let stop = Arc::new(AtomicBool::new(false));
    let kept = Arc::new(Mutex::new(Vec::new()));
    let (s, k) = (stop.clone(), kept.clone());
    let worker = std::thread::spawn(move || capture::record(&s, move |b| k.lock().unwrap().extend_from_slice(b)));
    std::thread::sleep(Duration::from_secs(12));
    stop.store(true, Ordering::Relaxed);
    println!("leaves mika out: {} result: {:?}", capture::LEAVES_MIKA_OUT, worker.join().unwrap());
    let kept = kept.lock().unwrap();
    println!("samples {} ({:.1} s) peak {}", kept.len(), kept.len() as f32 / 16_000.0, kept.iter().fold(0f32, |a, s| a.max(s.abs())));
    let spec = hound::WavSpec { channels: 1, sample_rate: 16_000, bits_per_sample: 16, sample_format: hound::SampleFormat::Int };
    let mut wav = hound::WavWriter::create("heard.wav", spec).unwrap();
    for s in kept.iter() { wav.write_sample((s * 32767.0) as i16).unwrap(); }
}
