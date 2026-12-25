//! Porte de `apps/desktop/src/main/services/memory/social/fact-rules.ts` — dedup/contradição de
//! fatos aprendidos, usado só por [`super::fact_store::add_fact`].

use std::collections::HashSet;
use std::sync::OnceLock;

use regex::Regex;
use sha2::{Digest, Sha256};

use super::rules::normalize_text;

/// = `factContentHash`: SHA-256 do texto completo, os 16 primeiros hex chars.
pub fn fact_content_hash(text: &str) -> String {
    let digest = Sha256::digest(text.as_bytes());
    hex::encode(digest)[..16].to_string()
}

/// Palavras funcionais de 2 letras (pt/en) que não distinguem um fato de outro.
const SHORT_STOPWORDS: &[&str] = &["de", "da", "do", "em", "no", "na", "eu", "um", "os", "as", "se", "me", "to", "in", "of", "is", "at", "on", "an", "it", "ou", "ao", "ja"];

/// Artigos, conjunções e o verbo "é" de uma letra; as outras letras soltas são nome ("C", "R", "X").
const LETTER_STOPWORDS: &[&str] = &["a", "e", "i", "o", "u", "y"];

/// Depois destas palavras um número é QUANTIDADE, que muda com o tempo: "tem 3 filhos" atualiza
/// "tem 2 filhos". Em qualquer outro lugar ele faz parte do nome da coisa ("Dark Souls 2").
const COUNT_VERBS: &[&str] = &["tem", "tenho", "possui", "fez", "has", "have"];

fn distinguishes(word: &str, previous: Option<&str>) -> bool {
    if word.chars().all(|c| c.is_ascii_digit()) {
        return !word.is_empty() && !previous.is_some_and(|p| COUNT_VERBS.contains(&p));
    }
    match word.chars().count() {
        0 => false,
        1 => !LETTER_STOPWORDS.contains(&word),
        2 => !SHORT_STOPWORDS.contains(&word),
        _ => true,
    }
}

/// = `factTokens`, mas sem descartar toda palavra curta: "joga CS" e "joga R6", ou "tem Dark Souls 2" e
/// "tem Dark Souls 3", davam Jaccard 1.0 e o segundo fato apagava o primeiro.
pub fn fact_tokens(text: &str) -> HashSet<String> {
    let normalized = normalize_text(text);
    let words: Vec<&str> = normalized.split(' ').collect();
    words
        .iter()
        .enumerate()
        .filter(|(i, word)| distinguishes(word, i.checked_sub(1).map(|before| words[before])))
        .map(|(_, word)| word.to_string())
        .collect()
}

/// = `factSimilarity`: Jaccard entre os tokens de `a` e um conjunto já tokenizado.
pub fn fact_similarity(a: &str, set_b: &HashSet<String>) -> f64 {
    let set_a = fact_tokens(a);
    if set_a.is_empty() && set_b.is_empty() {
        return 1.0;
    }
    let inter = set_a.iter().filter(|w| set_b.contains(*w)).count() as f64;
    inter / (set_a.len() as f64 + set_b.len() as f64 - inter)
}

fn negation_patterns() -> &'static [Regex] {
    static PATTERNS: OnceLock<Vec<Regex>> = OnceLock::new();
    PATTERNS.get_or_init(|| {
        [
            r"\bparou de\b",
            r"\bdeixou de\b",
            r"\bnao\b",
            r"\bnunca\b",
            r"\bsaiu d[aeo]s?\b",
            r"\blargou\b",
            r"\bex\b",
            r"\bstopped\b",
            r"\bno longer\b",
            r"\bquit\b",
        ]
        .iter()
        .map(|p| Regex::new(p).expect("padrão de negação estático inválido"))
        .collect()
    })
}

fn negation_words() -> &'static HashSet<&'static str> {
    static WORDS: OnceLock<HashSet<&'static str>> = OnceLock::new();
    WORDS.get_or_init(|| {
        HashSet::from(["parou", "deixou", "nao", "nunca", "mais", "stopped", "longer", "quit", "never"])
    })
}

fn core_stopwords() -> &'static HashSet<&'static str> {
    static WORDS: OnceLock<HashSet<&'static str>> = OnceLock::new();
    WORDS.get_or_init(|| {
        HashSet::from([
            "que", "com", "para", "por", "uma", "uns", "umas", "dos", "das", "the", "and", "for", "with", "was",
            "has", "have", "ele", "ela", "esse", "essa", "este", "esta", "seu", "sua", "mas", "tem", "ser",
        ])
    })
}

const CONTRADICTION_CORE_THRESHOLD: f64 = 0.75;

pub(crate) fn has_negation(text: &str) -> bool {
    let norm = normalize_text(text);
    negation_patterns().iter().any(|p| p.is_match(&norm))
}

fn core_tokens(text: &str) -> HashSet<String> {
    fact_tokens(&normalize_text(text).replace('-', " "))
        .into_iter()
        .filter(|w| !negation_words().contains(w.as_str()) && !core_stopwords().contains(w.as_str()))
        .collect()
}

/// Mesma palavra em flexões diferentes ("joga"/"jogou", "fuma"/"fumar"): o prefixo comum cobre
/// quase tudo, faltando no máximo uma letra da menor, e nunca menos de 3. Substitui o antigo
/// `stem` (cortava 2 letras de tokens longos e mantinha tokens de 4 intactos), que fazia "joga" e
/// "jogou" parecerem palavras diferentes.
fn same_word(a: &str, b: &str) -> bool {
    if a == b {
        return true;
    }
    let common = a.chars().zip(b.chars()).take_while(|(x, y)| x == y).count();
    let shortest = a.chars().count().min(b.chars().count());
    common >= shortest.saturating_sub(1).max(3)
}

fn names_a_thing(word: &str) -> bool {
    word.chars().count() <= 2 || word.chars().all(|c| c.is_ascii_digit())
}

fn share_core(a: &str, b: &str) -> bool {
    let set_a = core_tokens(a);
    let set_b = core_tokens(b);
    if set_a.is_empty() || set_b.is_empty() {
        return false;
    }
    // Número e sigla são o NOME da coisa: "não zerou Dark Souls 3" não fala de "Dark Souls 2".
    if set_a.symmetric_difference(&set_b).filter(|w| names_a_thing(w)).count() > 1 {
        return false;
    }
    let (small, large) = if set_a.len() <= set_b.len() { (&set_a, &set_b) } else { (&set_b, &set_a) };
    let inter = small.iter().filter(|t| large.iter().any(|u| same_word(t, u))).count() as f64;
    inter / small.len() as f64 >= CONTRADICTION_CORE_THRESHOLD
}

/// Predicados que só admitem UM objeto por vez: um novo "mora em Recife" aposenta "mora em São
/// Paulo" mesmo sem nenhuma palavra de negação. "Gosta de" fica de fora de propósito (gostar de
/// duas coisas é normal).
const FUNCTIONAL_VERBS: &[&str] = &["mora", "vive", "trabalha", "nasceu", "lives", "works"];
const PLACE_PREPOSITIONS: &[&str] = &["em", "na", "no", "nas", "nos", "in", "at"];

/// "trabalha na" e "trabalha no" são o MESMO predicado: a preposição segue o gênero do objeto, e
/// comparar o texto inteiro deixava o emprego antigo valendo junto do novo. "Trabalha com" não entra.
fn functional_verb(predicate: &str) -> Option<String> {
    let normalized = normalize_text(predicate);
    let (verb, preposition) = normalized.split_once(' ')?;
    (FUNCTIONAL_VERBS.contains(&verb) && PLACE_PREPOSITIONS.contains(&preposition)).then(|| verb.to_string())
}

/// Mesmo predicado exclusivo, objetos diferentes (comparados sem acento/caixa).
pub fn functional_conflict(old_predicate: Option<&str>, old_object: Option<&str>, new_predicate: Option<&str>, new_object: Option<&str>) -> bool {
    let (Some(op), Some(oo), Some(np), Some(no)) = (old_predicate, old_object, new_predicate, new_object) else { return false };
    functional_verb(op).is_some_and(|verb| Some(verb) == functional_verb(np)) && normalize_text(oo) != normalize_text(no)
}

/// = `contradicts`: mesmo núcleo, negação divergente.
pub fn contradicts(a: &str, b: &str) -> bool {
    has_negation(a) != has_negation(b) && share_core(a, b)
}

/// Mais estrito que [`contradicts`]: um fato é a negação do OUTRO INTEIRO, nada além disso. "Gosta de
/// sorvete" nega "não gosta de sorvete", mas "gosta de sorvete de chocolate" convive com ele.
pub(crate) fn negates(a: &str, b: &str) -> bool {
    contradicts(a, b) && core_tokens(a).len() == core_tokens(b).len()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fact_content_hash_is_deterministic_and_16_hex_chars() {
        let a = fact_content_hash("gosta de rust");
        let b = fact_content_hash("gosta de rust");
        assert_eq!(a, b);
        assert_eq!(a.len(), 16);
        assert!(a.chars().all(|c| c.is_ascii_hexdigit()));
    }

    #[test]
    fn fact_content_hash_differs_for_different_text() {
        assert_ne!(fact_content_hash("a"), fact_content_hash("b"));
    }

    #[test]
    fn fact_similarity_of_identical_text_is_1() {
        let tokens = fact_tokens("gosta de programar em rust");
        assert_eq!(fact_similarity("gosta de programar em rust", &tokens), 1.0);
    }

    #[test]
    fn fact_similarity_of_unrelated_text_is_0() {
        let tokens = fact_tokens("gosta de rust");
        assert_eq!(fact_similarity("mora em sao paulo", &tokens), 0.0);
    }

    #[test]
    fn contradicts_detects_negated_restatement_of_the_same_core_fact() {
        assert!(contradicts("fuma cigarro", "parou de fumar cigarro"));
    }

    #[test]
    fn contradicts_is_false_for_unrelated_facts() {
        assert!(!contradicts("gosta de rust", "mora em sao paulo"));
    }

    #[test]
    fn contradicts_is_false_when_both_sides_agree() {
        assert!(!contradicts("fuma cigarro", "fuma cigarro todo dia"));
    }

    #[test]
    fn short_non_stopword_tokens_are_not_dropped_so_cs_and_r6_stay_different_facts() {
        let tokens = fact_tokens("joga CS");
        assert_eq!(fact_similarity("joga R6", &tokens), 1.0 / 3.0);
        assert!(!fact_tokens("gosta de rust").contains("de"), "palavra funcional curta continua fora");
    }

    /// O número faz parte do nome do jogo, mas é só quantidade depois de "tem".
    #[test]
    fn a_number_separates_titles_but_not_counts() {
        let similarity = |a: &str, b: &str| fact_similarity(a, &fact_tokens(b));
        assert!(similarity("tem Dark Souls 2", "tem Dark Souls 3") < 0.75);
        assert!(similarity("joga GTA 4", "joga GTA 5") < 0.75);
        assert!(similarity("programa em C", "programa em R") < 0.75);
        assert_eq!(similarity("tem 2 filhos", "tem 3 filhos"), 1.0);
        assert_eq!(similarity("tem 30 anos", "tem 31 anos"), 1.0);
    }

    #[test]
    fn denying_one_game_says_nothing_about_another() {
        assert!(!contradicts("joga CS", "não joga R6"));
        assert!(!contradicts("zerou Dark Souls 2", "não zerou Dark Souls 3"));
        assert!(contradicts("joga CS", "não joga CS"));
    }

    #[test]
    fn negates_needs_the_whole_fact_not_a_narrower_one() {
        assert!(negates("não gosta de sorvete", "gosta de sorvete"));
        assert!(!negates("não gosta de sorvete", "gosta de sorvete de chocolate"));
        assert!(!negates("gosta de sorvete", "gosta de sorvete"));
    }

    #[test]
    fn non_latin_text_keeps_its_own_identity_instead_of_collapsing_to_empty() {
        assert_ne!(normalize_text("고양이를 좋아해요"), "");
        assert_ne!(fact_content_hash(&normalize_text("고양이를 좋아해요")), fact_content_hash(&normalize_text("개를 좋아해요")));
        assert!(fact_similarity("고양이를 좋아해요", &fact_tokens("개를 좋아해요")) < 0.75);
    }

    #[test]
    fn plain_nunca_negates_too() {
        assert!(contradicts("joga valorant", "nunca jogou valorant"));
        assert!(contradicts("trabalha na acme", "saiu da acme trabalha"));
    }

    #[test]
    fn functional_predicates_conflict_on_a_different_object_only() {
        assert!(functional_conflict(Some("mora em"), Some("Sao Paulo"), Some("mora em"), Some("Recife")));
        assert!(!functional_conflict(Some("mora em"), Some("Recife"), Some("mora em"), Some("recife")));
        assert!(!functional_conflict(Some("gosta de"), Some("rust"), Some("gosta de"), Some("go")), "gostar não é exclusivo");
        assert!(functional_conflict(Some("trabalha na"), Some("Google"), Some("trabalha no"), Some("Nubank")), "a preposição só segue o gênero");
        assert!(!functional_conflict(Some("trabalha com"), Some("Rust"), Some("trabalha com"), Some("Go")), "ferramenta não é emprego");
        assert!(!functional_conflict(None, None, Some("mora em"), Some("Recife")));
    }
}
