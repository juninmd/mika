//! Os símbolos do vocabulário do Kokoro v1.0 que [`super::phonemes`] produz, com o id do modelo
//! (`tokenizer.json` na revisão fixada em [`super::assets`]).

const SYMBOLS: [(char, i64); 46] = [
    (' ', 16),
    ('!', 5),
    (',', 3),
    ('.', 4),
    (':', 2),
    (';', 1),
    ('?', 6),
    ('a', 43),
    ('b', 44),
    ('d', 46),
    ('e', 47),
    ('f', 48),
    ('i', 51),
    ('j', 52),
    ('k', 53),
    ('l', 54),
    ('m', 55),
    ('n', 56),
    ('o', 57),
    ('p', 58),
    ('r', 60),
    ('s', 61),
    ('t', 62),
    ('u', 63),
    ('v', 64),
    ('w', 65),
    ('x', 66),
    ('y', 67),
    ('z', 68),
    ('æ', 72),
    ('ŋ', 112),
    ('ɐ', 70),
    ('ɔ', 76),
    ('ə', 83),
    ('ɛ', 86),
    ('ɡ', 92),
    ('ɪ', 102),
    ('ɲ', 114),
    ('ɾ', 125),
    ('ʃ', 131),
    ('ʊ', 135),
    ('ʒ', 147),
    ('ˈ', 156),
    ('ˌ', 157),
    ('\u{303}', 17),
    ('…', 10),
];

/// O modelo recebe o texto entre dois marcadores.
const EDGE: i64 = 0;
/// Contexto do modelo sem os dois marcadores; também é o número de estilos no arquivo da voz.
pub(super) const MAX_SYMBOLS: usize = 510;

pub(super) fn id(symbol: char) -> Option<i64> {
    SYMBOLS.iter().find(|(known, _)| *known == symbol).map(|(_, id)| *id)
}

/// `ũ`/`õ` chegam compostos: o modelo tem a vogal e o til em dois símbolos.
pub(super) fn split_tilde(phonemes: &str) -> String {
    phonemes.replace('ũ', "u\u{303}").replace('õ', "o\u{303}")
}

pub(super) fn ids(phonemes: &str) -> Vec<i64> {
    split_tilde(phonemes).chars().filter_map(id).collect()
}

pub(super) fn with_edges(ids: &[i64]) -> Vec<i64> {
    [&[EDGE], ids, &[EDGE]].concat()
}
