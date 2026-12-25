//! Script do pong. Separado do template HTML ([`super::minigame_pong`]) só para manter os dois
//! arquivos abaixo do teto de 300 linhas do AGENTS.md. `__WIN_SCORE__` é substituído em runtime.

pub const WIN_SCORE: u32 = 7;

// `r##"..."##` (2 cercas, não 1): o script pode ter a sequência `"#`, que fecharia um `r#"..."#`.
pub const PONG_SCRIPT: &str = r##"
    const W = 600;
    const H = 400;
    const canvas = document.getElementById("pong");
    const ctx = canvas.getContext("2d");
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.scale(dpr, dpr);

    const colors = { you: themeColor("--info"), mika: themeColor("--accent"), warn: themeColor("--warn"),
      line: themeColor("--border-strong"), court: themeColor("--surface-sunken"), text: themeColor("--text") };
    const player = { x: 14, y: 160, w: 10, h: 80, score: 0, color: colors.you };
    const mika = { x: W - 24, y: 160, w: 10, h: 80, score: 0, color: colors.mika };
    const ball = { x: W / 2, y: H / 2, r: 8, speed: 5, dx: 5, dy: 0, color: colors.text };

    const WIN_SCORE = __WIN_SCORE__;
    const MIKA_SPEED = { easy: 3, normal: 4.5, hard: 6.5 };
    let gameActive = false;
    let serveUntil = 0;
    let shake = 0;
    let pointerY = null;
    let trail = [];
    let particles = [];
    let flash = null;
    let looping = false;
    let rally = 0;
    const LONG_RALLY = 8;
    let upPressed = false;
    let downPressed = false;

    const isUp = (e) => e.key === "ArrowUp" || e.key === "w" || e.key === "W";
    const isDown = (e) => e.key === "ArrowDown" || e.key === "s" || e.key === "S";
    window.addEventListener("keydown", (e) => {
      if (isUp(e)) { upPressed = true; pointerY = null; }
      if (isDown(e)) { downPressed = true; pointerY = null; }
      if (e.key === " " || e.key === "Enter") { e.preventDefault(); startMatch(); }
    });
    window.addEventListener("keyup", (e) => {
      if (isUp(e)) upPressed = false;
      if (isDown(e)) downPressed = false;
    });
    canvas.addEventListener("pointermove", (e) => {
      const box = canvas.getBoundingClientRect();
      pointerY = (e.clientY - box.top) * (H / box.height);
    });
    canvas.addEventListener("click", startMatch);
    document.getElementById("overlay").addEventListener("click", startMatch);

    function spark(x, y, color, count) {
      if (reduceMotion) return;
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = 1 + Math.random() * 4;
        particles.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, color: color });
      }
    }

    function tell(beat, result) {
      window.parent.postMessage({ game: 'pong', beat: beat, result: result, score: { user: player.score, mika: mika.score } }, '*');
    }

    function serve(direction) {
      rally = 0;
      ball.x = W / 2;
      ball.y = H / 2;
      ball.speed = 5;
      ball.dx = direction * ball.speed;
      ball.dy = (Math.random() - 0.5) * 3;
      ball.color = colors.text;
      trail = [];
      serveUntil = performance.now() + 700;
    }

    function startMatch() {
      if (gameActive) return;
      player.score = 0;
      mika.score = 0;
      setScore("player-score", 0);
      setScore("mika-score", 0);
      document.getElementById("overlay").hidden = true;
      gameActive = true;
      serve(Math.random() < 0.5 ? -1 : 1);
      if (!looping) {
        looping = true;
        requestAnimationFrame(loop);
      }
    }

    function movePlayer() {
      if (pointerY !== null) {
        const target = pointerY - player.h / 2;
        player.y += Math.max(-9, Math.min(9, target - player.y));
      }
      if (upPressed) player.y -= 7;
      if (downPressed) player.y += 7;
      player.y = Math.max(0, Math.min(H - player.h, player.y));
    }

    function moveMika() {
      // Follows the ball with a dead zone, so she can be beaten.
      const mikaCenter = mika.y + mika.h / 2;
      const speed = MIKA_SPEED[level];
      if (mikaCenter < ball.y - 15 && mika.y < H - mika.h) mika.y += speed;
      else if (mikaCenter > ball.y + 15 && mika.y > 0) mika.y -= speed;
    }

    function bounceOffPaddle() {
      const paddle = ball.x < W / 2 ? player : mika;
      const hit = ball.x + ball.r > paddle.x && ball.x - ball.r < paddle.x + paddle.w &&
        ball.y + ball.r > paddle.y && ball.y - ball.r < paddle.y + paddle.h;
      if (!hit) return;
      const collidePoint = (ball.y - (paddle.y + paddle.h / 2)) / (paddle.h / 2);
      const angleRad = (Math.PI / 4) * collidePoint;
      const direction = ball.x < W / 2 ? 1 : -1;
      ball.speed += 0.5;
      ball.dx = direction * ball.speed * Math.cos(angleRad);
      ball.dy = ball.speed * Math.sin(angleRad);
      // Move the ball out of the paddle in the same frame, so the overlap cannot hit twice.
      ball.x = direction === 1 ? paddle.x + paddle.w + ball.r : paddle.x - ball.r;
      ball.color = paddle.color;
      rally++;
      if (paddle === mika) window.parent.postMessage({ game: 'pong', moved: true }, '*');
      if (rally === LONG_RALLY) tell('longRally');
      spark(ball.x, ball.y, paddle.color, 14);
    }

    function scorePoint(scorer, id, direction) {
      scorer.score++;
      setScore(id, scorer.score);
      flash = { text: String(scorer.score), color: scorer.color, life: 1, x: scorer === player ? W * 0.25 : W * 0.75 };
      shake = reduceMotion ? 0 : 10;
      spark(ball.x < W / 2 ? 0 : W, ball.y, scorer.color, 30);
      if (scorer.score >= WIN_SCORE) {
        endMatch(scorer === player ? "Você venceu! 🎉" : "Mika venceu! 😈", scorer === player ? "win" : "lose");
        return;
      }
      const matchPoint = Math.max(player.score, mika.score) === WIN_SCORE - 1;
      tell(matchPoint ? 'matchPoint' : scorer === player ? 'userScores' : 'mikaScores');
      serve(direction);
    }

    function update() {
      if (!gameActive) return;
      movePlayer();
      moveMika();
      if (performance.now() < serveUntil) return;

      ball.x += ball.dx;
      ball.y += ball.dy;
      if (ball.y - ball.r < 0 || ball.y + ball.r > H) {
        ball.dy = -ball.dy;
        ball.y = Math.max(ball.r, Math.min(H - ball.r, ball.y));
        spark(ball.x, ball.y, ball.color, 6);
      }
      bounceOffPaddle();

      if (ball.x - ball.r < 0) scorePoint(mika, "mika-score", -1);
      else if (ball.x + ball.r > W) scorePoint(player, "player-score", 1);
    }

    function endMatch(message, result) {
      gameActive = false;
      tell(undefined, result);
      showBanner(document.getElementById("status"), message, result);
      document.getElementById("cta").innerText = "Jogar de novo";
      document.getElementById("overlay").hidden = false;
      if (result === "win") celebrate();
    }

    function glowRect(o) {
      ctx.save();
      ctx.shadowColor = o.color;
      ctx.shadowBlur = 18;
      ctx.fillStyle = o.color;
      ctx.beginPath();
      // roundRect is missing on older WebKitGTK builds (Linux); a square paddle still plays.
      if (ctx.roundRect) ctx.roundRect(o.x, o.y, o.w, o.h, o.radius || 5);
      else ctx.rect(o.x, o.y, o.w, o.h);
      ctx.fill();
      ctx.restore();
    }

    function drawCourt() {
      ctx.fillStyle = colors.court;
      ctx.fillRect(-20, -20, W + 40, H + 40);
      ctx.globalAlpha = 0.06;
      ctx.fillStyle = colors.you;
      ctx.fillRect(-20, -20, W / 2 + 20, H + 40);
      ctx.fillStyle = colors.mika;
      ctx.fillRect(W / 2, -20, W / 2 + 20, H + 40);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = colors.line;
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 12]);
      ctx.beginPath();
      ctx.moveTo(W / 2, 0);
      ctx.lineTo(W / 2, H);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(W / 2, H / 2, 46, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    function drawEffects() {
      if (flash) {
        ctx.globalAlpha = flash.life * 0.5;
        ctx.fillStyle = flash.color;
        ctx.font = "800 " + (120 + (1 - flash.life) * 60) + "px Inter, system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(flash.text, flash.x, H / 2);
        flash.life -= 0.025;
        if (flash.life <= 0) flash = null;
      }
      particles = particles.filter((p) => (p.life -= 0.03) > 0);
      particles.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        ctx.globalAlpha = p.life;
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
      });
      ctx.globalAlpha = 1;
    }

    function drawBall() {
      if (!reduceMotion) {
        trail.push({ x: ball.x, y: ball.y });
        if (trail.length > 12) trail.shift();
        trail.forEach((t, i) => {
          ctx.globalAlpha = (i / trail.length) * 0.35;
          ctx.fillStyle = ball.color;
          ctx.beginPath();
          ctx.arc(t.x, t.y, ball.r * (i / trail.length), 0, Math.PI * 2);
          ctx.fill();
        });
        ctx.globalAlpha = 1;
      }
      const waiting = performance.now() < serveUntil && Math.floor(performance.now() / 120) % 2 === 0;
      glowRect({ x: ball.x - ball.r, y: ball.y - ball.r, w: ball.r * 2, h: ball.r * 2, color: waiting ? colors.warn : ball.color, radius: ball.r });
    }

    function render() {
      ctx.save();
      if (shake > 0) {
        ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
        shake *= 0.85;
        if (shake < 0.5) shake = 0;
      }
      drawCourt();
      drawEffects();
      glowRect(player);
      glowRect(mika);
      drawBall();
      ctx.restore();
    }

    function loop() {
      update();
      render();
      looping = gameActive || particles.length > 0 || flash !== null;
      if (looping) requestAnimationFrame(loop);
    }

    render();
"##;
