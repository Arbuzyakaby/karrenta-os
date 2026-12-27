// KarrentaOS 6.0 — Контроллер встроенного приложения «Игры».
// Управляет жизненным циклом 4 игр (Змейка, Тетрис, Сапёр, 2048), рекордами и циклами отрисовки.
import { api, local } from '../shared.js';
import {
  SNAKE_SIZE,
  TETRIS_COLS,
  TETRIS_ROWS,
  createSnake,
  snakeSetDir,
  snakeTick,
  createTetris,
  tetrisMove,
  tetrisRotate,
  tetrisGhostY,
  tetrisHardDrop,
  tetrisTick,
  createMinesweeper,
  minesReveal,
  minesToggleFlag,
  minesChord,
  create2048,
  move2048,
  undo2048,
} from './engine.js';
import {
  renderGamesModern,
  renderGamesAstra,
  formatMineTimer,
  mineBestText,
  mineCellMarkup,
  statusText,
  overlayState,
} from './modern.js';

let rafId = 0;
let loopTimer = 0;
let mineTimer = 0;
let activeRoot = null;
let lastTickAt = 0;
let boundContextRoot = null;

function ensureLocal() {
  local.games ||= {
    view: 'hub',
    snake: null,
    tetris: null,
    minesweeper: null,
    g2048: null,
    mineDiff: 'easy',
  };
  return local.games;
}

function ensureRecords() {
  if (!api?.state) {
    return { best: { snake: 0, tetris: 0, minesweeper: {}, g2048: 0 }, played: 0 };
  }
  api.state.games ||= { best: { snake: 0, tetris: 0, minesweeper: {}, g2048: 0 }, played: 0 };
  api.state.games.best ||= { snake: 0, tetris: 0, minesweeper: {}, g2048: 0 };
  api.state.games.best.minesweeper ||= {};
  if (typeof api.state.games.played !== 'number') api.state.games.played = 0;
  return api.state.games;
}

function ensureGameInstance(view) {
  const s = ensureLocal();
  if (view === 'snake' && !s.snake) s.snake = createSnake(SNAKE_SIZE);
  if (view === 'tetris' && !s.tetris) s.tetris = createTetris();
  if (view === 'minesweeper' && !s.minesweeper) s.minesweeper = createMinesweeper(s.mineDiff || 'easy');
  if (view === 'g2048' && !s.g2048) s.g2048 = create2048();
  return s[view];
}

function isDark() {
  return typeof document !== 'undefined' && Boolean(document.getElementById('desktop')?.classList.contains('dark'));
}

function persistRecords() {
  api?.persist?.();
  api?.widgets?.();
}

function recordScore(gameId, score) {
  const rec = ensureRecords();
  if (score > (rec.best[gameId] || 0)) {
    rec.best[gameId] = score;
    persistRecords();
    return true;
  }
  return false;
}

function recordMineWin(diff, elapsed) {
  const rec = ensureRecords();
  const prev = rec.best.minesweeper[diff];
  if (typeof prev !== 'number' || elapsed < prev) {
    rec.best.minesweeper[diff] = elapsed;
    persistRecords();
    return true;
  }
  return false;
}

function bumpPlayed() {
  const rec = ensureRecords();
  rec.played = (rec.played || 0) + 1;
  persistRecords();
}

export function initGames() {
  ensureRecords();
  ensureLocal();
}

export function gamesSummary() {
  const rec = ensureRecords();
  const best = rec.best || {};
  const scores = [
    ['2048', Number(best.g2048 || 0)],
    ['Тетрис', Number(best.tetris || 0)],
    ['Змейка', Number(best.snake || 0)],
  ].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);

  if (scores.length) {
    return `4 игры · рекорд ${scores[0][1]}`;
  }
  const mineTimes = Object.values(best.minesweeper || {}).filter(v => typeof v === 'number' && v >= 0);
  if (mineTimes.length) {
    return `4 игры · Сапёр ${formatMineTimer(Math.min(...mineTimes))}`;
  }
  return '4 игры · сыграйте партию';
}

export function renderGames() {
  const s = ensureLocal();
  const rec = ensureRecords();
  if (s.view !== 'hub') ensureGameInstance(s.view);
  const design = api?.state?.settings?.design;
  const data = {
    snake: s.snake,
    tetris: s.tetris,
    minesweeper: s.minesweeper,
    g2048: s.g2048,
  };
  if (design === 'mosaic' || design === 'material') {
    return renderGamesModern(design, s.view, rec, data);
  }
  return renderGamesAstra(s.view, rec, data);
}

// =====================================================================
// HiDPI Canvas отрисовка (Змейка и Тетрис)
// =====================================================================
function fitCanvas(canvas, cssW, cssH) {
  if (!canvas || typeof window === 'undefined') return null;
  const dpr = Math.min(2.5, window.devicePixelRatio || 1);
  const targetW = Math.round(cssW * dpr);
  const targetH = Math.round(cssH * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w: cssW, h: cssH };
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawSnakeCanvas(root, game) {
  const canvas = root?.querySelector('[data-game-canvas]');
  if (!canvas || !game) return;
  const sizePx = 360;
  const fitted = fitCanvas(canvas, sizePx, sizePx);
  if (!fitted) return;
  const { ctx, w } = fitted;
  const dark = isDark();
  const cell = w / game.size;

  // Шахматный фон сетки
  const c1 = dark ? '#111827' : '#edf2ee';
  const c2 = dark ? '#172033' : '#e1eae3';
  for (let y = 0; y < game.size; y++) {
    for (let x = 0; x < game.size; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? c1 : c2;
      ctx.fillRect(x * cell, y * cell, cell + 0.5, cell + 0.5);
    }
  }

  // Яблоко
  if (game.food) {
    const fx = (game.food.x + 0.5) * cell;
    const fy = (game.food.y + 0.5) * cell;
    const pulse = game.status === 'playing' ? 1 + Math.sin(performance.now() / 180) * 0.06 : 1;
    const r = cell * 0.36 * pulse;
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(fx, fy + cell * 0.03, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.35)';
    ctx.beginPath();
    ctx.arc(fx - r * 0.3, fy - r * 0.25, r * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.ellipse(fx + r * 0.2, fy - r * 0.85, r * 0.32, r * 0.16, -0.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Сегменты змейки
  const len = game.snake.length;
  for (let i = len - 1; i >= 0; i--) {
    const seg = game.snake[i];
    const t = len > 1 ? i / (len - 1) : 0;
    const pad = i === 0 ? 1 : 1.5;
    const x = seg.x * cell + pad;
    const y = seg.y * cell + pad;
    const s = cell - pad * 2;
    if (i === 0) {
      ctx.fillStyle = game.status === 'over' ? '#dc2626' : '#00a36c';
    } else {
      ctx.fillStyle = dark
        ? `hsl(158, 72%, ${Math.round(46 - t * 14)}%)`
        : `hsl(158, 82%, ${Math.round(35 - t * 8)}%)`;
    }
    roundRectPath(ctx, x, y, s, s, i === 0 ? s * 0.35 : s * 0.26);
    ctx.fill();

    // Глаза на голове
    if (i === 0) {
      const cx = seg.x * cell + cell / 2;
      const cy = seg.y * cell + cell / 2;
      const off = cell * 0.18;
      const fwd = cell * 0.16;
      const eyes = {
        right: [[cx + fwd, cy - off], [cx + fwd, cy + off]],
        left: [[cx - fwd, cy - off], [cx - fwd, cy + off]],
        up: [[cx - off, cy - fwd], [cx + off, cy - fwd]],
        down: [[cx - off, cy + fwd], [cx + off, cy + fwd]],
      }[game.dir] || [[cx + fwd, cy - off], [cx + fwd, cy + off]];

      for (const [ex, ey] of eyes) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ex, ey, Math.max(1.8, cell * 0.12), 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(ex, ey, Math.max(1, cell * 0.06), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function drawBlock(ctx, x, y, size, color, ghost = false) {
  const pad = 1.2;
  const bx = x + pad;
  const by = y + pad;
  const bs = size - pad * 2;
  if (ghost) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 1.6;
    roundRectPath(ctx, bx + 1, by + 1, bs - 2, bs - 2, 3);
    ctx.stroke();
    ctx.restore();
    return;
  }
  ctx.fillStyle = color;
  roundRectPath(ctx, bx, by, bs, bs, 3.5);
  ctx.fill();

  // Внутренний блик и лёгкая тень снизу
  ctx.fillStyle = 'rgba(255,255,255,0.24)';
  roundRectPath(ctx, bx + 1.5, by + 1.5, bs - 3, Math.max(2, bs * 0.28), 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(bx + 1.5, by + bs - Math.max(2.5, bs * 0.16), bs - 3, Math.max(2, bs * 0.14));
}

function drawTetrisCanvas(root, game) {
  const canvas = root?.querySelector('[data-game-canvas]');
  if (!canvas || !game) return;
  const cell = 26;
  const fitted = fitCanvas(canvas, TETRIS_COLS * cell, TETRIS_ROWS * cell);
  if (!fitted) return;
  const { ctx, w, h } = fitted;
  const dark = isDark();

  // Фон стакана
  ctx.fillStyle = dark ? '#0b1220' : '#131d31';
  ctx.fillRect(0, 0, w, h);

  // Тонкая сетка
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let c = 1; c < TETRIS_COLS; c++) {
    const x = c * cell + 0.5;
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
  }
  for (let r = 1; r < TETRIS_ROWS; r++) {
    const y = r * cell + 0.5;
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
  }
  ctx.stroke();

  // Зафиксированные блоки
  for (let r = 0; r < TETRIS_ROWS; r++) {
    for (let c = 0; c < TETRIS_COLS; c++) {
      const col = game.board[r][c];
      if (col) drawBlock(ctx, c * cell, r * cell, cell, col, false);
    }
  }

  // Тень приземления + активная фигура
  if (game.piece) {
    const gy = tetrisGhostY(game);
    const { matrix, x: px, y: py, color } = game.piece;
    if (gy !== py) {
      for (let r = 0; r < matrix.length; r++) {
        for (let c = 0; c < matrix[r].length; c++) {
          if (!matrix[r][c]) continue;
          if (gy + r >= 0) drawBlock(ctx, (px + c) * cell, (gy + r) * cell, cell, color, true);
        }
      }
    }
    for (let r = 0; r < matrix.length; r++) {
      for (let c = 0; c < matrix[r].length; c++) {
        if (!matrix[r][c]) continue;
        if (py + r >= 0) drawBlock(ctx, (px + c) * cell, (py + r) * cell, cell, color, false);
      }
    }
  }

  // Мини-превью следующей фигуры
  const nextCanvas = root?.querySelector('[data-game-next]');
  if (nextCanvas && game.next) {
    const nf = fitCanvas(nextCanvas, 104, 104);
    if (nf) {
      const { ctx: nctx, w: nw, h: nh } = nf;
      nctx.clearRect(0, 0, nw, nh);
      const m = game.next.matrix;
      let minR = m.length, maxR = -1, minC = m[0].length, maxC = -1;
      for (let r = 0; r < m.length; r++) {
        for (let c = 0; c < m[r].length; c++) {
          if (m[r][c]) {
            if (r < minR) minR = r;
            if (r > maxR) maxR = r;
            if (c < minC) minC = c;
            if (c > maxC) maxC = c;
          }
        }
      }
      if (maxR >= minR) {
        const bw = maxC - minC + 1;
        const bh = maxR - minR + 1;
        const bcell = 22;
        const ox = (nw - bw * bcell) / 2;
        const oy = (nh - bh * bcell) / 2;
        for (let r = minR; r <= maxR; r++) {
          for (let c = minC; c <= maxC; c++) {
            if (m[r][c]) {
              drawBlock(nctx, ox + (c - minC) * bcell, oy + (r - minR) * bcell, bcell, game.next.color, false);
            }
          }
        }
      }
    }
  }
}

// =====================================================================
// Обновление DOM без полного api.refresh()
// =====================================================================
function syncOverlay(root, view, game) {
  const ov = root?.querySelector('[data-game-overlay]');
  if (!ov) return;
  const info = overlayState(view, game);
  ov.classList.toggle('is-visible', Boolean(info.show));
  const titleEl = ov.querySelector('[data-game-overlay-title]');
  const subEl = ov.querySelector('[data-game-overlay-sub]');
  const btnEl = ov.querySelector('[data-game-overlay-btn]');
  if (titleEl) titleEl.textContent = info.title;
  if (subEl) subEl.textContent = info.sub;
  if (btnEl) {
    btnEl.textContent = info.btn;
    btnEl.dataset.action = info.action;
  }
  const actionsWrap = ov.querySelector('[data-game-overlay-btn]')?.parentElement;
  if (actionsWrap) {
    const existingSecondary = actionsWrap.querySelector('[data-action="games-restart"]:not([data-game-overlay-btn])');
    if (info.secondary && !existingSecondary) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = btnEl.className.replace('is-primary', 'is-ghost');
      b.dataset.action = 'games-restart';
      b.textContent = 'Новая игра';
      actionsWrap.appendChild(b);
    } else if (!info.secondary && existingSecondary) {
      existingSecondary.remove();
    }
  }
}

function syncPauseButton(root, game) {
  const btn = root?.querySelector('[data-action="games-pause"], [data-action="games-start"]');
  if (!btn || !game) return;
  const label = btn.querySelector('span');
  if (game.status === 'ready') {
    btn.dataset.action = 'games-start';
    if (label) label.textContent = 'Старт';
  } else if (game.status === 'paused') {
    btn.dataset.action = 'games-pause';
    if (label) label.textContent = 'Дальше';
  } else {
    btn.dataset.action = 'games-pause';
    if (label) label.textContent = 'Пауза';
  }
}

function syncHud(root, view, game) {
  if (!root || !game) return;
  const rec = ensureRecords();
  const scoreEl = root.querySelector('[data-game-score]');
  const bestEl = root.querySelector('[data-game-best]');
  const levelEl = root.querySelector('[data-game-level]');
  const linesEl = root.querySelector('[data-game-lines]');
  const statusEl = root.querySelector('[data-game-status]');
  const flagsEl = root.querySelector('[data-game-flags]');
  const timerEl = root.querySelector('[data-game-timer]');

  if (scoreEl && typeof game.score === 'number') scoreEl.textContent = String(game.score);
  if (bestEl) {
    if (view === 'minesweeper') bestEl.textContent = mineBestText(rec, game.diff);
    else bestEl.textContent = String(rec.best[view] || 0);
  }
  if (levelEl && typeof game.level === 'number') levelEl.textContent = String(game.level);
  if (linesEl && typeof game.lines === 'number') linesEl.textContent = String(game.lines);
  if (flagsEl && typeof game.mines === 'number') flagsEl.textContent = String(Math.max(-99, game.mines - game.flags));
  if (timerEl && typeof game.elapsed === 'number') timerEl.textContent = formatMineTimer(game.elapsed);
  if (statusEl) statusEl.textContent = statusText(view, game);

  if (view === 'g2048') {
    const undoBtn = root.querySelector('[data-action="games-undo"]');
    if (undoBtn) undoBtn.disabled = !game.prev;
  }
  if (view === 'minesweeper') {
    const flagBtn = root.querySelector('[data-action="games-mine-flag"]');
    if (flagBtn) {
      flagBtn.setAttribute('aria-pressed', String(Boolean(game.flagMode)));
      flagBtn.classList.toggle('is-accent', Boolean(game.flagMode));
      flagBtn.classList.toggle('is-tonal', !game.flagMode);
      const span = flagBtn.querySelector('span');
      if (span) span.textContent = game.flagMode ? 'Режим флагов: вкл' : 'Флаг (F)';
    }
  }
  if (view === 'snake' || view === 'tetris') {
    syncPauseButton(root, game);
  }
  syncOverlay(root, view, game);
}

function syncMineGrid(root, game) {
  const grid = root?.querySelector('[data-mine-grid]');
  if (!grid || !game) return;
  const html = [];
  for (let r = 0; r < game.rows; r++) {
    for (let c = 0; c < game.cols; c++) {
      html.push(mineCellMarkup(game.cells[r * game.cols + c], r, c));
    }
  }
  grid.innerHTML = html.join('');
}

function sync2048Grid(root, game) {
  const grid = root?.querySelector('[data-game-grid]');
  if (!grid || !game) return;
  const merged = new Set((game.lastMerged || []).map(([r, c]) => `${r},${c}`));
  const cells = grid.querySelectorAll('.gm-2048-cell');
  let i = 0;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const el = cells[i++];
      if (!el) continue;
      const val = game.grid[r][c];
      const vAttr = val >= 4096 ? 'super' : String(val);
      el.dataset.val = vAttr;
      el.textContent = val > 0 ? String(val) : '';
      el.classList.toggle('has-val', val > 0);
      const isMerged = merged.has(`${r},${c}`);
      el.classList.remove('is-merged');
      if (isMerged) {
        // Принудительный перезапуск анимации слияния
        void el.offsetWidth;
        el.classList.add('is-merged');
      }
    }
  }
}

// =====================================================================
// Таймеры и цикл кадров (очищаются в cleanupGames)
// =====================================================================
export function cleanupGames() {
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
  if (loopTimer) {
    clearInterval(loopTimer);
    loopTimer = 0;
  }
  if (mineTimer) {
    clearInterval(mineTimer);
    mineTimer = 0;
  }
  if (boundContextRoot) {
    boundContextRoot.removeEventListener('contextmenu', onMineContextMenu);
    boundContextRoot = null;
  }
  activeRoot = null;
}

function stopLoopOnly() {
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
  if (loopTimer) {
    clearInterval(loopTimer);
    loopTimer = 0;
  }
  if (mineTimer) {
    clearInterval(mineTimer);
    mineTimer = 0;
  }
}

function startActiveLoop(root) {
  stopLoopOnly();
  const s = ensureLocal();
  if (!root) return;

  if (s.view === 'snake' || s.view === 'tetris') {
    const draw = () => {
      if (!activeRoot) return;
      const st = ensureLocal();
      if (st.view === 'snake') drawSnakeCanvas(activeRoot, st.snake);
      else if (st.view === 'tetris') drawTetrisCanvas(activeRoot, st.tetris);
      if (st[st.view]?.status === 'playing') {
        rafId = requestAnimationFrame(draw);
      } else {
        rafId = 0;
      }
    };

    const g = ensureGameInstance(s.view);
    if (s.view === 'snake') drawSnakeCanvas(root, g);
    else drawTetrisCanvas(root, g);

    lastTickAt = performance.now();
    loopTimer = setInterval(() => {
      if (!activeRoot) return cleanupGames();
      const st = ensureLocal();
      const view = st.view;
      if (view !== 'snake' && view !== 'tetris') return stopLoopOnly();
      const game = st[view];
      if (!game || game.status !== 'playing') return;

      const interval = view === 'snake' ? game.speedMs : game.dropMs;
      const now = performance.now();
      if (now - lastTickAt < interval) return;
      lastTickAt = now;

      if (view === 'snake') {
        const prevScore = game.score;
        snakeTick(game);
        if (game.score > prevScore) recordScore('snake', game.score);
        if (game.status === 'over' || game.status === 'won') recordScore('snake', game.score);
        drawSnakeCanvas(activeRoot, game);
      } else {
        const prevScore = game.score;
        tetrisTick(game);
        if (game.score > prevScore) recordScore('tetris', game.score);
        if (game.status === 'over') recordScore('tetris', game.score);
        drawTetrisCanvas(activeRoot, game);
      }
      syncHud(activeRoot, view, game);
    }, 16);

    if (g.status === 'playing') {
      rafId = requestAnimationFrame(draw);
    }
    return;
  }

  if (s.view === 'minesweeper') {
    mineTimer = setInterval(() => {
      if (!activeRoot) return cleanupGames();
      const st = ensureLocal();
      const game = st.minesweeper;
      if (!game || game.status !== 'playing') return;
      game.elapsed++;
      const el = activeRoot.querySelector('[data-game-timer]');
      if (el) el.textContent = formatMineTimer(game.elapsed);
    }, 1000);
  }
}

function onMineContextMenu(e) {
  const btn = e.target.closest?.('[data-mine-r]');
  if (!btn) return;
  e.preventDefault();
  const s = ensureLocal();
  if (s.view !== 'minesweeper' || !s.minesweeper) return;
  const r = Number(btn.dataset.mineR);
  const c = Number(btn.dataset.mineC);
  if (minesToggleFlag(s.minesweeper, r, c)) {
    syncMineGrid(activeRoot, s.minesweeper);
    syncHud(activeRoot, 'minesweeper', s.minesweeper);
  }
}

function bindSwipe2048(root) {
  const grid = root?.querySelector('[data-game-grid]');
  if (!grid || grid.dataset.swipeBound) return;
  grid.dataset.swipeBound = '1';
  let startX = 0;
  let startY = 0;
  let tracking = false;

  grid.addEventListener('pointerdown', e => {
    startX = e.clientX;
    startY = e.clientY;
    tracking = true;
  });
  grid.addEventListener('pointerup', e => {
    if (!tracking) return;
    tracking = false;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 26) return;
    const dir = Math.abs(dx) > Math.abs(dy)
      ? (dx > 0 ? 'right' : 'left')
      : (dy > 0 ? 'down' : 'up');
    applyDirection(dir, activeRoot || root);
  });
}

export function bindGames(root) {
  cleanupGames();
  activeRoot = root || null;
  if (!activeRoot) return;
  const s = ensureLocal();
  if (s.view === 'hub') return;

  const game = ensureGameInstance(s.view);
  if (s.view === 'snake') {
    drawSnakeCanvas(activeRoot, game);
    syncHud(activeRoot, 'snake', game);
    startActiveLoop(activeRoot);
  } else if (s.view === 'tetris') {
    drawTetrisCanvas(activeRoot, game);
    syncHud(activeRoot, 'tetris', game);
    startActiveLoop(activeRoot);
  } else if (s.view === 'minesweeper') {
    const grid = activeRoot.querySelector('[data-mine-grid]');
    if (grid) {
      grid.addEventListener('contextmenu', onMineContextMenu);
      boundContextRoot = grid;
    }
    syncHud(activeRoot, 'minesweeper', game);
    startActiveLoop(activeRoot);
  } else if (s.view === 'g2048') {
    bindSwipe2048(activeRoot);
    syncHud(activeRoot, 'g2048', game);
  }
}

// =====================================================================
// Игровые действия
// =====================================================================
function restartCurrent(root) {
  const s = ensureLocal();
  if (s.view === 'snake') {
    s.snake = createSnake(SNAKE_SIZE);
    s.snake.status = 'playing';
    bumpPlayed();
    drawSnakeCanvas(root, s.snake);
    syncHud(root, 'snake', s.snake);
    startActiveLoop(root);
  } else if (s.view === 'tetris') {
    s.tetris = createTetris();
    s.tetris.status = 'playing';
    bumpPlayed();
    drawTetrisCanvas(root, s.tetris);
    syncHud(root, 'tetris', s.tetris);
    startActiveLoop(root);
  } else if (s.view === 'minesweeper') {
    s.minesweeper = createMinesweeper(s.mineDiff || 'easy');
    bumpPlayed();
    syncMineGrid(root, s.minesweeper);
    syncHud(root, 'minesweeper', s.minesweeper);
    startActiveLoop(root);
  } else if (s.view === 'g2048') {
    s.g2048 = create2048();
    bumpPlayed();
    sync2048Grid(root, s.g2048);
    syncHud(root, 'g2048', s.g2048);
  }
}

function togglePause(root) {
  const s = ensureLocal();
  if (s.view !== 'snake' && s.view !== 'tetris') return;
  const game = ensureGameInstance(s.view);
  if (game.status === 'over' || game.status === 'won') return;
  if (game.status === 'ready') {
    game.status = 'playing';
    bumpPlayed();
  } else {
    game.status = game.status === 'paused' ? 'playing' : 'paused';
  }
  syncHud(root, s.view, game);
  if (game.status === 'playing') startActiveLoop(root);
  else if (s.view === 'snake') drawSnakeCanvas(root, game);
  else drawTetrisCanvas(root, game);
}

function applyDirection(dir, root) {
  const s = ensureLocal();
  if (s.view === 'snake') {
    const game = ensureGameInstance('snake');
    if (game.status === 'paused') return;
    const wasReady = game.status === 'ready';
    if (snakeSetDir(game, dir)) {
      if (wasReady) bumpPlayed();
      syncHud(root, 'snake', game);
      if (wasReady) startActiveLoop(root);
    }
    return;
  }
  if (s.view === 'tetris') {
    const game = ensureGameInstance('tetris');
    if (game.status === 'paused' || game.status === 'over') return;
    const wasReady = game.status === 'ready';
    let changed = false;
    if (dir === 'left') changed = tetrisMove(game, -1, 0);
    else if (dir === 'right') changed = tetrisMove(game, 1, 0);
    else if (dir === 'down') changed = tetrisMove(game, 0, 1);
    else if (dir === 'up') changed = tetrisRotate(game);
    if (changed) {
      if (wasReady) {
        bumpPlayed();
        startActiveLoop(root);
      }
      drawTetrisCanvas(root, game);
      syncHud(root, 'tetris', game);
    }
    return;
  }
  if (s.view === 'g2048') {
    const game = ensureGameInstance('g2048');
    if (move2048(game, dir)) {
      recordScore('g2048', game.score);
      sync2048Grid(root, game);
      syncHud(root, 'g2048', game);
    }
  }
}

function handleMineCellClick(r, c, root) {
  const s = ensureLocal();
  const game = ensureGameInstance('minesweeper');
  if (game.status === 'won' || game.status === 'lost') return;
  const cell = game.cells[r * game.cols + c];
  if (!cell) return;

  if (game.flagMode && !cell.revealed) {
    minesToggleFlag(game, r, c);
  } else if (cell.revealed && cell.count > 0) {
    const prevStatus = game.status;
    minesChord(game, r, c);
    if (prevStatus !== 'won' && game.status === 'won') recordMineWin(game.diff, game.elapsed);
  } else {
    const wasReady = !game.started;
    const res = minesReveal(game, r, c);
    if (wasReady && game.started) bumpPlayed();
    if (res === 'won') recordMineWin(game.diff, game.elapsed);
  }
  syncMineGrid(root, game);
  syncHud(root, 'minesweeper', game);
}

export function gamesClick(id, e, root, action, key) {
  const s = ensureLocal();
  const targetRoot = root || activeRoot;

  // Поддержка прямого клика по клетке сапёра, даже если action не передан.
  const mineBtn = e?.target?.closest?.('[data-mine-r]');
  if (action === 'games-mine-cell' || (!action && mineBtn)) {
    if (!mineBtn) return false;
    handleMineCellClick(Number(mineBtn.dataset.mineR), Number(mineBtn.dataset.mineC), targetRoot);
    return true;
  }

  if (!action || !action.startsWith('games-')) return false;

  if (action === 'games-open' && ['snake', 'tetris', 'minesweeper', 'g2048'].includes(key)) {
    cleanupGames();
    s.view = key;
    ensureGameInstance(key);
    api?.refresh?.('games');
    return true;
  }
  if (action === 'games-hub') {
    cleanupGames();
    s.view = 'hub';
    api?.refresh?.('games');
    return true;
  }
  if (action === 'games-start') {
    if (s.view === 'snake' || s.view === 'tetris') {
      const game = ensureGameInstance(s.view);
      if (game.status === 'ready') {
        game.status = 'playing';
        bumpPlayed();
      } else if (game.status === 'paused') {
        game.status = 'playing';
      } else {
        restartCurrent(targetRoot);
        return true;
      }
      syncHud(targetRoot, s.view, game);
      startActiveLoop(targetRoot);
    }
    return true;
  }
  if (action === 'games-pause') {
    togglePause(targetRoot);
    return true;
  }
  if (action === 'games-restart') {
    restartCurrent(targetRoot);
    return true;
  }
  if (action === 'games-dir') {
    applyDirection(key, targetRoot);
    return true;
  }
  if (action === 'games-rotate' && s.view === 'tetris') {
    applyDirection('up', targetRoot);
    return true;
  }
  if (action === 'games-drop' && s.view === 'tetris') {
    const game = ensureGameInstance('tetris');
    if (game.status === 'paused' || game.status === 'over') return true;
    const wasReady = game.status === 'ready';
    tetrisHardDrop(game);
    if (wasReady) bumpPlayed();
    recordScore('tetris', game.score);
    drawTetrisCanvas(targetRoot, game);
    syncHud(targetRoot, 'tetris', game);
    if (wasReady && game.status === 'playing') startActiveLoop(targetRoot);
    return true;
  }
  if (action === 'games-undo' && s.view === 'g2048') {
    const game = ensureGameInstance('g2048');
    if (undo2048(game)) {
      sync2048Grid(targetRoot, game);
      syncHud(targetRoot, 'g2048', game);
    }
    return true;
  }
  if (action === 'games-continue' && s.view === 'g2048') {
    const game = ensureGameInstance('g2048');
    game.keepPlaying = true;
    syncHud(targetRoot, 'g2048', game);
    return true;
  }
  if (action === 'games-mine-diff' && ['easy', 'medium', 'hard'].includes(key)) {
    s.mineDiff = key;
    s.minesweeper = createMinesweeper(key);
    api?.refresh?.('games');
    return true;
  }
  if (action === 'games-mine-flag' && s.view === 'minesweeper') {
    const game = ensureGameInstance('minesweeper');
    game.flagMode = !game.flagMode;
    syncHud(targetRoot, 'minesweeper', game);
    return true;
  }
  return false;
}

const KEY_TO_DIR = {
  ArrowUp: 'up', w: 'up', W: 'up', ц: 'up', Ц: 'up',
  ArrowDown: 'down', s: 'down', S: 'down', ы: 'down', Ы: 'down',
  ArrowLeft: 'left', a: 'left', A: 'left', ф: 'left', Ф: 'left',
  ArrowRight: 'right', d: 'right', D: 'right', в: 'right', В: 'right',
};

export function gamesKeydown(e, root) {
  if (!e || e.ctrlKey || e.metaKey || e.altKey) return false;
  const tag = e.target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return false;

  const s = ensureLocal();
  if (s.view === 'hub') return false;
  const targetRoot = root || activeRoot;
  const k = e.key;

  const dir = KEY_TO_DIR[k];
  if (dir && (s.view === 'snake' || s.view === 'tetris' || s.view === 'g2048')) {
    e.preventDefault();
    applyDirection(dir, targetRoot);
    return true;
  }

  if (k === ' ') {
    if (s.view === 'snake') {
      e.preventDefault();
      const game = ensureGameInstance('snake');
      if (game.status === 'over' || game.status === 'won') restartCurrent(targetRoot);
      else togglePause(targetRoot);
      return true;
    }
    if (s.view === 'tetris') {
      e.preventDefault();
      const game = ensureGameInstance('tetris');
      if (game.status === 'over') restartCurrent(targetRoot);
      else if (game.status === 'ready') togglePause(targetRoot);
      else if (game.status === 'paused') togglePause(targetRoot);
      else {
        tetrisHardDrop(game);
        recordScore('tetris', game.score);
        drawTetrisCanvas(targetRoot, game);
        syncHud(targetRoot, 'tetris', game);
      }
      return true;
    }
    if (s.view === 'minesweeper' || s.view === 'g2048') {
      const game = ensureGameInstance(s.view);
      if (game.status === 'won' || game.status === 'lost' || game.over) {
        e.preventDefault();
        restartCurrent(targetRoot);
        return true;
      }
    }
  }

  if (k === 'p' || k === 'P' || k === 'з' || k === 'З') {
    if (s.view === 'snake' || s.view === 'tetris') {
      e.preventDefault();
      togglePause(targetRoot);
      return true;
    }
  }

  if (k === 'r' || k === 'R' || k === 'к' || k === 'К') {
    e.preventDefault();
    restartCurrent(targetRoot);
    return true;
  }

  if ((k === 'z' || k === 'Z' || k === 'я' || k === 'Я') && s.view === 'g2048') {
    const game = ensureGameInstance('g2048');
    if (undo2048(game)) {
      e.preventDefault();
      sync2048Grid(targetRoot, game);
      syncHud(targetRoot, 'g2048', game);
      return true;
    }
  }

  if ((k === 'f' || k === 'F' || k === 'а' || k === 'А') && s.view === 'minesweeper') {
    e.preventDefault();
    const game = ensureGameInstance('minesweeper');
    game.flagMode = !game.flagMode;
    syncHud(targetRoot, 'minesweeper', game);
    return true;
  }

  return false;
}
