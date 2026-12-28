import { api, local, windowSnapshot, restoreWindowState } from '../apps/shared.js';
import { ui } from '../apps/extras-shared.js';
import { imageFiles } from '../apps/gallery.js';
import { apps, esc, icon } from '../ui/icons.js';
import { calculate, convert, UNITS } from '../apps/calculator.js';
import { SCHEMA } from '../core/settings-schema.js';
import { COLOR_TAGS } from '../core/knfs.js';
import { closeOverlay, registerSearch, showNotifications, overlay } from '../system/overlays.js';
import { windows, focused, showDesktop, focusWindow, arrangeWindows } from '../system/window-manager.js';
import {
  db,
  btn,
  empty,
  chip,
  uid,
  save,
  open,
  heading,
  day,
  task,
  fileById,
  safeImage,
  formatBytes,
} from './common.js';
import { switching } from './spaces.js';

const closed = [],
  commands = [];
const fileMime = 'application/x-karrenta-file',
  shelfMime = 'application/x-kos-shelf';
const targetEl = (e) => (e?.target instanceof Element ? e.target : e?.target?.parentElement || null);

let shelfFilter = 'all',
  shelfQuery = '';

const COLOR_HEX = ['', '#df4755', '#199967', '#427cff', '#d98a1f', '#8d57e5'];

function classifyShelfItem(x, f) {
  if (f) return safeImage(f.src) ? 'image' : 'file';
  const t = (x.text || '').trim();
  if (/^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(t) || /^rgba?\(\s*\d+/i.test(t)) return 'color';
  if (/^https?:\/\/\S+$/i.test(t)) return 'link';
  return 'text';
}

function search(text) {
  commands.length = 0;
  let html = '';
  const action = (title, desc, run) => {
    const i = commands.push(run) - 1;
    html += `<button class="search-result" data-an-command="${i}">${icon('spark')}<span><b>${esc(title)}</b><small>${esc(desc)}</small></span></button>`;
  };
  const q = text.toLowerCase(),
    s = api.state;

  // KNFS 2 #tag quick search from Spotlight
  if (q.startsWith('#') && q.length > 1 && api.fs?.byTag) {
    const hits = api.fs.byTag(q.slice(1)).slice(0, 6);
    for (const f of hits) {
      action(f.name, 'KNFS 2 · ' + api.fs.path(f.id), () => api.openFile(f.id));
    }
  }

  if (/^[0-9\s.()+\-*/%^]+$/.test(q) && /\d/.test(q)) {
    try {
      const r = calculate(q);
      action(r, 'Скопировать результат', () => navigator.clipboard.writeText(String(r)));
    } catch {}
  }
  const u = q.match(/^(-?\d+(?:[.,]\d+)?)\s*(\S+)\s+(?:в|to)\s+(\S+)$/);
  if (u)
    for (const [cat, g] of Object.entries(UNITS)) {
      const unit = (t) => Object.keys(g.units).find((k) => [k, g.units[k][1].toLowerCase()].includes(t));
      const a = unit(u[2]),
        b = unit(u[3]);
      if (a && b) {
        const out = convert(u[1].replace(',', '.'), cat, a, b) + ' ' + g.units[b][1];
        action(out, 'Скопировать', () => navigator.clipboard.writeText(out));
        break;
      }
    }
  const m = text.match(
    /^(?:создать\s+)?(задач[ау]|заметк[ау]|событие)\s+(.+?)(?:\s+(сегодня|завтра))?(?:\s+в\s+([01]\d|2[0-3]):([0-5]\d))?$/i,
  );
  if (m) {
    const t = new Date();
    if (m[3]?.toLowerCase() === 'завтра') t.setDate(t.getDate() + 1);
    const date = day(t),
      time = m[4] ? m[4] + ':' + m[5] : '',
      title = m[2];
    action(title, 'Создать · ' + m[1] + ' ' + date + ' ' + time, () => {
      if (!confirm('Создать запись «' + title + '»?')) return;
      if (/^зам/i.test(m[1])) api.open('notes', { noteId: api.fs.createNote(title).id });
      else {
        if (/^за/i.test(m[1])) task(title, date);
        if (/^со/i.test(m[1]) || time) {
          s.events.push({ id: uid(), title, date, time });
          save('calendar', 'Событие добавлено');
        }
      }
    });
  }
  for (const [name, fn] of [
    ['свернуть всё', showDesktop],
    ['окна плиткой', () => arrangeWindows('tile')],
    ['новая заметка', () => api.open('notes', { noteId: api.fs.createNote().id })],
    ['виджеты', () => document.dispatchEvent(new Event('an-widgets'))],
    ['открыть полку', () => api.open('shelf')],
    ['knfs 2 проводник', () => api.open('files')],
  ])
    if (q.length > 2 && name.includes(q)) action(name, 'Система', fn);
  for (const item of SCHEMA.filter((x) => x.label.toLowerCase().includes(q)).slice(0, 4))
    action(item.label, 'Настройки', () => api.open('settings', { section: item.section }));
  for (const x of (s.browser.history || [])
    .filter((x) => x.url && (x.url + ' ' + x.title).toLowerCase().includes(q))
    .slice(0, 3))
    action(x.title || x.url, 'История Браузера', () => api.open('browser', { url: x.url }));
  return html;
}

function add(text = '', file = '') {
  if (!file && !text.trim()) return;
  const d = db();
  const prev = d.shelf.find((x) => (file ? x.file === file : x.text === text));
  const pinned = Boolean(prev?.pinned);
  d.shelf = d.shelf.filter((x) => (file ? x.file !== file : x.text !== text));
  d.shelf.unshift({ id: uid(), text: text.slice(0, 48000), file, pinned, at: Date.now() });
  d.shelf.length = Math.min(30, d.shelf.length);
  save('shelf');
}

export function shelf() {
  const d = db();
  const sorted = [...d.shelf].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
  const q = shelfQuery.trim().toLowerCase();
  const items = sorted.filter((x) => {
    const f = fileById(x.file);
    const kind = classifyShelfItem(x, f);
    if (shelfFilter === 'pinned' && !x.pinned) return false;
    if (shelfFilter === 'files' && kind !== 'file' && kind !== 'image') return false;
    if (shelfFilter === 'links' && kind !== 'link') return false;
    if (shelfFilter === 'colors' && kind !== 'color') return false;
    if (shelfFilter === 'text' && kind !== 'text') return false;
    if (q) {
      const hay = `${x.text || ''} ${f?.name || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const actions =
    btn('clipboard', 'Из буфера', '', false, { glyph: 'paste' }) +
    btn('history', d.clipHistory ? 'Автозахват вкл' : 'Автозахват', '', Boolean(d.clipHistory), { glyph: 'clipboard' }) +
    (d.shelf.length ? btn('clearShelf', 'Очистить', '', false, { glyph: 'trash', variant: 'danger' }) : '');

  const filters = [
    ['all', `Все (${d.shelf.length})`],
    ['pinned', 'Закреплённые'],
    ['files', 'Файлы'],
    ['links', 'Ссылки'],
    ['colors', 'Цвета'],
    ['text', 'Текст'],
  ];

  const cardsHtml = items.length
    ? `<div class="an-shelf-grid">${items
        .map((x) => {
          const f = fileById(x.file);
          const kind = classifyShelfItem(x, f);
          const body = x.text || f?.name || 'Файл удалён';
          let media = '';
          let meta = '';
          if (kind === 'image' && safeImage(f?.src)) {
            media = `<img class="an-shelf-thumb" src="${esc(f.src)}" alt="">`;
            meta = chip('Изображение', 'accent') + chip(formatBytes((f.src || '').length * 0.75));
          } else if (kind === 'file' && f) {
            media = `<span class="an-shelf-ico">${icon('file')}</span>`;
            meta = chip('KNFS 2') + chip(formatBytes((f.content || '').length));
          } else if (kind === 'color') {
            media = `<span class="an-shelf-swatch" style="background:${esc(body.trim())}"></span>`;
            meta = chip('Цвет', 'accent');
          } else if (kind === 'link') {
            let host = body;
            try {
              host = new URL(body.trim()).hostname;
            } catch {}
            media = `<span class="an-shelf-ico">${icon('globe')}</span>`;
            meta = chip(host, 'accent');
          } else {
            meta = chip(`${body.length} симв.`);
          }
          const dests = kind === 'link' ? ['browser', 'notes', 'tasks', 'agent'] : ['notes', 'tasks', 'agent', f?.src ? 'paint' : 'ide'];
          return `<article class="an-shelf-card kind-${kind} ${x.pinned ? 'is-pinned' : ''}" draggable="true" data-an-item="${esc(x.id)}">
            <div class="an-shelf-head">
              ${media}
              <div class="an-shelf-body">
                <div class="an-shelf-text">${esc(body.slice(0, 220))}${body.length > 220 ? '…' : ''}</div>
                <div class="an-flex an-shelf-meta">${x.pinned ? chip('Закреплено', 'ok') : ''}${meta}</div>
              </div>
              <div class="an-shelf-top-btns">
                ${btn('pinItem', '', x.id, Boolean(x.pinned), { glyph: 'pin', ariaLabel: x.pinned ? 'Открепить' : 'Закрепить', title: x.pinned ? 'Открепить' : 'Закрепить' })}
                ${btn('copy', '', x.id, false, { glyph: 'copy', ariaLabel: 'Копировать', title: 'Копировать' })}
                ${btn('remove', '', x.id, false, { glyph: 'close', variant: 'danger', ariaLabel: 'Удалить', title: 'Удалить' })}
              </div>
            </div>
            <div class="an-shelf-send">
              <span class="an-shelf-send-lbl">Передать в:</span>
              <div class="an-flex">${dests.map((id) => btn(id, apps[id].title, x.id, false, { glyph: apps[id].icon })).join('')}</div>
            </div>
          </article>`;
        })
        .join('')}</div>`
    : empty(
        'explorer',
        d.shelf.length ? 'По фильтру ничего не найдено' : 'На Полке пока пусто',
        d.shelf.length
          ? 'Попробуйте выбрать другой фильтр или очистить поиск.'
          : 'Перетащите файл, изображение или текст прямо сюда либо к правому краю экрана (Alt + S).',
      );

  return (
    heading(
      'shelf',
      'Умный буфер обмена и пересадочный узел между приложениями. Хранит до 30 последних объектов.',
      actions,
    ) +
    `<form data-anform="shelf" class="an-shelf-composer">
      <textarea name="text" required placeholder="Вставьте ссылку, #цвет, фрагмент кода или заметку — либо перетащите файл из Проводника…"></textarea>
      <div class="an-line">
        <span class="an-sub">${icon('sparkles')}<span>Тяните карточки с Полки прямо в окна Блокнота, Планов, Агента, Студии кода или на значки Dock</span></span>
        <button class="an-btn an-btn-primary">${icon('plus')}<span>На Полку</span></button>
      </div>
    </form>` +
    `<div class="an-shelf-controls an-line">
      <div class="an-tabs an-filter-bar">${filters.map(([id, lbl]) => btn('shelfFilter', lbl, id, shelfFilter === id)).join('')}</div>
      <label class="an-search-box">${icon('search')}<input type="search" data-shelf-search placeholder="Поиск на Полке…" value="${esc(shelfQuery)}" aria-label="Поиск на Полке"></label>
    </div>` +
    cardsHtml
  );
}

export function setShelfQuery(value) {
  shelfQuery = String(value ?? '');
}

export function shelfForm(form) {
  add(form.elements.text.value);
  form.reset();
}

export async function shelfAction(a, v) {
  if (a === 'shelfFilter') {
    shelfFilter = v;
    api.refresh('shelf');
    return;
  }
  if (a === 'clipboard') {
    const text = await navigator.clipboard.readText();
    if (!text.trim()) throw Error('Буфер обмена пуст');
    add(text);
    api.toast('Добавлено из буфера');
    return;
  }
  if (a === 'history') {
    db().clipHistory = !db().clipHistory;
    save('shelf', db().clipHistory ? 'Автозахват копирования включён' : 'Автозахват отключён');
    return;
  }
  if (a === 'clearShelf') {
    if (!confirm('Очистить незакреплённые объекты с Полки?')) return;
    db().shelf = db().shelf.filter((x) => x.pinned);
    save('shelf', 'Полка очищена');
    return;
  }
  const x = db().shelf.find((item) => item.id === v);
  if (!x) return;
  if (a === 'pinItem') {
    x.pinned = !x.pinned;
    save('shelf');
    return;
  }
  if (a === 'remove') {
    db().shelf = db().shelf.filter((y) => y !== x);
    save('shelf');
    return;
  }
  if (a === 'copy') {
    await navigator.clipboard.writeText(x.text || fileById(x.file)?.content || fileById(x.file)?.name || '');
    api.toast('Скопировано в буфер');
    return;
  }
  send(a, x);
}

function send(dest, x) {
  const f = fileById(x.file),
    text = x.text || f?.content || f?.name;
  if (!text) return;
  if (dest === 'shelf') {
    add(x.text, x.file);
    return;
  }
  if (dest === 'browser') {
    if (/^https?:\/\//i.test(text.trim())) api.open('browser', { url: text.trim() });
    else api.open('browser', { url: 'https://duckduckgo.com/?q=' + encodeURIComponent(text.trim()) });
    return;
  }
  if (dest === 'notes') {
    const n = api.fs.createNote(f?.name || 'С Полки', f?.src ? '' : text);
    if (f?.src) {
      n.imageId = f.id;
      api.persist();
    }
    api.open('notes', { noteId: n.id });
    return;
  }
  if (dest === 'tasks') return task(text);
  if (dest === 'paint') {
    if (f?.src) return api.open('paint', { fileId: f.id });
    if (/^https?:\/\//i.test(text)) return paintUrl(text);
    return api.toast('Для Альбома выберите изображение или прямую ссылку на него');
  }
  if (dest === 'ide') return api.open('ide', { snippet: text });
  if (dest === 'agent') {
    if (f) {
      ui.agent.attachments ||= [];
      if (!ui.agent.attachments.includes(f.id)) ui.agent.attachments.push(f.id);
    }
    api.open('agent');
    api.refresh('agent');
    const el = document.querySelector('.agent-composer textarea');
    if (el && !f) {
      el.value = text;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    return;
  }
  if (f) api.openFile(f.id);
  else if (text) api.toast('Этот фрагмент можно перенести в Блокнот, Планы, Студию кода или к Агенту');
}

async function paintUrl(text) {
  try {
    const url = new URL(text);
    if (!['http:', 'https:'].includes(url.protocol)) throw Error();
    const response = await fetch(url, {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok || Number(response.headers.get('content-length')) > 4e6) throw Error();
    const blob = await response.blob();
    if (blob.size > 4e6 || !/^image\/(png|jpeg|webp|gif)$/.test(blob.type)) throw Error();
    const img = await createImageBitmap(blob);
    const canvas = document.createElement('canvas'),
      scale = Math.min(1, 2400 / Math.max(img.width, img.height));
    canvas.width = img.width * scale;
    canvas.height = img.height * scale;
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    img.close();
    const file = api.fs.importFile(
      { name: 'Из Браузера ' + Date.now() + '.webp', src: canvas.toDataURL('image/webp', 0.94), type: 'image' },
      'pictures',
    );
    api.open('paint', { fileId: file.id });
  } catch {
    api.toast('Нужна прямая ссылка на доступное изображение до 4 МБ. Сайт может запрещать загрузку.');
  }
}

function getDrag(dt) {
  try {
    if (dt.types.includes(shelfMime)) return db().shelf.filter((x) => x.id === dt.getData(shelfMime));
    if (dt.types.includes(fileMime)) return JSON.parse(dt.getData(fileMime)).map((file) => ({ file, text: '' }));
    return [{ text: dt.getData('text/plain') }];
  } catch {
    return [];
  }
}

function wireTransfers() {
  const edge = document.createElement('div');
  edge.className = 'an-edge';
  edge.innerHTML = `${icon('explorer')}<b>На Полку</b><small>Отпустите здесь</small>`;
  document.getElementById('desktop').append(edge);
  const target = (e) => {
    const el = targetEl(e);
    if (!el) return null;
    return el.closest('.an-edge')
      ? 'shelf'
      : el.closest('[data-dock-app]')?.dataset.dockApp ||
        el.closest('.window-shelf,.window-notes,.window-agent,.window-ide,.window-paint')?.dataset.app;
  };
  const canDrop = (e) => [fileMime, shelfMime, 'text/plain'].some((t) => e.dataTransfer.types.includes(t));
  document.addEventListener(
    'dragstart',
    (e) => {
      const d = e.dataTransfer,
        t = targetEl(e)?.closest(
          '[data-an-item],[data-action="gallery-select"],[data-action="gallery-pick"],[data-action="calendar-event-edit"]',
        );
      if (!t) return;
      const k = t.dataset;
      if (k.anItem) d.setData(shelfMime, k.anItem);
      else if (k.action === 'calendar-event-edit') d.setData('application/x-kos-event', k.id);
      else d.setData(fileMime, JSON.stringify([imageFiles()[+k.id]?.id]));
    },
    true,
  );
  document.addEventListener(
    'dragover',
    (e) => {
      if (e.dataTransfer.types.includes('application/x-kos-event')) {
        e.preventDefault();
        return;
      }
      if (!canDrop(e)) return;
      edge.classList.toggle('show', e.clientX > innerWidth - 116);
      edge.classList.toggle('hot', Boolean(targetEl(e)?.closest('.an-edge')));
      if (target(e)) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      }
    },
    true,
  );
  document.addEventListener('dragend', () => {
    edge.classList.remove('show', 'hot');
  });
  document.addEventListener(
    'drop',
    (e) => {
      edge.classList.remove('show', 'hot');
      const ev = api.state.events.find((x) => x.id === e.dataTransfer.getData('application/x-kos-event'));
      if (ev && !targetEl(e)?.closest('.window')) {
        e.preventDefault();
        const f = api.fs.createNote(ev.title, ev.date + ' ' + ev.time + '\n' + ev.title);
        api.state.settings.desktopFiles.push(f.fileId);
        api.desktop();
        api.persist();
        return;
      }
      const dest = target(e);
      if (!dest || !canDrop(e)) return;
      if (
        targetEl(e)?.closest('input,textarea') &&
        !e.dataTransfer.types.includes(fileMime) &&
        !e.dataTransfer.types.includes(shelfMime)
      )
        return;
      e.preventDefault();
      e.stopImmediatePropagation();
      getDrag(e.dataTransfer).forEach((x) => send(dest, x));
      if (dest === 'shelf') api.open('shelf');
    },
    true,
  );
  document.addEventListener('copy', (e) => {
    if (!db().clipHistory || e.target?.type === 'password') return;
    const t = selection();
    if (t) add(t);
  });
}

function selection() {
  const el = document.activeElement;
  return el?.matches('textarea,input:not([type=password])')
    ? el.value.slice(el.selectionStart, el.selectionEnd)
    : String(getSelection());
}

function modal(title, html) {
  const el = document.createElement('dialog');
  const hid = 'an-m-' + uid().slice(0, 8);
  el.className = 'an an-modal';
  el.setAttribute('closedby', 'any');
  el.setAttribute('aria-labelledby', hid);
  el.innerHTML = `<div class="an-modal-head"><h1 id="${hid}">${esc(title)}</h1><form method="dialog"><button class="an-btn" autofocus aria-label="Закрыть">${icon('close')}<span>Закрыть</span></button></form></div><div class="an-modal-body">${html}</div>`;
  document.getElementById('desktop').append(el);
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const outside = (ev) => {
      const r = el.getBoundingClientRect();
      return ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
    };
    let pressed = false;
    el.addEventListener('pointerdown', (ev) => {
      pressed = outside(ev);
    });
    el.addEventListener('pointerup', (ev) => {
      if (pressed && outside(ev)) el.close();
    });
  }
  el.onclose = () => el.remove();
  el.showModal();
  return el;
}

function fileKeys(e) {
  const files = local.files.selected.map(fileById).filter(Boolean);
  if (!files.length) return;
  if (e.code === 'Space' && !e.ctrlKey) {
    const f = files[0];
    e.preventDefault();
    e.stopImmediatePropagation();
    const meta = [
      f.version ? chip('KNFS 2 · v' + f.version, 'accent') : chip('KNFS 2'),
      f.readonly ? chip('Только чтение', 'warn') : '',
      ...(f.tags || []).map((t) => chip('#' + t)),
    ]
      .filter(Boolean)
      .join('');
    const el = modal(
      f.name,
      `<div class="an-flex an-meta-chips">${meta}</div>${safeImage(f.src) ? `<img src="${esc(f.src)}" alt="">` : `<pre>${esc(f.content || (f.type === 'folder' ? 'Папка KNFS 2' : 'Пустой файл'))}</pre>`}<div class="an-flex">${btn('shelf', 'На Полку', '', false, { glyph: 'explorer', variant: 'primary' })}${COLOR_TAGS.map((n, i) => `<button type="button" class="an-btn an-mark-btn" data-an="mark" data-value="${i}" aria-pressed="${(f.colorTag || 0) === i}">${i ? `<i class="an-dot" style="background:${COLOR_HEX[i]}"></i>` : ''}<span>${n || 'Без метки'}</span></button>`).join('')}</div>`,
    );
    el.onclick = (ev) => {
      const b = targetEl(ev)?.closest('[data-an]');
      if (!b) return;
      for (const x of files)
        if (b.dataset.an === 'shelf') add('', x.id);
        else api.fs.setMeta(x.id, { colorTag: +b.dataset.value });
      el.close();
      save('files');
    };
  }
  if (e.key === 'F2' && files.length > 1) {
    e.preventDefault();
    e.stopImmediatePropagation();
    const base = prompt('Общее имя файлов. К имени добавится номер.');
    if (!base?.trim() || /[\\/]/.test(base)) return;
    try {
      files.forEach((f, i) =>
        api.fs.move(
          f.id,
          api.fs.path(f.parent) + '/' + base.trim() + ' ' + (i + 1) + (f.name.match(/\.[^.]+$/)?.[0] || ''),
        ),
      );
    } catch (err) {
      api.toast(err.message);
    }
    save('files');
  }
}

function hoverDock() {
  const peek = document.createElement('div');
  peek.className = 'an-peek';
  peek.hidden = true;
  document.getElementById('desktop').append(peek);
  let delay;
  document.getElementById('dock').addEventListener('pointerover', (e) => {
    const b = targetEl(e)?.closest('[data-dock-app]');
    if (!b) return;
    clearTimeout(delay);
    delay = setTimeout(() => {
      if (!b.isConnected) return;
      const own = [...windows].filter(([, w]) => w.app === b.dataset.dockApp);
      if (!own.length) return;
      const r = b.getBoundingClientRect();
      peek.replaceChildren();
      for (const [id, w] of own) {
        const thumb = document.createElement('button');
        thumb.type = 'button';
        const titleRow = document.createElement('strong');
        titleRow.className = 'an-peek-title';
        titleRow.innerHTML = `${icon(apps[w.app].icon)}<span>${esc(w.el.getAttribute('aria-label'))}</span>`;
        thumb.append(titleRow);
        const art = document.createElement('span');
        art.className = 'an-thumb';
        const content = w.el.querySelector('.app-content');
        if (
          !['capture', 'agent', 'journal', 'moments', 'notes', 'shelf'].includes(w.app) &&
          content.querySelectorAll('*').length < 1600
        ) {
          const copy = content.cloneNode(true);
          copy.querySelectorAll('iframe,video,audio,object,embed,script,form').forEach((el) => el.remove());
          copy.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
          const width = content.offsetWidth || 640,
            height = content.offsetHeight || 400;
          copy.inert = true;
          copy.style.cssText = `width:${width}px;height:${height}px;transform-origin:top left;transform:scale(${Math.min(156 / width, 90 / height)});pointer-events:none`;
          art.append(copy);
        } else art.innerHTML = icon(apps[w.app].icon);
        thumb.append(art);
        thumb.onclick = () => {
          focusWindow(id);
          peek.hidden = true;
        };
        peek.append(thumb);
      }
      peek.hidden = false;
      const s = api.state.settings.dockPosition,
        z =
          document.getElementById('desktop').getBoundingClientRect().width /
          document.getElementById('desktop').offsetWidth;
      const x = s === 'left' ? r.right / z + 6 : s === 'right' ? r.left / z - peek.offsetWidth - 6 : r.left / z - 56;
      const y =
        s === 'top'
          ? r.bottom / z + 6
          : s === 'left' || s === 'right'
            ? r.top / z - 40
            : r.top / z - peek.offsetHeight - 8;
      peek.style.left = Math.max(6, Math.min(innerWidth / z - peek.offsetWidth - 6, x)) + 'px';
      peek.style.top = Math.max(6, Math.min(innerHeight / z - peek.offsetHeight - 6, y)) + 'px';
    }, 480);
  });
  let hide;
  document.addEventListener('pointermove', (e) => {
    if (targetEl(e)?.closest('#dock,.an-peek')) {
      clearTimeout(hide);
      hide = null;
      return;
    }
    clearTimeout(delay);
    if (!hide && !peek.hidden)
      hide = setTimeout(() => {
        peek.hidden = true;
        peek.replaceChildren();
        hide = null;
      }, 180);
  });
}

export function wireShell() {
  registerSearch(search);
  const surface = document.getElementById('desktop');
  document.addEventListener(
    'pointermove',
    (event) => {
      if (surface.classList.contains('an-loupe'))
        surface.style.transformOrigin = `${(event.clientX / innerWidth) * 100}% ${(event.clientY / innerHeight) * 100}%`;
    },
    { passive: true },
  );
  wireTransfers();
  hoverDock();
  document.addEventListener('kos-closing', (e) => {
    if (!switching) {
      closed.unshift([e.detail, windowSnapshot()[e.detail]]);
      closed.length = Math.min(closed.length, 12);
    }
  });
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') surface.classList.remove('an-loupe');
      if (document.querySelector('.lock-screen,dialog[open]')) return;
      const key = e.code.replace('Key', ''),
        custom = db().shortcuts[key];
      if (e.ctrlKey && e.altKey && custom) {
        e.preventDefault();
        e.stopImmediatePropagation();
        api.open(custom);
        return;
      }
      if (e.ctrlKey && e.shiftKey && e.code === 'KeyT' && closed.length) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const [id, s] = closed.shift();
        if (!windows.has(id)) restoreWindowState(id, s);
        api.open(id.split('~')[0], { winId: id });
        return;
      }
      if (e.altKey && e.code === 'KeyS') {
        e.preventDefault();
        api.open('shelf');
        return;
      }
      if (e.ctrlKey && e.shiftKey && e.code === 'KeyM') {
        e.preventDefault();
        api.open('museum');
        return;
      }
      if (e.ctrlKey && e.shiftKey && e.code === 'KeyL') {
        e.preventDefault();
        document.getElementById('desktop').classList.toggle('an-loupe');
        return;
      }
      if (e.ctrlKey && e.shiftKey && e.code === 'KeyD' && selection()) {
        e.preventDefault();
        task(selection());
        return;
      }
      if (
        windows.get(focused)?.app === 'files' &&
        !overlay &&
        !targetEl(e)?.closest('input,textarea,[contenteditable]')
      )
        fileKeys(e);
    },
    true,
  );
  document.addEventListener('input', (e) => {
    const id = targetEl(e)?.dataset?.winAlpha;
    if (!id) return;
    const w = windows.get(id);
    if (w?.el) w.el.style.opacity = e.target.value / 100;
  });
  document.addEventListener('dblclick', (e) => {
    if (targetEl(e)?.closest('[data-release-version],.version-badge,.window-about')) {
      api.open('museum', { page: 'collection' });
      const logos = document.querySelectorAll('.an-museum .an-emblem-pair img');
      logos.forEach((el, i) =>
        el.animate(
          [
            { opacity: 0, transform: 'scale(.2)' },
            { opacity: 1, transform: 'scale(1)' },
          ],
          { duration: 540, delay: i * 420 },
        ),
      );
    }
  });
  document.addEventListener('click', (e) => {
    const b = targetEl(e)?.closest('button');
    if (!b) return;
    const k = b.dataset;
    if (k.imageToPaint) {
      const urlInput = b.closest('form')?.querySelector('[name=url]');
      if (urlInput) paintUrl(urlInput.value);
    }
    if (k.pinwin) {
      windows.get(k.pinwin)?.el?.classList.toggle('an-pinned');
      closeOverlay();
    }
    if (k.anCommand) {
      closeOverlay();
      Promise.resolve(commands[+k.anCommand]?.()).catch((err) => api.toast(err.message));
    }
    if (k.anFolder) {
      const f = db().folders.find((x) => x.id === k.anFolder);
      if (!f) return;
      const el = modal(f.name, `<div class="an-flex">${f.apps.map((id) => open(id)).join('')}</div>`);
      el.onclick = (ev) => {
        if (targetEl(ev)?.closest('[data-open]')) el.close();
      };
    }
    if (k.snooze) {
      const note = api.state.notifications.find((x) => x.at === +k.snooze);
      if (note) {
        db().snooze.push({ id: uid(), message: note.message, at: Date.now() + 600000 });
        api.state.notifications = api.state.notifications.filter((x) => x !== note);
        save();
        closeOverlay();
        showNotifications();
      }
    }
    if (k.noteTone) {
      const tones = db().tones,
        id = k.noteTone;
      if (!Object.hasOwn(apps, id) && id !== 'system') return;
      const next = { tick: 'drop', drop: 'whoosh', whoosh: '' }[tones[id]] ?? 'tick';
      tones[id] = next;
      api.persist();
      closeOverlay();
      showNotifications();
      if (next) import('../system/effects.js').then((m) => m.sound(next));
    }
    if (k.mute) {
      const d = db();
      d.muted = d.muted.includes(k.mute) ? d.muted.filter((x) => x !== k.mute) : [...d.muted, k.mute];
      save();
      closeOverlay();
      showNotifications();
    }
    if (k.pip)
      document
        .querySelector('.window-capture video')
        ?.requestPictureInPicture?.()
        .catch((err) => api.toast(err.message));
  });
  document.addEventListener('change', (e) => {
    const dnd = targetEl(e)?.dataset?.dnd;
    if (['from', 'to'].includes(dnd)) {
      db()[dnd] = e.target.value;
      api.persist();
    }
  });
}
