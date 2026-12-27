// KarrentaOS 6.0 — Интерфейсы приложения «Игры» для всех трёх оболочек:
// Мозаика (mos-games), Контур (knt-games) и AstraSky (air-games).
import { esc, icon } from '../../ui/icons.js';
import { MINES_PRESETS } from './engine.js';

export const GAMES_META = [
  {
    id: 'snake',
    title: 'Змейка',
    tagline: 'Классическая аркада · ускорение за каждые 20 очков',
    shortTag: 'Классика на скорость',
    color: '#008a5c',
    hint: 'Стрелки / WASD — поворот · Пробел — пауза',
  },
  {
    id: 'tetris',
    title: 'Тетрис',
    tagline: 'Фигуры 7-bag · тень приземления · уровни',
    shortTag: 'Собирайте линии',
    color: '#0072c6',
    hint: '← → шаг · ↑ поворот · ↓ вниз · Пробел сброс',
  },
  {
    id: 'minesweeper',
    title: 'Сапёр',
    tagline: 'Безопасный первый ход · 3 уровня сложности',
    shortTag: 'Логика без спешки',
    color: '#c84b26',
    hint: 'ЛКМ открыть · ПКМ флаг · F режим флагов',
  },
  {
    id: 'g2048',
    title: '2048',
    tagline: 'Объединяйте плитки · отмена хода · свайпы',
    shortTag: 'Сложите 2048',
    color: '#7c3aed',
    hint: 'Стрелки / WASD / свайп · Z — отмена хода',
  },
];

export const FLAG_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3v18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M6.5 4.2 19 8.6 6.5 13Z" fill="currentColor"/></svg>';
export const MINE_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="5.5" fill="currentColor"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="10.2" cy="10.2" r="1.4" fill="#ffffff" opacity=".6"/></svg>';

const GAME_SVGS = {
  snake: '<svg viewBox="0 0 64 64" aria-hidden="true" fill="none"><path d="M14 44h20a6 6 0 0 0 0-12H24a6 6 0 0 1 0-12h20" stroke="currentColor" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="44" cy="20" r="3" fill="var(--game-dot, #0f172a)" opacity=".5"/><circle cx="50" cy="44" r="6" fill="#ffcf4d"/></svg>',
  tetris: '<svg viewBox="0 0 64 64" aria-hidden="true" fill="currentColor"><rect x="12" y="36" width="12" height="12" rx="2"/><rect x="26" y="36" width="12" height="12" rx="2"/><rect x="40" y="36" width="12" height="12" rx="2"/><rect x="26" y="22" width="12" height="12" rx="2"/><rect x="12" y="12" width="12" height="12" rx="2" opacity=".55"/><rect x="40" y="22" width="12" height="12" rx="2" opacity=".75"/></svg>',
  minesweeper: '<svg viewBox="0 0 64 64" aria-hidden="true" fill="currentColor"><circle cx="32" cy="34" r="14"/><path d="M32 10v8M32 50v8M8 34h8M48 34h8M15 17l6 6M43 45l6 6M49 17l-6 6M21 45l-6 6" stroke="currentColor" stroke-width="5" stroke-linecap="round"/><circle cx="27" cy="29" r="3.5" fill="#fff" opacity=".65"/><path d="M41 11 54 16 41 21Z" fill="#ffcf4d"/></svg>',
  g2048: '<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="10" y="10" width="20" height="20" rx="4" fill="currentColor" opacity=".95"/><rect x="34" y="10" width="20" height="20" rx="4" fill="currentColor" opacity=".55"/><rect x="10" y="34" width="20" height="20" rx="4" fill="currentColor" opacity=".65"/><rect x="34" y="34" width="20" height="20" rx="4" fill="#ffcf4d"/><text x="20" y="25" text-anchor="middle" font-size="11" font-weight="800" fill="rgba(15,23,42,.72)">2</text><text x="44" y="49" text-anchor="middle" font-size="11" font-weight="800" fill="rgba(15,23,42,.78)">8</text></svg>',
};

const DIR_BTNS = [
  { dir: 'up', label: 'Вверх', glyph: icon('chevronUp'), cls: 'd-up' },
  { dir: 'left', label: 'Влево', glyph: icon('back'), cls: 'd-left' },
  { dir: 'down', label: 'Вниз', glyph: icon('chevronDown'), cls: 'd-down' },
  { dir: 'right', label: 'Вправо', glyph: icon('chevron'), cls: 'd-right' },
];

export function formatMineTimer(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export function mineBestText(records, diff) {
  const sec = records?.best?.minesweeper?.[diff];
  return typeof sec === 'number' && sec >= 0 ? formatMineTimer(sec) : '—';
}

function bestValueForGame(records, id) {
  const best = records?.best || {};
  if (id === 'snake') return Number(best.snake || 0);
  if (id === 'tetris') return Number(best.tetris || 0);
  if (id === 'g2048') return Number(best.g2048 || 0);
  if (id === 'minesweeper') {
    const map = best.minesweeper || {};
    const vals = Object.values(map).filter(v => typeof v === 'number' && v >= 0);
    return vals.length ? formatMineTimer(Math.min(...vals)) : '—';
  }
  return 0;
}

function bestLabelForGame(records, id) {
  if (id === 'minesweeper') {
    const best = bestValueForGame(records, id);
    return best === '—' ? 'Без побед' : `Лучшее ${best}`;
  }
  const n = bestValueForGame(records, id);
  return n > 0 ? `Рекорд ${n}` : 'Нет рекорда';
}

function statusText(view, game) {
  if (!game) return 'Готово';
  if (view === 'snake') {
    return { ready: 'Готово', playing: 'В игре', paused: 'Пауза', over: 'Игра окончена', won: 'Победа!' }[game.status] || 'Готово';
  }
  if (view === 'tetris') {
    return { ready: 'Готово', playing: 'В игре', paused: 'Пауза', over: 'Игра окончена' }[game.status] || 'Готово';
  }
  if (view === 'minesweeper') {
    return { ready: 'Первый ход', playing: 'Поиск мин', won: 'Победа!', lost: 'Мина!' }[game.status] || 'Готово';
  }
  if (view === 'g2048') {
    if (game.over) return 'Ходов нет';
    if (game.won && !game.keepPlaying) return '2048!';
    return 'В игре';
  }
  return 'Готово';
}

function overlayState(view, game) {
  if (!game) return { show: false, title: '', sub: '', btn: 'Начать', action: 'games-start' };
  if (view === 'snake') {
    if (game.status === 'ready') return { show: true, title: 'Змейка', sub: 'Нажмите стрелку, WASD или «Начать»', btn: 'Начать', action: 'games-start' };
    if (game.status === 'paused') return { show: true, title: 'Пауза', sub: 'Пробел или P — продолжить', btn: 'Продолжить', action: 'games-pause' };
    if (game.status === 'over') return { show: true, title: 'Игра окончена', sub: `Счёт: ${game.score}`, btn: 'Сыграть снова', action: 'games-restart' };
    if (game.status === 'won') return { show: true, title: 'Идеальная победа!', sub: `Поле заполнено · ${game.score}`, btn: 'Новая игра', action: 'games-restart' };
  }
  if (view === 'tetris') {
    if (game.status === 'ready') return { show: true, title: 'Тетрис', sub: 'Соберите как можно больше линий', btn: 'Начать', action: 'games-start' };
    if (game.status === 'paused') return { show: true, title: 'Пауза', sub: 'Пробел или P — продолжить', btn: 'Продолжить', action: 'games-pause' };
    if (game.status === 'over') return { show: true, title: 'Стакан заполнен', sub: `Счёт: ${game.score} · Линии: ${game.lines}`, btn: 'Сыграть снова', action: 'games-restart' };
  }
  if (view === 'g2048') {
    if (game.over) return { show: true, title: 'Ходов больше нет', sub: `Итог: ${game.score}`, btn: 'Новая игра', action: 'games-restart' };
    if (game.won && !game.keepPlaying) return { show: true, title: 'Вы собрали 2048!', sub: `Счёт: ${game.score}`, btn: 'Продолжить', action: 'games-continue', secondary: true };
  }
  return { show: false, title: '', sub: '', btn: 'Начать', action: 'games-start' };
}

function renderOverlay(view, game, prefix) {
  const ov = overlayState(view, game);
  const secondaryBtn = ov.secondary
    ? `<button type="button" class="${prefix}-btn is-ghost" data-action="games-restart">Новая игра</button>`
    : '';
  return `<div class="${prefix}-overlay ${ov.show ? 'is-visible' : ''}" data-game-overlay aria-live="polite">
    <div class="${prefix}-overlay-card">
      <h3 data-game-overlay-title>${esc(ov.title)}</h3>
      <p data-game-overlay-sub>${esc(ov.sub)}</p>
      <div class="${prefix}-overlay-actions">
        <button type="button" class="${prefix}-btn is-primary" data-game-overlay-btn data-action="${esc(ov.action)}">${esc(ov.btn)}</button>
        ${secondaryBtn}
      </div>
    </div>
  </div>`;
}

export function mineCellMarkup(cell, r, c) {
  const classes = ['gm-mine-cell'];
  let inner = '';
  let label = `Клетка ${r + 1}:${c + 1}`;
  if (cell.revealed) {
    classes.push('is-revealed');
    if (cell.mine) {
      classes.push('is-mine');
      if (cell.exploded) classes.push('is-exploded');
      inner = MINE_SVG;
      label += ', мина';
    } else if (cell.count > 0) {
      classes.push(`n-${cell.count}`);
      inner = String(cell.count);
      label += `, рядом мин: ${cell.count}`;
    } else {
      label += ', пусто';
    }
  } else if (cell.flagged) {
    classes.push('is-flagged');
    inner = FLAG_SVG;
    label += ', флаг';
  }
  return `<button type="button" class="${classes.join(' ')}" data-action="games-mine-cell" data-mine-r="${r}" data-mine-c="${c}" aria-label="${esc(label)}">${inner}</button>`;
}

function renderMineGrid(game) {
  const cells = [];
  for (let r = 0; r < game.rows; r++) {
    for (let c = 0; c < game.cols; c++) {
      cells.push(mineCellMarkup(game.cells[r * game.cols + c], r, c));
    }
  }
  return `<div class="gm-mine-grid" data-mine-grid data-diff="${esc(game.diff)}" style="--mine-rows:${game.rows};--mine-cols:${game.cols}">${cells.join('')}</div>`;
}

function render2048Grid(game) {
  const merged = new Set((game.lastMerged || []).map(([r, c]) => `${r},${c}`));
  const cells = [];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const val = game.grid[r][c];
      const cls = ['gm-2048-cell'];
      if (val > 0) cls.push('has-val');
      if (merged.has(`${r},${c}`)) cls.push('is-merged');
      const vAttr = val >= 4096 ? 'super' : String(val);
      cells.push(`<div class="${cls.join(' ')}" data-r="${r}" data-c="${c}" data-val="${vAttr}">${val > 0 ? val : ''}</div>`);
    }
  }
  return `<div class="gm-2048-grid" data-game-grid aria-label="Поле 2048">${cells.join('')}</div>`;
}

function renderDpad(prefix, extra = '') {
  const dirs = DIR_BTNS.map(b =>
    `<button type="button" class="${prefix}-dpad-btn ${b.cls}" data-action="games-dir" data-id="${b.dir}" aria-label="${esc(b.label)}" title="${esc(b.label)}">${b.glyph}</button>`
  ).join('');
  return `<div class="${prefix}-dpad" role="group" aria-label="Управление">${dirs}${extra}</div>`;
}

function renderHeader(prefix, design, view, records) {
  const isHub = view === 'hub';
  const played = Number(records?.played || 0);
  if (design === 'material') {
    const pills = [{ id: 'hub', title: 'Все игры' }, ...GAMES_META.map(g => ({ id: g.id, title: g.title }))];
    const seg = pills.map(p => {
      const active = p.id === view;
      const action = p.id === 'hub' ? 'games-hub' : 'games-open';
      const idAttr = p.id === 'hub' ? '' : ` data-id="${esc(p.id)}"`;
      return `<button type="button" class="knt-games-tab ${active ? 'selected' : ''}" aria-pressed="${active}" data-action="${action}"${idAttr}>${esc(p.title)}</button>`;
    }).join('');
    return `<header class="knt-games-head">
      <nav class="knt-games-seg" aria-label="Выбор игры">${seg}</nav>
      <span class="knt-games-played" title="Сыграно партий">${icon('sparkles')}<span>${played}</span></span>
    </header>`;
  }

  const meta = GAMES_META.find(g => g.id === view);
  const backBtn = isHub
    ? ''
    : `<button type="button" class="${prefix}-back" data-action="games-hub" aria-label="К списку игр">${icon('back')}<span>Все игры</span></button>`;
  const title = isHub ? 'Игры' : (meta?.title || 'Игры');
  const subtitle = isHub
    ? `${GAMES_META.length} встроенные игры · партий: ${played}`
    : (meta?.tagline || '');

  return `<header class="${prefix}-head">
    <div class="${prefix}-head-left">
      ${backBtn}
      <div class="${prefix}-heading">
        <h1>${esc(title)}</h1>
        <small>${esc(subtitle)}</small>
      </div>
    </div>
    ${isHub ? `<div class="${prefix}-badge">${icon('sparkles')}<span>${played} партий</span></div>` : `<button type="button" class="${prefix}-btn is-ghost is-compact" data-action="games-restart">${icon('refresh')}<span>Заново</span></button>`}
  </header>`;
}

function renderHub(prefix, design, records) {
  const cards = GAMES_META.map(g => {
    const best = bestValueForGame(records, g.id);
    const bestSub = g.id === 'minesweeper' ? 'Лучшее время' : 'Рекорд';
    return `<button type="button" class="${prefix}-tile ${prefix}-tile-${esc(g.id)}" style="--game-color:${esc(g.color)}" data-action="games-open" data-id="${esc(g.id)}">
      <div class="${prefix}-tile-art">${GAME_SVGS[g.id]}</div>
      <div class="${prefix}-tile-best"><b>${esc(best)}</b><small>${esc(bestSub)}</small></div>
      <div class="${prefix}-tile-copy">
        <strong>${esc(g.title)}</strong>
        <span>${esc(design === 'mosaic' ? g.shortTag : g.tagline)}</span>
      </div>
    </button>`;
  }).join('');
  return `<section class="${prefix}-hub" aria-label="Каталог игр">${cards}</section>`;
}

function renderStage(prefix, view, records, data) {
  const game = data?.[view];
  const meta = GAMES_META.find(g => g.id === view) || GAMES_META[0];
  const best = bestValueForGame(records, view);

  if (view === 'snake') {
    const isPaused = game?.status === 'paused';
    const isReady = game?.status === 'ready';
    const pauseLabel = isReady ? 'Старт' : isPaused ? 'Дальше' : 'Пауза';
    const pauseAction = isReady ? 'games-start' : 'games-pause';
    return `<section class="${prefix}-stage is-snake" style="--game-color:${esc(meta.color)}">
      <div class="${prefix}-board-wrap">
        <div class="${prefix}-canvas-frame is-square">
          <canvas data-game-canvas width="360" height="360" aria-label="Игровое поле Змейка"></canvas>
          ${renderOverlay(view, game, prefix)}
        </div>
      </div>
      <aside class="${prefix}-side">
        <div class="${prefix}-hud">
          <div class="${prefix}-stat"><span>Счёт</span><b data-game-score>${Number(game?.score || 0)}</b></div>
          <div class="${prefix}-stat"><span>Рекорд</span><b data-game-best>${esc(best)}</b></div>
          <div class="${prefix}-stat is-wide"><span>Статус</span><b data-game-status>${esc(statusText(view, game))}</b></div>
        </div>
        <div class="${prefix}-actions">
          <button type="button" class="${prefix}-btn is-primary" data-action="${pauseAction}">${icon(isPaused || isReady ? 'play' : 'pause')}<span>${pauseLabel}</span></button>
          <button type="button" class="${prefix}-btn is-tonal" data-action="games-restart">${icon('refresh')}<span>Заново</span></button>
        </div>
        ${renderDpad(prefix)}
        <p class="${prefix}-hint">${esc(meta.hint)}</p>
      </aside>
    </section>`;
  }

  if (view === 'tetris') {
    const isPaused = game?.status === 'paused';
    const isReady = game?.status === 'ready';
    const pauseLabel = isReady ? 'Старт' : isPaused ? 'Дальше' : 'Пауза';
    const pauseAction = isReady ? 'games-start' : 'games-pause';
    const extra = `<button type="button" class="${prefix}-dpad-btn d-rot" data-action="games-rotate" aria-label="Повернуть" title="Повернуть">↻</button>`;
    return `<section class="${prefix}-stage is-tetris" style="--game-color:${esc(meta.color)}">
      <div class="${prefix}-board-wrap">
        <div class="${prefix}-canvas-frame is-tetris">
          <canvas data-game-canvas width="260" height="520" aria-label="Игровое поле Тетрис"></canvas>
          ${renderOverlay(view, game, prefix)}
        </div>
      </div>
      <aside class="${prefix}-side">
        <div class="${prefix}-next-box">
          <span>Далее</span>
          <canvas data-game-next width="104" height="104" aria-label="Следующая фигура"></canvas>
        </div>
        <div class="${prefix}-hud">
          <div class="${prefix}-stat"><span>Счёт</span><b data-game-score>${Number(game?.score || 0)}</b></div>
          <div class="${prefix}-stat"><span>Рекорд</span><b data-game-best>${esc(best)}</b></div>
          <div class="${prefix}-stat"><span>Линии</span><b data-game-lines>${Number(game?.lines || 0)}</b></div>
          <div class="${prefix}-stat"><span>Уровень</span><b data-game-level>${Number(game?.level || 1)}</b></div>
          <div class="${prefix}-stat is-wide"><span>Статус</span><b data-game-status>${esc(statusText(view, game))}</b></div>
        </div>
        <div class="${prefix}-actions">
          <button type="button" class="${prefix}-btn is-primary" data-action="${pauseAction}">${icon(isPaused || isReady ? 'play' : 'pause')}<span>${pauseLabel}</span></button>
          <button type="button" class="${prefix}-btn is-accent" data-action="games-drop"><span>Сбросить</span></button>
          <button type="button" class="${prefix}-btn is-tonal" data-action="games-restart">${icon('refresh')}<span>Заново</span></button>
        </div>
        ${renderDpad(prefix, extra)}
        <p class="${prefix}-hint">${esc(meta.hint)}</p>
      </aside>
    </section>`;
  }

  if (view === 'minesweeper') {
    const diff = game?.diff || 'easy';
    const remaining = Math.max(-99, (game?.mines || 0) - (game?.flags || 0));
    const diffs = Object.entries(MINES_PRESETS).map(([key, preset]) => {
      const selected = key === diff;
      return `<button type="button" class="${prefix}-chip ${selected ? 'selected' : ''}" aria-pressed="${selected}" data-action="games-mine-diff" data-id="${esc(key)}">${esc(preset.label)}</button>`;
    }).join('');
    const flagOn = Boolean(game?.flagMode);
    return `<section class="${prefix}-stage is-mines" style="--game-color:${esc(meta.color)}">
      <div class="${prefix}-mine-bar">
        <div class="${prefix}-diffs" role="group" aria-label="Сложность">${diffs}</div>
        <div class="${prefix}-mine-metrics">
          <span class="${prefix}-metric" title="Осталось мин">${FLAG_SVG}<b data-game-flags>${remaining}</b></span>
          <span class="${prefix}-metric" title="Время">${icon('clock')}<b data-game-timer>${esc(formatMineTimer(game?.elapsed || 0))}</b></span>
          <span class="${prefix}-metric" title="Лучшее время"><span>Лучшее</span><b data-game-best>${esc(mineBestText(records, diff))}</b></span>
        </div>
      </div>
      <div class="${prefix}-mine-controls">
        <button type="button" class="${prefix}-btn ${flagOn ? 'is-accent' : 'is-tonal'} is-compact" aria-pressed="${flagOn}" data-action="games-mine-flag">${FLAG_SVG}<span>${flagOn ? 'Режим флагов: вкл' : 'Флаг (F)'}</span></button>
        <span class="${prefix}-mine-status" data-game-status>${esc(statusText(view, game))}</span>
        <button type="button" class="${prefix}-btn is-primary is-compact" data-action="games-restart">${icon('refresh')}<span>Новая партия</span></button>
      </div>
      <div class="${prefix}-mine-scroll">
        ${renderMineGrid(game)}
      </div>
      <p class="${prefix}-hint is-center">${esc(meta.hint)}</p>
    </section>`;
  }

  // g2048
  const canUndo = Boolean(game?.prev);
  return `<section class="${prefix}-stage is-2048" style="--game-color:${esc(meta.color)}">
    <div class="${prefix}-board-wrap">
      <div class="${prefix}-2048-frame">
        ${render2048Grid(game)}
        ${renderOverlay(view, game, prefix)}
      </div>
    </div>
    <aside class="${prefix}-side">
      <div class="${prefix}-hud">
        <div class="${prefix}-stat"><span>Счёт</span><b data-game-score>${Number(game?.score || 0)}</b></div>
        <div class="${prefix}-stat"><span>Рекорд</span><b data-game-best>${esc(best)}</b></div>
        <div class="${prefix}-stat is-wide"><span>Статус</span><b data-game-status>${esc(statusText(view, game))}</b></div>
      </div>
      <div class="${prefix}-actions">
        <button type="button" class="${prefix}-btn is-tonal" data-action="games-undo" ${canUndo ? '' : 'disabled'}>${icon('undo')}<span>Отмена</span></button>
        <button type="button" class="${prefix}-btn is-primary" data-action="games-restart">${icon('refresh')}<span>Заново</span></button>
      </div>
      ${renderDpad(prefix)}
      <p class="${prefix}-hint">${esc(meta.hint)}</p>
    </aside>
  </section>`;
}

export function renderGamesModern(design, view, records, data) {
  const isMosaic = design === 'mosaic';
  const prefix = isMosaic ? 'mos-games' : 'knt-games';
  const safeView = GAMES_META.some(g => g.id === view) ? view : 'hub';
  const body = safeView === 'hub'
    ? renderHub(prefix, design, records)
    : renderStage(prefix, safeView, records, data);
  return `<div class="${prefix} view-${esc(safeView)}" data-games-view="${esc(safeView)}">
    ${renderHeader(prefix, design, safeView, records)}
    <div class="${prefix}-body">${body}</div>
  </div>`;
}

export function renderGamesAstra(view, records, data) {
  const prefix = 'air-games';
  const safeView = GAMES_META.some(g => g.id === view) ? view : 'hub';
  const body = safeView === 'hub'
    ? renderHub(prefix, 'astrasky', records)
    : renderStage(prefix, safeView, records, data);
  return `<div class="${prefix} view-${esc(safeView)}" data-games-view="${esc(safeView)}">
    ${renderHeader(prefix, 'astrasky', safeView, records)}
    <div class="${prefix}-body">${body}</div>
  </div>`;
}

export { bestLabelForGame, bestValueForGame, statusText, overlayState };
