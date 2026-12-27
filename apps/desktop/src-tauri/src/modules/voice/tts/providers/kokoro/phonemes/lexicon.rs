//! O que a ortografia não mostra. `open-vowels.txt` e `x-sounds.txt` saem do WikiPron (Wikcionário,
//! CC BY-SA 4.0) pelo teste `regenerate_the_lexicon_from_wikipron`; as tabelas daqui são próprias.

use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;

/// Homógrafos com as duas vogais no WikiPron, em que a leitura da conversa é a aberta ("olha isso").
const OPEN_IN_SPEECH: [&str; 10] = ["forma", "interessa", "mostra", "mostre", "mostro", "olha", "olhe", "pega", "pego", "pegue"];

/// Palavras cuja vogal tônica `e`/`o`, sem acento, é aberta ("ela", "hora").
pub(super) fn is_open(word: &str) -> bool {
    static WORDS: OnceLock<HashSet<&'static str>> = OnceLock::new();
    let words = WORDS.get_or_init(|| include_str!("open-vowels.txt").lines().filter(|line| !line.starts_with('#')).collect());
    OPEN_IN_SPEECH.contains(&word) || words.contains(word) || word.strip_suffix('s').is_some_and(|singular| words.contains(singular))
}

/// O som do `x` entre vogais quando não é o da regra ("táxi" → `ks`, "próximo" → `s`).
pub(super) fn x_sound(word: &str) -> Option<&'static str> {
    static WORDS: OnceLock<HashMap<&'static str, &'static str>> = OnceLock::new();
    let words = WORDS.get_or_init(|| include_str!("x-sounds.txt").lines().filter_map(|line| line.split_once('\t')).collect());
    words.get(word).or_else(|| words.get(word.strip_suffix('s')?)).copied()
}

/// `qu`/`gu` antes de e/i com o `u` pronunciado (o trema que o Acordo de 1990 tirou).
pub(super) fn speaks_the_u(word: &str) -> bool {
    const STEMS: [&str; 14] = [
        "inquent", "tranquil", "frequen", "sequen", "sequên", "consequ", "delinqu", "eloqu", "aguent", "linguiç", "lingui", "ngue", "pinguim", "ensangu",
    ];
    // "sangue", "mangue", "jegue": o `u` é mudo; só "bilíngue"/"trilíngue" terminam em `ngue` sonoro.
    STEMS.iter().any(|stem| word.contains(stem) && (*stem != "ngue" || word.contains("língue")))
}

/// Palavras átonas (artigos, preposições, pronomes) e estrangeiras comuns na conversa.
pub(super) fn fixed(word: &str) -> Option<&'static str> {
    Some(match word {
        "a" | "à" => "a",
        "as" | "às" => "as",
        "o" => "ʊ",
        "os" => "ʊs",
        "e" => "i",
        "de" => "dʒy",
        "do" => "dʊ",
        "dos" => "dʊs",
        "no" => "nʊ",
        "nos" => "nʊs",
        "da" => "da",
        "das" => "das",
        "na" => "na",
        "nas" => "nas",
        "que" => "ky",
        "se" => "sy",
        "me" => "my",
        "te" => "tʃy",
        "lhe" => "ljy",
        "em" => "eɪŋ",
        "com" => "koŋ",
        "por" => "por",
        "ou" => "ow",
        "um" => "ũŋ",
        "uma" => "ˌumæ",
        "para" => "pˌaɾæ",
        "muito" => "mwˈiŋtʊ",
        "muita" => "mwˈiŋtæ",
        "muitos" => "mwˈiŋtʊs",
        "muitas" => "mwˈiŋtæs",
        "chat" => "ʃˈɛtʃy",
        "game" => "ɡˈeɪmy",
        "games" => "ɡˈeɪmys",
        "internet" => "ˌiŋteɾənˈɛtʃy",
        "mouse" => "mˈaʊzy",
        "online" => "oŋlˈaɪny",
        "site" => "sˈaɪtʃy",
        "whatsapp" => "wˌatzˈapy",
        "youtube" => "jˌutʃˈuby",
        _ => return None,
    })
}

/// Nome da letra, para siglas sem vogal ("HTTP").
pub(super) fn letter_name(letter: char) -> Option<&'static str> {
    Some(match letter {
        'b' => "bˈe",
        'c' | 'ç' => "sˈe",
        'd' => "dˈe",
        'f' => "ˈɛfy",
        'g' => "ʒˈe",
        'h' => "aɡˈa",
        'j' => "ʒˈɔtæ",
        'k' => "kˈa",
        'l' => "ˈɛly",
        'm' => "ˈeɪmy",
        'n' => "ˈeɪny",
        'p' => "pˈe",
        'q' => "kˈe",
        'r' => "ˈɛxy",
        's' => "ˈɛsy",
        't' => "tˈe",
        'v' => "vˈe",
        'w' => "dˈabljʊ",
        'x' => "ʃˈis",
        'z' => "zˈe",
        _ => return None,
    })
}

#[cfg(test)]
mod tests {
    use super::super::letters::{apply_rules, Hints};
    use std::collections::{BTreeMap, BTreeSet};

    const X_SOUNDS: [&str; 3] = ["ks", "s", "z"];

    /// Vogais médias, `a` e sibilantes: o suficiente para dizer qual leitura das regras o WikiPron ouviu.
    /// `i`/`u` ficam fora porque cada fonte escreve os ditongos e as átonas finais de um jeito.
    fn skeleton(sounds: &str) -> String {
        let plain = sounds.replace(['ɐ', 'æ'], "a").replace('ẽ', "e").replace('õ', "o");
        plain.chars().filter(|c| "aɛeɔokszʃ".contains(*c)).collect()
    }

    fn write(name: &str, lines: Vec<String>) {
        let header = "# Derived from WikiPron por_latn_bz_broad.tsv (Wiktionary contributors), CC BY-SA 4.0.\n";
        let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("src/modules/voice/tts/providers/kokoro/phonemes").join(name);
        std::fs::write(path, format!("{header}{}\n", lines.join("\n"))).unwrap();
    }

    /// Ferramenta, não prova: regrava os dois arquivos a partir do TSV do WikiPron. Homógrafo com as duas
    /// vogais ("gosto") fica fora: vale a leitura fechada, a do substantivo.
    ///   MIKA_WIKIPRON=/caminho/por_latn_bz_broad.tsv cargo test --lib regenerate_the_lexicon -- --ignored
    #[test]
    #[ignore = "precisa do TSV do WikiPron em MIKA_WIKIPRON"]
    fn regenerate_the_lexicon_from_wikipron() {
        let tsv = std::fs::read_to_string(std::env::var("MIKA_WIKIPRON").unwrap()).unwrap();
        let mut heard: BTreeMap<&str, BTreeSet<String>> = BTreeMap::new();
        for (word, sounds) in tsv.lines().filter_map(|line| line.split_once('\t')) {
            if word.chars().all(|c| c.is_alphabetic() && c.is_lowercase()) {
                heard.entry(word).or_default().insert(skeleton(sounds));
            }
        }
        // As duas leituras da vogal tônica, com o `x` da regra ou forçado.
        let read = |word: &str, x| [false, true].map(|open| skeleton(&apply_rules(word, Hints { open, x })));
        let (mut open, mut xs) = (BTreeSet::new(), Vec::new());
        for (word, sounds) in &heard {
            let [closed_vowel, open_vowel] = read(word, None);
            if sounds.contains(&open_vowel) && !sounds.contains(&closed_vowel) {
                open.insert(*word);
            }
            let heard_as = |x| read(word, x).iter().any(|reading| sounds.contains(reading));
            if word.contains('x') && !heard_as(None) {
                let sound = X_SOUNDS.into_iter().find(|sound| heard_as(Some(*sound)));
                xs.extend(sound.map(|sound| format!("{word}\t{sound}")));
            }
        }
        let singular = |word: &str| word.strip_suffix('s').is_some_and(|w| open.contains(w));
        write("open-vowels.txt", open.iter().filter(|word| !singular(word)).map(|word| word.to_string()).collect());
        write("x-sounds.txt", xs);
    }
}
