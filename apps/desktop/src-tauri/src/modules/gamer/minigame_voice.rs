//! Truco falado: com a mesa esperando o usuário, "truco!", "aceito" ou "corro" no microfone vale
//! como o botão. A mesa arma a escuta (`mini-game:listen`) enquanto houver um lance possível, e a
//! fala reconhecida não vira turno de chat.

use std::sync::{Arc, LazyLock, Mutex, MutexGuard};

use async_trait::async_trait;
use serde::Deserialize;
use serde_json::{json, Value};

use super::iso_time::now_ms;
use super::rpc::PLUGIN_ID;
use crate::modules::plugins::rpc::{registry, RpcHandler};
use crate::modules::voice::silence_command::strip_accent;

/// A mesa renova a escuta a cada consulta; sem ela (janela fechada), a escuta vence sozinha.
const LISTEN_MS: u64 = 4_000;
/// "Truco, sua ladra!" é um pedido; uma frase inteira que começa com "truco" é conversa.
const MAX_WORDS: usize = 4;
/// O que costuma vir antes do lance: "é truco", "eu aceito", "então corro".
const LEAD_INS: &[&str] = &["e", "eu", "ta", "entao", "mika"];

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub(super) enum VoiceMove {
    Truco,
    Seis,
    Nove,
    Doze,
    Accept,
    Fold,
}

impl VoiceMove {
    fn as_str(self) -> &'static str {
        match self {
            Self::Truco => "truco",
            Self::Seis => "seis",
            Self::Nove => "nove",
            Self::Doze => "doze",
            Self::Accept => "accept",
            Self::Fold => "fold",
        }
    }

    /// Já dobradas por [`fold`]. Os idiomas do app dizem o que a dica da mesa sugere em cada um.
    fn phrases(self) -> &'static [&'static str] {
        match self {
            Self::Truco => &["truco", "trucado", "труко", "トゥルーコ", "トルコ", "트루코"],
            Self::Seis => &["seis", "pede seis", "meio pau", "6"],
            Self::Nove => &["nove", "nueve", "pede nove", "9"],
            Self::Doze => &["doze", "doce", "pede doze", "12"],
            Self::Accept => &[
                "aceito", "aceita", "desce", "eu quero", "quero", "pode vir", "accept", "i accept", "quiero", "acepto",
                "j accepte", "accepte", "accetto", "ich nehme an", "annehmen", "受ける", "수락", "принимаю", "接受",
            ],
            Self::Fold => &[
                "corro", "corri", "fujo", "nao quero", "nao aceito", "to fora", "fold", "i fold", "no quiero",
                "me retiro", "je fuis", "mi ritiro", "ich passe", "passe", "降りる", "포기", "пас", "弃牌",
            ],
        }
    }
}

/// Minúsculas, sem acento nem pontuação, e sem letra esticada: "TRUUUCO!" → "truco".
fn fold(text: &str) -> String {
    let spaced: String = text
        .chars()
        .flat_map(char::to_lowercase)
        .map(strip_accent)
        .map(|ch| if ch.is_alphanumeric() { ch } else { ' ' })
        .collect();
    let mut chars: Vec<char> = spaced.trim().chars().collect();
    chars.dedup();
    chars.into_iter().collect()
}

fn says(spoken: &str, phrase: &str) -> bool {
    spoken.strip_prefix(fold(phrase).as_str()).is_some_and(|rest| rest.is_empty() || rest.starts_with(' '))
}

fn recognize(text: &str, moves: &[VoiceMove]) -> Option<VoiceMove> {
    let spoken = fold(text);
    if spoken.split(' ').count() > MAX_WORDS {
        return None;
    }
    let said = |spoken: &str| moves.iter().copied().find(|m| m.phrases().iter().any(|phrase| says(spoken, phrase)));
    said(&spoken).or_else(|| {
        let (first, rest) = spoken.split_once(' ')?;
        LEAD_INS.contains(&first).then(|| said(rest)).flatten()
    })
}

#[derive(Default)]
struct Ear {
    moves: Vec<VoiceMove>,
    until_ms: u64,
    heard: Option<VoiceMove>,
}

impl Ear {
    /// Renova a escuta e entrega o lance dito desde a última consulta, se ainda valer.
    fn listen(&mut self, moves: Vec<VoiceMove>, now_ms: u64) -> Option<VoiceMove> {
        let heard = self.heard.take().filter(|heard| moves.contains(heard));
        // Lance entregue fecha a escuta: a mesa muda antes de ela poder ouvir outro.
        self.moves = if heard.is_some() { Vec::new() } else { moves };
        self.until_ms = now_ms + LISTEN_MS;
        heard
    }

    fn hear(&mut self, text: &str, now_ms: u64) -> bool {
        if now_ms > self.until_ms || self.heard.is_some() {
            return false;
        }
        self.heard = recognize(text, &self.moves);
        self.heard.is_some()
    }
}

static EAR: LazyLock<Mutex<Ear>> = LazyLock::new(Mutex::default);

fn ear() -> MutexGuard<'static, Ear> {
    EAR.lock().unwrap_or_else(|e| e.into_inner())
}

/// `true` quando a fala era um lance da mesa aberta e não deve virar turno de chat.
pub(crate) fn hear(text: &str) -> bool {
    ear().hear(text, now_ms())
}

struct MiniGameListen;

#[async_trait]
impl RpcHandler for MiniGameListen {
    async fn call(&self, args: Value) -> Result<Value, String> {
        let moves: Vec<VoiceMove> =
            serde_json::from_value(args.get("moves").cloned().unwrap_or_default()).map_err(|e| format!("mini-game:listen: {e}"))?;
        Ok(json!({ "heard": ear().listen(moves, now_ms()).map(VoiceMove::as_str) }))
    }
}

pub(super) fn register() {
    registry().register(PLUGIN_ID, "mini-game:listen", Arc::new(MiniGameListen));
}

#[cfg(test)]
#[path = "minigame_voice_tests.rs"]
mod tests;
