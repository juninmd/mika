//! Regras ortográficas: uma palavra em minúsculas → fonemas. Uma função por família de letras.

use super::lexicon;
use super::syllable::{is_vowel, nuclei, stressed, u_after_velar};

/// O que a escrita não decide sozinha, resolvido antes das regras.
pub(super) struct Hints {
    pub open: bool,
    pub x: Option<&'static str>,
}

struct Word {
    chars: Vec<char>,
    nuclei: Vec<usize>,
    stress: usize,
    hints: Hints,
    speaks_u: bool,
}

impl Word {
    fn at(&self, index: usize) -> char {
        self.chars.get(index).copied().unwrap_or(' ')
    }

    fn before(&self, index: usize) -> char {
        index.checked_sub(1).map_or(' ', |i| self.at(i))
    }

    fn stressed_at(&self) -> usize {
        self.nuclei[self.stress]
    }

    /// Vogal átona da última sílaba, sozinha ou com `s`: a que enfraquece ("gatos", "leite").
    fn is_weak_ending(&self, at: usize) -> bool {
        let rest = &self.chars[at + 1..];
        at > self.stressed_at() && (rest.is_empty() || rest == ['s'])
    }

    /// `m`/`n` que fecha a sílaba e nasaliza a vogal anterior, em vez de abrir a próxima.
    fn is_nasal_coda(&self, at: usize) -> bool {
        matches!(self.at(at), 'm' | 'n') && !is_vowel(self.at(at + 1)) && !(self.at(at) == 'n' && self.at(at + 1) == 'h')
    }
}

pub(super) fn pronounce(word: &str) -> String {
    if let Some(sound) = lexicon::fixed(word) {
        return sound.to_string();
    }
    if !word.chars().any(is_vowel) {
        return word.chars().filter_map(lexicon::letter_name).collect::<Vec<_>>().join(" ");
    }
    apply_rules(word, Hints { open: lexicon::is_open(word), x: lexicon::x_sound(word) })
}

pub(super) fn apply_rules(word: &str, hints: Hints) -> String {
    let chars: Vec<char> = word.chars().collect();
    let nuclei = nuclei(&chars);
    if nuclei.is_empty() {
        return String::new();
    }
    let stress = stressed(&chars, &nuclei);
    let word = Word { speaks_u: lexicon::speaks_the_u(word), chars, nuclei, stress, hints };
    let mut out = String::new();
    let mut at = 0;
    while at < word.chars.len() {
        at += if word.nuclei.contains(&at) { nucleus(&word, at, &mut out) } else { consonant(&word, at, &mut out) };
    }
    out
}

fn stress_mark(word: &Word, at: usize) -> &'static str {
    match word.nuclei.iter().position(|n| *n == at) {
        Some(index) if index == word.stress => "ˈ",
        Some(0) if word.stress >= 2 => "ˌ",
        _ => "",
    }
}

/// Escreve o núcleo e o que se funde a ele (semivogal, nasal). Devolve quantas letras consumiu.
fn nucleus(word: &Word, at: usize, out: &mut String) -> usize {
    if let Some(glide) = rising_glide(word, at) {
        out.push(glide);
        return 1;
    }
    out.push_str(stress_mark(word, at));
    if let Some(used) = nasal_vowel(word, at, out) {
        return used;
    }
    out.push_str(oral_vowel(word, at));
    1 + falling_glide(word, at, out)
}

/// "histór-ia", "aquár-io": `i`/`u` átono depois da tônica, colado na vogal final.
fn rising_glide(word: &Word, at: usize) -> Option<char> {
    if at <= word.stressed_at() || !word.nuclei.contains(&(at + 1)) {
        return None;
    }
    match word.at(at) {
        'i' => Some('j'),
        'u' => Some('w'),
        _ => None,
    }
}

fn nasal_vowel(word: &Word, at: usize, out: &mut String) -> Option<usize> {
    let vowel = word.at(at);
    match (vowel, word.at(at + 1)) {
        ('ã', 'o') => return push(out, "ɐ̃ʊ̃", 2),
        ('ã', 'e' | 'i') => return push(out, "ɐ̃y", 2),
        ('õ', 'e') => return push(out, "õj", 2),
        ('ã', _) => return push(out, "ɐ̃", 1),
        ('õ', _) => return push(out, "õ", 1),
        _ => {}
    }
    if !word.is_nasal_coda(at + 1) {
        return None;
    }
    let is_last = word.at(at + 2) == ' ';
    if vowel == 'a' && word.at(at + 1) == 'm' && is_last && at > word.stressed_at() {
        return push(out, "ɐ̃ʊ̃", 2);
    }
    out.push_str(match vowel {
        'a' | 'á' | 'â' | 'à' => "ɐ̃",
        'e' | 'é' | 'ê' => "eɪ",
        'o' | 'ó' | 'ô' => "o",
        'u' | 'ú' | 'ü' => "ũ",
        _ => "i",
    });
    push(out, if matches!(word.at(at + 2), 'p' | 'b') { "m" } else { "ŋ" }, 2)
}

fn push(out: &mut String, sound: &str, used: usize) -> Option<usize> {
    out.push_str(sound);
    Some(used)
}

/// `a` tônico antes de m/n ("cama"), ou qualquer `a` antes de `nh` ("amanhã"), sai nasalizado.
fn a_is_nasalized(word: &Word, at: usize) -> bool {
    match word.at(at + 1) {
        'n' if word.at(at + 2) == 'h' => true,
        'm' | 'n' => at == word.stressed_at(),
        _ => false,
    }
}

fn oral_vowel(word: &Word, at: usize) -> &'static str {
    let is_open = at == word.stressed_at() && (word.hints.open || (word.at(at + 1) == 'l' && word.at(at + 2) == ' '));
    match word.at(at) {
        'a' | 'à' | 'á' | 'â' if a_is_nasalized(word, at) => "ɐ̃",
        'a' if word.is_weak_ending(at) => "æ",
        'e' if word.is_weak_ending(at) => "y",
        'o' if word.is_weak_ending(at) => "ʊ",
        'a' | 'à' | 'á' | 'â' => "a",
        'é' => "ɛ",
        'ó' => "ɔ",
        'e' if is_open => "ɛ",
        'o' if is_open => "ɔ",
        'e' | 'ê' => "e",
        'o' | 'ô' => "o",
        'u' | 'ú' | 'ü' => "u",
        _ => "i",
    }
}

fn falling_glide(word: &Word, at: usize, out: &mut String) -> usize {
    let next = at + 1;
    if word.nuclei.contains(&next) {
        return 0;
    }
    match word.at(next) {
        'i' | 'y' => out.push('ɪ'),
        'u' if word.at(at) == 'o' => out.push('w'),
        'u' => out.push('ʊ'),
        _ => return 0,
    }
    1
}

fn is_front(c: char) -> bool {
    "eiéíêy".contains(c)
}

fn is_voiced_consonant(c: char) -> bool {
    "bdgjlmnrvz".contains(c)
}

/// Escreve a consoante (ou o dígrafo) em `at`. Devolve quantas letras consumiu.
fn consonant(word: &Word, at: usize, out: &mut String) -> usize {
    let next = word.at(at + 1);
    let (sound, used) = match (word.at(at), next) {
        ('c' | 's', 'h') => ("ʃ", 2),
        ('p', 'h') => ("f", 2),
        ('l', 'h') => ("lj", 2),
        ('n', 'h') => ("ɲ", 2),
        ('t', 'h') => ("t", 2),
        ('s', 's') => ("s", 2),
        ('r', 'r') => ("x", 2),
        ('q', _) => ("k", 1),
        ('g', _) if is_front(next) => ("ʒ", 1),
        ('g', _) => ("ɡ", 1),
        ('c', _) if is_front(next) => ("s", 1),
        ('c' | 'k', _) => ("k", 1),
        ('ç', _) => ("s", 1),
        ('j', _) => ("ʒ", 1),
        ('ñ', _) => ("ɲ", 1),
        ('t' | 'd', _) => (dental(word, at), 1),
        ('u' | 'ü', _) => (velar_u(word, at), 1),
        ('r', _) => (rhotic(word, at), 1),
        ('s' | 'z', _) => (sibilant(word, at), 1),
        ('x', _) => (x(word, at), 1),
        ('l', _) => (lateral(word, at), 1),
        ('m' | 'n', _) if word.is_nasal_coda(at) && at > word.nuclei[0] => ("ŋ", 1),
        ('m', _) => ("m", 1),
        ('n', _) => ("n", 1),
        ('b', _) => ("b", 1),
        ('f', _) => ("f", 1),
        ('p', _) => ("p", 1),
        ('v', _) => ("v", 1),
        ('w', _) => ("w", 1),
        _ => ("", 1),
    };
    out.push_str(sound);
    used
}

/// `t`/`d` antes do som de i: "tia", "leite", "cidade".
fn dental(word: &Word, at: usize) -> &'static str {
    let next = word.at(at + 1);
    let palatal = matches!(next, 'i' | 'í' | 'y') || (next == 'e' && word.is_weak_ending(at + 1));
    match (word.at(at), palatal) {
        ('t', true) => "tʃ",
        ('t', false) => "t",
        (_, true) => "dʒ",
        _ => "d",
    }
}

/// O `u` de `qu`/`gu`: soa antes de a/o; antes de e/i só nas palavras que tinham trema.
fn velar_u(word: &Word, at: usize) -> &'static str {
    let sounds = u_after_velar(&word.chars, at) && (!is_front(word.at(at + 1)) || word.at(at) == 'ü' || word.speaks_u);
    if sounds {
        "w"
    } else {
        ""
    }
}

fn rhotic(word: &Word, at: usize) -> &'static str {
    let before = word.before(at);
    match (before, word.at(at + 1)) {
        (' ' | 'n' | 'l' | 's', _) => "x",
        (_, ' ') => "r",
        (_, next) if !is_vowel(next) => "ɾə",
        (before, _) if is_vowel(before) => "ɾ",
        _ => "r",
    }
}

fn sibilant(word: &Word, at: usize) -> &'static str {
    let next = word.at(at + 1);
    if word.at(at) == 'z' {
        return if next == ' ' { "s" } else { "z" };
    }
    if next == 'ç' || (next == 'c' && is_front(word.at(at + 2))) {
        return "";
    }
    if is_voiced_consonant(next) && at > 0 || (is_vowel(word.before(at)) && is_vowel(next)) {
        return "z";
    }
    "s"
}

fn x(word: &Word, at: usize) -> &'static str {
    let starts_with_ex = || word.before(at) == 'e' && matches!(&word.chars[..at - 1], [] | ['h'] | ['i', 'n']);
    match (at, word.at(at + 1)) {
        (0, _) => "ʃ",
        (_, ' ') => "ks",
        (_, 'c') if is_front(word.at(at + 2)) => "",
        (_, next) if !is_vowel(next) => "s",
        _ => word.hints.x.unwrap_or_else(|| if starts_with_ex() { "z" } else { "ʃ" }),
    }
}

/// `l` que fecha a sílaba vira u: "alto", "Brasil".
fn lateral(word: &Word, at: usize) -> &'static str {
    match (word.before(at), word.at(at + 1)) {
        (_, 'l') => "",
        (_, next) if is_vowel(next) => "l",
        ('u' | 'ú', _) => "w",
        (before, _) if is_vowel(before) => "ʊ",
        _ => "l",
    }
}
