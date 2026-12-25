//! Payload HTML do jogo da velha. Auto-contido, sem I/O. Script em arquivo separado
//! ([`super::minigame_tictactoe_script`]) — ver o cabeçalho de lá.

use super::minigame_shell::{GAME_FX_SCRIPT, GAME_LEVEL_SCRIPT, GAME_SHELL_BODY_CSS};
use super::minigame_tictactoe_script::TICTACTOE_SCRIPT;

const TEMPLATE: &str = r#"<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <style>
    __SHELL_CSS__
    .arena { width: min(100%, 420px); }
    .arena .btn { margin-top: 18px; }
    .turns { display: flex; justify-content: center; gap: 8px; }
    .turn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 12px;
      border-radius: 999px;
      border: 1px solid var(--border-subtle);
      font-size: 12px;
      font-weight: 700;
      color: var(--text-muted);
      transition: all 0.25s;
    }
    .turn.active { color: var(--tone); border-color: color-mix(in oklab, var(--tone) 50%, transparent); background: color-mix(in oklab, var(--tone) 12%, transparent); box-shadow: 0 0 18px color-mix(in oklab, var(--tone) 25%, transparent); }
    #turn-you { --tone: var(--info); }
    #turn-mika { --tone: var(--accent); }
    .dots { display: none; gap: 3px; }
    .turn.thinking .dots { display: inline-flex; }
    .dots i { width: 4px; height: 4px; border-radius: 50%; background: currentColor; animation: blink 1s infinite; }
    .dots i:nth-child(2) { animation-delay: 0.15s; }
    .dots i:nth-child(3) { animation-delay: 0.3s; }
    @keyframes blink { 0%, 80%, 100% { opacity: 0.25; transform: translateY(0); } 40% { opacity: 1; transform: translateY(-3px); } }
    .board-wrap { position: relative; margin: 16px auto 0; width: min(100%, 318px); }
    .board { position: relative; display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
    .cell {
      aspect-ratio: 1;
      padding: 0;
      border-radius: 16px;
      border: 1px solid var(--border-subtle);
      background: linear-gradient(160deg, var(--surface-raise), color-mix(in oklab, var(--surface-raise) 60%, var(--surface-sunken)));
      box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.05);
      cursor: pointer;
      transition: transform 0.18s cubic-bezier(0.2, 1.4, 0.4, 1), border-color 0.2s, background 0.2s;
    }
    .cell:empty:hover { transform: translateY(-3px); border-color: color-mix(in oklab, var(--info) 55%, transparent); }
    .cell:empty:hover::after { content: "×"; font-size: 54px; line-height: 1; color: color-mix(in oklab, var(--info) 35%, transparent); }
    .board.over .cell { cursor: default; }
    .board.over .cell:hover { transform: none; }
    .board.over .cell:empty:hover::after { content: none; }
    .cell svg { width: 100%; height: 100%; overflow: visible; }
    .ink { fill: none; stroke-width: 9; stroke-linecap: round; stroke-dasharray: 160; stroke-dashoffset: 160; animation: ink 0.32s ease-out forwards; }
    .ink.late { animation-delay: 0.16s; }
    @keyframes ink { to { stroke-dashoffset: 0; } }
    .cell.x .ink { stroke: var(--info); filter: drop-shadow(0 0 6px color-mix(in oklab, var(--info) 60%, transparent)); }
    .cell.o .ink { stroke: var(--accent); filter: drop-shadow(0 0 6px color-mix(in oklab, var(--accent) 60%, transparent)); }
    .cell.x, .cell.o { animation: pop 0.3s cubic-bezier(0.2, 1.4, 0.4, 1); }
    .cell.winner { animation: glow 1.2s ease-in-out infinite alternate; }
    .cell.x.winner { --tone: var(--info); }
    .cell.o.winner { --tone: var(--accent); }
    @keyframes glow { to { border-color: var(--tone); box-shadow: 0 0 22px color-mix(in oklab, var(--tone) 45%, transparent); } }
    .strike { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; overflow: visible; }
    .strike line { stroke-width: 7; stroke-linecap: round; stroke-dasharray: 400; stroke-dashoffset: 400; animation: ink 0.45s 0.25s ease-out forwards; }
    .strike line.you { stroke: var(--info); filter: drop-shadow(0 0 8px var(--info)); }
    .strike line.mika { stroke: var(--accent); filter: drop-shadow(0 0 8px var(--accent)); }
    .banner.turn { color: var(--info); }
    .banner.thinking { color: var(--accent); }
    @media (prefers-reduced-motion: reduce) {
      .ink, .strike line { stroke-dashoffset: 0; }
    }
  </style>
</head>
<body>
  <main class="arena">
    <header class="hud">
      <h2 class="title">Jogo da Velha</h2>
      <div class="score" aria-label="Placar">
        <span class="you">Você <b id="p-score">0</b></span><span class="vs">×</span><span class="mika"><b id="m-score">0</b> Mika</span>
      </div>
    </header>
    <div class="turns">
      <span class="turn" id="turn-you">✕ Você</span>
      <span class="turn" id="turn-mika">◯ Mika <span class="dots"><i></i><i></i><i></i></span></span>
    </div>
    <div class="banner" id="status" role="status" aria-live="polite"></div>
    <div class="board-wrap">
      <div class="board" id="board">
        <button class="cell" data-cell="0"></button>
        <button class="cell" data-cell="1"></button>
        <button class="cell" data-cell="2"></button>
        <button class="cell" data-cell="3"></button>
        <button class="cell" data-cell="4"></button>
        <button class="cell" data-cell="5"></button>
        <button class="cell" data-cell="6"></button>
        <button class="cell" data-cell="7"></button>
        <button class="cell" data-cell="8"></button>
      </div>
      <svg class="strike" id="strike" aria-hidden="true"></svg>
    </div>
    <button class="btn" id="reset">Nova partida</button>
  </main>

  <script>__FX_SCRIPT____LEVEL_SCRIPT____TICTACTOE_SCRIPT__  </script>
</body>
</html>"#;

pub fn tictactoe_html() -> String {
    TEMPLATE
        .replace("__SHELL_CSS__", GAME_SHELL_BODY_CSS)
        .replace("__FX_SCRIPT__", GAME_FX_SCRIPT)
        .replace("__LEVEL_SCRIPT__", GAME_LEVEL_SCRIPT)
        .replace("__TICTACTOE_SCRIPT__", TICTACTOE_SCRIPT)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn embeds_the_shared_shell_css_and_the_game_script() {
        let html = tictactoe_html();
        assert!(html.contains("prefers-reduced-motion: reduce"));
        assert!(html.contains("function makeMove(index)"));
    }

    #[test]
    fn has_nine_clickable_cells_and_a_reset_button() {
        let html = tictactoe_html();
        assert_eq!(html.matches("data-cell=").count(), 9);
        assert!(html.contains("id=\"reset\""));
    }
}
