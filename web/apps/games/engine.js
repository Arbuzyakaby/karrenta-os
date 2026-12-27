// KarrentaOS 6.0 — Чистые игровые движки для встроенного приложения «Игры».
// Без зависимостей от DOM: всё состояние сериализуемо и детерминированно при передаче rng.

// =====================================================================
// 1. ЗМЕЙКА (Snake)
// =====================================================================
export const SNAKE_SIZE = 18;

const DIRS = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

const OPPOSITE = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left',
};

function spawnSnakeFood(snake, size, rng = Math.random) {
  const occupied = new Set(snake.map(s => `${s.x},${s.y}`));
  const free = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!occupied.has(`${x},${y}`)) free.push({ x, y });
    }
  }
  if (!free.length) return null;
  const idx = Math.floor(rng() * free.length) % free.length;
  return free[Math.max(0, idx)];
}

export function createSnake(size = SNAKE_SIZE, rng = Math.random) {
  const mid = Math.floor(size / 2);
  const snake = [
    { x: mid, y: mid },
    { x: Math.max(0, mid - 1), y: mid },
    { x: Math.max(0, mid - 2), y: mid },
  ];
  return {
    size,
    snake,
    dir: 'right',
    queue: [],
    food: spawnSnakeFood(snake, size, rng),
    score: 0,
    status: 'ready',
    speedMs: 145,
  };
}

export function snakeSetDir(game, dir) {
  if (!game || !DIRS[dir] || game.status === 'over' || game.status === 'won') return false;
  const last = game.queue.length ? game.queue[game.queue.length - 1] : game.dir;
  if (OPPOSITE[last] === dir) return false;
  if (game.status === 'ready') game.status = 'playing';
  if (dir === last) return true;
  if (game.queue.length >= 2) return false;
  game.queue.push(dir);
  return true;
}

export function snakeTick(game, rng = Math.random) {
  if (!game || game.status === 'over' || game.status === 'won' || game.status === 'paused') return game;
  if (game.status === 'ready') game.status = 'playing';

  if (game.queue.length) {
    const next = game.queue.shift();
    if (DIRS[next] && OPPOSITE[game.dir] !== next) game.dir = next;
  }

  const delta = DIRS[game.dir];
  const head = game.snake[0];
  const nx = head.x + delta.x;
  const ny = head.y + delta.y;

  if (nx < 0 || ny < 0 || nx >= game.size || ny >= game.size) {
    game.status = 'over';
    return game;
  }

  const eating = Boolean(game.food && nx === game.food.x && ny === game.food.y);
  // Когда змейка не ест, хвост освобождает клетку на этом же шаге — вход в неё допустим.
  const bodyLimit = eating ? game.snake.length : game.snake.length - 1;
  for (let i = 0; i < bodyLimit; i++) {
    if (game.snake[i].x === nx && game.snake[i].y === ny) {
      game.status = 'over';
      return game;
    }
  }

  game.snake.unshift({ x: nx, y: ny });

  if (eating) {
    game.score += 10;
    game.speedMs = Math.max(68, 145 - Math.floor(game.score / 20) * 6);
    const nextFood = spawnSnakeFood(game.snake, game.size, rng);
    game.food = nextFood;
    if (!nextFood) game.status = 'won';
  } else {
    game.snake.pop();
  }

  return game;
}

// =====================================================================
// 2. ТЕТРИС (Tetris)
// =====================================================================
export const TETRIS_COLS = 10;
export const TETRIS_ROWS = 20;

const TETRIS_LINE_SCORES = [0, 100, 300, 500, 800];
const WALL_KICKS = [0, -1, 1, -2, 2];

function rotateMatrixCW(matrix) {
  const n = matrix.length;
  const m = matrix[0].length;
  const out = Array.from({ length: m }, () => Array(n).fill(0));
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < m; c++) {
      out[c][n - 1 - r] = matrix[r][c];
    }
  }
  return out;
}

function buildRotations(shape) {
  const r0 = shape.map(row => row.slice());
  const r1 = rotateMatrixCW(r0);
  const r2 = rotateMatrixCW(r1);
  const r3 = rotateMatrixCW(r2);
  return [r0, r1, r2, r3];
}

export const TETROMINOES = {
  I: {
    color: '#06b6d4',
    shape: [
      [0, 0, 0, 0],
      [1, 1, 1, 1],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ],
  },
  O: {
    color: '#eab308',
    shape: [
      [1, 1],
      [1, 1],
    ],
  },
  T: {
    color: '#a855f7',
    shape: [
      [0, 1, 0],
      [1, 1, 1],
      [0, 0, 0],
    ],
  },
  S: {
    color: '#22c55e',
    shape: [
      [0, 1, 1],
      [1, 1, 0],
      [0, 0, 0],
    ],
  },
  Z: {
    color: '#ef4444',
    shape: [
      [1, 1, 0],
      [0, 1, 1],
      [0, 0, 0],
    ],
  },
  J: {
    color: '#3b82f6',
    shape: [
      [1, 0, 0],
      [1, 1, 1],
      [0, 0, 0],
    ],
  },
  L: {
    color: '#f97316',
    shape: [
      [0, 0, 1],
      [1, 1, 1],
      [0, 0, 0],
    ],
  },
};

const PIECE_TYPES = Object.keys(TETROMINOES);

for (const type of PIECE_TYPES) {
  TETROMINOES[type].rotations = buildRotations(TETROMINOES[type].shape);
}

function refillBag(rng = Math.random) {
  const bag = PIECE_TYPES.slice();
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1)) % (i + 1);
    const tmp = bag[i];
    bag[i] = bag[j];
    bag[j] = tmp;
  }
  return bag;
}

function drawPiece(game, rng = Math.random) {
  if (!game.bag.length) game.bag = refillBag(rng);
  const type = game.bag.pop();
  const def = TETROMINOES[type];
  const matrix = def.rotations[0].map(r => r.slice());
  return {
    type,
    color: def.color,
    rot: 0,
    matrix,
    x: Math.floor((TETRIS_COLS - matrix[0].length) / 2),
    y: 0,
  };
}

function createEmptyBoard() {
  return Array.from({ length: TETRIS_ROWS }, () => Array(TETRIS_COLS).fill(null));
}

export function tetrisCollides(board, matrix, x, y) {
  for (let r = 0; r < matrix.length; r++) {
    for (let c = 0; c < matrix[r].length; c++) {
      if (!matrix[r][c]) continue;
      const nx = x + c;
      const ny = y + r;
      if (nx < 0 || nx >= TETRIS_COLS || ny >= TETRIS_ROWS) return true;
      if (ny >= 0 && board[ny][nx]) return true;
    }
  }
  return false;
}

export function createTetris(rng = Math.random) {
  const game = {
    cols: TETRIS_COLS,
    rows: TETRIS_ROWS,
    board: createEmptyBoard(),
    bag: refillBag(rng),
    piece: null,
    next: null,
    score: 0,
    lines: 0,
    level: 1,
    status: 'ready',
    dropMs: 680,
  };
  game.piece = drawPiece(game, rng);
  game.next = drawPiece(game, rng);
  return game;
}

export function tetrisMove(game, dx, dy) {
  if (!game || !game.piece || game.status === 'over' || game.status === 'paused') return false;
  const nx = game.piece.x + dx;
  const ny = game.piece.y + dy;
  if (tetrisCollides(game.board, game.piece.matrix, nx, ny)) return false;
  game.piece.x = nx;
  game.piece.y = ny;
  if (game.status === 'ready') game.status = 'playing';
  return true;
}

export function tetrisRotate(game) {
  if (!game || !game.piece || game.status === 'over' || game.status === 'paused') return false;
  const nextRot = (game.piece.rot + 1) % 4;
  const rotated = TETROMINOES[game.piece.type].rotations[nextRot];
  for (const offset of WALL_KICKS) {
    if (!tetrisCollides(game.board, rotated, game.piece.x + offset, game.piece.y)) {
      game.piece.x += offset;
      game.piece.rot = nextRot;
      game.piece.matrix = rotated.map(r => r.slice());
      if (game.status === 'ready') game.status = 'playing';
      return true;
    }
  }
  return false;
}

export function tetrisGhostY(game) {
  if (!game || !game.piece) return 0;
  let y = game.piece.y;
  while (!tetrisCollides(game.board, game.piece.matrix, game.piece.x, y + 1)) {
    y++;
  }
  return y;
}

function lockPieceAndAdvance(game, rng = Math.random) {
  const { piece, board } = game;
  let toppedOut = false;
  for (let r = 0; r < piece.matrix.length; r++) {
    for (let c = 0; c < piece.matrix[r].length; c++) {
      if (!piece.matrix[r][c]) continue;
      const nx = piece.x + c;
      const ny = piece.y + r;
      if (ny < 0) {
        toppedOut = true;
      } else if (ny < TETRIS_ROWS && nx >= 0 && nx < TETRIS_COLS) {
        board[ny][nx] = piece.color;
      }
    }
  }
  if (toppedOut) {
    game.status = 'over';
    return 0;
  }

  let cleared = 0;
  const kept = [];
  for (let r = 0; r < TETRIS_ROWS; r++) {
    if (board[r].every(cell => cell !== null)) {
      cleared++;
    } else {
      kept.push(board[r]);
    }
  }
  while (kept.length < TETRIS_ROWS) {
    kept.unshift(Array(TETRIS_COLS).fill(null));
  }
  game.board = kept;

  if (cleared > 0) {
    game.score += (TETRIS_LINE_SCORES[cleared] || 0) * game.level;
    game.lines += cleared;
    game.level = 1 + Math.floor(game.lines / 10);
    game.dropMs = Math.max(110, 680 - (game.level - 1) * 55);
  }

  game.piece = game.next;
  game.next = drawPiece(game, rng);

  if (tetrisCollides(game.board, game.piece.matrix, game.piece.x, game.piece.y)) {
    game.status = 'over';
  }
  return cleared;
}

export function tetrisHardDrop(game, rng = Math.random) {
  if (!game || !game.piece || game.status === 'over' || game.status === 'paused') return 0;
  if (game.status === 'ready') game.status = 'playing';
  const targetY = tetrisGhostY(game);
  const dropped = Math.max(0, targetY - game.piece.y);
  game.piece.y = targetY;
  game.score += dropped * 2;
  lockPieceAndAdvance(game, rng);
  return dropped;
}

export function tetrisTick(game, rng = Math.random) {
  if (!game || !game.piece || game.status === 'over' || game.status === 'paused') return game;
  if (game.status === 'ready') game.status = 'playing';
  if (!tetrisMove(game, 0, 1)) {
    lockPieceAndAdvance(game, rng);
  }
  return game;
}

// =====================================================================
// 3. САПЁР (Minesweeper)
// =====================================================================
export const MINES_PRESETS = {
  easy: { label: 'Новичок', rows: 9, cols: 9, mines: 10 },
  medium: { label: 'Любитель', rows: 12, cols: 12, mines: 22 },
  hard: { label: 'Профи', rows: 12, cols: 16, mines: 36 },
};

function forNeighbors(rows, cols, r, c, fn) {
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) fn(nr, nc);
    }
  }
}

export function createMinesweeper(diff = 'easy') {
  const key = Object.hasOwn(MINES_PRESETS, diff) ? diff : 'easy';
  const { rows, cols, mines } = MINES_PRESETS[key];
  const cells = Array.from({ length: rows * cols }, () => ({
    mine: false,
    revealed: false,
    flagged: false,
    count: 0,
    exploded: false,
  }));
  return {
    diff: key,
    rows,
    cols,
    mines,
    cells,
    started: false,
    status: 'ready',
    flags: 0,
    revealed: 0,
    elapsed: 0,
    flagMode: false,
  };
}

function placeMines(game, safeR, safeC, rng = Math.random) {
  const { rows, cols, mines, cells } = game;
  const protectedSet = new Set([safeR * cols + safeC]);
  forNeighbors(rows, cols, safeR, safeC, (nr, nc) => protectedSet.add(nr * cols + nc));

  let candidates = [];
  for (let i = 0; i < cells.length; i++) {
    if (!protectedSet.has(i)) candidates.push(i);
  }
  // Если поле слишком маленькое, защищаем хотя бы саму первую клетку.
  if (candidates.length < mines) {
    const first = safeR * cols + safeC;
    candidates = [];
    for (let i = 0; i < cells.length; i++) {
      if (i !== first) candidates.push(i);
    }
  }

  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1)) % (i + 1);
    const tmp = candidates[i];
    candidates[i] = candidates[j];
    candidates[j] = tmp;
  }

  const limit = Math.min(mines, candidates.length);
  for (let i = 0; i < limit; i++) {
    cells[candidates[i]].mine = true;
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      if (cells[idx].mine) continue;
      let count = 0;
      forNeighbors(rows, cols, r, c, (nr, nc) => {
        if (cells[nr * cols + nc].mine) count++;
      });
      cells[idx].count = count;
    }
  }
}

export function minesReveal(game, r, c, rng = Math.random) {
  if (!game || game.status === 'won' || game.status === 'lost') return game?.status || 'idle';
  const { rows, cols, cells } = game;
  if (r < 0 || r >= rows || c < 0 || c >= cols) return 'ignore';
  const startIdx = r * cols + c;
  const startCell = cells[startIdx];
  if (startCell.revealed || startCell.flagged) return 'ignore';

  if (!game.started) {
    placeMines(game, r, c, rng);
    game.started = true;
    game.status = 'playing';
  }

  if (startCell.mine) {
    startCell.revealed = true;
    startCell.exploded = true;
    for (const cell of cells) {
      if (cell.mine) cell.revealed = true;
    }
    game.status = 'lost';
    return 'lost';
  }

  // Итеративный BFS для раскрытия нулевых областей без риска переполнения стека.
  const queue = [[r, c]];
  startCell.revealed = true;
  game.revealed++;

  for (let head = 0; head < queue.length; head++) {
    const [cr, cc] = queue[head];
    if (cells[cr * cols + cc].count !== 0) continue;
    forNeighbors(rows, cols, cr, cc, (nr, nc) => {
      const nCell = cells[nr * cols + nc];
      if (!nCell.revealed && !nCell.flagged && !nCell.mine) {
        nCell.revealed = true;
        game.revealed++;
        if (nCell.count === 0) queue.push([nr, nc]);
      }
    });
  }

  if (game.revealed >= rows * cols - game.mines) {
    let flags = 0;
    for (const cell of cells) {
      if (cell.mine) {
        cell.flagged = true;
        flags++;
      }
    }
    game.flags = flags;
    game.status = 'won';
    return 'won';
  }

  return 'ok';
}

export function minesToggleFlag(game, r, c) {
  if (!game || game.status === 'won' || game.status === 'lost') return false;
  const { rows, cols, cells } = game;
  if (r < 0 || r >= rows || c < 0 || c >= cols) return false;
  const cell = cells[r * cols + c];
  if (cell.revealed) return false;
  cell.flagged = !cell.flagged;
  game.flags += cell.flagged ? 1 : -1;
  return true;
}

export function minesChord(game, r, c, rng = Math.random) {
  if (!game || game.status === 'won' || game.status === 'lost') return false;
  const { rows, cols, cells } = game;
  if (r < 0 || r >= rows || c < 0 || c >= cols) return false;
  const cell = cells[r * cols + c];
  if (!cell.revealed || cell.count <= 0) return false;

  let adjFlags = 0;
  const hidden = [];
  forNeighbors(rows, cols, r, c, (nr, nc) => {
    const nCell = cells[nr * cols + nc];
    if (nCell.flagged) adjFlags++;
    else if (!nCell.revealed) hidden.push([nr, nc]);
  });

  if (adjFlags !== cell.count || !hidden.length) return false;
  for (const [nr, nc] of hidden) {
    const result = minesReveal(game, nr, nc, rng);
    if (result === 'lost' || result === 'won') break;
  }
  return true;
}

// =====================================================================
// 4. 2048
// =====================================================================
function spawn2048Tile(grid, rng = Math.random) {
  const empty = [];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      if (grid[r][c] === 0) empty.push([r, c]);
    }
  }
  if (!empty.length) return null;
  const pick = empty[Math.floor(rng() * empty.length) % empty.length];
  const value = rng() < 0.9 ? 2 : 4;
  grid[pick[0]][pick[1]] = value;
  return { r: pick[0], c: pick[1], value };
}

export function slideRowLeft(row) {
  const nonZero = row.filter(v => v !== 0);
  const out = [];
  const mergedIndices = [];
  let gained = 0;

  for (let i = 0; i < nonZero.length; i++) {
    if (i + 1 < nonZero.length && nonZero[i] === nonZero[i + 1]) {
      const val = nonZero[i] * 2;
      mergedIndices.push(out.length);
      out.push(val);
      gained += val;
      i++;
    } else {
      out.push(nonZero[i]);
    }
  }
  while (out.length < row.length) out.push(0);
  return { row: out, gained, mergedIndices };
}

export function hasMoves2048(grid) {
  const size = grid.length;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      const v = grid[r][c];
      if (v === 0) return true;
      if (c + 1 < grid[r].length && grid[r][c + 1] === v) return true;
      if (r + 1 < size && grid[r + 1][c] === v) return true;
    }
  }
  return false;
}

export function create2048(rng = Math.random) {
  const grid = Array.from({ length: 4 }, () => [0, 0, 0, 0]);
  spawn2048Tile(grid, rng);
  spawn2048Tile(grid, rng);
  return {
    grid,
    score: 0,
    won: false,
    keepPlaying: false,
    over: false,
    prev: null,
    lastMerged: [],
  };
}

export function move2048(game, dir, rng = Math.random) {
  if (!game || game.over) return false;
  if (!['left', 'right', 'up', 'down'].includes(dir)) return false;

  const oldGrid = game.grid.map(r => r.slice());
  const nextGrid = Array.from({ length: 4 }, () => [0, 0, 0, 0]);
  const lastMerged = [];
  let totalGained = 0;

  if (dir === 'left') {
    for (let r = 0; r < 4; r++) {
      const res = slideRowLeft(oldGrid[r]);
      nextGrid[r] = res.row;
      totalGained += res.gained;
      for (const idx of res.mergedIndices) lastMerged.push([r, idx]);
    }
  } else if (dir === 'right') {
    for (let r = 0; r < 4; r++) {
      const res = slideRowLeft(oldGrid[r].slice().reverse());
      nextGrid[r] = res.row.reverse();
      totalGained += res.gained;
      for (const idx of res.mergedIndices) lastMerged.push([r, 3 - idx]);
    }
  } else if (dir === 'up') {
    for (let c = 0; c < 4; c++) {
      const col = [oldGrid[0][c], oldGrid[1][c], oldGrid[2][c], oldGrid[3][c]];
      const res = slideRowLeft(col);
      for (let r = 0; r < 4; r++) nextGrid[r][c] = res.row[r];
      totalGained += res.gained;
      for (const idx of res.mergedIndices) lastMerged.push([idx, c]);
    }
  } else {
    for (let c = 0; c < 4; c++) {
      const col = [oldGrid[3][c], oldGrid[2][c], oldGrid[1][c], oldGrid[0][c]];
      const res = slideRowLeft(col);
      for (let r = 0; r < 4; r++) nextGrid[3 - r][c] = res.row[r];
      totalGained += res.gained;
      for (const idx of res.mergedIndices) lastMerged.push([3 - idx, c]);
    }
  }

  let changed = false;
  for (let r = 0; r < 4 && !changed; r++) {
    for (let c = 0; c < 4; c++) {
      if (nextGrid[r][c] !== oldGrid[r][c]) {
        changed = true;
        break;
      }
    }
  }
  if (!changed) return false;

  game.prev = { grid: oldGrid, score: game.score, won: game.won };
  game.grid = nextGrid;
  game.score += totalGained;
  game.lastMerged = lastMerged;

  spawn2048Tile(game.grid, rng);

  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      if (game.grid[r][c] >= 2048) game.won = true;
    }
  }
  game.over = !hasMoves2048(game.grid);
  return true;
}

export function undo2048(game) {
  if (!game || !game.prev) return false;
  game.grid = game.prev.grid.map(r => r.slice());
  game.score = game.prev.score;
  game.won = game.prev.won;
  game.over = false;
  game.lastMerged = [];
  game.prev = null;
  return true;
}
