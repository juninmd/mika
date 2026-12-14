//! Busca híbrida da memória episódica: BM25 (palavra exata) + ranking semântico, fundidos por RRF
//! (Reciprocal Rank Fusion). A semântica sozinha perde nomes próprios ("Malenia") quando o embedding
//! não os aproxima ou o `minSimilarity` os corta; o BM25 os traz de volta sem exigir vetor.
//! Lógica pura, sem I/O: o chamador carrega os candidatos.

use std::collections::HashMap;

use super::search::{is_cjk_term, normalize_memory_text};
use super::types::MemoryEntry;

const BM25_K1: f64 = 1.2;
const BM25_B: f64 = 0.75;
/// Constante padrão do RRF: amortece a vantagem do 1º lugar sobre o 2º.
const RRF_K: f64 = 60.0;

/// Quantas vezes `term` aparece em `tokens`: palavra inteira, ou trecho quando o termo é CJK.
fn term_frequency(normalized: &str, tokens: &[&str], term: &str) -> f64 {
    if is_cjk_term(term) {
        return normalized.matches(term).count() as f64;
    }
    tokens.iter().filter(|token| **token == term).count() as f64
}

/// Ranking BM25 dos `candidates` para `terms`; só entra quem casa ao menos um termo. Desempate: mais novo.
pub fn bm25_rank(candidates: &[MemoryEntry], terms: &[String], limit: usize) -> Vec<MemoryEntry> {
    if terms.is_empty() || candidates.is_empty() {
        return vec![];
    }
    let docs: Vec<String> = candidates.iter().map(|c| normalize_memory_text(&c.content)).collect();
    let tokens: Vec<Vec<&str>> = docs.iter().map(|d| d.split_whitespace().collect()).collect();
    let avg_len = tokens.iter().map(Vec::len).sum::<usize>() as f64 / docs.len() as f64;
    let total = docs.len() as f64;
    let idf = |term: &str| {
        let df = (0..docs.len()).filter(|i| term_frequency(&docs[*i], &tokens[*i], term) > 0.0).count() as f64;
        (1.0 + (total - df + 0.5) / (df + 0.5)).ln()
    };
    let idfs: Vec<f64> = terms.iter().map(|t| idf(t)).collect();
    let mut scored: Vec<(f64, &MemoryEntry)> = candidates
        .iter()
        .enumerate()
        .map(|(i, entry)| {
            let len_norm = 1.0 - BM25_B + BM25_B * tokens[i].len() as f64 / avg_len.max(1.0);
            let score = terms
                .iter()
                .zip(&idfs)
                .map(|(term, idf)| {
                    let tf = term_frequency(&docs[i], &tokens[i], term);
                    idf * tf * (BM25_K1 + 1.0) / (tf + BM25_K1 * len_norm)
                })
                .sum();
            (score, entry)
        })
        .filter(|(score, _)| *score > 0.0)
        .collect();
    scored.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal).then(b.1.timestamp.cmp(&a.1.timestamp)));
    scored.into_iter().take(limit).map(|(_, e)| e.clone()).collect()
}

/// Funde rankings por RRF: `score = Σ 1/(k + posição)`. Quem aparece em várias listas sobe; o
/// duplicado (mesmo `id`) conta uma vez. Desempate: mais novo.
pub fn rrf_fuse(lists: &[&[MemoryEntry]], limit: usize) -> Vec<MemoryEntry> {
    let mut scores: HashMap<&str, (f64, &MemoryEntry)> = HashMap::new();
    for list in lists {
        for (rank, entry) in list.iter().enumerate() {
            let gain = 1.0 / (RRF_K + rank as f64 + 1.0);
            scores.entry(entry.id.as_str()).and_modify(|(s, _)| *s += gain).or_insert((gain, entry));
        }
    }
    let mut fused: Vec<(f64, &MemoryEntry)> = scores.into_values().collect();
    fused.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal).then(b.1.timestamp.cmp(&a.1.timestamp)));
    fused.into_iter().take(limit).map(|(_, e)| e.clone()).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(id: &str, content: &str, ts: i64) -> MemoryEntry {
        MemoryEntry { id: id.into(), content: content.into(), r#type: "conversation".into(), timestamp: ts, metadata: "{}".into(), embedding: None }
    }

    fn ids(list: &[MemoryEntry]) -> Vec<&str> {
        list.iter().map(|e| e.id.as_str()).collect()
    }

    #[test]
    fn an_exact_name_reaches_the_fused_list_even_when_the_semantic_list_missed_it() {
        let memories = [entry("boss", "Vencemos a Malenia na terceira tentativa", 1), entry("dodge", "Gosto de esquivar", 2), entry("dlc", "Comprei a expansão", 3)];
        let semantic = [memories[1].clone(), memories[2].clone()];
        let bm25 = bm25_rank(&memories, &["malenia".to_string()], 5);
        assert!(!ids(&semantic).contains(&"boss"));
        assert!(ids(&rrf_fuse(&[&semantic, &bm25], 2)).contains(&"boss"));
    }

    #[test]
    fn a_memory_in_both_lists_outranks_one_in_a_single_list() {
        let (a, b, c) = (entry("a", "x", 1), entry("b", "y", 2), entry("c", "z", 3));
        let fused = rrf_fuse(&[&[a.clone(), b.clone()], &[c.clone(), b.clone()]], 3);
        assert_eq!(ids(&fused), vec!["b", "c", "a"]);
    }

    #[test]
    fn bm25_prefers_the_rarer_term_and_the_shorter_document() {
        let memories = [
            entry("long", "rust rust é muito legal para fazer muita coisa diferente todo dia", 1),
            entry("short", "rust ferrugem", 1),
            entry("none", "nada a ver", 1),
        ];
        let ranked = bm25_rank(&memories, &["rust".to_string()], 5);
        assert_eq!(ids(&ranked), vec!["short", "long"]);
    }

    #[test]
    fn bm25_matches_whole_words_and_ignores_accents() {
        let memories = [entry("1", "comi uma banana", 1), entry("2", "A Ana voltou de São Paulo", 2)];
        assert_eq!(ids(&bm25_rank(&memories, &["ana".to_string()], 5)), vec!["2"]);
        assert_eq!(ids(&bm25_rank(&memories, &["sao".to_string()], 5)), vec!["2"]);
    }

    #[test]
    fn bm25_finds_cjk_terms_without_word_boundaries() {
        let memories = [entry("ja", "田中さんが来た", 1), entry("x", "nada", 2)];
        assert_eq!(ids(&bm25_rank(&memories, &["田中".to_string()], 5)), vec!["ja"]);
    }

    #[test]
    fn equal_scores_prefer_the_newer_memory() {
        let memories = [entry("old", "zelda", 1), entry("new", "zelda", 9)];
        assert_eq!(ids(&bm25_rank(&memories, &["zelda".to_string()], 5)), vec!["new", "old"]);
    }

    #[test]
    fn empty_terms_or_corpus_rank_nothing() {
        assert!(bm25_rank(&[entry("a", "x", 1)], &[], 5).is_empty());
        assert!(bm25_rank(&[], &["x".to_string()], 5).is_empty());
    }
}
