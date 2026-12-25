//! CSS compartilhado dos minijogos em `<iframe srcdoc>`: arena, placar, botões e efeitos.
//!
//! As cores são as variáveis semânticas do app (`--info` = você, `--accent` = Mika, `--warn` =
//! empate). O `:root` abaixo é o piso (tema padrão); o widget injeta o tema ativo por cima, porque o
//! iframe sandboxed não herda CSS do app. Toda animação some com `prefers-reduced-motion`.

pub const GAME_SHELL_BODY_CSS: &str = r#":root {
      --bg: #1a1f28;
      --surface: #222833;
      --surface-raise: #2a313d;
      --surface-sunken: #171b23;
      --border-subtle: #2f3643;
      --border-strong: #68738a;
      --text: #c8cfda;
      --text-muted: #9aa4b4;
      --accent: hsl(165 34% 64%);
      --info: #8ab4d8;
      --warn: #d6b077;
      --ok: #86bf9b;
      --danger: #df8f93;
      color-scheme: dark;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      padding: 16px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: safe center;
      overflow: auto;
      color: var(--text);
      background:
        radial-gradient(60% 55% at 12% 100%, color-mix(in oklab, var(--info) 16%, transparent), transparent 70%),
        radial-gradient(55% 50% at 90% 0%, color-mix(in oklab, var(--accent) 18%, transparent), transparent 70%),
        var(--surface-sunken);
      font-family: "Inter", "Segoe UI", system-ui, -apple-system, sans-serif;
      -webkit-font-smoothing: antialiased;
      user-select: none;
    }
    body::before {
      content: "";
      position: fixed;
      inset: -20%;
      pointer-events: none;
      background:
        radial-gradient(closest-side, color-mix(in oklab, var(--accent) 10%, transparent), transparent) 20% 30% / 45% 45% no-repeat,
        radial-gradient(closest-side, color-mix(in oklab, var(--info) 9%, transparent), transparent) 80% 70% / 50% 50% no-repeat;
      animation: aurora 18s ease-in-out infinite alternate;
    }
    @keyframes aurora { to { transform: translate3d(4%, -3%, 0) rotate(8deg); } }
    .arena {
      position: relative;
      width: min(100%, 560px);
      padding: 22px;
      border-radius: 22px;
      border: 1px solid var(--border-subtle);
      background: linear-gradient(180deg, color-mix(in oklab, var(--surface) 92%, transparent), color-mix(in oklab, var(--bg) 96%, transparent));
      box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.05), 0 24px 60px -18px rgb(0 0 0 / 0.6);
      text-align: center;
      animation: rise 0.5s cubic-bezier(0.2, 0.9, 0.3, 1.2) both;
    }
    @keyframes rise { from { opacity: 0; transform: translateY(14px) scale(0.97); } }
    .hud { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 18px; }
    .title {
      margin: 0;
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--text-muted);
    }
    .score {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 6px 12px;
      border-radius: 999px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raise);
      font-size: 13px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }
    .score .you { color: var(--info); }
    .score .mika { color: var(--accent); }
    .score .vs { opacity: 0.4; }
    .score b { display: inline-block; min-width: 1ch; }
    .bump { animation: bump 0.45s cubic-bezier(0.3, 1.6, 0.5, 1); }
    @keyframes bump { 0% { transform: scale(1.9); } 100% { transform: scale(1); } }
    .banner {
      min-height: 30px;
      margin: 14px 0 4px;
      font-size: 19px;
      font-weight: 800;
      letter-spacing: 0.01em;
    }
    .banner.win { color: var(--ok); }
    .banner.lose { color: var(--danger); }
    .banner.draw { color: var(--warn); }
    .banner.pop { animation: pop 0.5s cubic-bezier(0.2, 1.4, 0.4, 1); }
    @keyframes pop { from { opacity: 0; transform: translateY(6px) scale(0.85); } }
    .hint { margin: 6px 0 0; font-size: 12px; color: var(--text-muted); }
    kbd {
      padding: 1px 6px;
      border-radius: 6px;
      border: 1px solid var(--border-subtle);
      border-bottom-width: 2px;
      background: var(--surface-raise);
      font: inherit;
      font-size: 11px;
    }
    .btn {
      margin-top: 12px;
      padding: 9px 18px;
      border-radius: 12px;
      border: 1px solid color-mix(in oklab, var(--info) 40%, transparent);
      background: color-mix(in oklab, var(--info) 14%, transparent);
      color: var(--info);
      font: inherit;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
      transition: background 0.2s, transform 0.15s;
    }
    .btn:hover { background: color-mix(in oklab, var(--info) 24%, transparent); }
    .btn:active { transform: scale(0.96); }
    :focus-visible { outline: 2px solid var(--info); outline-offset: 3px; }
    .shake { animation: shake 0.45s ease-in-out; }
    @keyframes shake {
      20% { transform: translateX(-6px) rotate(-2deg); }
      40% { transform: translateX(5px) rotate(2deg); }
      60% { transform: translateX(-3px); }
      80% { transform: translateX(2px); }
    }
    .fx-layer { position: fixed; inset: 0; pointer-events: none; overflow: hidden; z-index: 50; }
    .spark {
      position: absolute;
      width: var(--s);
      height: var(--s);
      border-radius: var(--r);
      background: var(--c);
      box-shadow: 0 0 10px var(--c);
      animation: spark var(--d) cubic-bezier(0.15, 0.7, 0.3, 1) forwards;
    }
    @keyframes spark {
      from { transform: translate(-50%, -50%) rotate(0); opacity: 1; }
      to { transform: translate(calc(-50% + var(--x)), calc(-50% + var(--y))) rotate(var(--rot)); opacity: 0; }
    }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after { animation: none !important; transition: none !important; }
      .fx-layer { display: none; }
    }"#;

/// Nível escolhido na tela do widget: chega por mensagem ao carregar e a cada troca, no meio da partida.
pub const GAME_LEVEL_SCRIPT: &str = r#"
    let level = 'normal';
    window.addEventListener('message', (e) => {
      if (e.source === window.parent && ['easy', 'normal', 'hard'].includes(e.data?.level)) level = e.data.level;
    });
"#;

/// Efeitos compartilhados (placar que salta, faíscas, tremida). Entra no MESMO `<script>` de cada
/// jogo, à frente dele: a CSP libera um hash por script e o teste `minigame_csp` cobra um só.
pub const GAME_FX_SCRIPT: &str = r#"
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const fxLayer = document.createElement('div');
    fxLayer.className = 'fx-layer';
    document.body.appendChild(fxLayer);

    function restartAnimation(el, cls) {
      el.classList.remove(cls);
      void el.offsetWidth;
      el.classList.add(cls);
    }

    function setScore(id, value) {
      const el = document.getElementById(id);
      el.innerText = value;
      restartAnimation(el, 'bump');
    }

    function burst(x, y, colors, count, spread) {
      if (reduceMotion) return;
      for (let i = 0; i < count; i++) {
        const p = document.createElement('span');
        const angle = Math.random() * Math.PI * 2;
        const dist = spread * (0.35 + Math.random() * 0.65);
        p.className = 'spark';
        p.style.left = x + 'px';
        p.style.top = y + 'px';
        p.style.setProperty('--c', colors[i % colors.length]);
        p.style.setProperty('--s', (4 + Math.random() * 6) + 'px');
        p.style.setProperty('--r', Math.random() > 0.5 ? '50%' : '2px');
        p.style.setProperty('--x', Math.cos(angle) * dist + 'px');
        p.style.setProperty('--y', Math.sin(angle) * dist + spread * 0.4 + 'px');
        p.style.setProperty('--rot', (Math.random() * 720 - 360) + 'deg');
        p.style.setProperty('--d', (600 + Math.random() * 700) + 'ms');
        fxLayer.appendChild(p);
        setTimeout(() => p.remove(), 1400);
      }
    }

    function burstAt(el, colors, count, spread) {
      const box = el.getBoundingClientRect();
      burst(box.left + box.width / 2, box.top + box.height / 2, colors, count, spread);
    }

    function themeColor(name) {
      return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    }

    function celebrate() {
      const colors = [themeColor('--info'), themeColor('--accent'), themeColor('--warn'), themeColor('--ok')];
      burst(window.innerWidth * 0.25, window.innerHeight * 0.35, colors, 40, 220);
      burst(window.innerWidth * 0.75, window.innerHeight * 0.35, colors, 40, 220);
    }

    function showBanner(el, text, tone) {
      el.innerText = text;
      el.className = 'banner ' + tone;
      restartAnimation(el, 'pop');
    }

    // Once per turn: the widget lets Mika nudge a player who takes this long.
    const SLOW_PLAYER_MS = 20000;
    let slowTimer = null;
    function stopWaiting() { clearTimeout(slowTimer); }
    function waitForPlayer(message) {
      stopWaiting();
      slowTimer = setTimeout(() => {
        if (!document.hidden) window.parent.postMessage({ ...message, beat: 'userSlow' }, '*');
      }, SLOW_PLAYER_MS);
    }
"#;
