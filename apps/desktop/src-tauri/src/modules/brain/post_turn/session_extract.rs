//! Extração por regex que alimenta a memória de curto prazo ("Estabelecido nesta conversa"), porte de
//! `localExtract` (`brain/chat/pipeline.ts`). Ver `session_accumulator.rs` para o porquê de
//! `extractContext` (o caminho LLM do TS) não ser portado.

use std::collections::HashMap;
use std::sync::OnceLock;

use regex::Regex;

use super::session_accumulator::normalize_key;

fn entity_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"\b[A-Z][a-záéíóúãõç]{2,}\b").unwrap())
}

/// Palavras comuns que não são assunto nem nome: interjeições, verbos de conversa e advérbios que
/// o print de 2026-12-16 mostrou como "Topic:"/"Mentioned:". Forma de [`normalize_key`] (sem acento).
const FILLER_WORDS: &[&str] = &[
    "mika", "agora", "ainda", "antes", "aqui", "assim", "beleza", "bora", "cansei", "certo", "certissima",
    "certissimo", "chama", "claro", "clica", "coisa", "comecar", "comeco", "depois", "desses", "dessas",
    "desisti", "desistiu", "entao", "esta", "estao", "estava", "estou", "fazer", "fecha", "fica", "fico",
    "gosta", "hoje", "isso", "jeito", "legal", "manda", "mais", "melhor", "mesmo", "muito", "nada",
    "okay", "olha", "onde", "outra", "outro", "porque", "pronto", "quando", "quero", "salva", "sempre",
    "tambem", "tenho", "tipo", "todo", "tudo", "valeu", "vamos", "voce", "about", "really", "right",
    "sorry", "sure", "thank", "thanks", "there", "these", "those", "which", "would", "yeah",
];

fn is_filler(word: &str) -> bool {
    FILLER_WORDS.contains(&normalize_key(word).as_str())
}

/// A palavra só está maiúscula por abrir a frase (início do texto ou depois de `.`, `!`, `?`, `:`).
fn opens_sentence(text: &str, start: usize) -> bool {
    let before = text[..start].trim_end_matches(|c: char| c.is_whitespace() || "\"'(«“—-".contains(c));
    before.is_empty() || before.ends_with(['.', '!', '?', ':', ';', '\n'])
}

fn entities(text: &str) -> Vec<String> {
    let mut found: Vec<String> = Vec::new();
    for m in entity_regex().find_iter(text) {
        let word = m.as_str();
        if opens_sentence(text, m.start()) || is_filler(word) || found.iter().any(|w| w == word) {
            continue;
        }
        found.push(word.to_string());
        if found.len() == 5 {
            break;
        }
    }
    found
}

/// Palavras com mais de 4 letras que se repetem no turno, as 3 mais frequentes. Dita uma vez só não
/// é assunto: com todas empatadas em 1 o desempate alfabético virava "tópico".
fn topics(text: &str) -> Vec<String> {
    let mut freq: HashMap<String, u32> = HashMap::new();
    for word in normalize_key(&text.replace(|c: char| !c.is_alphanumeric(), " ")).split(' ') {
        if word.chars().count() > 4 && !FILLER_WORDS.contains(&word) {
            *freq.entry(word.to_string()).or_insert(0) += 1;
        }
    }
    let mut ranked: Vec<(String, u32)> = freq.into_iter().filter(|(_, count)| *count >= 2).collect();
    ranked.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    ranked.into_iter().take(3).map(|(word, _)| word).collect()
}

/// `user_preferences` sempre vazio, igual ao original. Tags de emoção da Mika saem antes da leitura.
pub fn local_extract(user: &str, assistant: &str) -> (Vec<String>, Vec<String>, Vec<String>) {
    let combined = crate::modules::voice::strip_emotion_tags(&format!("{user}. {assistant}"));
    (Vec::new(), entities(&combined), topics(&combined))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn local_extract_always_returns_empty_user_preferences() {
        let (preferences, _entities, _topics) = local_extract("oi Godot", "olá!");
        assert!(preferences.is_empty(), "mesmo o TS: só extractContext (LLM, não portado) preenche preferências");
    }

    #[test]
    fn local_extract_collects_up_to_five_unique_capitalized_entities_in_order() {
        let user = "uso Godot e Rust e Python e Java e Kotlin e Godot de novo e Elixir";
        let (_preferences, entities, _topics) = local_extract(user, "");
        assert_eq!(entities, vec!["Godot", "Rust", "Python", "Java", "Kotlin"], "seis nomes únicos, só os 5 primeiros, sem repetir Godot");
    }

    #[test]
    fn local_extract_ranks_topics_by_frequency_among_words_longer_than_four_chars() {
        let text = "programacao programacao programacao jogos jogos rpg";
        let (_preferences, _entities, topics) = local_extract(text, "");
        assert_eq!(topics.first().map(String::as_str), Some("programacao"), "palavra mais frequente com mais de 4 letras vence");
    }

    #[test]
    fn local_extract_ignores_short_words_for_topics() {
        let (_preferences, _entities, topics) = local_extract("oi tudo bem com voce hoje", "sim");
        assert!(topics.is_empty(), "nenhuma palavra tem mais de 4 caracteres depois de limpa");
    }

    /// Print do usuário 2026-12-16: "Mentioned: Vai", "Mentioned: Cansei", "Mentioned: Então" —
    /// palavra maiúscula só por abrir frase não é nome próprio.
    #[test]
    fn local_extract_ignores_capitalized_words_that_only_open_a_sentence() {
        let (_preferences, entities, _topics) = local_extract("Vai, manda o truco. Cansei de esperar", "Beleza! Então bora jogar no Godot? Okay.");
        assert_eq!(entities, vec!["Godot"]);
    }

    #[test]
    fn local_extract_skips_mika_and_filler_words_even_mid_sentence() {
        let (_preferences, entities, _topics) = local_extract("valeu Mika, Thank you, joga com o Pedro", "");
        assert_eq!(entities, vec!["Pedro"]);
    }

    /// Mesmo print: "Topic: abandona", "Topic: aberto", "Topic: acenar" — com cada palavra aparecendo
    /// uma vez, o desempate alfabético virava "tópico". Tópico é o que se repete no turno.
    #[test]
    fn local_extract_does_not_promote_words_said_once_to_topics() {
        let (_preferences, _entities, topics) = local_extract("abandona aberto acenar", "agora antes arquivo");
        assert!(topics.is_empty(), "{topics:?}");
    }

    #[test]
    fn local_extract_skips_filler_words_even_when_repeated() {
        let (_preferences, _entities, topics) = local_extract("entao agora estou programacao", "entao agora estou programacao");
        assert_eq!(topics, vec!["programacao"]);
    }

    /// "Topic: boredtua" — pontuação entre palavras não pode fundir as duas num termo só.
    #[test]
    fn local_extract_splits_words_glued_by_punctuation() {
        let (_preferences, _entities, topics) = local_extract("xadrez/tabuleiro xadrez/tabuleiro", "");
        assert_eq!(topics, vec!["tabuleiro", "xadrez"]);
    }
}
