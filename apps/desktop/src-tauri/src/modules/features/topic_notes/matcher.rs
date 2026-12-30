//! Which notes a conversation calls for. Case and accents do not count and a keyword is a whole word
//! ("arco" does not fire on "barco"), except in scripts written without spaces.

use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};

use regex::{Regex, RegexBuilder};

use crate::modules::memory::text::strip_diacritics;

use super::model::Note;

const REGEX_SIZE_LIMIT: usize = 256 * 1024;
const REGEX_CACHE: usize = 512;

/// What is being talked about, from the most to the least telling.
pub(super) struct Topic {
    message: Folded,
    around: Folded,
}

struct Folded {
    raw: String,
    plain: String,
}

impl Folded {
    fn new(raw: String) -> Self {
        Self { plain: fold(&raw), raw }
    }
}

impl Topic {
    /// `around`: the last lines of the conversation, the game that is running, the window in front.
    pub fn new(message: &str, around: &[String]) -> Self {
        Self { message: Folded::new(message.to_string()), around: Folded::new(around.join("\n")) }
    }
}

/// The notes to bring, best first: the ones that are always there, the ones the message itself names, then
/// the ones only the surroundings name. Ties keep the order of the list.
pub(super) fn pick<'a>(notes: &'a [Note], topic: &Topic, character: &str) -> Vec<&'a Note> {
    let mut picked: Vec<(u8, &Note)> = notes
        .iter()
        .filter(|note| note.enabled && belongs_to(note, character))
        .filter_map(|note| Some((rank(note, topic)?, note)))
        .collect();
    picked.sort_by_key(|(rank, _)| *rank);
    picked.into_iter().map(|(_, note)| note).collect()
}

pub(super) fn belongs_to(note: &Note, character: &str) -> bool {
    note.character.as_deref().is_none_or(|owner| fold(owner) == fold(character))
}

fn rank(note: &Note, topic: &Topic) -> Option<u8> {
    if note.always {
        return Some(0);
    }
    let everywhere = |keys: &[String]| keys.iter().any(|key| found(key, &topic.message) || found(key, &topic.around));
    if !note.also_keys.is_empty() && !everywhere(&note.also_keys) {
        return None;
    }
    if note.keys.iter().any(|key| found(key, &topic.message)) {
        return Some(1);
    }
    note.keys.iter().any(|key| found(key, &topic.around)).then_some(2)
}

fn found(key: &str, text: &Folded) -> bool {
    match as_regex(key) {
        Some(pattern) => pattern.is_some_and(|pattern| pattern.is_match(&text.raw)),
        None => has_words(&text.plain, &fold(key)),
    }
}

fn fold(text: &str) -> String {
    strip_diacritics(&text.to_lowercase()).split_whitespace().collect::<Vec<_>>().join(" ")
}

fn has_words(text: &str, key: &str) -> bool {
    if key.is_empty() {
        return false;
    }
    let glued = |outside: Option<char>, edge: Option<char>| outside.is_some_and(in_a_word) && edge.is_some_and(in_a_word);
    text.match_indices(key).any(|(at, _)| {
        !glued(text[..at].chars().next_back(), key.chars().next()) && !glued(text[at + key.len()..].chars().next(), key.chars().next_back())
    })
}

/// Chinese and Japanese put no space between words, so nothing there counts as "inside a word".
fn in_a_word(c: char) -> bool {
    c.is_alphanumeric() && !matches!(c, '\u{3040}'..='\u{30ff}' | '\u{3400}'..='\u{9fff}' | '\u{f900}'..='\u{faff}')
}

/// Whether a keyword can ever match: a `/pattern/` has to compile.
pub(crate) fn usable_key(key: &str) -> bool {
    as_regex(key).is_none_or(|pattern| pattern.is_some())
}

/// `None` for a plain keyword; `Some(None)` for a `/pattern/` that does not compile.
fn as_regex(key: &str) -> Option<Option<Regex>> {
    let (body, flags) = key.strip_prefix('/')?.rsplit_once('/')?;
    if body.is_empty() || !flags.chars().all(|flag| "gimsuy".contains(flag)) {
        return None;
    }
    static CACHE: OnceLock<Mutex<HashMap<String, Option<Regex>>>> = OnceLock::new();
    let mut cache = CACHE.get_or_init(Mutex::default).lock().unwrap_or_else(|e| e.into_inner());
    if cache.len() >= REGEX_CACHE {
        cache.clear();
    }
    let compile = || {
        RegexBuilder::new(body)
            .case_insensitive(flags.contains('i'))
            .multi_line(flags.contains('m'))
            .dot_matches_new_line(flags.contains('s'))
            .size_limit(REGEX_SIZE_LIMIT)
            .build()
            .ok()
    };
    Some(cache.entry(key.to_string()).or_insert_with(compile).clone())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn note(title: &str, keys: &[&str]) -> Note {
        Note {
            id: title.into(),
            title: title.into(),
            keys: keys.iter().map(|k| k.to_string()).collect(),
            also_keys: Vec::new(),
            content: "x".into(),
            always: false,
            enabled: true,
            character: None,
            updated_at: 0,
        }
    }

    fn titles(notes: &[Note], message: &str, around: &[&str]) -> Vec<String> {
        let around: Vec<String> = around.iter().map(|s| s.to_string()).collect();
        pick(notes, &Topic::new(message, &around), "Mika").into_iter().map(|n| n.title.clone()).collect()
    }

    #[test]
    fn a_keyword_is_a_whole_word_and_ignores_case_and_accents() {
        let notes = [note("arco", &["arco"]), note("cafe", &["Café da manhã"]), note("cpp", &["C++"])];
        assert_eq!(titles(&notes, "comprei um ARCO, e agora?", &[]), ["arco"]);
        assert!(titles(&notes, "o barco virou", &[]).is_empty());
        assert_eq!(titles(&notes, "bora de cafe da  manha", &[]), ["cafe"]);
        assert_eq!(titles(&notes, "meu C++ não compila", &[]), ["cpp"]);
        assert!(titles(&notes, "", &[]).is_empty());
    }

    #[test]
    fn a_keyword_works_in_a_script_without_spaces() {
        let notes = [note("ja", &["東京"]), note("ko", &["서울"])];
        assert_eq!(titles(&notes, "明日は東京に行く", &[]), ["ja"]);
        assert_eq!(titles(&notes, "서울 갈래?", &[]), ["ko"]);
    }

    #[test]
    fn what_the_message_names_comes_before_what_is_only_around_it() {
        let mut fixed = note("sempre", &[]);
        fixed.always = true;
        let notes = [note("jogo", &["Elden Ring"]), note("piada", &["capivara"]), fixed];
        assert_eq!(titles(&notes, "lembra da capivara?", &["ELDEN RING™"]), ["sempre", "piada", "jogo"]);
    }

    #[test]
    fn a_second_condition_and_the_owner_hold_a_note_back() {
        let mut boss = note("boss", &["Malenia"]);
        boss.also_keys = vec!["Elden Ring".into()];
        assert!(titles(&[boss.clone()], "a Malenia me ligou", &[]).is_empty());
        assert_eq!(titles(&[boss.clone()], "a Malenia me matou", &["Elden Ring"]), ["boss"]);

        let mut hers = note("dela", &["reino"]);
        hers.character = Some("Áurea".into());
        assert!(titles(&[hers.clone()], "fala do reino", &[]).is_empty());
        assert_eq!(pick(&[hers], &Topic::new("fala do reino", &[]), "aurea").len(), 1);

        let mut off = note("off", &["reino"]);
        off.enabled = false;
        assert!(titles(&[off], "fala do reino", &[]).is_empty());
    }

    #[test]
    fn a_pattern_between_slashes_is_a_regular_expression() {
        let notes = [note("fase", &[r"/fase \d+/i"])];
        assert_eq!(titles(&notes, "travei na FASE 12", &[]), ["fase"]);
        assert!(titles(&notes, "que fase", &[]).is_empty());
        assert!(!usable_key("/(aberto/"));
        assert!(!usable_key("/(?=olha)frente/"), "lookahead does not exist in this engine");
        assert!(usable_key("/home/ana"), "a path is a plain keyword");
        assert_eq!(titles(&[note("caminho", &["/home/ana"])], "abre /home/ana aí", &[]), ["caminho"]);
    }
}
