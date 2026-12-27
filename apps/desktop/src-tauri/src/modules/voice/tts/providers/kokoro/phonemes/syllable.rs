//! Núcleos vocálicos e sílaba tônica. O português marca com acento toda tônica fora da regra geral.

/// Um núcleo: a vogal na posição `at` da palavra (índice de `char`).
pub(super) fn is_vowel(c: char) -> bool {
    "aeiouyáàâãéêíóôõúü".contains(c)
}

fn is_weak(c: char) -> bool {
    matches!(c, 'i' | 'u' | 'y')
}

/// `u` mudo ou semivogal de `qu`/`gu` antes de outra vogal: faz parte da consoante.
pub(super) fn u_after_velar(word: &[char], at: usize) -> bool {
    matches!(word[at], 'u' | 'ü') && at > 0 && matches!(word[at - 1], 'q' | 'g') && word.get(at + 1).is_some_and(|c| is_vowel(*c))
}

/// `i`/`u` depois de vogal separa sílaba antes de `nh` ("ra-i-nha") e quando fecha com l/m/n/r/z
/// ("ru-im", "ra-iz", "a-in-da"); nos outros casos é a segunda metade do ditongo ("pai").
fn breaks_the_diphthong(word: &[char], at: usize) -> bool {
    let next = word.get(at + 1).copied();
    let after = word.get(at + 2).copied();
    match next {
        Some('n') if after == Some('h') => true,
        Some('l' | 'm' | 'n' | 'r' | 'z') => !after.is_some_and(is_vowel),
        _ => false,
    }
}

/// Posição das vogais que são núcleo de sílaba.
pub(super) fn nuclei(word: &[char]) -> Vec<usize> {
    let mut out: Vec<usize> = Vec::new();
    for at in (0..word.len()).filter(|at| is_vowel(word[*at])) {
        if u_after_velar(word, at) {
            continue;
        }
        let glued = at > 0 && out.last() == Some(&(at - 1));
        let before = if at > 0 { word[at - 1] } else { ' ' };
        let glide = glued && is_weak(word[at]) && word[at] != before && !breaks_the_diphthong(word, at) && !is_final_iu(word, at);
        let nasal_glide = glued && matches!((before, word[at]), ('ã', 'o' | 'e' | 'i') | ('õ', 'e'));
        if !glide && !nasal_glide {
            out.push(at);
        }
    }
    out
}

/// "saiu", "caiu": o `i` abre a última sílaba e o `u` é o seu ditongo.
fn is_final_iu(word: &[char], at: usize) -> bool {
    word[at] == 'i' && word.len() == at + 2 && word[at + 1] == 'u'
}

fn marked(word: &[char], nuclei: &[usize]) -> Option<usize> {
    let find = |set: &str| nuclei.iter().rposition(|at| set.contains(word[*at]));
    find("áâéêíóôú").or_else(|| find("ãõ"))
}

/// Sem acento: paroxítona se termina em a/e/o (com ou sem s), `am`, `em`, `ens`; oxítona nos demais.
fn unmarked_is_penultimate(word: &[char], last_nucleus: usize) -> bool {
    let vowel = word[last_nucleus];
    let ending: String = word[last_nucleus + 1..].iter().collect();
    match ending.as_str() {
        "" | "s" => matches!(vowel, 'a' | 'e' | 'o'),
        "m" => matches!(vowel, 'a' | 'e'),
        "ns" => vowel == 'e',
        _ => false,
    }
}

/// Índice em `nuclei` da sílaba tônica.
pub(super) fn stressed(word: &[char], nuclei: &[usize]) -> usize {
    let last = nuclei.len().saturating_sub(1);
    if let Some(at) = marked(word, nuclei) {
        return at;
    }
    match nuclei.last() {
        Some(at) if last > 0 && unmarked_is_penultimate(word, *at) => last - 1,
        _ => last,
    }
}
