import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SNAKE_SIZE,
  createSnake,
  snakeSetDir,
  snakeTick,
  TETRIS_COLS,
  TETRIS_ROWS,
  TETROMINOES,
  createTetris,
  tetrisMove,
  tetrisRotate,
  tetrisGhostY,
  tetrisHardDrop,
  tetrisTick,
  MINES_PRESETS,
  createMinesweeper,
  minesReveal,
  minesToggleFlag,
  minesChord,
  create2048,
  slideRowLeft,
  hasMoves2048,
  move2048,
  undo2048,
} from '../web/apps/games/engine.js';
import { renderGamesModern, renderGamesAstra } from '../web/apps/games/modern.js';

function seqRng(values) {
  let i = 0;
  return () => values[i++ % values.length];
}

// =====================================================================
// ЗМЕЙКА (Snake)
// =====================================================================
test('snake: initial state and basic movement right', () => {
  const g = createSnake(SNAKE_SIZE, seqRng([0.1, 0.2]));
  assert.equal(g.size, 18);
  assert.equal(g.snake.length, 3);
  assert.equal(g.dir, 'right');
  assert.equal(g.status, 'ready');
  assert.equal(g.speedMs, 145);
  assert.equal(g.score, 0);
  assert.ok(g.food);
  assert.ok(!g.snake.some(s => s.x === g.food.x && s.y === g.food.y));

  const startX = g.snake[0].x;
  snakeTick(g, seqRng([0.5]));
  assert.equal(g.status, 'playing');
  assert.equal(g.snake[0].x, startX + 1);
  assert.equal(g.snake.length, 3);
});

test('snake: prevents instant 180 reversal including double-queued turns', () => {
  const g = createSnake(10, seqRng([0]));
  // Попытка сразу пойти влево (разворот на 180°) должна игнорироваться.
  assert.equal(snakeSetDir(g, 'left'), false);
  assert.equal(g.queue.length, 0);

  // Очередь из двух поворотов: up, затем left допустимо (90° + 90°).
  assert.equal(snakeSetDir(g, 'up'), true);
  assert.equal(snakeSetDir(g, 'left'), true);
  assert.equal(g.queue.length, 2);
  // Третий поворот сверх лимита очереди игнорируется.
  assert.equal(snakeSetDir(g, 'down'), false);
  // Попытка развернуться относительно последнего поворота в очереди (left -> right) запрещена.
  assert.equal(snakeSetDir(g, 'right'), false);

  snakeTick(g);
  assert.equal(g.dir, 'up');
  snakeTick(g);
  assert.equal(g.dir, 'left');
});

test('snake: eating food grows, increments score, speeds up, and wins when full', () => {
  const g = createSnake(10, seqRng([0]));
  g.food = { x: g.snake[0].x + 1, y: g.snake[0].y };
  snakeTick(g, seqRng([0.5]));
  assert.equal(g.snake.length, 4);
  assert.equal(g.score, 10);
  assert.equal(g.speedMs, 145);

  g.food = { x: g.snake[0].x + 1, y: g.snake[0].y };
  snakeTick(g, seqRng([0.5]));
  assert.equal(g.snake.length, 5);
  assert.equal(g.score, 20);
  assert.equal(g.speedMs, 139);

  // Проверка победы при заполнении поля 2×2
  const tiny = {
    size: 2,
    snake: [{ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }],
    dir: 'right',
    queue: [],
    food: { x: 1, y: 0 },
    score: 0,
    status: 'playing',
    speedMs: 145,
  };
  snakeTick(tiny, seqRng([0]));
  assert.equal(tiny.status, 'won');
  assert.equal(tiny.food, null);
});

test('snake: wall collision, self collision, and allowed tail-vacate move', () => {
  // Стена
  const wall = createSnake(6, seqRng([0]));
  wall.snake = [{ x: 5, y: 2 }, { x: 4, y: 2 }, { x: 3, y: 2 }];
  wall.food = { x: 0, y: 0 };
  snakeTick(wall);
  assert.equal(wall.status, 'over');

  // Движение в освобождаемую клетку хвоста разрешено (когда не едим).
  const loop = {
    size: 6,
    snake: [{ x: 2, y: 2 }, { x: 2, y: 3 }, { x: 3, y: 3 }, { x: 3, y: 2 }],
    dir: 'right',
    queue: [],
    food: { x: 0, y: 0 },
    score: 0,
    status: 'playing',
    speedMs: 145,
  };
  snakeTick(loop);
  assert.equal(loop.status, 'playing');
  assert.deepEqual(loop.snake[0], { x: 3, y: 2 });

  // Самопересечение в не-хвостовую клетку -> 'over'.
  const self = {
    size: 6,
    snake: [
      { x: 2, y: 2 },
      { x: 2, y: 3 },
      { x: 3, y: 3 },
      { x: 3, y: 2 },
      { x: 3, y: 1 },
    ],
    dir: 'right',
    queue: [],
    food: { x: 0, y: 0 },
    score: 0,
    status: 'playing',
    speedMs: 145,
  };
  snakeTick(self);
  assert.equal(self.status, 'over');
});

// =====================================================================
// ТЕТРИС (Tetris)
// =====================================================================
test('tetris: 7-bag generator emits all 7 unique tetrominoes per cycle', () => {
  const rng = seqRng([0.13, 0.71, 0.42, 0.91, 0.05, 0.63, 0.28, 0.55]);
  const g = createTetris(rng);
  assert.equal(g.board.length, TETRIS_ROWS);
  assert.equal(g.board[0].length, TETRIS_COLS);
  assert.equal(g.status, 'ready');
  assert.equal(g.level, 1);
  assert.equal(g.dropMs, 680);

  const seen = [];
  for (let i = 0; i < 7; i++) {
    seen.push(g.piece.type);
    tetrisHardDrop(g, rng);
  }
  assert.equal(new Set(seen).size, 7);
});

test('tetris: movement bounds, rotation with wall kick, and ghost Y', () => {
  const g = createTetris(seqRng([0.5]));
  g.piece = {
    type: 'I',
    color: TETROMINOES.I.color,
    rot: 1,
    matrix: TETROMINOES.I.rotations[1].map(r => r.slice()),
    x: -2,
    y: 2,
  };
  // При x=-2 вертикальная палка I находится в колонке 0.
  assert.equal(tetrisMove(g, -1, 0), false);
  // Поворот у левой стены должен сработать через wall kick.
  assert.equal(tetrisRotate(g), true);
  assert.ok(g.piece.x >= 0);

  const ghost = tetrisGhostY(g);
  assert.ok(ghost > g.piece.y);
  assert.ok(ghost <= TETRIS_ROWS - 1);
});

test('tetris: hard drop scoring, line clears (1/2/3/4), level up, and spawn game over', () => {
  const g = createTetris(seqRng([0.2]));
  // Поставим фигуру O внизу и проверим очки за hard drop.
  g.piece = {
    type: 'O',
    color: TETROMINOES.O.color,
    rot: 0,
    matrix: TETROMINOES.O.rotations[0].map(r => r.slice()),
    x: 0,
    y: 0,
  };
  const dropped = tetrisHardDrop(g, seqRng([0.4]));
  assert.equal(dropped, 18);
  assert.equal(g.score, 36);

  // Очистка 4 линий (Тетрис) с I-фигурой в колонке 9.
  const t4 = createTetris(seqRng([0.3]));
  for (let r = 16; r < 20; r++) {
    for (let c = 0; c < 9; c++) t4.board[r][c] = '#fff';
  }
  t4.piece = {
    type: 'I',
    color: TETROMINOES.I.color,
    rot: 1,
    matrix: TETROMINOES.I.rotations[1].map(r => r.slice()),
    x: 7, // колонка 2 в матрице I(rot=1) -> 7+2 = 9
    y: 16,
  };
  t4.next = {
    type: 'O',
    color: TETROMINOES.O.color,
    rot: 0,
    matrix: TETROMINOES.O.rotations[0].map(r => r.slice()),
    x: 4,
    y: 0,
  };
  tetrisTick(t4, seqRng([0.5]));
  assert.equal(t4.lines, 4);
  assert.equal(t4.score, 800);

  // Уровень растёт каждые 10 линий.
  const lv = createTetris(seqRng([0.3]));
  lv.lines = 9;
  for (let c = 0; c < 9; c++) lv.board[19][c] = '#fff';
  lv.piece = {
    type: 'I',
    color: TETROMINOES.I.color,
    rot: 1,
    matrix: TETROMINOES.I.rotations[1].map(r => r.slice()),
    x: 7,
    y: 16,
  };
  tetrisTick(lv, seqRng([0.6]));
  assert.equal(lv.lines, 10);
  assert.equal(lv.level, 2);
  assert.equal(lv.dropMs, 625);

  // Переполнение стакана при спавне следующей фигуры -> 'over'.
  const over = createTetris(seqRng([0.1]));
  over.board[1][4] = '#f00';
  over.board[1][5] = '#f00';
  over.piece = {
    type: 'O',
    color: TETROMINOES.O.color,
    rot: 0,
    matrix: TETROMINOES.O.rotations[0].map(r => r.slice()),
    x: 0,
    y: 18,
  };
  over.next = {
    type: 'O',
    color: TETROMINOES.O.color,
    rot: 0,
    matrix: TETROMINOES.O.rotations[0].map(r => r.slice()),
    x: 4,
    y: 0,
  };
  tetrisTick(over);
  assert.equal(over.status, 'over');
});

// =====================================================================
// САПЁР (Minesweeper)
// =====================================================================
test('minesweeper: presets and guaranteed safe first click at corner', () => {
  assert.deepEqual(MINES_PRESETS.easy, { label: 'Новичок', rows: 9, cols: 9, mines: 10 });
  assert.deepEqual(MINES_PRESETS.medium, { label: 'Любитель', rows: 12, cols: 12, mines: 22 });
  assert.deepEqual(MINES_PRESETS.hard, { label: 'Профи', rows: 12, cols: 16, mines: 36 });

  const g = createMinesweeper('easy');
  const res = minesReveal(g, 0, 0, seqRng([0.0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]));
  assert.equal(res, 'ok');
  assert.equal(g.started, true);
  assert.equal(g.status, 'playing');

  // Клетка (0,0) и её соседи должны быть свободны от мин.
  for (let r = 0; r <= 1; r++) {
    for (let c = 0; c <= 1; c++) {
      assert.equal(g.cells[r * g.cols + c].mine, false);
    }
  }
  assert.equal(g.cells.filter(c => c.mine).length, 10);
});

test('minesweeper: flood-fill, flags, chord, loss, and win', () => {
  // Ручное 3×3 поле с миной только в (2,2).
  const g = {
    diff: 'easy',
    rows: 3,
    cols: 3,
    mines: 1,
    cells: Array.from({ length: 9 }, () => ({ mine: false, revealed: false, flagged: false, count: 0, exploded: false })),
    started: true,
    status: 'playing',
    flags: 0,
    revealed: 0,
    elapsed: 12,
    flagMode: false,
  };
  g.cells[8].mine = true;
  g.cells[4].count = 1;
  g.cells[5].count = 1;
  g.cells[7].count = 1;

  // Flood-fill от (0,0) откроет все 8 безопасных клеток и сразу даст победу.
  const winRes = minesReveal(g, 0, 0);
  assert.equal(winRes, 'won');
  assert.equal(g.status, 'won');
  assert.equal(g.flags, 1);
  assert.equal(g.cells[8].flagged, true);

  // Chord и поражение на другом поле 3×3
  const c = {
    diff: 'easy',
    rows: 3,
    cols: 3,
    mines: 1,
    cells: Array.from({ length: 9 }, () => ({ mine: false, revealed: false, flagged: false, count: 0, exploded: false })),
    started: true,
    status: 'playing',
    flags: 0,
    revealed: 0,
    elapsed: 5,
    flagMode: false,
  };
  c.cells[8].mine = true;
  c.cells[4].count = 1;
  c.cells[4].revealed = true;
  c.revealed = 1;
  // Ставим флаг неверно на (0,0) и пробуем chord на (1,1).
  assert.equal(minesToggleFlag(c, 0, 0), true);
  assert.equal(c.flags, 1);
  assert.equal(minesChord(c, 1, 1), true);
  assert.equal(c.status, 'lost');
  assert.equal(c.cells[8].exploded, true);
  assert.equal(c.cells[8].revealed, true);
});

// =====================================================================
// 2048
// =====================================================================
test('2048: slideRowLeft merges each tile at most once', () => {
  assert.deepEqual(slideRowLeft([2, 2, 4, 0]), { row: [4, 4, 0, 0], gained: 4, mergedIndices: [0] });
  assert.deepEqual(slideRowLeft([2, 2, 2, 2]), { row: [4, 4, 0, 0], gained: 8, mergedIndices: [0, 1] });
  assert.deepEqual(slideRowLeft([0, 4, 0, 4]), { row: [8, 0, 0, 0], gained: 8, mergedIndices: [0] });
  assert.deepEqual(slideRowLeft([2, 4, 8, 16]), { row: [2, 4, 8, 16], gained: 0, mergedIndices: [] });
});

test('2048: all 4 directions, no-op ignored, undo, win, and game over', () => {
  const g = create2048(seqRng([0.1, 0.9]));
  const countNonZero = grid => grid.flat().filter(v => v > 0).length;
  assert.equal(countNonZero(g.grid), 2);

  // Контролируемое поле
  g.grid = [
    [2, 2, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ];
  g.score = 0;
  g.prev = null;

  // Ход вверх ничего не меняет -> не должен спавнить или писать prev.
  assert.equal(move2048(g, 'up', seqRng([0])), false);
  assert.equal(g.prev, null);
  assert.equal(countNonZero(g.grid), 2);

  // Ход вправо -> слияние 2+2=4 и спавн новой плитки.
  assert.equal(move2048(g, 'right', seqRng([0.0, 0.2])), true);
  assert.equal(g.score, 4);
  assert.equal(g.grid[0][3], 4);
  assert.ok(g.prev);

  // Undo восстанавливает предыдущее состояние и очищает prev.
  assert.equal(undo2048(g), true);
  assert.equal(g.score, 0);
  assert.deepEqual(g.grid[0], [2, 2, 0, 0]);
  assert.equal(g.prev, null);
  assert.equal(undo2048(g), false);

  // Ходы вниз и вверх
  assert.equal(move2048(g, 'down', seqRng([0.5])), true);
  assert.equal(g.grid[3][0], 2);
  assert.equal(move2048(g, 'up', seqRng([0.5])), true);
  assert.equal(g.grid[0][0], 2);

  // Победа при достижении 2048
  const w = create2048(seqRng([0]));
  w.grid = [
    [1024, 1024, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ];
  assert.equal(move2048(w, 'left', seqRng([0.5])), true);
  assert.equal(w.won, true);
  assert.equal(w.score, 2048);

  // Определение отсутствия ходов (Game Over)
  const locked = [
    [2, 4, 2, 4],
    [4, 2, 4, 2],
    [2, 4, 2, 4],
    [4, 2, 4, 2],
  ];
  assert.equal(hasMoves2048(locked), false);
});

// =====================================================================
// SSR-рендер всех трёх дизайнов (Мозаика, Контур, AstraSky)
// =====================================================================
test('SSR render: mosaic, material, and astrasky across hub and all 4 games', () => {
  const records = {
    best: { snake: 120, tetris: 2400, minesweeper: { easy: 42 }, g2048: 512 },
    played: 9,
  };
  const data = {
    snake: createSnake(SNAKE_SIZE, seqRng([0.2])),
    tetris: createTetris(seqRng([0.3])),
    minesweeper: createMinesweeper('easy'),
    g2048: create2048(seqRng([0.4])),
  };

  for (const view of ['hub', 'snake', 'tetris', 'minesweeper', 'g2048']) {
    const mos = renderGamesModern('mosaic', view, records, data);
    const knt = renderGamesModern('material', view, records, data);
    const air = renderGamesAstra(view, records, data);

    assert.match(mos, new RegExp(`mos-games view-${view}`));
    assert.match(knt, new RegExp(`knt-games view-${view}`));
    assert.match(air, new RegExp(`air-games view-${view}`));

    if (view === 'hub') {
      assert.match(mos, /Змейка/);
      assert.match(mos, /Тетрис/);
      assert.match(mos, /Сапёр/);
      assert.match(mos, /2048/);
      assert.match(knt, /knt-games-seg/);
      assert.match(air, /air-games-hub/);
    } else if (view === 'snake' || view === 'tetris') {
      assert.match(mos, /data-game-canvas/);
      assert.match(mos, /data-game-overlay/);
      if (view === 'tetris') assert.match(mos, /data-game-next/);
    } else if (view === 'minesweeper') {
      assert.match(mos, /data-mine-grid/);
      assert.match(mos, /data-mine-r="0" data-mine-c="0"/);
      assert.match(mos, /games-mine-flag/);
    } else if (view === 'g2048') {
      assert.match(mos, /data-game-grid/);
      assert.match(mos, /games-undo/);
    }
  }
});
