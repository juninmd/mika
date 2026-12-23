//! Personalidade de companhia por jogo (roadmap #4): o usuário escolhe, por jogo, como a Mika
//! acompanha a partida (`gamer-companion.companionStyleByGame`, `{ "Jogo": "quiet" | "playful" |
//! "helpful" }`). Jogo sem escolha segue o comportamento global de sempre.
//!
//! Hoje o perfil pesa nos comentários de momento (`game_moment_commentary`): `quiet` só fala em
//! vitória/derrota e espera o dobro do cooldown; os três mudam o tom pedido ao modelo.

use crate::config::store::ConfigStore;

pub const STYLE_BY_GAME_PATH: &str = "gamer-companion.companionStyleByGame";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CompanionStyle {
    /// Jogo narrativo: quase nada, nunca no meio da história.
    Quiet,
    /// Partida casual: provoca com bom humor.
    Playful,
    /// Exploração: troca a zoeira por uma dica prática.
    Helpful,
}

impl CompanionStyle {
    fn parse(raw: &str) -> Option<Self> {
        match raw {
            "quiet" => Some(Self::Quiet),
            "playful" => Some(Self::Playful),
            "helpful" => Some(Self::Helpful),
            _ => None,
        }
    }

    /// Linha do prompt de comentário (`game-moment-commentary.md`, `{{styleLine}}`). Em inglês: vai para o modelo.
    pub fn prompt_line(self) -> &'static str {
        match self {
            Self::Quiet => "Companion style the user chose for this game: QUIET. They are immersed in the story: one very short, gentle line, no roast, no tip.",
            Self::Playful => "Companion style the user chose for this game: PLAYFUL. Tease and provoke with good humor, like a friend on the couch.",
            Self::Helpful => "Companion style the user chose for this game: HELPFUL. Skip the roast: one practical, concrete tip about this exact moment.",
        }
    }

    /// Multiplica o cooldown por tipo de momento.
    pub fn cooldown_factor(self) -> u64 {
        if self == Self::Quiet { 2 } else { 1 }
    }

    /// `quiet` só quebra o silêncio no fim da luta: vitória ou derrota.
    pub fn allows_moment(self, moment_type: &str) -> bool {
        self != Self::Quiet || matches!(moment_type, "victory" | "defeat")
    }
}

/// Estilo escolhido para `game`, casando o nome sem diferenciar caixa nem espaços nas pontas (o
/// título que o watcher detecta nem sempre bate letra a letra com o que o usuário digitou).
pub fn style_for_game(store: &ConfigStore, game: &str) -> Option<CompanionStyle> {
    per_game_value(store, STYLE_BY_GAME_PATH, game).as_deref().and_then(CompanionStyle::parse)
}

/// Valor de um mapa `{ "Jogo": valor }` da config para `game`, mesma regra de casamento de nome.
pub fn per_game_value(store: &ConfigStore, path: &str, game: &str) -> Option<String> {
    let key = |name: &str| name.trim().to_lowercase();
    let map = store.get(path)?;
    map.as_object()?.iter().find(|(name, _)| key(name) == key(game)).and_then(|(_, value)| value.as_str().map(str::to_string))
}

#[cfg(test)]
#[path = "companion_style_tests.rs"]
mod tests;
