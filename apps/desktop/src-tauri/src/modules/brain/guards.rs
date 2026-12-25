//! Guarda que decide se a Mika DEVE falar: repetição. A cadência proativa
//! (horário silencioso, intervalo mínimo, teto por hora) mora em `awareness::gates`.
//!
//! Persona é requisito de produto: guarda de repetição frouxa faz a Mika repetir frase (o
//! comportamento mais "robô" que existe); apertada demais a deixa muda. Por isso os limiares
//! numéricos deste arquivo são cópia EXATA dos originais TypeScript, não estimativa — cada um
//! aponta para a constante que reproduz.
//!
//! ## O que este arquivo porta
//!
//! - [`RepetitionGuard`] — port de
//!   `apps/desktop/src/main/services/brain/repetition/repetition-guard.ts` +
//!   `repetition/similarity.ts`.
//!
//! Acentos caem via [`strip_diacritics`] (NFD, `memory::text`), igual ao `normalize('NFD')` do TS.

use std::collections::HashSet;
use crate::modules::memory::text::strip_diacritics;

// ============================================================================================
// Normalização e similaridade de texto — port de `repetition/similarity.ts`.
// ============================================================================================

/// Acento fora, minúsculo, só letras e números de qualquer escrita, espaço colapsado. O original TS
/// ficava em `[a-z0-9]`: russo, japonês, coreano e chinês viravam texto vazio, sem guarda nenhuma.
fn normalize_text(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    // Emotion/pose tags are stage directions, not words: `<|SMUG|>` counted as a topic.
    let spoken = crate::modules::voice::strip_emotion_tags(text);
    for ch in strip_diacritics(&spoken).chars() {
        if ch.is_alphanumeric() {
            out.extend(ch.to_lowercase());
        } else {
            out.push(' ');
        }
    }
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Words every line of a language carries whatever the subject. Without them "the" or "que" counted as
/// a saturated topic and Mika went silent in every language but Portuguese. Written without accents:
/// `normalize_text` runs first. Chinese has no entry: it puts no space between words.
const STOPWORDS_BY_LANGUAGE: &[&[&str]] = &[
    STOPWORDS_PT, STOPWORDS_EN, STOPWORDS_ES, STOPWORDS_FR, STOPWORDS_IT, STOPWORDS_DE, STOPWORDS_RU, STOPWORDS_KO, STOPWORDS_JA,
];

const STOPWORDS_EN: &[&str] = &[
    "about", "after", "again", "ain", "all", "also", "always", "and", "any", "are", "aren", "back", "because", "been",
    "before", "being", "but", "can", "come", "could", "couldn", "did", "didn", "does", "doesn", "doing", "don", "even",
    "ever", "every", "for", "from", "get", "gets", "getting", "going", "gonna", "good", "got", "gotta", "had", "has",
    "have", "haven", "hey", "her", "here", "him", "his", "how", "into", "isn", "its", "just", "keep", "know", "let",
    "lets", "like", "little", "ll", "look", "looks", "make", "many", "maybe", "more", "much", "need", "never", "not",
    "now", "off", "okay", "one", "only", "our", "out", "over", "really", "right", "said", "say", "see", "she", "should",
    "some", "something", "still", "such", "sure", "take", "than", "that", "the", "their", "them", "then", "there",
    "these", "they", "thing", "things", "think", "this", "those", "time", "today", "too", "try", "very", "wait", "want",
    "was", "wasn", "way", "well", "were", "what", "when", "where", "which", "while", "who", "why", "will", "with", "won",
    "would", "wouldn", "yeah", "yes", "yet", "you", "your", "yours", "yourself",
];

const STOPWORDS_ES: &[&str] = &[
    "ahora", "algo", "alla", "alli", "antes", "aqui", "asi", "aun", "aunque", "bien", "bueno", "cada", "casi", "como",
    "con", "creo", "cuando", "cual", "del", "desde", "despues", "donde", "ella", "ellos", "ese", "eso", "esos", "esta",
    "estas", "estan", "este", "esto", "estos", "estoy", "fue", "hace", "hacer", "hasta", "hay", "hoy", "las", "les",
    "los", "mas", "menos", "mis", "mismo", "muy", "nada", "nos", "nunca", "otra", "otro", "oye", "para", "pero",
    "poco", "por", "porque", "pues", "puede", "puedes", "que", "quien", "quieres", "ser", "siempre", "sin", "sobre",
    "solo", "son", "sus", "tal", "tambien", "tan", "tanto", "tiene", "tienes", "toda", "todo", "todos", "tus", "una",
    "uno", "unos", "vamos", "vas", "vaya", "ver", "vez", "voy", "yo",
];

const STOPWORDS_FR: &[&str] = &[
    "ai", "alors", "apres", "aussi", "autre", "avant", "avec", "bien", "bon", "ca", "car", "ce", "cela", "ces", "cet",
    "cette", "chez", "comme", "dans", "des", "donc", "du", "elle", "elles", "encore", "entre", "est", "etait", "ete",
    "etre", "eux", "faire", "fait", "faut", "hein", "ici", "ils", "je", "juste", "les", "leur", "lui", "mais", "meme",
    "mes", "moi", "moins", "mon", "nos", "notre", "nous", "on", "ont", "ou", "oui", "par", "parce", "pas", "peu",
    "peut", "peux", "plus", "pour", "pourquoi", "quand", "que", "quel", "quelle", "qui", "quoi", "rien", "sans", "ses",
    "si", "son", "sont", "sous", "suis", "sur", "tes", "toi", "ton", "toujours", "tous", "tout", "toute", "tres", "tu",
    "une", "vas", "vers", "veux", "voir", "vos", "votre", "vous", "vraiment",
];

const STOPWORDS_IT: &[&str] = &[
    "adesso", "alla", "alle", "allora", "anche", "ancora", "avere", "bella", "bello", "bene", "che", "chi", "ci",
    "come", "con", "cosa", "cosi", "dai", "dal", "dalla", "degli", "dei", "del", "della", "delle", "dopo", "dove",
    "ecco", "era", "essere", "fare", "fatto", "forse", "gli", "gia", "hai", "hanno", "ho", "il", "lei", "loro", "lui",
    "ma", "mai", "mentre", "mia", "mio", "molto", "nel", "nella", "niente", "noi", "non", "nostro", "nulla", "ogni",
    "ora", "per", "perche", "pero", "piu", "poco", "poi", "prima", "proprio", "puoi", "qua", "quale", "quando",
    "quella", "quello", "questa", "queste", "questi", "questo", "qui", "sei", "sempre", "senza", "sono", "sta", "stai",
    "sto", "sua", "sul", "sulla", "suo", "tanto", "ti", "tra", "troppo", "tua", "tuo", "tutti", "tutto", "una", "uno",
    "vai", "vuoi",
];

const STOPWORDS_DE: &[&str] = &[
    "aber", "alle", "alles", "als", "also", "am", "an", "auch", "auf", "aus", "bei", "bin", "bis", "bist", "da",
    "dann", "das", "dass", "dein", "deine", "dem", "den", "denn", "der", "des", "dich", "die", "dir", "doch", "du",
    "durch", "ein", "eine", "einem", "einen", "einer", "eins", "er", "es", "etwas", "euch", "fur", "ganz", "gar",
    "gerade", "gibt", "gut", "hab", "habe", "haben", "hast", "hat", "heute", "hier", "ich", "ihm", "ihn", "ihr", "ihre",
    "immer", "ist", "ja", "jetzt", "kann", "kannst", "kein", "keine", "komm", "mach", "machen", "machst", "mal", "man",
    "mehr", "mein", "meine", "mich", "mir", "mit", "muss", "nach", "nein", "nicht", "nichts", "noch", "nur", "oder",
    "ohne", "schon", "sehr", "sein", "seine", "sich", "sie", "sind", "so", "sollte", "und", "uns", "viel", "vom", "von",
    "vor", "war", "warum", "was", "wenn", "wer", "werden", "wie", "wieder", "will", "willst", "wir", "wird", "wirklich",
    "wo", "zu", "zum", "zur",
];

const STOPWORDS_RU: &[&str] = &[
    "без", "бы", "был", "была", "было", "быть", "вас", "ведь", "вот", "все", "всегда", "вы", "где", "да", "даже", "для",
    "до", "его", "ее", "если", "есть", "еще", "же", "за", "здесь", "или", "им", "их", "как", "когда", "кто", "ли",
    "меня", "мне", "может", "можно", "мои", "мы", "на", "над", "надо", "нас", "не", "нет", "ни", "но", "ну", "об", "он",
    "она", "они", "от", "очень", "по", "под", "почему", "при", "просто", "сам", "себе", "себя", "сеичас", "сегодня",
    "снова", "со", "так", "там", "тебе", "тебя", "то", "тобои", "тоже", "только", "ты", "уж", "уже", "хорошо", "чем",
    "что", "чтобы", "это", "этот", "эта", "эти", "этом",
];

const STOPWORDS_KO: &[&str] = &["그래도", "그래서", "그러면", "그런데", "그럼", "그렇게", "그리고", "이렇게", "저렇게", "하지만", "아무튼"];

const STOPWORDS_JA: &[&str] = &["それで", "それに", "ちなみに", "ところで", "でもね", "だから", "そういえば", "やっぱり", "なんか", "ねえねえ"];

const STOPWORDS_PT: &[&str] = &[
    "a", "ai", "ao", "aos", "as", "com", "da", "das", "de", "do", "dos", "e", "ea", "em", "eu",
    "isso", "ja", "la", "mais", "mano", "me", "meu", "na", "nao", "nas", "no", "nos", "o", "os",
    "ou", "para", "pra", "pro", "por", "que", "se", "ser", "seu", "so", "sua", "tipo", "ta", "te",
    "tem", "um", "uma", "vc", "vei", "voce", "vou", "é", "ate", "como", "contra", "entre", "mas",
    "sem", "sob", "sobre",
];

/// The list of the language `lines` are written in: the one with most words in them. One list and not
/// all together, because "time" and "sono" are subjects in Portuguese and filler elsewhere.
fn stopwords_of<'a>(lines: impl Iterator<Item = &'a str> + Clone) -> &'static [&'static str] {
    let hits = |list: &[&str]| lines.clone().flat_map(|line| line.split(' ')).filter(|word| list.contains(word)).count();
    let mut best = (STOPWORDS_PT, 0);
    for list in STOPWORDS_BY_LANGUAGE {
        let count = hits(list);
        if count > best.1 {
            best = (list, count);
        }
    }
    best.0
}

fn tokens<'a>(normalized: &'a str, stopwords: &[&str]) -> Vec<&'a str> {
    normalized
        .split(' ')
        .filter(|word| word.chars().count() > 1 && !stopwords.contains(word))
        .collect()
}

fn jaccard(a: &HashSet<String>, b: &HashSet<String>) -> f64 {
    if a.is_empty() || b.is_empty() {
        return 0.0;
    }
    let intersection = a.intersection(b).count();
    intersection as f64 / (a.len() + b.len() - intersection) as f64
}

fn word_bigrams(words: &[&str]) -> HashSet<String> {
    if words.len() == 1 {
        return [words[0].to_string()].into_iter().collect();
    }
    let mut grams = HashSet::new();
    for i in 0..words.len().saturating_sub(1) {
        grams.insert(format!("{} {}", words[i], words[i + 1]));
    }
    grams
}

fn char_trigrams(normalized: &str) -> HashSet<String> {
    let compact: Vec<char> = normalized.chars().filter(|c| !c.is_whitespace()).collect();
    let mut grams = HashSet::new();
    if compact.len() < 3 {
        if !compact.is_empty() {
            grams.insert(compact.iter().collect());
        }
        return grams;
    }
    for window in compact.windows(3) {
        grams.insert(window.iter().collect());
    }
    grams
}

/// = `similarity()` em `similarity.ts`. Máximo entre similaridade de bigrama de palavra e trigrama
/// de caractere — o segundo pega paráfrase sem espaço/pontuação igual, o primeiro pega reordenação.
pub fn similarity(a: &str, b: &str) -> f64 {
    let norm_a = normalize_text(a);
    let norm_b = normalize_text(b);
    if norm_a.is_empty() || norm_b.is_empty() {
        return 0.0;
    }
    if norm_a == norm_b {
        return 1.0;
    }

    let stopwords = stopwords_of([norm_a.as_str(), norm_b.as_str()].into_iter());
    let word_score = jaccard(&word_bigrams(&tokens(&norm_a, stopwords)), &word_bigrams(&tokens(&norm_b, stopwords)));
    let char_score = jaccard(&char_trigrams(&norm_a), &char_trigrams(&norm_b));
    word_score.max(char_score)
}

/// Words that can be a subject, for each of `lines` (all of the same conversation).
fn content_words(lines: &[&str]) -> Vec<Vec<String>> {
    let normalized: Vec<String> = lines.iter().map(|line| normalize_text(line)).collect();
    let stopwords = stopwords_of(normalized.iter().map(String::as_str));
    let subjects = |line: &String| -> Vec<String> {
        tokens(line, stopwords).into_iter().filter(|word| word.chars().count() >= 3).map(str::to_string).collect()
    };
    normalized.iter().map(subjects).collect()
}

/// Preserva a ordem de primeira aparição, como o `Set` do JS (iteração por ordem de inserção) —
/// importa para `saturated_topic` devolver a MESMA palavra que o TS devolveria quando mais de uma
/// palavra do rascunho satura ao mesmo tempo.
fn ordered_unique(words: Vec<String>) -> Vec<String> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for word in words {
        if seen.insert(word.clone()) {
            out.push(word);
        }
    }
    out
}

/// = `saturatedTopic()` com os defaults do TS (`minOccurrences = 3`, `ratio = 0.6`).
pub fn saturated_topic(draft: &str, previous: &[String]) -> Option<String> {
    saturated_topic_with(draft, previous, 3, 0.6)
}

fn saturated_topic_with(
    draft: &str,
    previous: &[String],
    min_occurrences: usize,
    ratio: f64,
) -> Option<String> {
    if previous.len() < min_occurrences {
        return None;
    }
    let lines: Vec<&str> = std::iter::once(draft).chain(previous.iter().map(String::as_str)).collect();
    let mut words = content_words(&lines);
    let draft_words = ordered_unique(words.remove(0));
    if draft_words.is_empty() {
        return None;
    }

    let needed = ((previous.len() as f64 * ratio).ceil() as usize).max(min_occurrences);
    let previous_word_sets: Vec<HashSet<String>> = words.into_iter().map(|line| line.into_iter().collect()).collect();

    for word in draft_words {
        let mut hits = 0usize;
        for set in &previous_word_sets {
            if set.contains(&word) {
                hits += 1;
                if hits >= needed {
                    return Some(word);
                }
            }
        }
    }
    None
}

/// = `mostSimilar()`. Limiar INCLUSIVO (`score >= threshold`), e o primeiro candidato empatado
/// vence — mesma regra do TS (`score > best.score`, não `>=`, para desempate).
fn most_similar(text: &str, previous: &[String], threshold: f64) -> Option<(String, f64)> {
    let mut best: Option<(String, f64)> = None;
    for candidate in previous {
        let score = similarity(text, candidate);
        if score < threshold {
            continue;
        }
        let replace = match &best {
            Some((_, best_score)) => score > *best_score,
            None => true,
        };
        if replace {
            best = Some((candidate.clone(), score));
        }
    }
    best
}

/// Words that repeat across lines without being a subject ("agora", "olha"): naming them as covered
/// would forbid filler, not a topic.
const FILLER: &[&str] = &[
    "agora", "aqui", "ainda", "hoje", "olha", "cara", "hein", "gente", "muito", "tudo", "isso", "essa",
    "esse", "esta", "este", "pode", "vamos", "bora", "acho", "sabe", "nada", "mesmo", "outra", "outro",
    "depois", "sempre", "demais", "tambem", "coisa", "novo", "nova", "vez", "quer",
];
const COVERED_TOPICS_MAX: usize = 5;

/// Subjects already covered in `recent`: content words said in at least two different lines, most
/// lines first (ties keep first appearance). Lines alone let the model reword the same subject.
pub fn covered_topics(recent: &[String]) -> Vec<String> {
    let mut counts: Vec<(String, usize)> = Vec::new();
    let lines: Vec<&str> = recent.iter().map(String::as_str).collect();
    for line in content_words(&lines) {
        for word in ordered_unique(line) {
            if word.chars().count() < 4 || FILLER.contains(&word.as_str()) {
                continue;
            }
            match counts.iter_mut().find(|(seen, _)| *seen == word) {
                Some((_, n)) => *n += 1,
                None => counts.push((word, 1)),
            }
        }
    }
    counts.retain(|(_, n)| *n >= 2);
    counts.sort_by(|a, b| b.1.cmp(&a.1));
    counts.into_iter().take(COVERED_TOPICS_MAX).map(|(word, _)| word).collect()
}

// ============================================================================================
// RepetitionGuard — port de `repetition/repetition-guard.ts`.
// ============================================================================================

/// = `DEFAULT_THRESHOLD` em `repetition-guard.ts`.
pub const REPETITION_DEFAULT_THRESHOLD: f64 = 0.75;
/// 20, not the TS 12: replies share this window and pushed a proactive joke out within minutes, so
/// it came back 20 min later as "new" (2026-09-27).
pub const REPETITION_DEFAULT_WINDOW: usize = 20;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RepetitionReason {
    Similar,
    Topic,
    /// Same meaning in other words (`semantic_repeat`), proactive lines only.
    Semantic,
}

#[derive(Debug, Clone, PartialEq)]
pub struct RepetitionVerdict {
    pub repetitive: bool,
    pub score: f64,
    pub reason: Option<RepetitionReason>,
    pub matched: Option<String>,
    pub topic: Option<String>,
}

impl RepetitionVerdict {
    fn not_repetitive() -> Self {
        Self { repetitive: false, score: 0.0, reason: None, matched: None, topic: None }
    }
}

/// O que decide se um rascunho é repetitivo demais para a Mika falar: parecido com algo recente
/// (`review`'s "similar") ou sobre um assunto já saturado (`"topic"`). Errar para o lado
/// restritivo (emudecer) é pior que repetir — silêncio não deixa rastro em log.
pub struct RepetitionGuard {
    recent: Vec<String>,
    threshold: f64,
    window: usize,
    semantic: super::semantic_repeat::SemanticCache,
    embed: super::semantic_repeat::Embed,
}

/// One history per process, like TS's `repetitionGuard` singleton: user replies and proactive
/// speech share it, so a proactive line can't parrot what Mika just said either way.
pub fn repetition_guard() -> std::sync::MutexGuard<'static, RepetitionGuard> {
    lock(shared_guard())
}

fn shared_guard() -> &'static std::sync::Mutex<RepetitionGuard> {
    static GUARD: std::sync::OnceLock<std::sync::Mutex<RepetitionGuard>> = std::sync::OnceLock::new();
    GUARD.get_or_init(|| std::sync::Mutex::new(RepetitionGuard::new(REPETITION_DEFAULT_THRESHOLD, REPETITION_DEFAULT_WINDOW)))
}

fn lock(guard: &std::sync::Mutex<RepetitionGuard>) -> std::sync::MutexGuard<'_, RepetitionGuard> {
    guard.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
}

/// [`approve_proactive_in`] on the process-wide guard.
pub fn approve_proactive(draft: &str) -> bool {
    approve_proactive_in(shared_guard(), draft)
}

/// Rounds of "embed the lines said meanwhile" before deciding with what is cached; a line that
/// arrives after the last round still meets the lexical check, only not the semantic one.
const EMBED_ROUNDS: usize = 3;

/// `RepetitionGuard::approve_proactive` with the embedding done OUTSIDE the lock: `chat::send`
/// takes the same lock to `remember` a reply before emitting it, and a user reply must not wait on
/// a proactive line's embedding. Snapshot, embed unlocked, then lock to re-check and record.
pub fn approve_proactive_in(guard: &std::sync::Mutex<RepetitionGuard>, draft: &str) -> bool {
    let (embed, mut pending) = {
        let locked = lock(guard);
        if locked.lexical_reject(draft) {
            return false;
        }
        (locked.embed, locked.semantic.missing(&locked.recent))
    };
    let trimmed = draft.trim();
    let draft_vec = if trimmed.is_empty() { None } else { embed(trimmed) };
    if draft_vec.is_none() {
        pending.clear();
    }
    for round in 1..=EMBED_ROUNDS {
        let fresh = super::semantic_repeat::embed_all(pending, embed);
        let mut locked = lock(guard);
        locked.semantic.absorb(fresh);
        pending = if draft_vec.is_some() { locked.semantic.missing(&locked.recent) } else { Vec::new() };
        if pending.is_empty() || round == EMBED_ROUNDS {
            return locked.decide(draft, draft_vec.as_deref());
        }
    }
    unreachable!("the last round always decides")
}

impl RepetitionGuard {
    pub fn new(threshold: f64, window: usize) -> Self {
        Self::with_embed(threshold, window, super::semantic_repeat::production_embed)
    }

    pub fn with_embed(threshold: f64, window: usize, embed: super::semantic_repeat::Embed) -> Self {
        Self { recent: Vec::new(), threshold, window, semantic: Default::default(), embed }
    }

    /// Registra `text` no histórico, sem julgar. `remember` e `approve_proactive` compartilham o
    /// mesmo histórico de propósito: o que a Mika já disse numa resposta normal também conta
    /// contra uma fala proativa depois.
    pub fn remember(&mut self, text: &str) {
        let trimmed = text.trim();
        if trimmed.is_empty() {
            return;
        }
        self.recent.push(trimmed.to_string());
        while self.recent.len() > self.window {
            self.recent.remove(0);
        }
    }

    /// What she said lately, oldest first — shown to the model so it can judge repetition by meaning.
    pub fn recent(&self) -> &[String] {
        &self.recent
    }

    /// Julga sem registrar.
    pub fn review(&self, draft: &str) -> RepetitionVerdict {
        let trimmed = draft.trim();

        if let Some((matched, score)) = most_similar(trimmed, &self.recent, self.threshold) {
            return RepetitionVerdict {
                repetitive: true,
                score,
                reason: Some(RepetitionReason::Similar),
                matched: Some(matched),
                topic: None,
            };
        }

        if let Some(topic) = saturated_topic(trimmed, &self.recent) {
            return RepetitionVerdict {
                repetitive: true,
                score: 1.0,
                reason: Some(RepetitionReason::Topic),
                matched: None,
                topic: Some(topic),
            };
        }

        RepetitionVerdict::not_repetitive()
    }

    /// The lexical half of the check, logging a rejection — cheap, so it runs before any embedding.
    fn lexical_reject(&self, draft: &str) -> bool {
        let verdict = self.review(draft);
        if verdict.repetitive {
            log_suppressed(draft, &verdict);
        }
        verdict.repetitive
    }

    /// Re-checks against the CURRENT window (it may have moved while the draft was embedded), then
    /// the meaning check from cached vectors only, and records the draft when it passes.
    fn decide(&mut self, draft: &str, draft_vec: Option<&[f32]>) -> bool {
        if self.lexical_reject(draft) {
            return false;
        }
        if let Some((matched, score)) = draft_vec.and_then(|vector| self.semantic.nearest_to(vector, &self.recent)) {
            let verdict = RepetitionVerdict {
                repetitive: true,
                score: f64::from(score),
                reason: Some(RepetitionReason::Semantic),
                matched: Some(matched),
                topic: None,
            };
            log_suppressed(draft, &verdict);
            return false;
        }
        self.remember(draft);
        true
    }
}

fn log_suppressed(draft: &str, verdict: &RepetitionVerdict) {
    let preview: String = draft.chars().take(120).collect();
    let matched_preview: Option<String> = verdict.matched.as_ref().map(|m| m.chars().take(120).collect());
    log::info!(
        "fala proativa suprimida: repetitiva motivo={:?} score={:.2} draft={:?} parecida_com={:?} assunto_saturado={:?}",
        verdict.reason,
        verdict.score,
        preview,
        matched_preview,
        verdict.topic,
    );
}

impl Default for RepetitionGuard {
    fn default() -> Self {
        Self::new(REPETITION_DEFAULT_THRESHOLD, REPETITION_DEFAULT_WINDOW)
    }
}

#[cfg(test)]
impl RepetitionGuard {
    /// Julga e, se aprovado, registra — [`approve_proactive_in`] sem o `Mutex`, que é o caminho que
    /// a fala proativa usa. Only there the meaning check runs: embedding every reply would cost CPU
    /// on the chat path for nothing.
    pub fn approve_proactive(&mut self, draft: &str) -> bool {
        if self.lexical_reject(draft) {
            return false;
        }
        let trimmed = draft.trim();
        let draft_vec = if trimmed.is_empty() { None } else { (self.embed)(trimmed) };
        if draft_vec.is_some() {
            let fresh = super::semantic_repeat::embed_all(self.semantic.missing(&self.recent), self.embed);
            self.semantic.absorb(fresh);
        }
        self.decide(draft, draft_vec.as_deref())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // -- similarity / normalize_text --------------------------------------------------------

    #[test]
    fn normalize_text_strips_accent_case_and_punctuation() {
        assert_eq!(normalize_text("AÇÃO, coração!"), "acao coracao");
        assert_eq!(normalize_text("É AÍ, mano!!"), "e ai mano");
    }

    #[test]
    fn normalize_text_of_empty_input_is_empty() {
        assert_eq!(normalize_text(""), "");
        assert_eq!(normalize_text("   "), "");
    }

    #[test]
    fn normalize_text_keeps_every_script_and_drops_emoji() {
        assert_eq!(normalize_text("🎮🎮🎮"), "");
        assert_eq!(normalize_text("Привет, друг!"), "привет друг");
        assert_eq!(normalize_text("今日は、いい天気!"), "今日は いい天気");
    }

    // Outside Portuguese the words every sentence has ("the", "que", "das") were read as a topic:
    // after a few unrelated lines every proactive line was held back and Mika went silent.
    #[test]
    fn unrelated_lines_are_not_a_saturated_topic_in_any_language() {
        let conversations: &[(&str, &[&str], &str)] = &[
            ("en", &[
                "The coffee is getting cold while you stare at the screen.",
                "I found the funniest video about the moon landing.",
                "Did you know that the octopus has three hearts?",
                "You should stretch, the chair is winning.",
                "The rain outside sounds like the start of a movie.",
            ], "What if we cooked something with the leftovers tonight?"),
            ("es", &[
                "Que buena musica pusiste, me dan ganas de bailar.",
                "Los pulpos tienen tres corazones, que locura.",
                "Creo que las plantas necesitan agua.",
                "Los domingos son para dormir, que conste.",
                "Mira que luna tan enorme sobre los edificios.",
            ], "Cuentame que cenaste, que los vecinos huelen a pizza."),
            ("fr", &[
                "Les nuages ressemblent a des moutons aujourd'hui.",
                "Tu as vu les prix des cartes graphiques ?",
                "Les chats dorment seize heures par jour.",
                "Pense a boire de l'eau, les reins te remercieront.",
                "J'adore les vieux films en noir et blanc.",
            ], "Et si on rangeait les cables derriere le bureau ?"),
            ("de", &[
                "Das Wetter ist heute wirklich verrückt.",
                "Hast du das neue Album schon gehört?",
                "Oktopusse haben drei Herzen, das ist doch verrückter Kram.",
                "Vergiss das Trinken nicht.",
                "Das Licht im Zimmer ist viel zu dunkel.",
            ], "Wie wäre es, wenn wir das Regal aufräumen?"),
            ("it", &[
                "Che luna enorme sopra i tetti.",
                "Non sapevo che i polpi avessero tre cuori.",
                "Mi sa che le piante hanno sete.",
                "Che profumo di pizza dalle scale.",
                "Dici che piove anche domani?",
            ], "Pensavo che potremmo riordinare la scrivania."),
            ("ru", &[
                "Знаешь, что у осьминога три сердца?",
                "Мне кажется, что цветы хотят пить.",
                "Говорят, что завтра будет дождь.",
                "Что за огромная луна над крышами!",
                "Помнишь, что обещал потянуться?",
            ], "Думаю, что пора навести порядок на столе."),
        ];
        for (language, said, fresh) in conversations {
            let mut guard = RepetitionGuard::new(REPETITION_DEFAULT_THRESHOLD, REPETITION_DEFAULT_WINDOW);
            said.iter().for_each(|line| guard.remember(line));
            let verdict = guard.review(fresh);
            assert!(!verdict.repetitive, "{language}: held back by {:?}", verdict.topic);
        }
    }

    // "time" is a team in Portuguese and "sono" is sleep: English and Italian filler must not hide them.
    #[test]
    fn a_word_that_is_filler_in_another_language_is_still_a_topic() {
        for (word, lines, fresh) in [
            ("time", ["Seu time perdeu de novo no ranking.", "Esse time precisa de um suporte melhor.", "O time adversário jogou bem."], "Monta outro time para a próxima?"),
            ("sono", ["Você está com sono de novo?", "Dormir pouco dá sono o dia inteiro.", "Esse sono todo é falta de café."], "Vai dormir que o sono passa."),
        ] {
            assert_eq!(saturated_topic(fresh, &lines.map(String::from)).as_deref(), Some(word));
        }
    }

    #[test]
    fn a_repeated_line_or_topic_is_still_caught_in_every_script() {
        for line in ["そのボス、また同じ攻撃をしてくるね", "이 보스는 또 같은 공격을 하네", "这个首领又用了同样的招式", "Этот босс опять бьёт одинаково"] {
            let mut guard = RepetitionGuard::default();
            guard.remember(line);
            assert!(guard.review(line).repetitive, "{line}");
        }
        let mut guard = RepetitionGuard::default();
        for line in ["The ping on that server is awful", "I think the ping went up again", "Your ping spiked at the worst moment"] {
            guard.remember(line);
        }
        assert_eq!(guard.review("That ping, seriously?").topic.as_deref(), Some("ping"));
    }

    #[test]
    fn similarity_same_text_is_one_and_accent_insensitive() {
        assert_eq!(similarity("Vamo nessa, MANO!", "vamo nessa mano"), 1.0);
        assert_eq!(similarity("voltou pro CS2?", "voltou pro CS2?"), 1.0);
    }

    #[test]
    fn similarity_empty_text_matches_nothing() {
        assert_eq!(similarity("", "qualquer coisa"), 0.0);
    }

    #[test]
    fn similarity_recognizes_reordering() {
        let score = similarity("Esse boss te amassou de novo?", "De novo esse boss te amassou?");
        assert!(score >= 0.75, "score = {score}");
    }

    #[test]
    fn similarity_separates_different_topics() {
        let score = similarity("E aí, voltou pro CS2?", "Cara, esse merge conflict tá feio demais");
        assert!(score < 0.2, "score = {score}");
    }

    // -- RepetitionGuard ----------------------------------------------------------------------

    #[test]
    fn first_utterance_with_no_history_is_approved_and_then_blocks_the_repeat() {
        let mut guard = RepetitionGuard::default();
        let draft = "esse boss tem um padrão de ataque bem previsível";

        assert!(guard.approve_proactive(draft));
        assert!(!guard.approve_proactive(draft));
    }

    #[test]
    fn different_topic_passes_even_with_full_history() {
        let mut guard = RepetitionGuard::default();
        guard.approve_proactive("esse boss tem um padrão de ataque bem previsível");
        assert!(guard.approve_proactive("quer que eu procure o preço desse teclado?"));
    }

    // Smoke 2026-09-27: the same terminal joke, reworded, got past the word-overlap check ~15 times.
    #[test]
    fn a_proactive_line_with_the_same_meaning_in_other_words_is_blocked() {
        fn by_subject(text: &str) -> Option<Vec<f32>> {
            Some(if text.to_lowercase().contains("terminal") { vec![1.0, 0.0] } else { vec![0.0, 1.0] })
        }
        let mut guard = RepetitionGuard::with_embed(REPETITION_DEFAULT_THRESHOLD, REPETITION_DEFAULT_WINDOW, by_subject);
        assert!(guard.approve_proactive("Terminal aberto de novo? Parece hacker de filme."));
        assert!(!guard.approve_proactive("Olha você no terminal outra vez, todo hacker de cinema."));
        assert!(guard.approve_proactive("Que tal uma pausa pra beber água?"));
    }

    #[test]
    fn remember_and_approve_proactive_share_history() {
        let mut guard = RepetitionGuard::default();
        guard.remember("esse boss tem um padrão de ataque bem previsível");
        assert!(!guard.approve_proactive("esse boss tem um padrão de ataque bem previsível"));
    }

    // Nearly every proactive line opens with an emotion tag; read as a word, "smug" saturated the
    // topic and silenced every line after it, a reminder the user asked for included.
    #[test]
    fn an_emotion_tag_is_not_a_topic() {
        let mut guard = RepetitionGuard::default();
        guard.remember("<|SMUG|> Eita, olha esse gato tentando abrir a porta do quarto");
        guard.remember("<|SMUG|> Você zerou o jogo e nem me chamou pra ver o final");
        guard.remember("<|SMUG|> Essa placa de vídeo nova vai fritar tudo aqui");
        assert!(guard.approve_proactive("<|SMUG|> Para de bobeira e vai beber uma água logo"));
    }

    #[test]
    fn empty_draft_is_never_repetitive_and_does_not_dirty_history() {
        let mut guard = RepetitionGuard::default();
        guard.remember("alguma coisa");
        assert!(!guard.review("").repetitive);
        assert!(!guard.review("   ").repetitive);
    }

    #[test]
    fn threshold_is_inclusive_at_the_exact_boundary() {
        let a = "o chefe abre a guarda depois do terceiro golpe";
        let b = "o chefe abre a guarda depois do quarto golpe";
        let score = similarity(a, b);

        let mut at_threshold = RepetitionGuard::new(score, REPETITION_DEFAULT_WINDOW);
        at_threshold.remember(a);
        assert!(at_threshold.review(b).repetitive);

        let mut above_threshold = RepetitionGuard::new(score + 0.01, REPETITION_DEFAULT_WINDOW);
        above_threshold.remember(a);
        assert!(!above_threshold.review(b).repetitive);
    }

    #[test]
    fn the_window_forgets_what_falls_out_of_it() {
        let mut guard = RepetitionGuard::new(0.75, 2);
        let old = "primeira fala da sessão";

        guard.remember(old);
        guard.remember("segunda fala completamente diferente");
        guard.remember("terceira fala sem nada a ver com as outras");

        assert!(!guard.review(old).repetitive);
    }

    #[test]
    fn saturated_topic_blocks_even_when_every_sentence_differs() {
        let mut guard = RepetitionGuard::default();
        guard.remember("o ping desse servidor tá horrível");
        guard.remember("acho que o ping subiu de novo");
        guard.remember("teu ping travou na hora errada");

        let verdict = guard.review("ping de novo, hein");
        assert!(verdict.repetitive);
        assert_eq!(verdict.reason, Some(RepetitionReason::Topic));
        assert_eq!(verdict.topic.as_deref(), Some("ping"));
    }

    #[test]
    fn preposition_is_not_treated_as_a_saturated_topic() {
        let mut guard = RepetitionGuard::default();
        guard.remember("Vi o que você escreveu sobre o deploy de ontem.");
        guard.remember("Aquele vídeo sobre teclado mecânico tava ótimo.");
        guard.remember("Achei curioso o que o cara falou sobre física quântica.");

        assert!(!guard.review("E esse artigo sobre culinária tailandesa?").repetitive);
    }

    #[test]
    fn two_mentions_are_still_conversation_not_a_broken_record() {
        let mut guard = RepetitionGuard::default();
        guard.remember("E aí, voltou pro CS2?");
        guard.remember("Cara, o CS2 de novo? Vicia mesmo.");
        assert!(!guard.review("Bora de CS2 então?").repetitive);
    }

    #[test]
    fn huge_input_does_not_panic_or_hang() {
        let mut guard = RepetitionGuard::default();
        let huge = "palavra ".repeat(20_000);

        let started = std::time::Instant::now();
        guard.remember(&huge);
        assert!(guard.review(&huge).repetitive);
        assert!(started.elapsed().as_secs() < 2, "levou {:?}", started.elapsed());
    }

    #[test]
    fn only_emoji_and_punctuation_matches_nothing() {
        let mut guard = RepetitionGuard::default();
        guard.remember("🎮🎮🎮");
        assert!(!guard.review("!!!").repetitive);
    }

    #[test]
    fn remembering_the_same_line_twice_does_not_consume_two_window_slots() {
        let mut guard = RepetitionGuard::new(0.75, 2);
        let repeated = "mesma fala";

        guard.remember(repeated);
        guard.remember(repeated);
        guard.remember("outra fala qualquer bem diferente");

        assert!(guard.review(repeated).repetitive);
    }

    #[test]
    fn review_alone_never_registers() {
        let guard = RepetitionGuard::default();
        let line = "Alguma coisa aqui";
        assert!(!guard.review(line).repetitive);
        assert!(!guard.review(line).repetitive);
    }

    // A reply's `remember` waited on the proactive embedding: the guard lock was held through it.
    #[test]
    fn the_proactive_check_embeds_without_holding_the_guard_lock() {
        static GUARD: std::sync::OnceLock<std::sync::Mutex<RepetitionGuard>> = std::sync::OnceLock::new();
        static LOCKED_DURING_EMBED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
        fn probe(text: &str) -> Option<Vec<f32>> {
            if GUARD.get().is_some_and(|g| g.try_lock().is_err()) {
                LOCKED_DURING_EMBED.store(true, std::sync::atomic::Ordering::SeqCst);
            }
            Some(if text.to_lowercase().contains("terminal") { vec![1.0, 0.0] } else { vec![0.0, 1.0] })
        }
        let guard = GUARD.get_or_init(|| std::sync::Mutex::new(RepetitionGuard::with_embed(REPETITION_DEFAULT_THRESHOLD, REPETITION_DEFAULT_WINDOW, probe)));
        assert!(approve_proactive_in(guard, "Terminal aberto de novo? Parece hacker de filme."));
        assert!(!approve_proactive_in(guard, "Olha você no terminal outra vez, todo hacker de cinema."));
        assert!(approve_proactive_in(guard, "Que tal uma pausa pra beber água?"));
        assert!(!LOCKED_DURING_EMBED.load(std::sync::atomic::Ordering::SeqCst), "embedded while holding the guard lock");
    }

    // Embedding outside the lock opens a window; a line said meanwhile must still count.
    #[test]
    fn a_line_remembered_while_the_draft_is_embedded_still_counts() {
        static GUARD: std::sync::OnceLock<std::sync::Mutex<RepetitionGuard>> = std::sync::OnceLock::new();
        fn probe(text: &str) -> Option<Vec<f32>> {
            if text.contains("cinema") {
                let mut guard = GUARD.get().expect("guard").try_lock().expect("embedding must not hold the lock");
                guard.remember("Terminal aberto de novo? Parece hacker de filme.");
            }
            Some(if text.to_lowercase().contains("terminal") { vec![1.0, 0.0] } else { vec![0.0, 1.0] })
        }
        let guard = GUARD.get_or_init(|| std::sync::Mutex::new(RepetitionGuard::with_embed(REPETITION_DEFAULT_THRESHOLD, REPETITION_DEFAULT_WINDOW, probe)));
        assert!(!approve_proactive_in(guard, "Olha você no terminal outra vez, todo hacker de cinema."));
        assert_eq!(lock(guard).recent().len(), 1, "the rejected draft is not recorded");
    }

    // Smoke 2026-09-27: reworded lines about the same subject still passed; the novelty prompt
    // needs the subjects, not only the lines.
    #[test]
    fn covered_topics_are_the_subjects_repeated_across_lines_most_frequent_first() {
        let recent = [
            "<|SMUG|> Terminal aberto de novo? Parece hacker de filme.",
            "Olha você no terminal outra vez, todo hacker de cinema.",
            "Ainda no terminal? Bebe uma água agora.",
            "Bora uma partida de CS2 agora?",
        ]
        .map(String::from);
        assert_eq!(covered_topics(&recent), vec!["terminal".to_string(), "hacker".to_string()]);
    }

    #[test]
    fn a_subject_said_once_is_not_covered() {
        assert!(covered_topics(&["Terminal aberto.".to_string(), "Bora beber água?".to_string()]).is_empty());
    }
}
