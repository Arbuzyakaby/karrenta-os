import { icon, esc, apps, appIcon } from '../ui/icons.js';
import { px, rect as screenRect } from './scale.js';
import { focusRemaining } from '../apps/focus/clock.js';
import { localeTag } from '../core/i18n.js';

// Desktop widget engine: grid placement, three sizes, edit mode, gallery.
export const SIZES = { S: [2, 2], M: [4, 2], L: [4, 4] };
const SIZE_NAMES = { S: 'Малый', M: 'Средний', L: 'Большой' };
export const WIDGET_CATEGORIES = [['all', 'Предложения', 'layout'], ['time', 'Время', 'clock'], ['plans', 'Планы и заметки', 'checklist'], ['system', 'Система', 'settings'], ['quick', 'Быстрый доступ', 'grid'], ['mood', 'Настроение', 'leaf']];
const QUOTES = ['Не всё нужно делать сразу.', 'Тишина — тоже результат.', 'Маленький шаг — уже движение.', 'Порядок на столе — порядок в голове.', 'Сначала важное, потом срочное.', 'Отдых — часть работы.', 'Идея, записанная вовремя, стоит двух запомненных.', 'Одно дело за раз.', 'Начни неидеально — поправишь по дороге.', 'Сегодняшний труд — завтрашний покой.'];
const ZONES = [['Минск', 'Europe/Minsk'], ['UTC', 'UTC'], ['Нью-Йорк', 'America/New_York'], ['Токио', 'Asia/Tokyo']];

let api, layer, editing = false, selected = null, gallery = null, renderTimer = 0, suppressClick = false;
const gstate = { cat: 'all', query: '', sizes: {} };

const pad = n => String(n).padStart(2, '0');
const mmss = s => pad(Math.floor(s / 60)) + ':' + pad(s % 60);
const mainZone = () => { const z = api.state.settings.clockZone; return z === 'local' ? undefined : z || 'Europe/Minsk'; };
function parts(zone, date = new Date()) {
  const o = {};
  for (const p of new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).formatToParts(date)) o[p.type] = p.value;
  return { h: Number(o.hour) % 24, m: Number(o.minute), s: Number(o.second) };
}
const hm = (zone, sec) => { const p = parts(zone); return pad(p.h) + ':' + pad(p.m) + (sec ? ':' + pad(p.s) : ''); };
const todayKey = () => new Date().toLocaleDateString('en-CA');
const eventsOn = key => (api.state.events || []).filter(e => e.date === key).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
const liveNotes = () => api.state.notes.filter(n => !n.deleted).sort((a, b) => (b.updated || 0) - (a.updated || 0));
const openTasks = () => api.state.tasks.filter(t => !t.done).sort((a, b) => Number(b.priority) - Number(a.priority));
const empty = (ico, text) => `<div class="kw-empty">${icon(ico)}<span>${text}</span></div>`;

function analog(zone) {
  const ticks = [...Array(12)].map((_, i) => `<line x1="0" y1="-43" x2="0" y2="${i % 3 ? -46 : -40}" transform="rotate(${i * 30})" class="tick"/>`).join('');
  return `<svg viewBox="-50 -50 100 100" class="kw-analog" data-w-analog="${esc(zone || '')}" aria-hidden="true"><circle r="48" class="face"/>${ticks}<line class="hand hh" y2="-24"/><line class="hand mm" y2="-36"/><line class="hand ss" y2="-40"/><circle r="2.6" class="pin"/></svg>`;
}
function monthGrid() {
  const now = new Date(), y = now.getFullYear(), m = now.getMonth();
  const first = (new Date(y, m, 1).getDay() + 6) % 7, days = new Date(y, m + 1, 0).getDate();
  const marks = new Set((api.state.events || []).filter(e => e.date.startsWith(y + '-' + pad(m + 1))).map(e => Number(e.date.slice(8))));
  const cells = [...'ПВСЧПСВ'].map(d => `<i class="dow">${d}</i>`);
  for (let i = 0; i < first; i++) cells.push('<i></i>');
  for (let d = 1; d <= days; d++) cells.push(`<i class="${d === now.getDate() ? 'today' : ''} ${marks.has(d) ? 'has' : ''}">${d}</i>`);
  return `<div class="kw-month">${cells.join('')}</div>`;
}
function taskRow(t) { return `<button class="kw-task" data-w-task="${esc(t.id)}" aria-label="Отметить: ${esc(t.title)}"><i class="kw-check"></i><span>${esc(t.title)}</span></button>`; }
function noteRow(n) { return `<button class="kw-note" data-w-note="${esc(n.id)}"><b>${esc(n.title || 'Без названия')}</b><span>${esc((n.body || '').replace(/\s+/g, ' ').slice(0, 90)) || 'Пустая заметка'}</span></button>`; }
function ring(inner, label, progress) { return `<div class="kw-ring" style="--progress:${progress}deg"><div><b>${inner}</b><small>${label}</small></div></div>`; }
function storageUsed() { return new Blob([JSON.stringify(api.state)]).size; }
function progressRows() {
  const now = new Date(), day = (now.getHours() * 60 + now.getMinutes()) / 1440;
  const month = (now.getDate() - 1 + day) / new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const y0 = new Date(now.getFullYear(), 0, 1), y1 = new Date(now.getFullYear() + 1, 0, 1), year = (now - y0) / (y1 - y0);
  return [['День', day], ['Месяц', month], ['Год', year]];
}

export const WIDGET_TYPES = {
  favorites: { title:'Избранные файлы', cat:'quick', desc:'Отмеченные файлы KNFS', sizes:['S','M'], render(size) {
    const files = api.state.files.filter(f=>f.favorite && !f.deleted && f.type!=='folder');
    return files.length ? '<div class="kw-stack"><header><b>Избранные файлы</b></header>' + files.slice(0,size==='S'?1:3).map(f=>'<button class="kw-note" data-open-file="'+esc(f.id)+'">'+esc(f.name)+'</button>').join('')+'</div>' : empty('star','Нет избранных файлов');
  } },
  upcoming: { title:'Ближайшие события', cat:'plans', desc:'Повестка календаря', sizes:['S','M'], render(size) {
    const zone = mainZone(), now = new Date(), date = now.toLocaleDateString('en-CA',{timeZone:zone}), time = hm(zone);
    const events = (api.state.events||[]).filter(e=>e.date>date || (e.date===date && (!e.time || e.time>=time))).sort((a,b)=>(a.date+(a.time||'')).localeCompare(b.date+(b.time||'')));
    return events.length ? '<div class="kw-stack"><header><b>Ближайшие события</b></header><ul class="kw-agenda">'+events.slice(0,size==='S'?1:3).map(e=>'<li><time>'+esc(e.date.slice(5)+' '+(e.time||''))+'</time><span>'+esc(e.title)+'</span></li>').join('')+'</ul></div>' : empty('calendar','Нет предстоящих событий');
  } },
  reminder: { title:'Следующее напоминание', cat:'plans', desc:'Ближайшее уведомление из расписания', sizes:['S','M'], render() {
    const item = (api.state.agentSchedule||[]).filter(s=>s.action==='notify').sort((a,b)=>a.at-b.at)[0];
    return item ? '<div class="kw-text"><small>'+esc(new Date(item.at).toLocaleString(localeTag(api?.state?.settings?.language),{timeZone:mainZone(),dateStyle:'short',timeStyle:'short'}))+'</small><b>'+esc(item.text)+'</b></div>' : empty('clock','Нет напоминаний');
  } },
  bridge: { title:'Windows-мост', cat:'system', desc:'Подключение локального моста', sizes:['S','M'], render() {
    return '<button class="kw-text" data-open="windows">'+icon('windows')+'<b>Windows-мост</b><small>'+esc(api.bridgeStatus())+'</small></button>';
  } },
  clock: { title: 'Часы', cat: 'time', desc: 'Аналоговые и цифровые, с мировым временем', sizes: ['S', 'M', 'L'], render(size) {
    const z = mainZone(), date = new Date().toLocaleDateString(localeTag(api?.state?.settings?.language), { weekday: 'long', day: 'numeric', month: 'long' });
    if (size === 'S') return analog(z);
    const big = `<div class="kw-time"><span data-w-clock="${esc(z || '')}">${hm(z)}</span><small>${esc(date)}</small></div>`;
    if (size === 'M') return big;
    return big + `<div class="kw-zones">${ZONES.slice(1).map(([n, tz]) => `<div><span>${n}</span><b data-w-clock="${tz}">${hm(tz)}</b></div>`).join('')}</div>`;
  } },
  date: { title: 'Дата', cat: 'time', desc: 'Сегодня, события и календарь месяца', sizes: ['S', 'M', 'L'], open: 'calendar', render(size) {
    const now = new Date(), loc = localeTag(api?.state?.settings?.language), wd = now.toLocaleDateString(loc, { weekday: 'long' }), mo = now.toLocaleDateString(loc, { month: 'long' });
    const head = `<div class="kw-date"><small class="kw-eyebrow">${wd}</small><b class="kw-huge">${now.getDate()}</b><small>${mo}</small></div>`;
    if (size === 'S') return head;
    const ev = eventsOn(todayKey());
    const list = ev.length ? ev.slice(0, size === 'M' ? 2 : 3).map(e => `<li><time>${esc(e.time || 'весь день')}</time><span>${esc(e.title)}</span></li>`).join('') : '<li class="none">Сегодня без событий</li>';
    if (size === 'M') return `<div class="kw-split">${head}<ul class="kw-agenda">${list}</ul></div>`;
    return `<div class="kw-stack">${head.replace('kw-date', 'kw-date row')}${monthGrid()}<ul class="kw-agenda">${list}</ul></div>`;
  } },
  week: { title: 'Неделя', cat: 'time', desc: 'Дни недели с отметками событий', sizes: ['M'], open: 'calendar', render() {
    const now = new Date(), mon = new Date(now); mon.setDate(now.getDate() - ((now.getDay() + 6) % 7));
    return `<div class="kw-week">${[...Array(7)].map((_, i) => { const d = new Date(mon); d.setDate(mon.getDate() + i); const key = d.toLocaleDateString('en-CA'); return `<div class="${key === todayKey() ? 'today' : ''}"><small>${d.toLocaleDateString(localeTag(api?.state?.settings?.language), { weekday: 'short' })}</small><b>${d.getDate()}</b><i class="${eventsOn(key).length ? 'has' : ''}"></i></div>`; }).join('')}</div>`;
  } },
  focus: { title: 'Фокус', cat: 'plans', desc: 'Таймер сосредоточенной работы', sizes: ['S', 'M'], open: 'focus', render(size) {
    const f = api.state.focus, left = focusRemaining(f), run = !!f.endAt;
    const r = ring(`<span data-focus-clock>${mmss(run ? left : f.duration)}</span>`, run ? 'в фокусе' : 'минут', run ? (1 - left / Math.max(1, f.duration)) * 360 : 0);
    if (size === 'S') return r;
    return `<div class="kw-split">${r}<div class="kw-text"><b>${run ? 'Сейчас в фокусе' : 'Время для важного'}</b><small>${run ? 'До перерыва осталось немного' : Math.round(f.duration / 60) + ' минут без суеты'}</small></div></div>`;
  } },
  tasks: { title: 'Планы', cat: 'plans', desc: 'Список дел с отметками прямо на столе', sizes: ['S', 'M', 'L'], open: 'tasks', render(size) {
    const list = openTasks();
    if (size === 'S') return `<div class="kw-count"><b class="kw-huge">${list.length}</b><small>${list.length ? 'в планах' : 'всё сделано'}</small><span>${esc(list[0]?.title || '')}</span></div>`;
    const rows = list.slice(0, size === 'M' ? 3 : 8).map(taskRow).join('');
    return `<div class="kw-stack"><header><b>Мои планы</b><small>${list.length}</small></header>${rows || empty('check', 'Свободный день')}</div>`;
  } },
  notes: { title: 'Заметки', cat: 'plans', desc: 'Последние записи из Блокнота', sizes: ['S', 'M', 'L'], open: 'notes', render(size) {
    const list = liveNotes();
    if (!list.length) return empty('note', 'Нет заметок');
    if (size === 'S') return `<div class="kw-note-s"><b>${esc(list[0].title || 'Без названия')}</b><span>${esc(list[0].body.slice(0, 90))}</span></div>`;
    return `<div class="kw-stack"><header><b>Заметки</b><small>${list.length}</small></header>${list.slice(0, size === 'M' ? 2 : 5).map(noteRow).join('')}</div>`;
  } },
  quicknote: { title: 'Быстрая заметка', cat: 'plans', desc: 'Запишите мысль, не открывая Блокнот', sizes: ['M', 'L'], render(size) {
    return `<form class="kw-form" data-w-form="quicknote"><textarea name="text" rows="${size === 'M' ? 2 : 7}" placeholder="Новая мысль…" aria-label="Текст заметки"></textarea><button class="kw-btn">Сохранить</button></form>`;
  } },
  search: { title: 'Поиск', cat: 'quick', desc: 'Строка поиска в интернете', sizes: ['M'], render() {
    return `<form class="kw-form search" data-w-form="search"><label>${icon('search')}<input name="q" placeholder="Поиск в интернете" aria-label="Поисковый запрос" autocomplete="off"></label><div class="kw-links"><button type="button" data-open="browser">${icon('browser')}Браузер</button><button type="button" data-open="files">${icon('files')}Файлы</button></div></form>`;
  } },
  apps: { title: 'Приложения', cat: 'quick', desc: 'Ваши приложения под рукой', sizes: ['S', 'M', 'L'], render(size) {
    const ids = (api.state.settings.pinnedApps || Object.keys(apps)).filter(id => apps[id] && !['trash', 'about'].includes(id));
    const rest = Object.keys(apps).filter(id => !ids.includes(id) && !['trash', 'about'].includes(id));
    const list = [...ids, ...rest].slice(0, { S: 4, M: 8, L: 16 }[size]);
    return `<div class="kw-apps ${size}">${list.map(id => `<button data-open="${id}" aria-label="${esc(apps[id].title)}">${appIcon(id)}<span>${esc(apps[id].title)}</span></button>`).join('')}</div>`;
  } },
  system: { title: 'Система', cat: 'system', desc: 'Хранилище, файлы и версия системы', sizes: ['S', 'M'], open: 'settings', render(size) {
    const used = (storageUsed()/1048576).toFixed(2);
    if (size === 'S') return ring(used, 'МБ данных', 360);
    const files = api.state.files.filter(f => !f.deleted && f.type !== 'folder').length;
    return `<div class="kw-stack"><header><b>KarrentaOS</b><small>${used} МБ</small></header><div class="kw-stats"><span><b>${files}</b>файлов</span><span><b>${liveNotes().length}</b>заметок</span><span><b>${api.state.tasks.filter(t => !t.done).length}</b>задач</span></div></div>`;
  } },
  progress: { title: 'Год и день', cat: 'time', desc: 'Сколько прошло: день, месяц, год', sizes: ['S', 'M'], render(size) {
    const rows = progressRows();
    if (size === 'S') return ring(Math.round(rows[2][1] * 100) + '%', 'года', rows[2][1] * 360);
    return `<div class="kw-stack">${rows.map(([n, v]) => `<div class="kw-prog"><span>${n}</span><div class="kw-bar"><i style="width:${Math.round(v * 100)}%"></i></div><b>${Math.round(v * 100)}%</b></div>`).join('')}</div>`;
  } },
  music: { title: 'Музыка', cat: 'mood', desc: 'Тихие звуки Karrenta', sizes: ['S', 'M'], open: 'music', render(size) {
    const cover = `<span class="kw-cover">${icon('music')}</span>`;
    return size === 'S' ? `<div class="kw-music s">${cover}<b>Тихое утро</b></div>` : `<div class="kw-music">${cover}<div class="kw-text"><b>Тихое утро</b><small>Karrenta Soundscapes</small></div><span class="kw-play">${icon('play')}</span></div>`;
  } },
  photo: { title: 'Фото', cat: 'mood', desc: 'Обои рабочего стола как картина', sizes: ['S', 'M', 'L'], open: 'gallery', render() { return '<div class="kw-photo"><span>Karrenta</span></div>'; } },
  quote: { title: 'Мысль дня', cat: 'mood', desc: 'Короткая фраза на каждый день', sizes: ['S', 'M', 'L'], render() {
    const day = Math.floor(Date.now() / 864e5);
    return `<blockquote class="kw-quote">${esc(QUOTES[day % QUOTES.length])}</blockquote>`;
  } },
  agent: { title: 'Агент', cat: 'quick', desc: 'Быстрый вход в чат с агентом', sizes: ['S', 'M'], open: 'agent', render(size) {
    return size === 'S' ? `<div class="kw-agent s">${icon('sparkles')}<b>Агент</b></div>` : `<div class="kw-agent">${icon('sparkles')}<div class="kw-text"><b>Спросить агента</b><small>Заметки, планы и файлы — одной фразой</small></div></div>`;
  } },
};

/* ---------- Layout ---------- */
function geometry() {
  const cs = getComputedStyle(layer), cell = parseFloat(cs.getPropertyValue('--wcell')) || 64, gap = parseFloat(cs.getPropertyValue('--wgap')) || 12;
  const r = screenRect(layer), width = r.width || 800, height = r.height || 500;
  const cols = Math.max(2, Math.floor((width + gap) / (cell + gap))), rows = Math.max(2, Math.floor((height + gap) / (cell + gap)));
  return { cell, gap, cols, rows, offset: Math.max(0, width - (cols * (cell + gap) - gap)) };
}
const sizeOf = it => SIZES[it.size] || SIZES.S;
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (r, g) => r.x >= 0 && r.y >= 0 && r.x + r.w <= g.cols && r.y + r.h <= g.rows;
function nearest(r, others, g) {
  let best = null, bd = Infinity;
  for (let y = 0; y + r.h <= g.rows; y++) for (let x = 0; x + r.w <= g.cols; x++) {
    const c = { ...r, x, y }; if (others.some(o => overlap(c, o))) continue;
    const d = (x - r.x) ** 2 + (y - r.y) ** 2; if (d < bd) { bd = d; best = { x, y }; }
  }
  return best;
}
function resolve(g) {
  const placed = [], out = [];
  for (const it of api.state.widgets.items) {
    const [w, h] = sizeOf(it);
    let r = { x: Math.min(Math.max(0, it.x), Math.max(0, g.cols - w)), y: Math.min(Math.max(0, it.y), Math.max(0, g.rows - h)), w, h };
    if (!inside(r, g) || placed.some(o => overlap(r, o))) { const n = nearest(r, placed, g); if (!n) { out.push({ it, pos: null }); continue; } r = { ...r, ...n }; }
    placed.push(r); out.push({ it, pos: r });
  }
  return out;
}
function commit(g = geometry()) { for (const { it, pos } of resolve(g)) if (pos) { it.x = pos.x; it.y = pos.y; } }
const others = (id, g) => resolve(g).filter(r => r.pos && r.it.id !== id).map(r => r.pos);

// Виджеты по умолчанию стоят у правого края: x за пределами сетки прижимается к краю при каждой раскладке.
function seed() {
  api.state.widgets = { v: 1, items: [{ id: 'default-tasks', type: 'tasks', size: 'M', x: 99, y: 0 }, { id: 'default-date', type: 'date', size: 'S', x: 99, y: 2 }, { id: 'default-focus', type: 'focus', size: 'S', x: 97, y: 2 }] };
}
const cardStyle = (it, pos) => `--x:${pos.x};--y:${pos.y};--w:${pos.w};--h:${pos.h}`;
function widgetHtml(it, pos) {
  const t = WIDGET_TYPES[it.type]; if (!t) return '';
  const label = `${t.title}, ${SIZE_NAMES[it.size].toLowerCase()}`;
  return `<div class="kw kwt-${it.type} kws-${it.size} ${it.id === selected ? 'selected' : ''}" data-wid="${it.id}" style="${cardStyle(it, pos)}" role="group" aria-label="${esc(label)}"><div class="kw-body" ${editing ? 'inert' : ''}>${t.render(it.size)}</div>${editing ? `<button class="kw-remove" data-w-remove="${it.id}" aria-label="Удалить виджет: ${esc(t.title)}">${icon('minus')}</button>` : ''}</div>`;
}
function sizeBar(g, list) {
  const hit = list.find(r => r.it.id === selected && r.pos); if (!hit) return '';
  const t = WIDGET_TYPES[hit.it.type], p = hit.pos, below = p.y + p.h + 1.2 < g.rows + 0.5;
  const left = g.offset + p.x * (g.cell + g.gap) + (p.w * g.cell + (p.w - 1) * g.gap) / 2;
  const top = below ? (p.y + p.h) * (g.cell + g.gap) + 2 : p.y * (g.cell + g.gap) - 54;
  return `<div class="kw-sizebar" style="left:${left}px;top:${top}px" role="toolbar" aria-label="Размер виджета">${t.sizes.map(s => `<button class="${s === hit.it.size ? 'on' : ''}" data-w-size="${s}" aria-pressed="${s === hit.it.size}">${s}<small>${SIZE_NAMES[s]}</small></button>`).join('')}<button class="del" data-w-remove="${hit.it.id}">${icon('trash')}Удалить</button></div>`;
}
export function renderWidgetLayer() {
  if (!layer) return;
  const visible = api.state.settings.widgets !== false;
  layer.hidden = !visible;
  document.querySelector('#desktop')?.classList.toggle('widgets-editing', editing && visible);
  if (!visible) { layer.innerHTML = ''; return; }
  if (!api.state.widgets) seed();
  const g = geometry(), list = resolve(g);
  layer.style.setProperty('--wox', g.offset + 'px');
  layer.innerHTML = list.filter(r => r.pos).map(r => widgetHtml(r.it, r.pos)).join('') + (editing ? sizeBar(g, list) + `<div class="kw-editbar" role="toolbar"><button data-w-action="gallery">${icon('plus')}Добавить</button><button class="done" data-w-action="done">Готово</button></div>` : '');
  tick();
}
export function scheduleWidgets() {
  clearTimeout(renderTimer);
  renderTimer = setTimeout(function again() {
    if (!editing && layer.contains(document.activeElement) && document.activeElement.matches('input,textarea')) { renderTimer = setTimeout(again, 1500); return; }
    renderWidgetLayer();
  }, 250);
}

/* ---------- Edit mode ---------- */
function enterEdit(id = null) { if (api.state.settings.widgets === false) { api.state.settings.widgets = true; api.persist(); } commit(); editing = true; selected = id; renderWidgetLayer(); layer.querySelector('.kw-editbar button')?.focus({ preventScroll: true }); }
function exitEdit() { editing = false; selected = null; closeGallery(); api.persist(); renderWidgetLayer(); }
function select(id) { selected = selected === id ? null : id; renderWidgetLayer(); }
const find = id => api.state.widgets.items.find(i => i.id === id);
function removeWidget(id) { api.state.widgets.items = api.state.widgets.items.filter(i => i.id !== id); if (selected === id) selected = null; api.persist(); renderWidgetLayer(); }
function setSize(id, size) {
  const g = geometry(); commit(g); const it = find(id); if (!it || !WIDGET_TYPES[it.type].sizes.includes(size)) return;
  const [w, h] = SIZES[size], rest = others(id, g);
  let r = { x: Math.min(it.x, g.cols - w), y: Math.min(it.y, g.rows - h), w, h };
  if (!inside(r, g) || rest.some(o => overlap(r, o))) { const n = nearest(r, rest, g); if (!n) { api.toast('Не хватает места для этого размера'); return; } r = { ...r, ...n }; }
  Object.assign(it, { size, x: r.x, y: r.y }); api.persist(); renderWidgetLayer();
}
function addWidget(type, size) {
  const t = WIDGET_TYPES[type]; if (!t) return;
  size = t.sizes.includes(size) ? size : t.sizes[0];
  if (!api.state.widgets) seed();
  const g = geometry(); commit(g); const [w, h] = SIZES[size];
  const n = nearest({ x: Math.max(0, g.cols - w), y: 0, w, h }, others('', g), g);
  if (!n) {
    const message = 'На рабочем столе нет свободного места';
    if (gallery) {
      let status = gallery.querySelector('[role=status]');
      if (!status) { status=document.createElement('p'); status.setAttribute('role','status'); gallery.querySelector('.kw-gbody').before(status); }
      status.textContent = message;
    } else api.toast(message);
    return;
  }
  const it = { id: crypto.randomUUID(), type, size, ...n };
  api.state.widgets.items.push(it); api.state.settings.widgets = true; api.persist();
  closeGallery(); editing = true; selected = it.id; renderWidgetLayer(); layer.querySelector('[data-w-action=done]')?.focus({preventScroll:true}); api.toast('Виджет «' + t.title + '» добавлен');
}
function startDrag(el, e) {
  const g = geometry(); commit(g); const id = el.dataset.wid, it = find(id); if (!it) return;
  const sx = e.clientX, sy = e.clientY, pitch = g.cell + g.gap, [w, h] = sizeOf(it), rest = others(id, g);
  let moved = false, target = null, ghost = null;
  el.setPointerCapture(e.pointerId);
  const move = ev => {
    const dx = px(ev.clientX - sx), dy = px(ev.clientY - sy);
    if (!moved && Math.hypot(dx, dy) < 6) return;
    if (!moved) { moved = true; el.classList.add('dragging'); ghost = document.createElement('div'); ghost.className = 'kw-ghost'; layer.append(ghost); layer.querySelector('.kw-sizebar')?.remove(); }
    el.style.transform = `translate(${dx}px,${dy}px) scale(1.04)`;
    const want = { x: Math.round(it.x + dx / pitch), y: Math.round(it.y + dy / pitch), w, h };
    want.x = Math.min(Math.max(0, want.x), g.cols - w); want.y = Math.min(Math.max(0, want.y), g.rows - h);
    target = rest.some(o => overlap(want, o)) ? nearest(want, rest, g) : want;
    if (target) ghost.style.cssText = cardStyle(it, { ...target, w, h });
  };
  const end = ev => {
    el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', end); el.removeEventListener('pointercancel', end);
    el.style.transform = ''; ghost?.remove();
    if (moved && target && ev.type === 'pointerup') { it.x = target.x; it.y = target.y; api.persist(); renderWidgetLayer(); }
    else if (!moved && ev.type === 'pointerup') select(id);
    else renderWidgetLayer();
  };
  el.addEventListener('pointermove', move); el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
}

/* ---------- Gallery ---------- */
function cardHtml(type, t) {
  const size = gstate.sizes[type] && t.sizes.includes(gstate.sizes[type]) ? gstate.sizes[type] : t.sizes[0], [w, h] = SIZES[size];
  const chips = t.sizes.length > 1 ? `<div class="kw-chips" role="group" aria-label="Размер">${t.sizes.map(s => `<button class="${s === size ? 'on' : ''}" data-w-chip="${type}" data-size="${s}" aria-pressed="${s === size}">${s}</button>`).join('')}</div>` : '';
  return `<article class="kw-card"><div class="kw-stage"><div class="kw kw-static kwt-${type} kws-${size}" style="--w:${w};--h:${h}" aria-hidden="true" inert><div class="kw-body">${t.render(size)}</div></div></div><div class="kw-cardfoot"><div><b>${esc(t.title)}</b><small>${esc(t.desc)}</small></div>${chips}<button class="kw-add" data-w-add="${type}" data-size="${size}" aria-label="Добавить виджет: ${esc(t.title)}">${icon('plus')}</button></div></article>`;
}
function gridHtml() {
  const q = gstate.query.trim().toLowerCase();
  const list = Object.entries(WIDGET_TYPES).filter(([, t]) => (gstate.cat === 'all' || t.cat === gstate.cat) && (!q || (t.title + ' ' + t.desc).toLowerCase().includes(q)));
  return list.map(([type, t]) => cardHtml(type, t)).join('') || `<p class="kw-none">Ничего не найдено</p>`;
}
function fillGrid() { const grid = gallery?.querySelector('.kw-ggrid'); if (grid) grid.innerHTML = gridHtml(); gallery?.querySelectorAll('[data-w-cat]').forEach(b => b.classList.toggle('selected', b.dataset.wCat === gstate.cat)); }
function openGallery() {
  if (gallery) return;
  if (!editing) enterEdit();
  gallery = document.createElement('dialog'); gallery.setAttribute('aria-label','Галерея виджетов'); gallery.id = 'widget-gallery'; gallery.className = 'kw-gallery-root';
  gallery.innerHTML = `<div class="kw-backdrop" data-w-action="close-gallery"></div><section class="kw-gallery"><button class="kw-close" data-w-action="close-gallery" aria-label="Закрыть каталог">×</button><label class="kw-gsearch">${icon('search')}<input type="search" data-w-search placeholder="Поиск в виджетах" aria-label="Поиск в виджетах" value="${esc(gstate.query)}"></label><div class="kw-gbody"><nav class="kw-gcats" aria-label="Категории">${WIDGET_CATEGORIES.map(([id, name, ico]) => `<button data-w-cat="${id}" class="${id === gstate.cat ? 'selected' : ''}"><span>${icon(ico)}</span>${name}</button>`).join('')}</nav><div class="kw-ggrid">${gridHtml()}</div></div></section>`;
  document.querySelector('#desktop').append(gallery);
  gallery.addEventListener('cancel', e=>{e.preventDefault();closeGallery();});
  gallery.showModal();
  gallery.querySelector('[data-w-search]').focus({ preventScroll: true });
}
function closeGallery() {
  if (!gallery) return;
  gallery.close(); gallery.remove(); gallery = null;
  layer.querySelector('[data-w-action="gallery"]')?.focus({preventScroll:true});
}

/* ---------- Clocks ---------- */
function tick() {
  document.querySelectorAll('[data-w-clock]').forEach(el => { const z = el.dataset.wClock || undefined; el.textContent = hm(z, false); });
  document.querySelectorAll('[data-w-analog]').forEach(svg => {
    const p = parts(svg.dataset.wAnalog || undefined), set = (cls, deg) => svg.querySelector(cls)?.setAttribute('transform', `rotate(${deg})`);
    set('.hh', (p.h % 12 + p.m / 60) * 30); set('.mm', (p.m + p.s / 60) * 6); set('.ss', p.s * 6);
  });
}

/* ---------- Wiring ---------- */
export function initWidgets(value) {
  api = value; layer = document.querySelector('#desktop-widgets'); if (!layer) return;
  layer.addEventListener('pointerdown', e => {
    const el = e.target.closest('.kw');
    if (!el || e.target.closest('.kw-remove, .kw-sizebar, .kw-editbar')) return;
    if (editing) { if (e.button === 0 || e.pointerType !== 'mouse') { e.preventDefault(); startDrag(el, e); } return; }
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const sx = e.clientX, sy = e.clientY, id = el.dataset.wid;
    const t = setTimeout(() => { stop(); suppressClick = true; setTimeout(() => { suppressClick = false; }, 700); navigator.vibrate?.(12); enterEdit(id); }, 420);
    const mv = ev => { if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 8) stop(); };
    const stop = () => { clearTimeout(t); removeEventListener('pointermove', mv); removeEventListener('pointerup', stop); removeEventListener('pointercancel', stop); };
    addEventListener('pointermove', mv); addEventListener('pointerup', stop); addEventListener('pointercancel', stop);
  });
  layer.addEventListener('contextmenu', e => { if (!e.target.closest('.kw')) return; e.preventDefault(); e.stopPropagation(); if (!editing) enterEdit(e.target.closest('.kw').dataset.wid); });
  layer.addEventListener('click', e => { if (suppressClick) { e.preventDefault(); e.stopPropagation(); } }, true);
  layer.addEventListener('submit', e => {
    const form = e.target.closest('[data-w-form]'); if (!form) return; e.preventDefault();
    if (form.dataset.wForm === 'quicknote') {
      const text = form.elements.text.value.trim(); if (!text) return;
      const note = api.fs.createNote(text.split('\n')[0].slice(0, 60), text); api.persist(); api.toast('Заметка сохранена'); form.reset(); scheduleWidgets(); return note;
    }
    if (form.dataset.wForm === 'search') {
      const q = form.elements.q.value.trim(); if (!q) return;
      const a = document.createElement('a'); a.href = 'https://www.google.com/search?q=' + encodeURIComponent(q); a.target = '_blank'; a.rel = 'noopener noreferrer'; a.click(); form.reset();
    }
  });
  document.addEventListener('click', e => {
    const t = e.target;
    const task = t.closest('#desktop-widgets [data-w-task]');
    if (task && !editing) { const item = api.state.tasks.find(x => x.id === task.dataset.wTask); if (item) { item.done = true; api.persist(); api.refresh?.('tasks'); scheduleWidgets(); } return; }
    const note = t.closest('#desktop-widgets [data-w-note]');
    if (note && !editing) { api.open('notes', { noteId: note.dataset.wNote }); return; }
    const rm = t.closest('[data-w-remove]'); if (rm) { removeWidget(rm.dataset.wRemove); return; }
    const sz = t.closest('[data-w-size]'); if (sz && selected) { setSize(selected, sz.dataset.wSize); return; }
    const add = t.closest('[data-w-add]'); if (add) { addWidget(add.dataset.wAdd, add.dataset.size); return; }
    const chip = t.closest('[data-w-chip]'); if (chip) { const {wChip:type,size} = chip.dataset; gstate.sizes[type] = size;
      chip.closest('article').outerHTML = cardHtml(type,WIDGET_TYPES[type]);
      gallery.querySelector('[data-w-chip="'+type+'"][data-size="'+size+'"]').focus({preventScroll:true}); return; }
    const cat = t.closest('[data-w-cat]'); if (cat) { gstate.cat = cat.dataset.wCat; fillGrid(); return; }
    const act = t.closest('[data-w-action]')?.dataset.wAction; if (!act) return;
    document.querySelector('.overlay-dismiss')?.click();
    if (act === 'gallery') openGallery(); else if (act === 'close-gallery') closeGallery(); else if (act === 'done') exitEdit(); else if (act === 'edit') enterEdit();
    else if (act === 'reset') { delete api.state.widgets; api.state.settings.widgets = true; selected = null; api.persist(); renderWidgetLayer(); api.toast('Виджеты возвращены к начальным'); }
  });
  document.addEventListener('input', e => { if (e.target.matches('[data-w-search]')) { gstate.query = e.target.value; fillGrid(); } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && (gallery || editing)) { if (gallery) { e.preventDefault(); closeGallery(); } else exitEdit(); } });
  // Long press on the empty desktop starts edit mode (touch has no context menu).
  const ws = document.querySelector('#workspace');
  ws?.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' || editing || e.target.closest('.window, .kw, .desktop-shortcut, button, a, input')) return;
    const sx = e.clientX, sy = e.clientY, t = setTimeout(() => { stop(); navigator.vibrate?.(12); enterEdit(); }, 500);
    const mv = ev => { if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 10) stop(); };
    const stop = () => { clearTimeout(t); removeEventListener('pointermove', mv); removeEventListener('pointerup', stop); removeEventListener('pointercancel', stop); };
    addEventListener('pointermove', mv); addEventListener('pointerup', stop); addEventListener('pointercancel', stop);
  });
  addEventListener('resize', () => scheduleWidgets());
  setInterval(tick, 1000);
  setInterval(() => { if (!editing && !gallery) scheduleWidgets(); }, 60000);
  renderWidgetLayer();
}

// Для агента: список, добавление, изменение и удаление виджетов без режима правки.
export const widgetApi = {
  list() {
    if (!api.state.widgets) seed();
    return {
      items: api.state.widgets.items.map(({ id, type, size, x, y }) => ({ id, type, size, x, y, title: WIDGET_TYPES[type]?.title })),
      types: Object.entries(WIDGET_TYPES).map(([id, t]) => ({ id, title: t.title, sizes: t.sizes })),
    };
  },
  add(type, size) {
    if (!WIDGET_TYPES[type]) throw new Error('Нет такого виджета');
    const before = api.state.widgets?.items.length || 0;
    addWidget(type, size);
    editing = false; selected = null; renderWidgetLayer();
    if ((api.state.widgets?.items.length || 0) === before) throw new Error('На рабочем столе нет свободного места');
    return api.state.widgets.items.at(-1);
  },
  update(id, { size, x, y } = {}) {
    const it = find(id); if (!it) throw new Error('Виджет не найден');
    if (size && size !== it.size) setSize(id, size);
    if (x !== undefined || y !== undefined) {
      const g = geometry(); commit(g);
      const [w, h] = SIZES[it.size], rest = others(id, g);
      const r = { x: Math.max(0, Math.min(x ?? it.x, g.cols - w)), y: Math.max(0, Math.min(y ?? it.y, g.rows - h)), w, h };
      const spot = rest.some(o => overlap(r, o)) ? nearest(r, rest, g) : r;
      if (!spot) throw new Error('Там нет свободного места');
      Object.assign(it, { x: spot.x, y: spot.y }); api.persist(); renderWidgetLayer();
    }
    return { id: it.id, type: it.type, size: it.size, x: it.x, y: it.y };
  },
  remove(id) { if (!find(id)) throw new Error('Виджет не найден'); removeWidget(id); return { id, removed: true }; },
};
