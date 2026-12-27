//! `pactl` (PulseAudio, and PipeWire through its Pulse server) or `wpctl` (PipeWire alone), whichever
//! the desktop has. Fixed commands: the only thing that varies is a number from 0 to 100.

use std::process::Command;

use super::{Change, Volume};

const PULSE_SINK: &str = "@DEFAULT_SINK@";
const PIPEWIRE_SINK: &str = "@DEFAULT_AUDIO_SINK@";

fn run(program: &str, args: &[&str]) -> Result<String, String> {
    let output = Command::new(program).args(args).env("LC_ALL", "C").output().map_err(|error| format!("{program}: {error}"))?;
    if !output.status.success() {
        return Err(format!("{program}: {}", String::from_utf8_lossy(&output.stderr).trim()));
    }
    Ok(String::from_utf8_lossy(&output.stdout).into_owned())
}

/// "Volume: front-left: 39322 /  60% / -13.31 dB,   front-right: ..."
fn pulse_level(text: &str) -> Option<u8> {
    let digits = text.split('%').next()?.rsplit(|c: char| !c.is_ascii_digit()).next()?;
    digits.parse::<u32>().ok().map(|level| level.min(100) as u8)
}

/// "Volume: 0.60 [MUTED]"
fn pipewire_volume(text: &str) -> Option<Volume> {
    let level: f32 = text.split_whitespace().nth(1)?.parse().ok()?;
    Some(Volume { level: (level * 100.0).round().clamp(0.0, 100.0) as u8, muted: text.contains("[MUTED]") })
}

fn read_pulse() -> Result<Volume, String> {
    let level = run("pactl", &["get-sink-volume", PULSE_SINK])?;
    let muted = run("pactl", &["get-sink-mute", PULSE_SINK])?;
    Ok(Volume { level: pulse_level(&level).ok_or("pactl: no volume in the answer")?, muted: muted.trim().ends_with("yes") })
}

fn apply_pulse(change: Change) -> Result<(), String> {
    if let Some(level) = change.level {
        run("pactl", &["set-sink-volume", PULSE_SINK, &format!("{level}%")])?;
    }
    if let Some(muted) = change.muted {
        run("pactl", &["set-sink-mute", PULSE_SINK, if muted { "1" } else { "0" }])?;
    }
    Ok(())
}

fn read_pipewire() -> Result<Volume, String> {
    pipewire_volume(&run("wpctl", &["get-volume", PIPEWIRE_SINK])?).ok_or_else(|| "wpctl: no volume in the answer".into())
}

fn apply_pipewire(change: Change) -> Result<(), String> {
    if let Some(level) = change.level {
        run("wpctl", &["set-volume", PIPEWIRE_SINK, &format!("{level}%")])?;
    }
    if let Some(muted) = change.muted {
        run("wpctl", &["set-mute", PIPEWIRE_SINK, if muted { "1" } else { "0" }])?;
    }
    Ok(())
}

pub fn read() -> Result<Volume, String> {
    read_pulse().or_else(|pulse| read_pipewire().map_err(|pipewire| format!("{pulse}; {pipewire}")))
}

pub fn apply(change: Change) -> Result<(), String> {
    apply_pulse(change).or_else(|pulse| apply_pipewire(change).map_err(|pipewire| format!("{pulse}; {pipewire}")))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_level_pactl_prints_and_caps_an_amplified_one() {
        assert_eq!(pulse_level("Volume: front-left: 39322 /  60% / -13.31 dB,   front-right: 39322 /  60% / -13.31 dB"), Some(60));
        assert_eq!(pulse_level("Volume: mono: 98304 / 150% / 10.57 dB"), Some(100));
        assert_eq!(pulse_level("Connection refused"), None);
    }

    #[test]
    fn reads_the_level_and_the_mute_wpctl_prints() {
        assert_eq!(pipewire_volume("Volume: 0.60 [MUTED]\n"), Some(Volume { level: 60, muted: true }));
        assert_eq!(pipewire_volume("Volume: 1.00\n"), Some(Volume { level: 100, muted: false }));
        assert_eq!(pipewire_volume(""), None);
    }
}
