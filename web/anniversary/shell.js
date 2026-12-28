import { api, local, windowSnapshot, restoreWindowState } from '../apps/shared.js';
import { ui } from '../apps/extras-shared.js';
import { imageFiles } from '../apps/gallery.js';
import { apps, esc, icon } from '../ui/icons.js';
import { calculate, convert, UNITS } from '../apps/calculator.js';
import { SCHEMA } from '../core/settings-schema.js';
import { closeOverlay, registerSearch, showNotifications, overlay } from '../system/overlays.js';
import { windows, focused, showDesktop, focusWindow, arrangeWindows } from '../system/window-manager.js';
import { db, btn, row, field, uid, save, open, heading, day, task, fileById, safeImage } from './common.js';
import { switching } from './spaces.js';
const closed = [],
  commands = [];
const fileMime = 'application/x-karrenta-file',
  shelfMime = 'application/x-kos-shelf';
function search(text) {
  commands.length = 0;
  let html = '';
  const action = (title, desc, run) => {
    const i = commands.push(run) - 1;
    html += `<button class="search-result" data-an-command="${i}">${icon('spark')}<span><b>${esc(title)}</b><small>${esc(desc)}</small></span></button>`;
  };
  const q = text.toLowerCase(),
    s = api.state;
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
  d.shelf = d.shelf.filter((x) => (file ? x.file !== file : x.text !== text));
  d.shelf.unshift({ id: uid(), text: text.slice(0, 48000), file });
  d.shelf.length = Math.min(30, d.shelf.length);
  save('shelf');
}
export function shelf() {
  const d = db();
  return (
    heading(
      'shelf',
      'Перетащите файл или выделенный текст к правому краю экрана. На Полке остаются 30 последних объектов.',
    ) +
    `<form data-anform="shelf"><textarea name="text" required placeholder="Ссылка, цвет, фрагмент кода или текст"></textarea><div class="an-flex"><button>На Полку</button>${btn('clipboard', 'Вставить из буфера')}${btn('history', d.clipHistory ? 'Остановить историю' : 'Запоминать копирование в KOS')}</div></form>` +
    d.shelf
      .map((x) => {
        const f = fileById(x.file),
          body = x.text || f?.name || 'Файл удалён';
        return row(
          `<div draggable="true" data-an-item="${esc(x.id)}">${safeImage(f?.src) ? `<img class="an-photo" src="${esc(f.src)}" alt="">` : ''}${esc(body.slice(0, 160))}</div>`,
          ['notes', 'tasks', 'agent', f?.src ? 'paint' : 'ide']
            .map((id) => btn(id, apps[id].title, x.id))
            .join('') +
            btn('copy', 'Копировать', x.id) +
            btn('remove', '×', x.id),
        );
      })
      .join('')
  );
}
export function shelfForm(form) {
  add(form.elements.text.value);
  form.reset();
}
export async function shelfAction(a, v) {
  if (a === 'clipboard') {
    add(await navigator.clipboard.readText());
    return;
  }
  if (a === 'history') {
    db().clipHistory = !db().clipHistory;
    save('shelf');
    return;
  }
  const x = db().shelf.find((x) => x.id === v);
  if (a === 'remove') {
    db().shelf = db().shelf.filter((y) => y !== x);
    save('shelf');
    return;
  }
  if (a === 'copy') {
    await navigator.clipboard.writeText(x.text || fileById(x.file)?.content || fileById(x.file)?.name || '');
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
  edge.textContent = 'На Полку';
  document.getElementById('desktop').append(edge);
  const target = (e) =>
    e.target.closest('.an-edge')
      ? 'shelf'
      : e.target.closest('[data-dock-app]')?.dataset.dockApp ||
        e.target.closest('.window-shelf,.window-notes,.window-agent,.window-ide,.window-paint')?.dataset.app;
  const canDrop = (e) => [fileMime, shelfMime, 'text/plain'].some((t) => e.dataTransfer.types.includes(t));
  document.addEventListener(
    'dragstart',
    (e) => {
      const d = e.dataTransfer,
        t = e.target.closest(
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
      edge.classList.toggle('show', e.clientX > innerWidth - 108);
      if (target(e)) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      }
    },
    true,
  );
  document.addEventListener('dragend', () => edge.classList.remove('show'));
  document.addEventListener(
    'drop',
    (e) => {
      edge.classList.remove('show');
      const ev = api.state.events.find((x) => x.id === e.dataTransfer.getData('application/x-kos-event'));
      if (ev && !e.target.closest('.window')) {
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
        e.target.closest('input,textarea') &&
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
    if (!db().clipHistory || e.target.type === 'password') return;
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
function modal(html) {
  const el = document.createElement('dialog');
  el.className = 'an an-modal';
  el.innerHTML = html + '<form method="dialog"><button>Закрыть</button></form>';
  document.getElementById('desktop').append(el);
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
    const el = modal(
      `<h2>${esc(f.name)}</h2>${safeImage(f.src) ? `<img src="${esc(f.src)}" alt="">` : `<pre>${esc(f.content || 'Папка')}</pre>`}<div class="an-flex">${btn('shelf', 'На Полку')}${['Нет', 'Красный', 'Зелёный', 'Синий'].map((n, i) => btn('mark', n, i)).join('')}</div>`,
    );
    el.onclick = (ev) => {
      const b = ev.target.closest('[data-an]');
      if (!b) return;
      for (const x of files)
        if (b.dataset.an === 'shelf') add('', x.id);
        else x.colorTag = +b.dataset.value;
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
  document.getElementById('desktop').append(peek);
  let delay;
  document.getElementById('dock').addEventListener('pointerover', (e) => {
    const b = e.target.closest('[data-dock-app]');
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
        thumb.textContent = w.el.getAttribute('aria-label');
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
          copy.style.cssText = `width:${width}px;height:${height}px;transform-origin:top left;transform:scale(${Math.min(144 / width, 82 / height)});pointer-events:none`;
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
      const x = s === 'left' ? r.right / z : s === 'right' ? r.left / z - peek.offsetWidth : r.left / z - 60;
      const y =
        s === 'top'
          ? r.bottom / z
          : s === 'left' || s === 'right'
            ? r.top / z - 40
            : r.top / z - peek.offsetHeight;
      peek.hidden = false;
      peek.style.left = Math.max(4, Math.min(innerWidth / z - peek.offsetWidth - 5, x)) + 'px';
      peek.style.top = Math.max(4, Math.min(innerHeight / z - peek.offsetHeight - 4, y)) + 'px';
    }, 540);
  });
  let hide;
  document.addEventListener('pointermove', (e) => {
    if (e.target.closest('#dock,.an-peek')) {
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
        !e.target.closest('input,textarea,[contenteditable]')
      )
        fileKeys(e);
    },
    true,
  );
  document.addEventListener('input', (e) => {
    if (e.target.dataset.winAlpha) windows.get(e.target.dataset.winAlpha).el.style.opacity = e.target.value / 100;
  });
  document.addEventListener('dblclick', (e) => {
    if (e.target.closest('[data-release-version],.version-badge,.window-about')) {
      api.open('museum', { page: 'collection' });
      const logos = document.querySelectorAll('.an-museum .an-line img');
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
    const b = e.target.closest('button');
    if (!b) return;
    const k = b.dataset;
    if (k.imageToPaint) paintUrl(b.closest('form').querySelector('[name=url]').value);
    if (k.pinwin) {
      windows.get(k.pinwin)?.el.classList.toggle('an-pinned');
      closeOverlay();
    }
    if (k.anCommand) {
      closeOverlay();
      Promise.resolve(commands[+k.anCommand]?.()).catch((err) => api.toast(err.message));
    }
    if (k.anFolder) {
      const f = db().folders.find((x) => x.id === k.anFolder),
        el = modal(`<h2>${esc(f.name)}</h2><div class="an-flex">${f.apps.map((id) => open(id)).join('')}</div>`);
      el.onclick = () => el.close();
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
    if (['from', 'to'].includes(e.target.dataset.dnd)) {
      db()[e.target.dataset.dnd] = e.target.value;
      api.persist();
    }
  });
}
