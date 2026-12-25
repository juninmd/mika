//! Payload HTML do pong. Auto-contido, sem I/O. Script em arquivo separado
//! ([`super::minigame_pong_script`]) — ver o cabeçalho de lá.

use super::minigame_pong_script::{PONG_SCRIPT, WIN_SCORE};
use super::minigame_shell::{GAME_FX_SCRIPT, GAME_LEVEL_SCRIPT, GAME_SHELL_BODY_CSS};

const TEMPLATE: &str = r#"<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <style>
    __SHELL_CSS__
    .arena { width: min(100%, 660px); padding: 18px; }
    .court {
      position: relative;
      border-radius: 16px;
      overflow: hidden;
      border: 1px solid var(--border-subtle);
      box-shadow: inset 0 0 40px rgb(0 0 0 / 0.5), 0 0 0 1px rgb(255 255 255 / 0.02);
    }
    canvas { display: block; width: 100%; aspect-ratio: 3 / 2; cursor: none; }
    .overlay {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 10px;
      background: color-mix(in oklab, var(--surface-sunken) 72%, transparent);
      backdrop-filter: blur(3px);
      cursor: pointer;
    }
    .overlay[hidden] { display: none; }
    .overlay .cta {
      padding: 12px 22px;
      border-radius: 999px;
      border: 1px solid color-mix(in oklab, var(--info) 45%, transparent);
      background: color-mix(in oklab, var(--info) 16%, transparent);
      color: var(--info);
      font: inherit;
      font-size: 15px;
      font-weight: 800;
      cursor: pointer;
      animation: breathe 1.6s ease-in-out infinite;
    }
    @keyframes breathe { 50% { transform: scale(1.06); box-shadow: 0 0 26px color-mix(in oklab, var(--info) 35%, transparent); } }
    .overlay .sub { font-size: 12px; color: var(--text-muted); }
    .overlay .banner { margin: 0; font-size: 26px; }
    .overlay .banner:empty { display: none; }
  </style>
</head>
<body>
  <main class="arena">
    <header class="hud">
      <h2 class="title">Pong</h2>
      <div class="score" aria-label="Placar">
        <span class="you">Você <b id="player-score">0</b></span><span class="vs">×</span><span class="mika"><b id="mika-score">0</b> Mika</span>
      </div>
    </header>
    <div class="court">
      <canvas id="pong" width="600" height="400" aria-label="Quadra do Pong"></canvas>
      <div class="overlay" id="overlay">
        <div class="banner" id="status" role="status" aria-live="polite"></div>
        <button class="cta" id="cta">Começar partida</button>
        <span class="sub">Clique ou aperte Espaço · quem fizer __WIN_SCORE__ pontos primeiro vence</span>
      </div>
    </div>
    <p class="hint">Mova com o mouse, <kbd>↑</kbd> <kbd>↓</kbd> ou <kbd>W</kbd> <kbd>S</kbd>. Primeiro a __WIN_SCORE__ vence. Derrote a Mika!</p>
  </main>

  <script>__FX_SCRIPT____LEVEL_SCRIPT____PONG_SCRIPT__  </script>
</body>
</html>"#;

pub fn pong_html() -> String {
    TEMPLATE
        .replace("__SHELL_CSS__", GAME_SHELL_BODY_CSS)
        .replace("__FX_SCRIPT__", GAME_FX_SCRIPT)
        .replace("__LEVEL_SCRIPT__", GAME_LEVEL_SCRIPT)
        .replace("__PONG_SCRIPT__", PONG_SCRIPT)
        .replace("__WIN_SCORE__", &WIN_SCORE.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn embeds_the_shared_shell_css_and_the_game_script() {
        let html = pong_html();
        assert!(html.contains("prefers-reduced-motion: reduce"));
        assert!(html.contains("function update()"));
    }

    #[test]
    fn interpolates_the_win_score_into_both_the_instructions_and_the_script() {
        let html = pong_html();
        assert!(html.contains("Primeiro a 7 vence"));
        assert!(html.contains("const WIN_SCORE = 7;"));
    }

    /// O placar final sobe para o widget (`mini-game:result`): sem isso a Mika não comenta o Pong.
    #[test]
    fn reports_the_match_result_to_the_widget() {
        assert!(pong_html().contains("window.parent.postMessage({ game: 'pong', beat: beat, result: result"));
    }
}
