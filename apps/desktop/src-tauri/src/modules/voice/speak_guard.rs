//! What Mika just said aloud: `voice::auto_speak` asks it not to say a line twice, and a turn that comes
//! after a barge-in asks how much of the last reply was heard (`brain::awareness::interruption`).
//!
//! `EventKey::TtsAudioReady` carries no text, so whoever has it feeds the process-wide tracker
//! ([`global`]): [`mark_spoken`] for each piece spoken and [`reset_turn`] when a new turn starts.
//!
//! **`spoken_prefix` é uma aproximação, não `AutoSpeakTurn.streamSpokenLiteral` fiel.** O TS
//! concatena os trechos do turno ATUAL, resetados em `onTurnStart`; aqui replicamos isso com
//! [`SpeakGuard::turn_prefix`] SE o chamador de fato chamar `reset_turn` no início do turno — sem
//! essa chamada, o prefixo cresce turno após turno (nunca fica staleado por TTL, ao contrário de
//! `recent`). Divergência aceita e não escondida: melhor um prefixo levemente velho do que nenhum.

use std::sync::{Mutex, OnceLock};

const TTL_MS: u64 = 10_000;
const NEAR_WINDOW_MS: u64 = 2_000;

struct Entry {
    timestamp_ms: u64,
    text: String,
    inserted_at_ms: u64,
}

/// Espelha o array de módulo `recent` do TS — aqui um struct instanciável em vez de estado global
/// direto, para os testes poderem exercitar uma instância ISOLADA (ver [`global`] para o singleton
/// de processo que a produção usa).
pub struct SpeakGuard {
    recent: Vec<Entry>,
    /// Concatenação dos textos RAW (não normalizados) marcados desde o último [`Self::reset_turn`]
    /// — ver o cabeçalho do arquivo ("`spoken_prefix` é uma aproximação").
    turn_prefix: String,
}

fn normalize(text: &str) -> String {
    text.trim().to_lowercase().split_whitespace().collect::<Vec<_>>().join(" ").chars().take(500).collect()
}

impl SpeakGuard {
    pub fn new() -> Self {
        Self { recent: Vec::new(), turn_prefix: String::new() }
    }

    fn cleanup(&mut self, now_ms: u64) {
        self.recent.retain(|e| now_ms.saturating_sub(e.inserted_at_ms) <= TTL_MS);
    }

    /// Porte de `markSpoken(timestamp, text)`. `now_ms` é o "agora" do chamador (`Date.now()` no
    /// TS), separado de `timestamp_ms` (quando aquele trecho foi de fato falado) pelo mesmo motivo
    /// do original: os dois só coincidem quando não há atraso entre falar e registrar. Também
    /// acumula `text` (RAW, sem normalizar) em [`Self::turn_prefix`] — ver [`Self::spoken_prefix`].
    pub fn mark_spoken(&mut self, timestamp_ms: u64, text: &str, now_ms: u64) {
        self.cleanup(now_ms);
        let trimmed = text.trim();
        if !trimmed.is_empty() {
            if !self.turn_prefix.is_empty() {
                self.turn_prefix.push(' ');
            }
            self.turn_prefix.push_str(trimmed);
        }
        let normalized = normalize(text);
        self.recent.push(Entry { timestamp_ms, text: normalized, inserted_at_ms: now_ms });
    }

    /// Zera o prefixo acumulado — o chamador chama isto no início de cada turno de fala (ver o
    /// cabeçalho do arquivo). NÃO mexe em `recent`/TTL.
    pub fn reset_turn(&mut self) {
        self.turn_prefix.clear();
    }

    /// Aproximação de `AutoSpeakTurn.spokenPrefix()` — ver o cabeçalho do arquivo.
    pub fn spoken_prefix(&self) -> String {
        self.turn_prefix.clone()
    }

    /// Porte de `wasSpokenInTurn`.
    pub fn was_spoken_in_turn(&mut self, timestamp_ms: u64, candidate: &str, now_ms: u64) -> bool {
        self.cleanup(now_ms);
        let norm = normalize(candidate);
        self.recent.iter().any(|e| {
            e.text == norm && timestamp_ms.abs_diff(e.timestamp_ms) <= NEAR_WINDOW_MS
        })
    }

}

impl Default for SpeakGuard {
    fn default() -> Self {
        Self::new()
    }
}

static GLOBAL: OnceLock<Mutex<SpeakGuard>> = OnceLock::new();

/// O tracker de processo que a produção usa — ver o cabeçalho do arquivo. Testes usam
/// `SpeakGuard::new()` isolado (mesmo motivo de `listening_state::global`: um `OnceLock`
/// compartilhado entre `#[test]`/`#[tokio::test]` rodando em paralelo seria flaky pelo vizinho).
pub fn global() -> &'static Mutex<SpeakGuard> {
    GLOBAL.get_or_init(|| Mutex::new(SpeakGuard::new()))
}

/// Lock envenenado degrada para NO-OP — mesma escolha de `listening_state.rs`/`AbortRegistry`:
/// um tracker informativo não pode derrubar o laço de fala por causa de um panic em outra thread.
///
/// Chamado por `voice::auto_speak` (`mod.rs`, `assistant_message.rs`) a cada trecho enfileirado para
/// falar — quem tem o texto de cada trecho é ele, não o barramento.
pub fn mark_spoken(timestamp_ms: u64, text: &str, now_ms: u64) {
    if let Ok(mut guard) = global().lock() {
        guard.mark_spoken(timestamp_ms, text, now_ms);
    }
}

/// Zera o prefixo do turno (`auto_speak::mod.rs`, em `chat:thinking-start`).
pub fn reset_turn() {
    if let Ok(mut guard) = global().lock() {
        guard.reset_turn();
    }
}

/// Read when the user talks over her (`brain::awareness::interruption::cut_off`).
pub fn spoken_prefix() -> String {
    global().lock().map(|g| g.spoken_prefix()).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn was_spoken_in_turn_matches_only_within_the_near_window() {
        let mut g = SpeakGuard::new();
        g.mark_spoken(1_000, "boa noite", 1_000);
        assert!(g.was_spoken_in_turn(2_500, "boa noite", 1_000));
        assert!(!g.was_spoken_in_turn(4_000, "boa noite", 1_000), "fora da janela de 2s");
    }

    #[test]
    fn normalize_collapses_whitespace_and_case() {
        let mut g = SpeakGuard::new();
        g.mark_spoken(0, "  Boa   Noite  ", 0);
        assert!(g.was_spoken_in_turn(0, "boa noite", 0));
    }

    // --- spoken_prefix / reset_turn -----------------------------------------------------------

    #[test]
    fn spoken_prefix_starts_empty() {
        let g = SpeakGuard::new();
        assert_eq!(g.spoken_prefix(), "");
    }

    #[test]
    fn spoken_prefix_accumulates_raw_text_across_marks_in_the_same_turn() {
        let mut g = SpeakGuard::new();
        g.mark_spoken(0, "Oi!", 0);
        g.mark_spoken(1_000, "Tudo bem?", 1_000);
        assert_eq!(g.spoken_prefix(), "Oi! Tudo bem?", "concatena RAW, sem normalizar (mesmo texto literal do TS)");
    }

    #[test]
    fn reset_turn_clears_the_prefix() {
        let mut g = SpeakGuard::new();
        g.mark_spoken(0, "vamos jogar", 0);
        g.reset_turn();
        assert_eq!(g.spoken_prefix(), "", "prefixo zera no início do novo turno");
    }

    #[test]
    fn mark_spoken_with_blank_text_does_not_add_a_stray_separator() {
        let mut g = SpeakGuard::new();
        g.mark_spoken(0, "oi", 0);
        g.mark_spoken(1_000, "   ", 1_000);
        assert_eq!(g.spoken_prefix(), "oi");
    }

    // --- global() ------------------------------------------------------------------------------

    /// Mesma prova de `abort_registry.rs`/`listening_state.rs` — só identidade, sem mutar estado,
    /// para não colidir com outro teste deste binário rodando em paralelo.
    #[test]
    fn global_returns_the_same_process_wide_instance() {
        assert!(std::ptr::eq(global(), global()));
    }
}
