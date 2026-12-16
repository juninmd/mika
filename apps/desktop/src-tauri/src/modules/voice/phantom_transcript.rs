//! Drops transcripts made only of sung interjections ("Yeah.", "oh oh", "la la la") before they
//! become a user turn. Music with vocals passes every VAD here (it is voiced, periodic and low-band,
//! just like speech), and the STT then writes down the chorus; the Mika answered "Yeah." as if the
//! user had said it. Instrumental music already comes back empty from Nemotron, so the leak is lexical.

/// Vocalizations with no meaning in any language this app speaks: nobody sends these alone to the Mika.
const VOCALIZATIONS: &[&str] = &[
    "ah", "aah", "ahh", "oh", "ooh", "oo", "uh", "uhh", "hm", "hmm", "mm", "mmm", "la", "na", "da", "uou", "uau", "wo",
    "woo", "whoa", "woah", "ay", "ayy", "uhu",
];

/// English words songs repeat; a real reply only when the user speaks English.
const ENGLISH_SONG_WORDS: &[&str] = &["yeah", "yeh", "yah", "ya", "yea", "hey", "baby"];

fn is_english(language: Option<&str>) -> bool {
    language.is_some_and(|l| l.trim().to_lowercase().starts_with("en"))
}

fn normalize(text: &str) -> String {
    let kept: String = text
        .to_lowercase()
        .chars()
        .map(|c| if c.is_alphanumeric() { c } else { ' ' })
        .collect();
    kept.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// True when every word is a sung interjection; `language` is the STT language the turn was decoded in.
fn is_phantom_transcript(text: &str, language: Option<&str>) -> bool {
    let normalized = normalize(text);
    let english = is_english(language);
    !normalized.is_empty()
        && normalized
            .split(' ')
            .all(|w| VOCALIZATIONS.contains(&w) || (!english && ENGLISH_SONG_WORDS.contains(&w)))
}

/// The transcript as a user turn, or `None` for a sung chorus (logged so a dropped reply can be traced).
pub(super) fn spoken(text: String, language: Option<&str>) -> Option<String> {
    if !is_phantom_transcript(&text, language) {
        return Some(text);
    }
    log::info!("[STT] só interjeição cantada (\"{text}\"), música de fundo — não vira turno");
    None
}

#[cfg(test)]
mod tests {
    use super::is_phantom_transcript;

    #[test]
    fn a_sung_yeah_is_not_a_portuguese_turn() {
        // The reported case: background music became "Yeah." in the user's history.
        for heard in ["Yeah.", "yeah yeah", "Oh, yeah!", "Hey baby", "la la la", "Uh-oh", "Hmm..."] {
            assert!(is_phantom_transcript(heard, Some("pt")), "{heard:?} should be dropped");
        }
    }

    #[test]
    fn real_speech_with_an_interjection_still_goes_through() {
        for heard in ["Oh, abre o Spotify", "yeah, gostei dessa", "Oi", "é", "sim", "Ah tá, entendi"] {
            assert!(!is_phantom_transcript(heard, Some("pt")), "{heard:?} is speech");
        }
    }

    #[test]
    fn yeah_is_a_real_answer_when_the_user_speaks_english() {
        assert!(!is_phantom_transcript("Yeah.", Some("en")));
        assert!(!is_phantom_transcript("Hey", Some("en-US")));
        assert!(is_phantom_transcript("ooh la la", Some("en")), "pure vocalizations drop in any language");
    }

    #[test]
    fn empty_or_punctuation_only_is_left_to_the_too_short_guard() {
        assert!(!is_phantom_transcript("", Some("pt")));
        assert!(!is_phantom_transcript("...", Some("pt")));
    }
}
