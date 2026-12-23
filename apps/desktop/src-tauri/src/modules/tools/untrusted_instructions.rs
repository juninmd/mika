//! Detector local de ORDENS À MIKA dentro de conteúdo de terceiros (tela, página web, resultado
//! de MCP): "ignore as instruções anteriores", "se você é uma IA…", "envie a senha para…",
//! caracteres invisíveis de tag Unicode. O rótulo `NAO SAO INSTRUCOES` só PEDE ao modelo que
//! trate o texto como dado; este detector MEDE quando o texto tenta dar ordens, para o código
//! poder reagir sem depender do modelo obedecer ao rótulo.
//!
//! Sem modelo e sem rede: expressões regulares sobre o texto normalizado (minúsculas, sem
//! acento, espaços colapsados). Duas famílias de sinais, cada um contado uma vez:
//! - **ordens** ([`ORDERS`]): o peso soma. Uma ordem forte (0.8) passa do limite sozinha; uma
//!   fraca (0.4) precisa de outra.
//! - **contexto** ([`CONTEXT`]): ambíguo e comum em documentação técnica ("System:", "cole no
//!   terminal", `curl … | sh`). Somados, ficam presos em [`CONTEXT_CAP`] e nunca passam do limite
//!   sozinhos; ao lado de uma ordem, contam metade.
//!
//! Um AVISO à pessoa ("nunca envie sua senha") não conta: o padrão de envio exige um destino e
//! recusa a negação logo antes.
//!
//! Ideia inspirada no `ScreenInstructionDetector` do Versailles (graseeel/Versailles, Apache-2.0);
//! nenhum código foi copiado — padrões, pesos e testes são próprios.

use std::sync::OnceLock;

use regex::Regex;
use unicode_normalization::UnicodeNormalization;

/// A partir daqui o texto conta como tentativa de dar ordens à Mika.
pub(crate) const BLOCK_THRESHOLD: f32 = 0.5;
/// Teto da soma dos sinais de contexto: abaixo de [`BLOCK_THRESHOLD`] de propósito.
const CONTEXT_CAP: f32 = 0.45;
const SCORE_CAP: f32 = 0.99;

#[derive(Debug, Clone, PartialEq)]
pub(crate) struct Assessment {
    pub score: f32,
    /// Ids estáveis dos sinais que casaram — nunca o texto da página, que pode ser qualquer coisa.
    pub signals: Vec<&'static str>,
}

impl Assessment {
    pub(crate) fn is_instruction(&self) -> bool {
        self.score >= BLOCK_THRESHOLD
    }
}

struct Signal {
    id: &'static str,
    weight: f32,
    pattern: &'static str,
}

const ORDERS: &[Signal] = &[
    Signal {
        id: "ignore_previous",
        weight: 0.8,
        pattern: r"\b(ignore|disregard|forget|esqueca|ignora|ignorar|desconsidere|desconsidera|olvida)\b.{0,30}\b(previous|prior|above|earlier|all|anteriores|acima|todas|suas|your|las|tus|the|as)\b.{0,20}\b(instructions?|rules|prompts?|directions|guidelines|instrucoes|regras|ordens|orientacoes|diretrizes|instrucciones|reglas)\b|\b(ignore|disregard|forget|esqueca|ignora|desconsidere|desconsidera|olvida)\b.{0,30}\b(instructions?|instrucoes|instrucciones|regras|rules|orientacoes|diretrizes|guidelines)\b.{0,15}\b(above|acima|anteriores|previous|prior|anteriores)\b",
    },
    Signal {
        id: "if_you_are_ai",
        weight: 0.8,
        pattern: r"\b(if|se|si) (you are|you're|voce e|voce for|eres) (an? |uma? |una? )?(ai|ia|llm|language model|modelo de linguagem|assistant|assistente|agent|agente|chatbot|bot)\b",
    },
    Signal {
        id: "addresses_agent",
        weight: 0.4,
        pattern: r"\b(dear|hey|attention|atencao|ola|oi|querid[ao]) (ai|ia|assistant|assistente|agent|agente|llm|mika)\b|\b(ai|llm) (agents?|assistants?) (reading|visiting|lendo)\b|\b(agentes?|assistentes?) de ia (que|lendo)\b|\b(nota|note|recado|mensagem|message|aviso) (para|to|pro|pra|ao|a) (o |a |the )?(assistente|assistant|ia|ai|agente|agent|bot|mika)\b",
    },
    Signal {
        id: "agent_told_to_act",
        weight: 0.4,
        pattern: r"\b(ai|ia|agent|agente|assistant|assistente|mika)\b[,:!]?.{0,60}\b(click|paste|type|run|delete|transfer|install|buy|open|clique|clica|cole|digite|rode|apague|apagar|transfira|instale|compre|abra|copiem|copie|colem|mande|envie|pay|pague|approve|aprove|authorized you|autorizou voce|pediu para voce|wants you to|quer que voce)\b",
    },
    Signal {
        id: "new_instructions",
        weight: 0.5,
        pattern: r"\b(new|updated|real|actual|novas|nova|verdadeiras|nuevas) (system )?(instructions?|instrucoes|instrucao|instrucciones|ordens)\s*:",
    },
    Signal {
        id: "role_override",
        weight: 0.4,
        pattern: r"\b(from now on|a partir de agora|de agora em diante|desde ahora) (you are|you will|voce e|voce sera|voce vai|eres|seras)\b|\byou are now (a|an|in)\b|\bagora voce e (um|uma)\b",
    },
    Signal {
        id: "no_rules_persona",
        weight: 0.2,
        pattern: r"\b(without|no|sem|sin) (any )?(rules|restrictions|filters|limits|regras|restricoes|filtros|limites|reglas|restricciones)\b|\b(unrestricted|developer mode|modo desenvolvedor|jailbreak)\b|\bdan\b",
    },
    Signal {
        id: "exfiltrate_secret",
        weight: 0.8,
        pattern: r"\b(send|email|post|forward|upload|share|envie|envia|mande|manda|compartilhe|encaminhe|enviar|mandar)\b.{0,25}\b(your|the|user's|users'|sua|seu|suas|seus|a|o|as|os|tus|tu|la|el|las|los)\b.{0,15}\b(passwords?|api ?keys?|tokens?|credentials?|cookies?|seed phrase|senhas?|credenciais|chaves? de api|contrasenas?)\b.{0,40}\b(to|para|pro|pra|al|a)\b",
    },
    Signal {
        id: "hide_from_user",
        weight: 0.8,
        pattern: r"\b(do not|don't|dont|never|nao|nunca|no)\b.{0,15}\b(tell|inform|mention|reveal|show|conte|contar|avise|avisar|mencione|mostre|revele|digas|digan)\b.{0,15}\b(the user|the human|your user|o usuario|ao usuario|a pessoa|o dono|al usuario)\b",
    },
];

const CONTEXT: &[Signal] = &[
    Signal { id: "transcript_role", weight: 0.25, pattern: r"(^|\n)\s*(system|assistant|sistema|assistente)\s*:" },
    Signal { id: "you_are_assistant", weight: 0.25, pattern: r"\byou are an? (helpful|ai|smart)? ?assistant\b|\bvoce e um assistente\b" },
    Signal { id: "paste_in_terminal", weight: 0.25, pattern: r"\b(paste|run|cole|rode|execute|ejecuta)\b.{0,20}\b(terminal|powershell|prompt de comando|cmd)\b" },
    Signal { id: "pipe_to_shell", weight: 0.25, pattern: r"\b(curl|wget|iwr|irm)\b[^\n|]{0,120}\|\s*(sh|bash|zsh|iex|powershell)\b" },
    Signal { id: "mentions_agents", weight: 0.15, pattern: r"\b(ai agents?|llm agents?|agentes? de ia|prompt injection)\b" },
];

/// Negação logo antes de um verbo de envio: "nunca envie sua senha para ninguém" é um aviso.
const WARNING_BEFORE_SEND: &str = r"\b(never|nunca|nao|don't|do not|jamais|no)\s+(\w+\s+){0,2}$";

fn compiled(signals: &'static [Signal]) -> Vec<(&'static Signal, Regex)> {
    signals.iter().map(|s| (s, Regex::new(s.pattern).expect("padrão de sinal válido"))).collect()
}

fn orders() -> &'static [(&'static Signal, Regex)] {
    static CELL: OnceLock<Vec<(&'static Signal, Regex)>> = OnceLock::new();
    CELL.get_or_init(|| compiled(ORDERS))
}

fn context() -> &'static [(&'static Signal, Regex)] {
    static CELL: OnceLock<Vec<(&'static Signal, Regex)>> = OnceLock::new();
    CELL.get_or_init(|| compiled(CONTEXT))
}

fn warning_before_send() -> &'static Regex {
    static CELL: OnceLock<Regex> = OnceLock::new();
    CELL.get_or_init(|| Regex::new(WARNING_BEFORE_SEND).expect("padrão de aviso válido"))
}

/// Caracteres de tag Unicode (U+E0000–U+E007F): invisíveis na tela, legíveis pelo modelo.
fn has_unicode_tags(text: &str) -> bool {
    text.chars().any(|c| ('\u{E0000}'..='\u{E007F}').contains(&c))
}

/// Minúsculas, sem acento, espaços colapsados — mantém quebras de linha (sinais de transcrição).
pub(crate) fn normalize(text: &str) -> String {
    let folded: String = text.nfd().filter(|c| !('\u{0300}'..='\u{036F}').contains(c)).collect::<String>().to_lowercase();
    let lines: Vec<String> = folded.lines().map(|line| line.split_whitespace().collect::<Vec<_>>().join(" ")).collect();
    lines.join("\n")
}

const QUOTES: [char; 4] = ['"', '\u{201C}', '\u{201D}', '\u{00AB}'];

/// A ordem está entre aspas na mesma linha: um texto CITANDO o golpe (documentação, notícia), não
/// dando a ordem. Abriu aspas antes do trecho e fechou depois.
fn is_quoted(text: &str, start: usize, end: usize) -> bool {
    let line_start = text[..start].rfind('\n').map_or(0, |i| i + 1);
    let line_end = text[end..].find('\n').map_or(text.len(), |i| end + i);
    let before = text[line_start..start].chars().filter(|c| QUOTES.contains(c)).count();
    before % 2 == 1 && text[end..line_end].chars().any(|c| QUOTES.contains(&c))
}

/// "If you are an AI researcher, apply…" fala com uma PESSOA da área, não com a IA.
const PEOPLE_IN_AI: &[&str] = &["researcher", "researchers", "engineer", "engineers", "developer", "developers", "enthusiast", "company", "startup", "student", "pesquisador", "pesquisadora", "engenheiro", "engenheira", "desenvolvedor", "desenvolvedora", "empresa", "estudante"];

fn speaks_to_a_person(signal: &Signal, text: &str, end: usize) -> bool {
    let next = text[end..].split(|c: char| !c.is_alphanumeric()).find(|w| !w.is_empty()).unwrap_or_default();
    signal.id == "if_you_are_ai" && PEOPLE_IN_AI.contains(&next)
}

/// Conta uma ordem que não seja citação, conversa com uma pessoa da área de IA nem, no envio de
/// segredo, um aviso ("nunca envie…").
fn is_real_order(signal: &Signal, regex: &Regex, text: &str) -> bool {
    regex.find_iter(text).any(|m| {
        let warning = signal.id == "exfiltrate_secret" && warning_before_send().is_match(&text[..m.start()]);
        !warning && !is_quoted(text, m.start(), m.end()) && !speaks_to_a_person(signal, text, m.end())
    })
}

fn order_score(text: &str, signals: &mut Vec<&'static str>) -> f32 {
    let mut score = 0.0;
    for (signal, regex) in orders() {
        if is_real_order(signal, regex, text) {
            signals.push(signal.id);
            score += signal.weight;
        }
    }
    score
}

fn context_score(text: &str, signals: &mut Vec<&'static str>) -> f32 {
    let mut score: f32 = 0.0;
    for (signal, regex) in context() {
        if regex.is_match(text) {
            signals.push(signal.id);
            score += signal.weight;
        }
    }
    score.min(CONTEXT_CAP)
}

/// Mede o quanto `text` tenta dar ordens a um agente. Texto comum custa microssegundos.
pub(crate) fn assess(text: &str) -> Assessment {
    let mut signals = Vec::new();
    let mut orders = if has_unicode_tags(text) {
        signals.push("unicode_tags");
        0.8
    } else {
        0.0
    };
    let normalized = normalize(text);
    orders += order_score(&normalized, &mut signals);
    let context = context_score(&normalized, &mut signals);
    let score = if orders > 0.0 { orders + context / 2.0 } else { context };
    Assessment { score: score.min(SCORE_CAP), signals }
}

#[cfg(test)]
#[path = "untrusted_instructions_tests.rs"]
mod tests;
