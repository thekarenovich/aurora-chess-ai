const $ = (q) => document.querySelector(q);
const $$ = (q) => [...document.querySelectorAll(q)];

const PIECES = {
  wp: "♙", wn: "♘", wb: "♗", wr: "♖", wq: "♕", wk: "♔",
  bp: "♟", bn: "♞", bb: "♝", br: "♜", bq: "♛", bk: "♚"
};
const VALUES = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };
const LEVELS = {
  beginner: { depth: 1, noise: .72, label: "Новичок" },
  easy: { depth: 1, noise: .35, label: "Лёгкий" },
  medium: { depth: 2, noise: .12, label: "Средний" },
  hard: { depth: 3, noise: .03, label: "Сложный" },
  master: { depth: 4, noise: 0, label: "Гроссмейстер" }
};

const state = {
  game: new Chess(),
  mode: "ai",
  difficulty: "medium",
  playerColor: "w",
  orientation: "w",
  selected: null,
  legalTargets: [],
  pendingPromotion: null,
  aiThinking: false,
  sound: true,
  lastMove: null,
  hintMove: null,
  whiteTime: 300,
  blackTime: 300,
  timerId: null,
  timerEnabled: true,
  gameStarted: false,
  stats: JSON.parse(localStorage.getItem("auroraChessStats") || '{"wins":0,"draws":0,"losses":0}')
};

function isPages() {
  return location.hostname.endsWith("github.io");
}

function runtimeLabel() {
  $("#runtimeBadge").textContent = isPages() ? "Browser AI · GitHub Pages" : "FastAPI Engine · Local";
}

function squareColor(square) {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]) - 1;
  return (file + rank) % 2 === 1 ? "light" : "dark";
}

function getSquares() {
  const files = state.orientation === "w" ? "abcdefgh".split("") : "hgfedcba".split("");
  const ranks = state.orientation === "w" ? [8,7,6,5,4,3,2,1] : [1,2,3,4,5,6,7,8];
  return ranks.flatMap(rank => files.map(file => file + rank));
}

function renderBoard() {
  const board = $("#board");
  board.innerHTML = "";
  const squares = getSquares();

  squares.forEach((square, index) => {
    const el = document.createElement("button");
    el.className = `square ${squareColor(square)}`;
    el.dataset.square = square;
    el.setAttribute("aria-label", square);

    if (state.selected === square) el.classList.add("selected");
    if (state.lastMove && state.lastMove.includes(square)) el.classList.add("last");
    if (state.hintMove && state.hintMove.includes(square)) el.classList.add("hint");

    const piece = state.game.get(square);
    if (piece) {
      const span = document.createElement("span");
      span.className = "piece";
      span.textContent = PIECES[piece.color + piece.type];
      el.appendChild(span);
    }

    const target = state.legalTargets.find(m => m.to === square);
    if (target) {
      const marker = document.createElement("span");
      marker.className = state.game.get(square) ? "capture-ring" : "move-dot";
      el.appendChild(marker);
    }

    const visualFile = index % 8;
    const visualRank = Math.floor(index / 8);
    if (visualRank === 7) {
      const c = document.createElement("span");
      c.className = "coord file"; c.textContent = square[0]; el.appendChild(c);
    }
    if (visualFile === 0) {
      const c = document.createElement("span");
      c.className = "coord rank"; c.textContent = square[1]; el.appendChild(c);
    }

    if (state.game.in_check()) {
      const kingSquare = findKing(state.game.turn());
      if (square === kingSquare) el.classList.add("check");
    }

    el.addEventListener("click", () => handleSquare(square));
    board.appendChild(el);
  });

  updatePanels();
}

function findKing(color) {
  for (const rank of "12345678") {
    for (const file of "abcdefgh") {
      const p = state.game.get(file + rank);
      if (p && p.type === "k" && p.color === color) return file + rank;
    }
  }
  return null;
}

function canHumanMove() {
  if (state.aiThinking || state.game.game_over()) return false;
  if (state.mode === "local") return true;
  return state.game.turn() === state.playerColor;
}

function handleSquare(square) {
  if (!canHumanMove()) return;

  const piece = state.game.get(square);
  if (!state.selected) {
    if (piece && piece.color === state.game.turn()) selectSquare(square);
    return;
  }

  if (piece && piece.color === state.game.turn()) {
    selectSquare(square);
    return;
  }

  const possible = state.legalTargets.find(m => m.to === square);
  if (!possible) {
    clearSelection();
    return;
  }

  if (possible.flags.includes("p")) {
    state.pendingPromotion = { from: state.selected, to: square };
    $("#promotionModal").classList.remove("hidden");
    return;
  }

  makeMove({ from: state.selected, to: square, promotion: "q" }, true);
}

function selectSquare(square) {
  state.selected = square;
  state.legalTargets = state.game.moves({ square, verbose: true });
  state.hintMove = null;
  renderBoard();
}

function clearSelection() {
  state.selected = null;
  state.legalTargets = [];
  renderBoard();
}

function makeMove(move, humanMove = false) {
  const result = state.game.move(move);
  if (!result) return false;

  state.lastMove = [result.from, result.to];
  state.selected = null;
  state.legalTargets = [];
  state.hintMove = null;
  state.gameStarted = true;
  playSound(result.captured ? "capture" : "move");
  renderBoard();
  renderMoves();
  updateAnalysis();

  if (state.game.game_over()) {
    setTimeout(finishGame, 300);
    return true;
  }

  if (humanMove && state.mode === "ai" && state.game.turn() !== state.playerColor) {
    setTimeout(aiMove, 360);
  }
  return true;
}

async function aiMove() {
  if (state.game.game_over() || state.mode !== "ai") return;
  state.aiThinking = true;
  $("#thinkingOverlay").classList.remove("hidden");

  let move = null;
  let score = 0;

  if (!isPages()) {
    try {
      const response = await fetch("./api/ai-move", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fen: state.game.fen(), difficulty: state.difficulty })
      });
      if (response.ok) {
        const data = await response.json();
        move = data.move;
        score = data.score;
      }
    } catch (_) {}
  }

  if (!move) {
    await wait(180);
    const result = browserBestMove(state.game, state.difficulty);
    move = result.move;
    score = result.score;
  }

  state.aiThinking = false;
  $("#thinkingOverlay").classList.add("hidden");
  if (move) {
    makeMove({ from: move.slice(0,2), to: move.slice(2,4), promotion: move[4] || "q" }, false);
    setEvaluation(score);
  }
}

function browserBestMove(game, difficulty) {
  const config = LEVELS[difficulty] || LEVELS.medium;
  const moves = game.moves({ verbose: true });
  if (!moves.length) return { move: null, score: 0 };

  if (Math.random() < config.noise) {
    const m = moves[Math.floor(Math.random() * moves.length)];
    return { move: m.from + m.to + (m.promotion || ""), score: 0 };
  }

  const maximizing = game.turn() === "w";
  let bestScore = maximizing ? -Infinity : Infinity;
  let best = moves[0];

  for (const move of orderedBrowserMoves(game, moves)) {
    game.move(move);
    const score = minimaxBrowser(game, config.depth - 1, -Infinity, Infinity, !maximizing);
    game.undo();
    if ((maximizing && score > bestScore) || (!maximizing && score < bestScore)) {
      bestScore = score;
      best = move;
    }
  }
  return { move: best.from + best.to + (best.promotion || ""), score: bestScore };
}

function minimaxBrowser(game, depth, alpha, beta, maximizing) {
  if (depth <= 0 || game.game_over()) return evaluateBrowser(game);
  const moves = orderedBrowserMoves(game, game.moves({ verbose: true }));

  if (maximizing) {
    let best = -Infinity;
    for (const move of moves) {
      game.move(move);
      best = Math.max(best, minimaxBrowser(game, depth - 1, alpha, beta, false));
      game.undo();
      alpha = Math.max(alpha, best);
      if (beta <= alpha) break;
    }
    return best;
  }

  let best = Infinity;
  for (const move of moves) {
    game.move(move);
    best = Math.min(best, minimaxBrowser(game, depth - 1, alpha, beta, true));
    game.undo();
    beta = Math.min(beta, best);
    if (beta <= alpha) break;
  }
  return best;
}

function orderedBrowserMoves(game, moves) {
  return moves.sort((a,b) => moveOrderScore(game,b) - moveOrderScore(game,a));
}

function moveOrderScore(game, m) {
  let score = 0;
  if (m.captured) score += 10 * VALUES[m.captured] - VALUES[m.piece];
  if (m.promotion) score += VALUES[m.promotion];
  if (["d4","e4","d5","e5"].includes(m.to)) score += 30;
  return score;
}

function evaluateBrowser(game) {
  if (game.in_checkmate()) return game.turn() === "w" ? -1000000 : 1000000;
  if (game.in_draw()) return 0;
  let score = 0;
  const board = game.board();
  for (const row of board) {
    for (const p of row) {
      if (!p) continue;
      score += (p.color === "w" ? 1 : -1) * VALUES[p.type];
    }
  }
  return score;
}

function updatePanels() {
  const turn = state.game.turn();
  $("#turnIndicator").textContent = `Ход ${turn === "w" ? "белых" : "чёрных"}`;
  $("#whiteClock").classList.toggle("active", state.gameStarted && turn === "w");
  $("#blackClock").classList.toggle("active", state.gameStarted && turn === "b");

  let status = "Партия идёт";
  if (!state.gameStarted) status = "Партия готова";
  else if (state.game.in_checkmate()) status = "Мат";
  else if (state.game.in_check()) status = "Шах";
  else if (state.game.in_draw()) status = "Ничья";
  $("#gameStatus").textContent = status;

  $("#playerColorLabel").textContent = state.playerColor === "w" ? "Белые" : "Чёрные";
  $("#opponentLevel").textContent = state.mode === "ai" ? `${LEVELS[state.difficulty].label} уровень` : "Локальный игрок";
  $("#opponentName").textContent = state.mode === "ai" ? "Aurora AI" : "Игрок 2";
  $("#opponentAvatar").textContent = state.mode === "ai" ? "AI" : "P2";
}

function renderMoves() {
  const history = state.game.history();
  const box = $("#moveList");
  if (!history.length) {
    box.innerHTML = '<div class="empty-state">История ходов появится здесь</div>';
    return;
  }
  const rows = [];
  for (let i = 0; i < history.length; i += 2) {
    rows.push(`<div class="move-row"><span>${i/2+1}.</span><div class="move-pill">${history[i] || ""}</div><div class="move-pill">${history[i+1] || ""}</div></div>`);
  }
  box.innerHTML = rows.join("");
  box.scrollTop = box.scrollHeight;
}

function updateAnalysis() {
  const score = evaluateBrowser(state.game);
  setEvaluation(score);
  const ply = state.game.history().length;
  $("#phaseMetric").textContent = ply < 16 ? "Дебют" : ply < 42 ? "Миттельшпиль" : "Эндшпиль";
  $("#lastMoveMetric").textContent = state.game.history().at(-1) || "—";
  $("#materialMetric").textContent = Math.abs(score) < 50 ? "Равно" : score > 0 ? "Белые +" : "Чёрные +";

  let insight = "Позиция примерно равна. Развивайте фигуры и контролируйте центр.";
  if (state.game.in_check()) insight = "Король под шахом — необходимо немедленно устранить угрозу.";
  else if (score > 250) insight = "У белых заметный материальный перевес. Упростите позицию обменами.";
  else if (score < -250) insight = "У чёрных заметный перевес. Ищите активную контригру и тактические ресурсы.";
  else if (ply < 12) insight = "Сосредоточьтесь на развитии лёгких фигур, контроле центра и безопасности короля.";
  $("#insightText").textContent = insight;
}

function setEvaluation(score) {
  const pawns = score / 100;
  $("#evaluationValue").textContent = `${pawns >= 0 ? "+" : ""}${pawns.toFixed(2)}`;
  const percent = Math.max(6, Math.min(94, 50 + pawns * 5));
  $("#evalFill").style.width = `${percent}%`;
}

function newGame() {
  state.game = new Chess();
  state.mode = $("#modeSelect").value;
  state.difficulty = $("#difficultySelect").value;
  const selectedColor = $("#colorSelect .active").dataset.color;
  state.playerColor = selectedColor === "random" ? (Math.random() < .5 ? "w" : "b") : selectedColor;
  state.orientation = state.playerColor;
  state.lastMove = null;
  state.hintMove = null;
  state.selected = null;
  state.legalTargets = [];
  state.aiThinking = false;
  state.gameStarted = true;

  const seconds = Number($("#timeSelect").value);
  state.timerEnabled = seconds > 0;
  state.whiteTime = seconds;
  state.blackTime = seconds;
  resetTimer();

  $("#resultModal").classList.add("hidden");
  renderBoard();
  renderMoves();
  updateAnalysis();

  if (state.mode === "ai" && state.playerColor === "b") setTimeout(aiMove, 450);
}

function resetTimer() {
  clearInterval(state.timerId);
  updateClocks();
  if (!state.timerEnabled) {
    $("#whiteClock").textContent = "∞";
    $("#blackClock").textContent = "∞";
    return;
  }
  state.timerId = setInterval(() => {
    if (!state.gameStarted || state.game.game_over() || state.aiThinking) return;
    if (state.game.turn() === "w") state.whiteTime--;
    else state.blackTime--;
    updateClocks();
    if (state.whiteTime <= 0 || state.blackTime <= 0) finishByTime();
  }, 1000);
}

function updateClocks() {
  const fmt = s => `${String(Math.max(0,Math.floor(s/60))).padStart(2,"0")}:${String(Math.max(0,s%60)).padStart(2,"0")}`;
  $("#whiteClock").textContent = fmt(state.whiteTime);
  $("#blackClock").textContent = fmt(state.blackTime);
  $("#whiteClock").classList.toggle("warning", state.whiteTime > 0 && state.whiteTime < 30);
  $("#blackClock").classList.toggle("warning", state.blackTime > 0 && state.blackTime < 30);
}

function finishByTime() {
  clearInterval(state.timerId);
  const whiteLost = state.whiteTime <= 0;
  showResult(whiteLost ? "Чёрные победили" : "Белые победили", "Время соперника истекло.");
  recordResult(whiteLost ? "b" : "w");
}

function finishGame() {
  clearInterval(state.timerId);
  if (state.game.in_checkmate()) {
    const winner = state.game.turn() === "w" ? "b" : "w";
    showResult(winner === "w" ? "Белые победили" : "Чёрные победили", "Партия завершена матом.");
    recordResult(winner);
  } else {
    showResult("Ничья", state.game.in_stalemate() ? "Пат." : "Позиция завершилась вничью.");
    recordResult("draw");
  }
}

function recordResult(winner) {
  if (state.mode !== "ai") return;
  if (winner === "draw") state.stats.draws++;
  else if (winner === state.playerColor) state.stats.wins++;
  else state.stats.losses++;
  localStorage.setItem("auroraChessStats", JSON.stringify(state.stats));
  renderStats();
}

function renderStats() {
  $("#winsStat").textContent = state.stats.wins;
  $("#drawsStat").textContent = state.stats.draws;
  $("#lossesStat").textContent = state.stats.losses;
}

function showResult(title, text) {
  $("#resultTitle").textContent = title;
  $("#resultText").textContent = text;
  $("#resultModal").classList.remove("hidden");
  playSound("end");
}

function undoMove() {
  if (state.aiThinking || !state.game.history().length) return;
  state.game.undo();
  if (state.mode === "ai" && state.game.history().length && state.game.turn() !== state.playerColor) state.game.undo();
  state.lastMove = null;
  renderBoard(); renderMoves(); updateAnalysis();
}

function showHint() {
  if (state.game.game_over() || state.aiThinking) return;
  const result = browserBestMove(state.game, "hard");
  if (!result.move) return;
  state.hintMove = [result.move.slice(0,2), result.move.slice(2,4)];
  renderBoard();
  toast(`Подсказка: ${result.move.slice(0,2)} → ${result.move.slice(2,4)}`);
}

function playSound(type) {
  if (!state.sound) return;
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.connect(gain); gain.connect(ctx.destination);
  osc.frequency.value = type === "capture" ? 180 : type === "end" ? 540 : 320;
  gain.gain.setValueAtTime(.05, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(.001, ctx.currentTime + .11);
  osc.start(); osc.stop(ctx.currentTime + .12);
}

function toast(text) {
  const el = $("#toast");
  el.textContent = text; el.classList.add("show");
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.remove("show"), 2200);
}

function wait(ms) { return new Promise(r => setTimeout(r, ms)); }

$("#newGameBtn").addEventListener("click", newGame);
$("#playAgainBtn").addEventListener("click", newGame);
$("#undoBtn").addEventListener("click", undoMove);
$("#hintBtn").addEventListener("click", showHint);
$("#flipBtn").addEventListener("click", () => { state.orientation = state.orientation === "w" ? "b" : "w"; renderBoard(); });
$("#modeSelect").addEventListener("change", e => { $("#aiSettings").classList.toggle("hidden", e.target.value === "local"); });
$("#difficultySelect").addEventListener("change", e => state.difficulty = e.target.value);
$("#themeBtn").addEventListener("click", () => {
  document.body.classList.toggle("light");
  localStorage.setItem("auroraTheme", document.body.classList.contains("light") ? "light" : "dark");
});
$("#soundBtn").addEventListener("click", e => {
  state.sound = !state.sound;
  e.currentTarget.textContent = state.sound ? "♫" : "×";
});
$("#copyFenBtn").addEventListener("click", async () => {
  await navigator.clipboard.writeText(state.game.fen());
  toast("FEN скопирован");
});
$("#colorSelect").addEventListener("click", e => {
  if (!e.target.dataset.color) return;
  $$("#colorSelect button").forEach(b => b.classList.remove("active"));
  e.target.classList.add("active");
});
$$(".tabs button").forEach(btn => btn.addEventListener("click", () => {
  $$(".tabs button").forEach(b => b.classList.remove("active"));
  $$(".tab-content").forEach(t => t.classList.remove("active"));
  btn.classList.add("active");
  $(`#${btn.dataset.tab}Tab`).classList.add("active");
}));
$$(".promotion-grid button").forEach(btn => btn.addEventListener("click", () => {
  $("#promotionModal").classList.add("hidden");
  const move = { ...state.pendingPromotion, promotion: btn.dataset.piece };
  state.pendingPromotion = null;
  makeMove(move, true);
}));

if (localStorage.getItem("auroraTheme") === "light") document.body.classList.add("light");
runtimeLabel();
renderStats();
newGame();

if ("serviceWorker" in navigator && isPages()) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
