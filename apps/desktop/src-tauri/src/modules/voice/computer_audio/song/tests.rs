use std::path::Path;

use super::*;

const SONG: Tempo = Tempo { bpm: 120.0, since_beat: Duration::from_millis(100) };

fn fixture(name: &str) -> Vec<f32> {
    let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../e2e/fixtures/voice").join(name);
    let mut reader = hound::WavReader::open(&path).unwrap_or_else(|e| panic!("{path:?}: {e}"));
    reader.samples::<i16>().map(|s| f32::from(s.unwrap()) / 32_768.0).collect()
}

#[test]
fn a_chorus_is_a_song_and_someone_talking_is_not_even_over_music() {
    let dir = std::env::temp_dir().join(format!("mika-song-{}", std::process::id()));
    let song = |name: &str| is_song(sound_class::classify(&dir, &fixture(name)).unwrap());
    let heard = [song("music/refrao-yeah-en.wav"), song("music/refrao-fr.wav"), song("music/fala-sobre-musica.wav"), song("fala-usuario-pt-br.wav"), song("noise/fan-room-tone.wav")];
    let _ = std::fs::remove_dir_all(&dir);
    assert_eq!(heard, [true, true, false, false, false]);
}

/// The analysis takes a moment: the beat is told as of when it is published, not as of when it was heard.
#[test]
fn a_song_repeats_every_tick_with_the_time_since_its_beat() {
    let (mut dance, heard) = (Dance::default(), Instant::now());
    for _ in 0..2 {
        let told = dance.hear(Sound::Song(Some(SONG), heard), heard + Duration::from_millis(40)).unwrap();
        assert_eq!(told, json!({ "playing": true, "bpm": 120.0, "sinceBeatMs": 140 }));
    }
    assert_eq!(dance.hear(Sound::Song(None, heard), heard).unwrap()["bpm"], Value::Null, "a song without a clear beat is still a song");
}

#[test]
fn one_doubt_does_not_end_the_song_and_the_end_is_told_once() {
    let (mut dance, now) = (Dance::default(), Instant::now());
    assert_eq!(dance.hear(Sound::NotMusic, now), None, "nothing was on");
    dance.hear(Sound::Song(Some(SONG), now), now);
    assert_eq!(dance.hear(Sound::NotMusic, now), None, "a bridge");
    dance.hear(Sound::Song(Some(SONG), now), now);
    assert_eq!(dance.hear(Sound::NotMusic, now), None);
    assert_eq!(dance.hear(Sound::NotMusic, now).unwrap()["playing"], false);
    assert_eq!(dance.hear(Sound::NotMusic, now), None);
}

#[test]
fn a_paused_player_stops_her_at_once() {
    let (mut dance, now) = (Dance::default(), Instant::now());
    dance.hear(Sound::Song(None, now), now);
    assert_eq!(dance.hear(Sound::Nothing, now).unwrap()["playing"], false);
    assert_eq!(dance.hear(Sound::Nothing, now), None);
}
