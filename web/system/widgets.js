import { esc, icon } from '../ui/icons.js';
import { release } from '../core/release.js';
import { local } from '../apps/shared.js';
import { tracks } from '../apps/music.js';
import { focusRemaining } from '../apps/focus/clock.js';
import { telemetrySnapshot } from './telemetry.js';
import { arrange, sizes } from '../anniversary/layout.js';
import { age, day, uid, safeImage, imageUrl } from '../anniversary/common.js';
import { minimizeOthers } from './window-manager.js';
import { closeOverlay } from './overlays.js';
import { rect, point } from './scale.js';

const groups = { mosaic: 'Мозаика', material: 'Контур', astrasky: 'AstraSky', heritage: 'Heritage' };
let group = 'mosaic';
let api,
  layer,
  dialog,
  edit = false,
  drag = false,
  raf = 0,
  chosen = 'agenda',
  size = 'M',
  tone = 0;
const catalogue = {
  agenda: ['Мой день', 'calendar', 'calendar', 'События и ближайшие встречи'],
  pulse: ['Пульс', 'settings', 'zap', 'Загрузка CPU, память и частота кадров'],
  dial: ['Мировое время', 'clocks', 'timer', 'Циферблат и три часовых пояса'],
  sprint: ['Интервал', 'focus', 'timer', 'Таймер работы с паузой'],
  list: ['Следующий шаг', 'tasks', 'checklist', 'Отмечайте выполненные дела'],
  paper: ['Листок', 'notes', 'note', 'Пишите прямо на рабочем столе'],
  player: ['В эфире', 'music', 'music', 'Управление проигрывателем'],
  roll: ['Фотолента', 'gallery', 'photo', 'Слайд-шоу из Галереи'],
  dna: ['История KOS', 'museum', 'spark', 'От первого релиза до сегодняшнего дня'],
  memory: ['В этот день', 'moments', 'star', 'Воспоминания из Дневника и Моментов'],
  launch: ['Сценарии', 'automate', 'code', 'Запуск сохранённых последовательностей'],
  pinboard: ['На Полке', 'shelf', 'folder', 'Последние объекты и ссылки'],
  mail: ['До открытия', 'moments', 'calendar', 'Обратный отсчёт до капсулы времени'],
  recent: ['В работе', 'files', 'file', 'Недавние документы'],
};
const old = {
  clock: 'dial',
  date: 'agenda',
  week: 'agenda',
  upcoming: 'agenda',
  reminder: 'agenda',
  focus: 'sprint',
  tasks: 'list',
  notes: 'paper',
  quicknote: 'paper',
  system: 'pulse',
  progress: 'list',
  music: 'player',
  photo: 'roll',
  favorites: 'recent',
  quote: 'memory',
};
const valid = (t) => Object.hasOwn(catalogue, t);
const button = (a, label, v = '', attr = '') =>
  `<button type="button" data-nw="${a}" data-key="${esc(v)}" ${attr} ${attr.includes('aria-label=') ? attr.replace(/^.*aria-label=/, 'title=') : ''}>${label}</button>`;
const list = () => api.state.widgets.items;
const make = (type, size, x = 0, y = 0) => ({ id: uid(), type, size, x, y, tone: 0 });
function ensure() {
  const s = api.state;
  if (!s.widgets)
    s.widgets = {
      edition: 26,
      items:
        innerWidth < 700
          ? [make('agenda', 'M')]
          : [make('agenda', 'M'), make('sprint', 'S', 1, 1), make('dna', 'S', 0, 1)],
    };
  if (s.widgets.edition !== 26) {
    s.widgets.items = s.widgets.items
      .map((i) => ({ ...i, type: old[i.type] || i.type, tone: 0, x: Math.floor(i.x / 2), y: Math.floor(i.y / 2) }))
      .filter((i) => valid(i.type));
    s.widgets.edition = 26;
  }
}
function geometry() {
  const r = rect(layer),
    mobile = r.width < 620,
    gap = mobile ? 9 : 13;
  const width = r.width - (mobile ? 0 : 105),
    cols = Math.max(2, Math.floor(width / 166)),
    cell = Math.min(170, Math.floor((width + gap) / cols) - gap);
  const step = Math.max(108, mobile ? Math.min(cell, Math.floor((r.height - gap) / 2)) : cell) + gap;
  return { cols, step, gap, rows: Math.max(1, Math.floor((r.height + gap) / step)), r };
}
const pad = (n) => String(n).padStart(2, '0');
const time = (tz) => new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: tz });
const empty = (text, app) => button('open', esc(text), app, 'class="nw-empty"');
function body(type, sz, id) {
  const s = api.state,
    d = s.anniversary,
    now = new Date(),
    limit = sz === 'L' ? 6 : sz === 'M' ? 3 : 2;
  switch (type) {
    case 'agenda': {
      const events = s.events
        .filter((e) => e.date >= day())
        .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
      return (
        `<div class="nw-date"><b>${now.getDate()}</b><span>${now.toLocaleDateString('ru-RU', { month: 'long', day: 'numeric' }).split(' ')[1]}<br>${now.toLocaleDateString('ru-RU', { weekday: 'long' })}</span></div>` +
        (sz === 'S'
          ? ''
          : `<div class="nw-stack">${
              events
                .slice(0, limit)
                .map((x) =>
                  button(
                    'open',
                    `<b>${esc(x.date === day() ? x.time || 'Сегодня' : x.date.slice(5))}</b> ${esc(x.title)}`,
                    'calendar',
                  ),
                )
                .join('') || empty('+ Событие', 'calendar')
            }</div>`)
      );
    }
    case 'dial': {
      const zone = s.settings.clockZone,
        localTime = time(zone === 'local' ? undefined : zone);
      const [h, m] = localTime.split(':').map(Number);
      return `<div class="nw-dial"><i style="transform:rotate(${h * 30 + m * 0.5}deg)"></i><i style="transform:rotate(${m * 6}deg)"></i></div><b>${localTime}</b>${sz === 'S' ? '' : `<div class="nw-stack"><span>Лондон ${time('Europe/London')}</span><span>Токио ${time('Asia/Tokyo')}</span></div>`}`;
    }
    case 'pulse': {
      const snap = telemetrySnapshot(),
        cur = snap.server.current;
      return [
        ['CPU', cur?.cpuPct],
        ['RAM', cur?.memPct],
        ['FPS', snap.client.fps],
      ]
        .map(
          ([k, v]) =>
            `<div class="nw-meter"><span>${k}</span><meter min="0" max="100" value="${Number(v) || 0}"></meter><b>${v == null ? '—' : Math.round(v) + (k === 'FPS' ? '' : '%')}</b></div>`,
        )
        .join('');
    }
    case 'sprint': {
      const f = s.focus,
        t = focusRemaining(f);
      return `<b class="nw-time">${pad(Math.floor(t / 60))}:${pad(t % 60)}</b>${button('focus', f.endAt ? 'Пауза' : 'Старт', '', 'class="nw-play"')}<progress max="${Number(f.duration)}" value="${f.duration - t}"></progress>`;
    }
    case 'paper':
      return `<textarea data-memo="${esc(id)}" aria-label="Текст листка" placeholder="Записать мысль…">${esc(list().find((x) => x.id === id)?.memo || '')}</textarea>`;
    case 'list':
      return (
        s.tasks
          .filter((x) => !x.done)
          .slice(0, limit)
          .map((x) => button('done', '○ ' + esc(x.title), x.id))
          .join('') || empty('+ Добавить дело', 'tasks')
      );
    case 'player':
      return `<div class="nw-disc"></div><b>${esc(tracks[local.music.track]?.title)}</b><div>${button('music', '◀', 'prev', 'aria-label="Назад"')}${button('music', local.music.playing ? 'Ⅱ' : '▶', local.music.playing ? 'pause' : 'play', 'aria-label="Пуск или пауза"')}${button('music', '▶', 'next', 'aria-label="Вперёд"')}</div>`;
    case 'roll': {
      const pictures = s.files.filter((f) => !f.deleted && f.type === 'image' && safeImage(f.src));
      const f = pictures[Math.floor(Date.now() / 15000) % pictures.length];
      return f
        ? button('open', `<img src="${esc(f.src)}" alt="${esc(f.name)}">`, 'gallery')
        : empty('Открыть Галерею', 'gallery');
    }
    case 'dna': {
      const i = (Math.floor(Date.now() / 30000) % 6) + 1;
      return `<b>${age().split(' ')[0]} дн.</b><small>С 28.10.2026</small>${sz === 'S' ? '' : `<img src="${imageUrl(i)}" alt="Версия ${i}.0"><small>${i}.0 · ${esc(release.history.find((x) => x.version === i + '.0.0')?.date)}</small>`}`;
    }
    case 'memory':
      return (
        [...d.events, ...d.journal]
          .filter((x) => day(new Date(x.at || x.date)).slice(5) === day().slice(5))
          .slice(0, limit)
          .map((x) => button('open', esc(x.title), x.at ? 'moments' : 'journal'))
          .join('') || empty('Запись в Дневник', 'journal')
      );
    case 'mail': {
      const item = [...d.capsules].sort((a, b) => a.date - b.date).find((x) => !x.notified);
      return item
        ? `<b>${Math.max(0, Math.ceil((item.date - Date.now()) / 86400000))} дн.</b>${esc(item.title)}`
        : empty('Создать капсулу', 'moments');
    }
    case 'pinboard':
      return (
        d.shelf
          .slice(0, limit)
          .map((x) =>
            button(
              'open',
              esc((x.text || s.files.find((f) => f.id === x.file)?.name || 'Файл').slice(0, 60)),
              'shelf',
            ),
          )
          .join('') || empty('Открыть Полку', 'shelf')
      );
    case 'launch':
      return (
        d.rules
          .slice(0, limit)
          .map((x) => button('rule', '▶ ' + esc(x.name), x.id))
          .join('') || empty('Создать сценарий', 'automate')
      );
    case 'recent':
      return (
        s.files
          .filter((f) => !f.deleted && f.type === 'text')
          .sort((a, b) => (b.updated || 0) - (a.updated || 0))
          .slice(0, limit)
          .map((f) => button('file', esc(f.name), f.id))
          .join('') || empty('К файлам', 'files')
      );
  }
}
function tile(it, style, preview = false) {
  const { type, size, id } = it,
    [title, app, glyph] = catalogue[type],
    design = Object.hasOwn(groups, it.design) ? it.design : api.state.settings.design;
  const name = button(
    'open',
    (design === 'heritage' ? '' : icon(glyph)) + '<span>' + title + '</span>',
    app,
    'class="nw-title"',
  );
  const content = `<div class="nw-content">${body(type, size, id)}</div>`;
  const layout =
    design === 'mosaic'
      ? name + content + '<i class="nw-cut"></i>'
      : design === 'material'
        ? '<div class="nw-pill">' + name + '</div>' + content
        : design === 'heritage'
          ? '<div class="nw-etched">' + name + '</div>' + content
          : content + name;
  return `<article class="nw-tile nw-${type}" data-wid="${esc(id)}" data-group="${esc(design)}" data-size="${esc(size)}" data-tone="${Number(it.tone) || 0}" style="${style}" aria-label="${title}" ${preview ? 'inert' : edit ? 'tabindex="0"' : ''}>
   <div class="nw-inside" ${edit ? 'inert' : ''}>${layout}</div>
   ${preview ? '' : edit ? `<div class="nw-tools">${button('resize', esc(size), id, 'aria-label="Изменить размер"')}${button('cycle', '◇', id, 'aria-label="Сменить оформление"')}${button('tone', '◐', id, 'aria-label="Цвет"')}${button('remove', '×', id, 'aria-label="Удалить"')}</div>` : button('edit', '···', id, 'class="nw-more" aria-label="Настроить виджет"')} </article>`;
}
function place(items, priority) {
  const g = geometry();
  return arrange(items, g.cols, g.rows, priority);
}
function commit(items, priority) {
  const map = place(items, priority);
  if (map.size !== items.length) throw Error('Мало места. Уменьшите виджет или уберите один из добавленных.');
  api.state.widgets.items = items.map((it) => {
    const { x, y } = map.get(it.id);
    return { ...it, x, y };
  });
  api.state.settings.widgets = true;
  api.persist();
  renderWidgetLayer();
}
export const widgetApi = {
  list() {
    ensure();
    return {
      items: list().map(({ id, type, size, x, y }) => ({ id, type, size, x, y, title: catalogue[type]?.[0] })),
      types: Object.entries(catalogue).map(([id, [title]]) => ({ id, title, sizes: Object.keys(sizes) })),
    };
  },
  add(type, size = 'S', design = 'auto') {
    type = old[type] || type;
    if (!valid(type) || !Object.hasOwn(sizes, size)) throw Error('Проверьте виджет и размер');
    layer.hidden = false;
    const it = { ...make(type, size), tone, design };
    commit([...list(), it]);
    return list().at(-1);
  },
  update(id, patch = {}) {
    const it = list().find((x) => x.id === id);
    if (!it) throw Error('Виджет не найден');
    const next = { ...it };
    for (const key of ['x', 'y', 'tone'])
      if (Number.isFinite(patch[key])) next[key] = Math.max(0, Math.round(patch[key]));
    if (Object.hasOwn(sizes, patch.size)) next.size = patch.size;
    commit(
      list().map((x) => (x === it ? next : x)),
      id,
    );
    return list().find((x) => x.id === id);
  },
  remove(id) {
    api.state.widgets.items = list().filter((x) => x.id !== id);
    api.persist();
    renderWidgetLayer();
    return { id, removed: true };
  },
};
export function scheduleWidgets() {
  if (!api || raf) return;
  raf = requestAnimationFrame(() => {
    raf = 0;
    renderWidgetLayer();
  });
}
export function renderWidgetLayer() {
  if (!layer || drag || (layer.contains(document.activeElement) && document.activeElement.matches('textarea')))
    return;
  ensure();
  layer.hidden = !edit && api.state.settings.widgets === false;
  if (layer.hidden) return;
  const { step, gap } = geometry(),
    map = place(list());
  layer.innerHTML =
    list()
      .map((it) => {
        const p = map.get(it.id);
        if (!p || !valid(it.type)) return '';
        return tile(
          it,
          `right:${p.x * step}px;top:${p.y * step}px;width:${p.w * step - gap}px;height:${p.h * step - gap}px`,
        );
      })
      .join('') +
    (edit ? `<div class="nw-controls">${button('gallery', '+ Виджет')}${button('finish', 'Готово')}</div>` : '');
}
function editing(value) {
  if (value && !edit) minimizeOthers(null);
  edit = value;
  document.getElementById('desktop').classList.toggle('nw-edit', value);
  if (value) api.state.settings.widgets = true;
  renderWidgetLayer();
}
function gallery() {
  if (dialog?.open) return;
  group = api.state.settings.design;
  tone = 0;
  dialog = document.createElement('dialog');
  dialog.className = 'nw-modal an';
  dialog.setAttribute('aria-label', 'Виджеты');
  dialog.innerHTML = `<div class="an-line"><h1>Виджеты</h1>${button('close', 'Закрыть', '', 'class="an-btn"')}</div>
  <nav class="nw-groups" aria-label="Группы оформления">${Object.entries(groups)
    .map(([id, title]) => button('group', `<i class="nw-sample"></i>${title}`, id))
    .join('')}</nav>
  <div class="nw-browser"><div class="nw-catalog"><input type="search" placeholder="Найти виджет" aria-label="Найти виджет">
  ${Object.entries(catalogue)
    .map(([k, [title, , glyph]]) => button('choose', icon(glyph) + title, k))
    .join('')}</div>
  <div class="nw-detail"></div></div>`;
  document.getElementById('desktop').append(dialog);
  dialog.onclose = () => {
    dialog.remove();
    dialog = null;
  };
  dialog.querySelector('input').oninput = (e) => {
    const q = e.target.value.toLowerCase();
    dialog
      .querySelectorAll('[data-nw=choose]')
      .forEach((b) => (b.hidden = !catalogue[b.dataset.key].join(' ').toLowerCase().includes(q)));
  };
  preview();
  dialog.showModal();
}
function preview() {
  dialog.dataset.group = group;
  dialog
    .querySelectorAll('[data-nw=group]')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.key === group)));
  const [title, , , desc] = catalogue[chosen],
    [w, h] = sizes[size];
  dialog
    .querySelectorAll('[data-nw=choose]')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.key === chosen)));
  dialog.querySelector('.nw-detail').innerHTML =
    `<div class="nw-stage">${tile({ id: 'demo', type: chosen, size, tone, design: group }, `width:${w * 166 - 10}px;height:${h * 166 - 10}px`, true)}</div>
  <h2>${title}</h2><p>${desc}</p><div class="an-flex">${Object.keys(sizes)
    .map((k) => button('size', k, k, `class="an-btn" aria-pressed="${k === size}"`))
    .join(
      '',
    )}${button('palette', '◐ Цвет', '', 'class="an-btn"')}${button('add', '+ Добавить', '', 'class="an-btn" aria-pressed="true"')}</div><output role="status"></output>`;
}
async function handle(a, k) {
  const it = list().find((i) => i.id === k),
    s = api.state;
  switch (a) {
    case 'gallery':
      closeOverlay();
      gallery();
      break;
    case 'edit':
      closeOverlay();
      editing(true);
      break;
    case 'finish':
      editing(false);
      api.persist();
      break;
    case 'close':
      dialog.close();
      break;
    case 'group':
      group = k;
      tone = 0;
      preview();
      break;
    case 'choose':
      chosen = k;
      preview();
      break;
    case 'size':
      size = k;
      preview();
      break;
    case 'palette':
      tone = (tone + 1) % 4;
      preview();
      break;
    case 'add':
      widgetApi.add(chosen, size, group);
      dialog.close();
      editing(true);
      break;
    case 'reset':
      if (confirm('Вернуть исходные виджеты? Текущие листки будут удалены.')) {
        delete s.widgets;
        ensure();
        s.settings.widgets = true;
        api.persist();
        renderWidgetLayer();
      }
      break;
    case 'cycle': {
      const names = Object.keys(groups);
      it.design = names[(names.indexOf(it.design || s.settings.design) + 1) % names.length];
      api.persist();
      renderWidgetLayer();
      break;
    }
    case 'resize':
      widgetApi.update(k, { size: { S: 'M', M: 'L', L: 'S' }[it.size] });
      break;
    case 'tone':
      widgetApi.update(k, { tone: (it.tone + 1) % 4 });
      break;
    case 'remove':
      if (!it.memo || confirm('Удалить листок вместе с текстом?')) widgetApi.remove(k);
      break;
    case 'open':
      api.open(k, k === 'settings' ? { section: 'telemetry' } : {});
      break;
    case 'file':
      api.open('notes', { noteId: api.fs.ensureNote(k).id });
      break;
    case 'rule':
      (await import('../anniversary/spaces.js')).runRule(s.anniversary.rules.find((x) => x.id === k));
      break;
    case 'music':
      await api.music.control(k);
      renderWidgetLayer();
      break;
    case 'done': {
      const t = s.tasks.find((t) => t.id === k);
      if (t) {
        t.done = true;
        api.persist();
        api.refresh('tasks');
        renderWidgetLayer();
      }
      break;
    }
    case 'focus': {
      const f = s.focus;
      f.remaining = focusRemaining(f) || f.duration;
      f.endAt = f.endAt ? null : Date.now() + 1000 * f.remaining;
      api.persist();
      api.refresh('focus');
      renderWidgetLayer();
      break;
    }
  }
}
export function initWidgets(value) {
  api = value;
  layer = document.getElementById('desktop-widgets');
  ensure();
  const fail = (e) => {
    if (dialog?.open) dialog.querySelector('output').textContent = e.message;
    else api.toast(e.message);
  };
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-nw],[data-w-action]');
    if (!b) return;
    handle(b.dataset.nw || b.dataset.wAction, b.dataset.key).catch(fail);
  });
  document.addEventListener('an-widgets', gallery);
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.altKey && e.code === 'KeyW' && !document.querySelector('.lock-screen')) {
      e.preventDefault();
      gallery();
    }
    if (!edit || dialog?.open) return;
    if (e.key === 'Escape') editing(false);
    const el = e.target.closest('[data-wid]'),
      step = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [1, 0], ArrowRight: [-1, 0] }[e.key];
    if (!step || !el) return;
    e.preventDefault();
    const id = el.dataset.wid,
      it = list().find((x) => x.id === id);
    try {
      widgetApi.update(id, { x: it.x + step[0], y: it.y + step[1] });
      layer.querySelector(`[data-wid="${CSS.escape(id)}"]`)?.focus();
    } catch (ex) {
      fail(ex);
    }
  });
  layer.oninput = (e) => {
    const item = list().find((x) => x.id === e.target.dataset.memo);
    if (item) {
      item.memo = e.target.value;
      api.persist();
    }
  };
  layer.oncontextmenu = (e) => {
    e.preventDefault();
    e.stopPropagation();
    editing(true);
  };
  layer.onpointerdown = (e) => {
    const el = e.target.closest('[data-wid]');
    if (!el || e.target.closest('button,textarea') || e.button !== 0) return;
    if (!edit) {
      const t = setTimeout(() => editing(true), 480);
      addEventListener('pointerup', () => clearTimeout(t), { once: true });
      return;
    }
    const id = el.dataset.wid,
      start = point(e),
      it = list().find((x) => x.id === id),
      { step } = geometry();
    drag = true;
    el.setPointerCapture(e.pointerId);
    el.onpointermove = (m) => {
      const p = point(m);
      el.style.translate = `${p.x - start.x}px ${p.y - start.y}px`;
    };
    el.onpointerup = (m) => {
      drag = false;
      const p = point(m);
      try {
        widgetApi.update(id, {
          x: it.x + Math.round((start.x - p.x) / step),
          y: it.y + Math.round((p.y - start.y) / step),
        });
      } catch (ex) {
        fail(ex);
        renderWidgetLayer();
      }
    };
    el.onpointercancel = () => {
      drag = false;
      renderWidgetLayer();
    };
  };
  new ResizeObserver(scheduleWidgets).observe(layer);
  setInterval(() => {
    if (edit || layer.hidden || document.hidden) return;
    for (const el of layer.querySelectorAll(
      '.nw-sprint,.nw-dial,.nw-pulse,.nw-roll,.nw-player,.nw-dna,.nw-mail,.nw-agenda',
    )) {
      if (el.contains(document.activeElement)) continue;
      const it = list().find((x) => x.id === el.dataset.wid);
      if (!it) continue;
      const pane = el.querySelector('.nw-content'),
        html = body(it.type, it.size, it.id);
      if (pane.dataset.stamp !== html && it.type !== 'roll') {
        pane.innerHTML = html;
        pane.dataset.stamp = html;
      } else if (it.type === 'roll' && Math.floor(Date.now() / 1000) % 15 === 0) pane.innerHTML = html;
    }
  }, 1000);
  renderWidgetLayer();
}
