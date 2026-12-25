//! Payload HTML do jokenpo. Auto-contido (HTML + CSS + JS embutidos), sem I/O: o jogo roda inteiro
//! no `<iframe>` que recebe este HTML. Duelo com contagem "Jo, ken, pô!" antes da revelação.

use super::minigame_shell::{GAME_FX_SCRIPT, GAME_SHELL_BODY_CSS};

pub const JOKENPO_SCRIPT: &str = r#"
    let pScore = 0;
    let mScore = 0;
    let streak = 0;
    let busy = false;
    const items = ['🪨', '📄', '✂️'];
    const mappings = { '🪨': 'Pedra', '📄': 'Papel', '✂️': 'Tesoura' };
    const signs = { '🪨': 'rock', '📄': 'paper', '✂️': 'scissors' };
    const beats = { '🪨': '✂️', '📄': '🪨', '✂️': '📄' };
    const BEAT_MS = reduceMotion ? 0 : 320;
    const $ = (id) => document.getElementById(id);

    function outcomeOf(playerChoice, mikaChoice) {
      if (playerChoice === mikaChoice) return 'draw';
      return beats[playerChoice] === mikaChoice ? 'win' : 'lose';
    }

    function setSides(stateYou, stateMika) {
      $('you-side').className = 'side you ' + stateYou;
      $('mika-side').className = 'side mika ' + stateMika;
    }

    function countdown(done) {
      const words = ['Jo...', 'Ken...', 'Pô!'];
      $('you-hand').innerText = '✊';
      $('mika-hand').innerText = '✊';
      setSides('pumping', 'pumping');
      words.forEach((word, i) => setTimeout(() => {
        $('count').innerText = word;
        restartAnimation($('count'), 'tick');
      }, i * BEAT_MS));
      setTimeout(done, words.length * BEAT_MS);
    }

    function pushHistory(outcome) {
      const dot = document.createElement('span');
      dot.className = 'dot ' + outcome;
      dot.innerText = outcome === 'win' ? 'V' : outcome === 'lose' ? 'M' : '=';
      $('history').prepend(dot);
      while ($('history').children.length > 8) $('history').lastChild.remove();
    }

    function reveal(playerChoice, mikaChoice) {
      const outcome = outcomeOf(playerChoice, mikaChoice);
      $('you-hand').innerText = playerChoice;
      $('mika-hand').innerText = mikaChoice;
      $('count').innerText = 'VS';
      $('choices-show').innerText = 'Você: ' + mappings[playerChoice] + ' · Mika: ' + mappings[mikaChoice];
      const result = $('game-result');
      if (outcome === 'draw') {
        streak = 0;
        setSides('revealed', 'revealed');
        showBanner(result, 'Empate! 🤝', 'draw');
      } else if (outcome === 'win') {
        pScore++;
        streak++;
        setScore('p-score', pScore);
        setSides('revealed won', 'revealed lost');
        showBanner(result, streak > 1 ? 'Você venceu! 🔥 ' + streak + ' seguidas' : 'Você venceu! 🎉', 'win');
        burstAt($('you-hand'), [themeColor('--info'), themeColor('--ok')], 26, 120);
        if (streak >= 3) celebrate();
      } else {
        mScore++;
        streak = 0;
        setScore('m-score', mScore);
        setSides('revealed lost', 'revealed won');
        showBanner(result, 'Mika venceu! 😈', 'lose');
        burstAt($('mika-hand'), [themeColor('--accent'), themeColor('--danger')], 26, 120);
      }
      pushHistory(outcome);
      const beat = { draw: 'tie', win: streak >= 3 ? 'userStreak' : 'userWins', lose: 'mikaWins' }[outcome];
      window.parent.postMessage({ game: 'jokenpo', result: outcome, beat: beat, score: { user: pScore, mika: mScore } }, '*');
    }

    function play(playerChoice) {
      if (busy) return;
      busy = true;
      stopWaiting();
      document.body.classList.add('busy');
      const mikaChoice = items[Math.floor(Math.random() * 3)];
      $('game-result').innerText = '';
      // Sent before the reveal: her arm takes the whole countdown to go up.
      window.parent.postMessage({ game: 'jokenpo', sign: signs[mikaChoice], score: { user: pScore, mika: mScore } }, '*');
      countdown(() => {
        reveal(playerChoice, mikaChoice);
        waitForPlayer({ game: 'jokenpo', score: { user: pScore, mika: mScore } });
        busy = false;
        document.body.classList.remove('busy');
      });
    }

    document.querySelectorAll('button[data-choice]').forEach((button) => {
      button.addEventListener('click', () => play(button.dataset.choice));
    });
    window.addEventListener('keydown', (e) => {
      const index = ['1', '2', '3'].indexOf(e.key);
      if (index >= 0) play(items[index]);
    });
    waitForPlayer({ game: 'jokenpo', score: { user: 0, mika: 0 } });
  "#;

const TEMPLATE: &str = r#"<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <style>
    __SHELL_CSS__
    .duel { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 8px; margin: 6px 0 2px; }
    .side { display: flex; flex-direction: column; align-items: center; gap: 8px; transition: opacity 0.3s, filter 0.3s; }
    .side .label { font-size: 12px; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; }
    .side.you .label { color: var(--info); }
    .side.mika .label { color: var(--accent); }
    .hand {
      --tone: var(--info);
      display: grid;
      place-items: center;
      width: 112px;
      height: 112px;
      border-radius: 50%;
      font-size: 54px;
      border: 1px solid color-mix(in oklab, var(--tone) 35%, transparent);
      background: radial-gradient(circle at 50% 35%, color-mix(in oklab, var(--tone) 22%, transparent), color-mix(in oklab, var(--tone) 6%, transparent) 70%);
      box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.06);
      transition: box-shadow 0.35s, transform 0.35s;
    }
    .side.mika .hand { --tone: var(--accent); transform: scaleX(-1); }
    .side.pumping .hand { animation: pump 0.32s ease-in-out 3; }
    .side.mika.pumping .hand { animation-name: pump-mirror; }
    @keyframes pump { 50% { transform: translateY(-16px) rotate(-10deg); } }
    @keyframes pump-mirror { 50% { transform: scaleX(-1) translateY(-16px) rotate(-10deg); } }
    .side.revealed .hand { animation: land 0.45s cubic-bezier(0.2, 1.5, 0.4, 1); }
    .side.mika.revealed .hand { animation-name: land-mirror; }
    @keyframes land { from { transform: scale(0.4) rotate(-25deg); } }
    @keyframes land-mirror { from { transform: scaleX(-1) scale(0.4) rotate(-25deg); } }
    .side.won .hand { box-shadow: 0 0 0 3px var(--tone), 0 0 36px color-mix(in oklab, var(--tone) 55%, transparent); }
    .side.lost { opacity: 0.45; filter: saturate(0.4); }
    .side.lost { animation: shake 0.45s ease-in-out 0.15s; }
    .count { min-width: 64px; font-size: 15px; font-weight: 800; color: var(--text-muted); }
    .count.tick { animation: pop 0.3s cubic-bezier(0.2, 1.4, 0.4, 1); color: var(--warn); }
    .choices { min-height: 18px; font-size: 13px; color: var(--text-muted); }
    .options { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-top: 16px; }
    .options button {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      padding: 14px 8px 10px;
      border-radius: 16px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raise);
      color: var(--text);
      font: inherit;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
      transition: transform 0.18s cubic-bezier(0.2, 1.4, 0.4, 1), border-color 0.2s, background 0.2s;
    }
    .options button .emoji { font-size: 34px; transition: transform 0.25s cubic-bezier(0.2, 1.6, 0.4, 1); }
    .options button kbd { position: absolute; top: 8px; right: 8px; opacity: 0.7; }
    .options button:hover { transform: translateY(-4px); border-color: color-mix(in oklab, var(--info) 55%, transparent); background: color-mix(in oklab, var(--info) 10%, var(--surface-raise)); }
    .options button:hover .emoji { transform: scale(1.18) rotate(-8deg); }
    .options button:active { transform: scale(0.95); }
    body.busy .options button { pointer-events: none; opacity: 0.55; }
    .history { display: flex; justify-content: center; gap: 6px; min-height: 22px; margin-top: 14px; }
    .dot {
      display: grid;
      place-items: center;
      width: 20px;
      height: 20px;
      border-radius: 50%;
      font-size: 10px;
      font-weight: 800;
      color: var(--surface-sunken);
      animation: pop 0.35s cubic-bezier(0.2, 1.4, 0.4, 1);
    }
    .dot.win { background: var(--info); }
    .dot.lose { background: var(--accent); }
    .dot.draw { background: var(--warn); }
  </style>
</head>
<body>
  <main class="arena">
    <header class="hud">
      <h2 class="title">Pedra, Papel ou Tesoura</h2>
      <div class="score" aria-label="Placar">
        <span class="you">Você <b id="p-score">0</b></span><span class="vs">×</span><span class="mika"><b id="m-score">0</b> Mika</span>
      </div>
    </header>
    <div class="duel">
      <div class="side you" id="you-side"><div class="hand" id="you-hand">✊</div><span class="label">Você</span></div>
      <div class="count" id="count">VS</div>
      <div class="side mika" id="mika-side"><div class="hand" id="mika-hand">✊</div><span class="label">Mika</span></div>
    </div>
    <div class="banner" id="game-result" role="status" aria-live="polite"></div>
    <div class="choices" id="choices-show">Escolha uma opção para começar!</div>
    <div class="options">
      <button data-choice="🪨" aria-label="Pedra"><kbd>1</kbd><span class="emoji">🪨</span>Pedra</button>
      <button data-choice="📄" aria-label="Papel"><kbd>2</kbd><span class="emoji">📄</span>Papel</button>
      <button data-choice="✂️" aria-label="Tesoura"><kbd>3</kbd><span class="emoji">✂️</span>Tesoura</button>
    </div>
    <div class="history" id="history" aria-label="Últimas rodadas"></div>
  </main>

  <script>__FX_SCRIPT____JOKENPO_SCRIPT__  </script>
</body>
</html>"#;

pub fn jokenpo_html() -> String {
    TEMPLATE
        .replace("__SHELL_CSS__", GAME_SHELL_BODY_CSS)
        .replace("__FX_SCRIPT__", GAME_FX_SCRIPT)
        .replace("__JOKENPO_SCRIPT__", JOKENPO_SCRIPT)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn embeds_the_shared_shell_css_and_effects() {
        let html = jokenpo_html();
        assert!(html.contains("prefers-reduced-motion: reduce"));
        assert!(html.contains("function burst("));
    }

    #[test]
    fn keeps_the_three_emoji_choice_buttons_and_the_result_message_channel() {
        let html = jokenpo_html();
        assert!(html.contains("data-choice=\"🪨\""));
        assert!(html.contains("data-choice=\"📄\""));
        assert!(html.contains("data-choice=\"✂️\""));
        assert!(html.contains("window.parent.postMessage({ game: 'jokenpo'"));
    }
}
