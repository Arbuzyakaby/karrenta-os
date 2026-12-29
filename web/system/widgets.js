// Виджеты рабочего стола KarrentaOS 7.0 — плоские редакционные плитки Мозаики 7.0 (без сторонних тем и anniversary).
import { esc, icon } from '../ui/icons.js';
import { formatDateLocale, formatDateTimeLocale } from '../core/i18n.js';
import { local } from '../apps/shared.js';
import { tracks } from '../apps/music.js';
import { focusRemaining } from '../apps/focus/clock.js';
import { telemetrySnapshot } from './telemetry.js';
import { closeOverlay } from './overlays.js';
import { rect } from './scale.js';

export const sizes = { S: [1, 1], M: [2, 1], L: [2, 2] };

export function arrange(items, cols, rows, priority = null) {
  const used = new Set(), out = new Map();
  const ordered = priority ? [...items.filter(i => i.id === priority), ...items.filter(i => i.id !== priority)] : items;
  for (const item of ordered) {
    const [rawW, rawH] = sizes[item.size] || sizes.S;
    const w = Math.min(rawW, Math.max(1, cols)), h = Math.min(rawH, Math.max(1, rows));
    const clampX = Math.max(0, Math.min(cols - w, item.x || 0));
    const clampY = Math.max(0, Math.min(rows - h, item.y || 0));
    const cellsAt = (x, y) => {
      const c = [];
      for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) c.push((y + dy) * cols + (x + dx));
      return c;
    };
    const free = cells => cells.every(c => !used.has(c));
    let placed = null;
    if (free(cellsAt(clampX, clampY))) placed = { x: clampX, y: clampY, w, h, cells: cellsAt(clampX, clampY) };
    else {
      outer: for (let y = 0; y <= rows - h; y++) {
        for (let x = 0; x <= cols - w; x++) {
          const cells = cellsAt(x, y);
          if (free(cells)) { placed = { x, y, w, h, cells }; break outer; }
        }
      }
    }
    if (!placed) placed = { x: clampX, y: clampY, w, h, cells: cellsAt(clampX, clampY) };
    placed.cells.forEach(c => used.add(c));
    item.x = placed.x; item.y = placed.y;
    out.set(item.id, placed);
  }
  return out;
}

const uid = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : 'w' + Math.random().toString(36).slice(2, 10));
const formatBytes = n => {
  const v = Number(n) || 0;
  if (v < 1024) return v + ' Б';
  if (v < 1024 * 1024) return (v / 1024).toFixed(1) + ' КБ';
  return (v / (1024 * 1024)).toFixed(2) + ' МБ';
};

let api, layer, dialog, edit = false, raf = 0, chosen = 'agenda', size = 'M';

const catalogue = {
  agenda: ['Мой день', 'calendar', 'calendar', 'Дата и ближайшие события'],
  pulse: ['Пульс', 'settings', 'zap', 'CPU, RAM, FPS и статус KNFS 2'],
  sprint: ['Фокус', 'focus', 'timer', 'Таймер интервалов и обратный отсчёт'],
  list: ['Планы', 'tasks', 'checklist', 'Актуальные задачи и прогресс'],
  paper: ['Листок', 'notes', 'note', 'Быстрая заметка прямо на столе'],
  player: ['В эфире', 'music', 'music', 'Управление плеером и текущий трек'],
  recent: ['Файлы', 'files', 'file', 'Недавние файлы и хранилище KNFS 2'],
};

const valid = t => Object.hasOwn(catalogue, t);
const make = (type, sz, x = 0, y = 0) => ({ id: uid(), type, size: sz, x, y, tone: 0 });
const list = () => api.state.widgets.items;

function ensure() {
  const s = api.state;
  if (!s.widgets || !Array.isArray(s.widgets.items)) {
    s.widgets = {
      edition: 70,
      items: innerWidth < 700 ? [make('agenda', 'M')] : [make('agenda', 'M'), make('pulse', 'S', 0, 1), make('list', 'S', 1, 1)],
    };
  } else {
    s.widgets.items = s.widgets.items.filter(i => valid(i.type));
    s.widgets.edition = 70;
  }
}

function geometry() {
  const r = rect(layer), mobile = r.width < 620, gap = 10;
  const width = Math.max(200, r.width - (mobile ? 0 : 96));
  const cols = Math.max(2, Math.floor(width / 172));
  const cell = Math.min(180, Math.floor((width + gap) / cols) - gap);
  const step = Math.max(114, mobile ? Math.min(cell, Math.floor((r.height - gap) / 2)) : cell) + gap;
  return { cols, step, gap, rows: Math.max(1, Math.floor((r.height + gap) / step)), r };
}

function cardBody(item) {
  const s = api.state;
  if (item.type === 'agenda') {
    const now = new Date();
    const dayStr = formatDateLocale(now, { weekday: 'long' }, s.settings.language);
    const num = now.getDate();
    const month = formatDateLocale(now, { month: 'long' }, s.settings.language);
    const events = (s.events || []).slice(0, item.size === 'S' ? 1 : 2);
    return `<div class="nw-kicker">${esc(dayStr)}</div>
      <div class="nw-big-num">${num}<span>${esc(month)}</span></div>
      ${events.length ? `<ul class="nw-list">${events.map(e => `<li><b>${esc(e.time || '—')}</b><span>${esc(e.title)}</span></li>`).join('')}</ul>` : '<p class="nw-muted">Свободный день</p>'}`;
  }
  if (item.type === 'pulse') {
    const snap = telemetrySnapshot();
    const fps = snap?.fps ?? 60;
    const cpu = Math.round(snap?.cpu ?? 0);
    const ram = Math.round(snap?.ramPct ?? 0);
    return `<div class="nw-kicker">СИСТЕМА · GPU</div>
      <div class="nw-metrics">
        <div><b>${fps}</b><small>FPS</small></div>
        <div><b>${cpu}%</b><small>CPU</small></div>
        <div><b>${ram}%</b><small>RAM</small></div>
      </div>`;
  }
  if (item.type === 'sprint') {
    const rem = focusRemaining(s.focus || {});
    const mm = String(Math.floor(rem / 60)).padStart(2, '0');
    const ss = String(rem % 60).padStart(2, '0');
    return `<div class="nw-kicker">ФОКУС</div>
      <div class="nw-big-num nw-mono">${mm}:${ss}</div>
      <button type="button" class="nw-btn" data-nw="open" data-key="focus">${icon('play')}Открыть</button>`;
  }
  if (item.type === 'list') {
    const tasks = s.tasks || [];
    const open = tasks.filter(t => !t.done);
    const done = tasks.length - open.length;
    const pct = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
    return `<div class="nw-kicker">ПЛАНЫ · ${done}/${tasks.length}</div>
      <div class="nw-bar"><i style="width:${pct}%"></i></div>
      ${open.length ? `<ul class="nw-list">${open.slice(0, item.size === 'S' ? 2 : 4).map(t => `<li><span>${esc(t.title)}</span></li>`).join('')}</ul>` : '<p class="nw-muted">Все задачи выполнены</p>'}`;
  }
  if (item.type === 'paper') {
    const note = (s.notes || []).find(n => !n.deleted);
    return `<div class="nw-kicker">ЗАМЕТКА</div>
      <b class="nw-title">${esc(item.memo || note?.title || 'Быстрый листок')}</b>
      <p class="nw-muted">${esc((note?.body || 'Нажмите, чтобы открыть Блокнот').slice(0, 90))}</p>`;
  }
  if (item.type === 'player') {
    const track = tracks[local.music.track] || tracks[0];
    return `<div class="nw-kicker">${local.music.playing ? 'В ЭФИРЕ' : 'ПАУЗА'}</div>
      <b class="nw-title">${esc(track?.title || 'Музыка')}</b>
      <p class="nw-muted">${esc(track?.artist || '')}</p>
      <div class="nw-row"><button type="button" class="nw-btn" data-nw="music" data-key="${local.music.playing ? 'pause' : 'play'}">${icon(local.music.playing ? 'pause' : 'play')}</button><button type="button" class="nw-btn" data-nw="music" data-key="next">${icon('next')}</button></div>`;
  }
  const files = (s.files || []).filter(f => !f.deleted && f.type !== 'folder');
  const bytes = files.reduce((sum, f) => sum + (f.content?.length || 0), 0);
  return `<div class="nw-kicker">KNFS 2 · ${files.length}</div>
    <div class="nw-big-num">${esc(formatBytes(bytes))}</div>
    <button type="button" class="nw-btn" data-nw="open" data-key="files">${icon('explorer')}Проводник</button>`;
}

function render() {
  raf = 0;
  if (!layer || !api) return;
  if (api.state.settings.widgets === false) { layer.innerHTML = ''; layer.hidden = true; return; }
  layer.hidden = false;
  ensure();
  const g = geometry();
  const items = list();
  const map = arrange(items, g.cols, g.rows);
  layer.classList.toggle('nw-edit', edit);
  layer.innerHTML = items.map(item => {
    const pos = map.get(item.id) || { x: 0, y: 0, w: 1, h: 1 };
    const meta = catalogue[item.type];
    const x = pos.x * g.step, y = pos.y * g.step;
    const w = pos.w * g.step - g.gap, h = pos.h * g.step - g.gap;
    return `<article class="nw-card nw-${item.size}" data-nw-id="${esc(item.id)}" data-nw-app="${esc(meta[1])}" style="transform:translate3d(${x}px,${y}px,0);width:${w}px;height:${h}px">
      ${edit ? `<div class="nw-tools"><button type="button" data-nw="size" data-key="${esc(item.id)}" title="Размер">${item.size}</button><button type="button" data-nw="remove" data-key="${esc(item.id)}" aria-label="Удалить">${icon('close')}</button></div>` : ''}
      <div class="nw-body">${cardBody(item)}</div>
    </article>`;
  }).join('') + (edit ? `<button type="button" class="nw-done primary-button" data-nw="done">Готово</button>` : '');
}

export function scheduleWidgets() {
  if (!raf && typeof requestAnimationFrame === 'function') raf = requestAnimationFrame(render);
}

function openGallery() {
  closeOverlay();
  dialog?.remove();
  dialog = document.createElement('dialog');
  dialog.className = 'nw-dialog';
  dialog.innerHTML = `<div class="nw-dlg-head"><div><small>МОЗАИКА 7.0</small><h2>Виджеты</h2></div><button type="button" class="icon-button" data-nw="close" aria-label="Закрыть">${icon('close')}</button></div>
    <div class="nw-dlg-grid">${Object.entries(catalogue).map(([k, [title, , ico, desc]]) =>
      `<button type="button" class="nw-dlg-item ${chosen === k ? 'selected' : ''}" data-nw="pick" data-key="${k}">${icon(ico)}<span><b>${esc(title)}</b><small>${esc(desc)}</small></span></button>`
    ).join('')}</div>
    <div class="nw-dlg-foot"><div class="as-seg">${['S', 'M', 'L'].map(sz => `<button type="button" class="${size === sz ? 'selected' : ''}" data-nw="pick-size" data-key="${sz}">${sz}</button>`).join('')}</div><button type="button" class="primary-button" data-nw="add">Добавить</button></div>`;
  document.getElementById('desktop')?.append(dialog);
  dialog.onclick = e => {
    const b = e.target.closest?.('[data-nw]');
    if (!b) return;
    const { nw, key } = b.dataset;
    if (nw === 'close') { dialog.close(); dialog.remove(); }
    if (nw === 'pick') { chosen = key; dialog.querySelectorAll('[data-nw="pick"]').forEach(x => x.classList.toggle('selected', x.dataset.key === key)); }
    if (nw === 'pick-size') { size = key; dialog.querySelectorAll('[data-nw="pick-size"]').forEach(x => x.classList.toggle('selected', x.dataset.key === key)); }
    if (nw === 'add') {
      ensure();
      list().push(make(chosen, size));
      api.persist();
      render();
      dialog.close(); dialog.remove();
    }
  };
  dialog.showModal();
}

export const widgetApi = {
  openGallery,
  toggleEdit: () => { edit = !edit; render(); },
  reset: () => { api.state.widgets = null; ensure(); api.persist(); render(); api.toast('Виджеты сброшены'); },
  list: () => { ensure(); return list().map(i => ({ id: i.id, type: i.type, size: i.size })); },
  add: (type, sz = 'M') => { if (!valid(type)) return false; ensure(); list().push(make(type, sizes[sz] ? sz : 'M')); api.persist(); render(); return true; },
  remove: id => { ensure(); api.state.widgets.items = list().filter(i => i.id !== id); api.persist(); render(); },
};

export function initWidgets(os) {
  api = os;
  layer = document.getElementById('desktop-widgets');
  if (!layer) return;
  layer.addEventListener('click', e => {
    const btn = e.target.closest?.('[data-nw]');
    if (btn) {
      e.stopPropagation();
      const { nw, key } = btn.dataset;
      if (nw === 'open') api.open(key);
      if (nw === 'music') api.music?.control(key).then(() => scheduleWidgets());
      if (nw === 'done') { edit = false; render(); }
      if (nw === 'remove') { api.state.widgets.items = list().filter(i => i.id !== key); api.persist(); render(); }
      if (nw === 'size') {
        const it = list().find(i => i.id === key);
        if (it) { it.size = it.size === 'S' ? 'M' : it.size === 'M' ? 'L' : 'S'; api.persist(); render(); }
      }
      return;
    }
    if (edit) return;
    const card = e.target.closest?.('[data-nw-app]');
    if (card) api.open(card.dataset.nwApp);
  });
  document.addEventListener('click', e => {
    const w = e.target.closest?.('[data-w-action]');
    if (!w) return;
    const act = w.dataset.wAction;
    if (act === 'gallery') openGallery();
    if (act === 'edit') { edit = !edit; render(); }
    if (act === 'reset') widgetApi.reset();
  });
  addEventListener('resize', scheduleWidgets);
  render();
}
