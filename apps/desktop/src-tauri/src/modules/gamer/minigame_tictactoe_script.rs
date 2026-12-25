//! Script do jogo da velha. Separado do template HTML ([`super::minigame_tictactoe`]) só para manter
//! os dois arquivos abaixo do teto de 300 linhas do AGENTS.md.

pub const TICTACTOE_SCRIPT: &str = r#"
    let board = ['', '', '', '', '', '', '', '', ''];
    let gameActive = true;
    let generation = 0;
    let mikaMoveTimeoutId = null;
    let wins = 0;
    let losses = 0;
    const player = 'X';
    const mika = 'O';
    const MARKS = {
      X: '<svg viewBox="0 0 100 100" aria-hidden="true"><path class="ink" d="M30 30 L70 70"/><path class="ink late" d="M70 30 L30 70"/></svg>',
      O: '<svg viewBox="0 0 100 100" aria-hidden="true"><circle class="ink" cx="50" cy="50" r="22"/></svg>'
    };

    const winConditions = [
      [0, 1, 2], [3, 4, 5], [6, 7, 8],
      [0, 3, 6], [1, 4, 7], [2, 5, 8],
      [0, 4, 8], [2, 4, 6]
    ];

    const cells = Array.from(document.querySelectorAll('[data-cell]'));
    const status = document.getElementById('status');

    function setTurn(who) {
      document.getElementById('turn-you').classList.toggle('active', who === 'you');
      document.getElementById('turn-mika').classList.toggle('active', who === 'mika');
      document.getElementById('turn-mika').classList.toggle('thinking', who === 'mika');
    }

    function place(index, sym) {
      board[index] = sym;
      const cell = cells[index];
      cell.innerHTML = MARKS[sym];
      cell.className = 'cell ' + sym.toLowerCase();
      cell.setAttribute('aria-label', 'Casa ' + (index + 1) + ': ' + (sym === player ? 'X, você' : 'O, Mika'));
    }

    function winningLine(sym) {
      return winConditions.find(condition => condition.every(index => board[index] === sym)) || null;
    }

    function checkWin(sym) {
      return winningLine(sym) !== null;
    }

    function drawStrike(line, tone) {
      const boardBox = document.getElementById('board').getBoundingClientRect();
      const center = (i) => {
        const box = cells[i].getBoundingClientRect();
        return [box.left - boardBox.left + box.width / 2, box.top - boardBox.top + box.height / 2];
      };
      const [x1, y1] = center(line[0]);
      const [x2, y2] = center(line[2]);
      const strike = document.getElementById('strike');
      strike.setAttribute('viewBox', '0 0 ' + boardBox.width + ' ' + boardBox.height);
      strike.innerHTML = '<line class="' + tone + '" x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '"/>';
      line.forEach(i => cells[i].classList.add('winner'));
    }

    function finish(outcome, line) {
      gameActive = false;
      setTurn(null);
      document.getElementById('board').classList.add('over');
      if (outcome === 'win') {
        wins++;
        setScore('p-score', wins);
        drawStrike(line, 'you');
        showBanner(status, 'Você venceu! 🎉', 'win');
        celebrate();
      } else if (outcome === 'lose') {
        losses++;
        setScore('m-score', losses);
        drawStrike(line, 'mika');
        showBanner(status, 'Mika venceu! 😈', 'lose');
        restartAnimation(document.getElementById('board'), 'shake');
      } else {
        showBanner(status, 'Empate! 🤝', 'draw');
        restartAnimation(document.getElementById('board'), 'shake');
      }
      const beat = outcome === 'draw' ? 'tie' : undefined;
      window.parent.postMessage({ game: 'tictactoe', result: outcome, beat: beat, score: { user: wins, mika: losses } }, '*');
    }

    function letPlayerMove() {
      showBanner(status, 'Sua vez!', 'turn');
      setTurn('you');
      gameActive = true;
      waitForPlayer({ game: 'tictactoe', score: { user: wins, mika: losses } });
    }

    function makeMove(index) {
      if (board[index] !== '' || !gameActive) return;
      stopWaiting();

      place(index, player);
      if (checkWin(player)) return finish('win', winningLine(player));
      if (board.every(cell => cell !== '')) return finish('draw', null);

      showBanner(status, 'Mika está pensando…', 'thinking');
      gameActive = false;
      setTurn('mika');
      const moveGeneration = generation;
      mikaMoveTimeoutId = setTimeout(() => mikaMove(moveGeneration), reduceMotion ? 300 : 700);
    }

    function findLineMove(sym) {
      for (const cond of winConditions) {
        const vals = cond.map(idx => board[idx]);
        if (vals.filter(v => v === sym).length === 2 && vals.includes('')) return cond[vals.indexOf('')];
      }
      return -1;
    }

    // 1 she wins, 0 draw, -1 she loses, with perfect play from `turn` on.
    function outcomeFor(turn) {
      if (checkWin(mika)) return 1;
      if (checkWin(player)) return -1;
      const empties = emptyCells();
      if (empties.length === 0) return 0;
      const scores = empties.map(cell => outcomeAfter(cell, turn));
      return turn === mika ? Math.max(...scores) : Math.min(...scores);
    }

    function outcomeAfter(cell, turn) {
      board[cell] = turn;
      const score = outcomeFor(turn === mika ? player : mika);
      board[cell] = '';
      return score;
    }

    const emptyCells = () => board.flatMap((val, idx) => val === '' ? [idx] : []);
    const pickAny = (options) => options[Math.floor(Math.random() * options.length)];

    // On hard she never loses; on easy she sees her own line but not yours.
    function openMove() {
      const empties = emptyCells();
      if (level !== 'hard') return pickAny(empties);
      const scores = empties.map(cell => outcomeAfter(cell, mika));
      return pickAny(empties.filter((_, i) => scores[i] === Math.max(...scores)));
    }

    function mikaMove(moveGeneration) {
      if (moveGeneration !== generation) return;

      if (emptyCells().length === 0) return;

      // Win if possible, else block the player, else whatever her level finds.
      let chosenMove = findLineMove(mika);
      const blockingMove = chosenMove === -1 && level !== 'easy' ? findLineMove(player) : -1;
      if (chosenMove === -1) chosenMove = blockingMove;
      if (chosenMove === -1) chosenMove = openMove();

      place(chosenMove, mika);
      window.parent.postMessage({ game: 'tictactoe', moved: true }, '*');
      if (checkWin(mika)) return finish('lose', winningLine(mika));
      if (board.every(cell => cell !== '')) return finish('draw', null);

      letPlayerMove();
      const beat = blockingMove !== -1 ? 'mikaBlocks' : findLineMove(mika) !== -1 ? 'mikaThreatens' : null;
      if (beat) window.parent.postMessage({ game: 'tictactoe', beat: beat, score: { user: wins, mika: losses } }, '*');
    }

    function resetBoard() {
      clearTimeout(mikaMoveTimeoutId);
      mikaMoveTimeoutId = null;
      generation++;
      board = ['', '', '', '', '', '', '', '', ''];
      cells.forEach((cell, i) => {
        cell.innerHTML = '';
        cell.className = 'cell';
        cell.setAttribute('aria-label', 'Casa ' + (i + 1) + ': vazia');
      });
      document.getElementById('strike').innerHTML = '';
      document.getElementById('board').classList.remove('over');
      letPlayerMove();
    }

    cells.forEach((cell) => {
      cell.addEventListener('click', () => makeMove(Number(cell.dataset.cell)));
    });
    document.getElementById('reset').addEventListener('click', resetBoard);
    resetBoard();
"#;
