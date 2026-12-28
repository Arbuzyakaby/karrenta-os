import { api, download } from '../apps/shared.js';
import { esc, icon } from '../ui/icons.js';
import { localeTag } from '../core/i18n.js';
import {
  db,
  btn,
  row,
  field,
  card,
  empty,
  chip,
  uid,
  save,
  open,
  heading,
  stamp,
  day,
  formatBytes,
} from './common.js';
import { sound } from '../system/effects.js';

let recorder,
  clip,
  stream,
  preview,
  recStart = 0,
  watch = 0,
  started = 0,
  laps = [],
  zoom = 1,
  pan = { x: 40, y: 40 },
  link = '',
  stickColor = 0,
  zipFiles = [];

const STICK_COLORS = [
  ['#ffe399', 'Солнечный'],
  ['#a6efe3', 'Мятный'],
  ['#f7c4c6', 'Коралл'],
  ['#c7cafa', 'Лаванда'],
];

const elapsed = () => Math.floor((watch + (started ? Date.now() - started : 0)) / 1000);
const duration = (t) =>
  [Math.floor(t / 3600), Math.floor(t / 60) % 60, t % 60].map((x) => String(x).padStart(2, '0')).join(':');
const time = (tz, now = new Date()) => now.toLocaleTimeString(localeTag(), { timeZone: tz, hour12: false });
const isDayInZone = (tz, now = new Date()) => {
  const h = Number(now.toLocaleTimeString('en-US', { timeZone: tz, hour12: false, hour: '2-digit' }));
  return h >= 6 && h < 20;
};

export function clocks() {
  const d = db();
  const zones = [
    ['Минск', 'Europe/Minsk', 'UTC+3'],
    ['Лондон', 'Europe/London', 'UTC+0'],
    ['Токио', 'Asia/Tokyo', 'UTC+9'],
    ['Нью-Йорк', 'America/New_York', 'UTC−5'],
  ];
  return (
    heading('clocks', 'Мировое время, секундомер с кругами, быстрые таймеры и будильники.') +
    `<div class="an-world">${zones
      .map(([n, z, off]) => {
        const dayNow = isDayInZone(z);
        return `<div class="an-world-card"><div class="an-world-top"><span>${esc(n)}</span><span class="an-world-zone">${icon(dayNow ? 'sun' : 'moon')}<small>${off}</small></span></div><b data-zone="${z}">${time(z)}</b></div>`;
      })
      .join('')}</div>` +
    card(
      'Секундомер',
      `<div class="an-stopwatch">
        <strong class="an-numbers an-watch-face" data-watch>${duration(elapsed())}</strong>
        <div class="an-flex">
          ${btn('watch', started ? 'Пауза' : 'Старт', '', Boolean(started), { glyph: started ? 'pause' : 'play', variant: 'primary' })}
          ${btn('lap', 'Круг', '', false, { glyph: 'clock' })}
          ${btn('reset', 'Сброс', '', false, { glyph: 'refresh' })}
        </div>
      </div>` +
        (laps.length
          ? `<div class="an-laps">${laps
              .map((t, i) => `<div class="an-lap"><span>Круг #${laps.length - i}</span><b>${duration(t)}</b></div>`)
              .join('')}</div>`
          : ''),
    ) +
    card(
      'Таймеры и будильники',
      `<div class="an-flex an-presets">
        <span class="an-sub">Быстро:</span>
        ${[1, 5, 15, 25].map((m) => btn('quickTimer', `+${m} мин`, String(m), false, { glyph: 'timer' })).join('')}
      </div>
      <form data-anform="timer" class="an-subform">
        <div class="an-flex">
          <input name="name" placeholder="Название таймера или будильника" maxlength="60" class="an-grow">
          ${field('Минуты', '<input name="min" type="number" step="0.5" min="0.01" max="1440" placeholder="5">')}
          ${field('Будильник', '<input type="time" name="alarm">')}
          <button class="an-btn an-btn-primary">${icon('plus')}<span>Добавить</span></button>
        </div>
      </form>` +
        (d.alarms.length
          ? d.alarms
              .map((x) =>
                row(
                  `<div class="an-file-meta">${icon('bell')}<div><b>${esc(x.name)}</b><small>${stamp(x.at)}</small></div></div>`,
                  `<b class="an-countdown" data-until="${Number(x.at)}"></b>` +
                    btn('cancel', 'Отменить', x.id, false, { glyph: 'close', variant: 'danger' }),
                ),
              )
              .join('')
          : empty('timer', 'Активных таймеров нет', 'Выберите быстрый пресет выше или задайте точное время.')),
    )
  );
}

export function tick() {
  const now = Date.now(),
    d = db();
  document.querySelectorAll('[data-zone]').forEach((el) => (el.textContent = time(el.dataset.zone)));
  document.querySelectorAll('[data-watch]').forEach((el) => (el.textContent = duration(elapsed())));
  document
    .querySelectorAll('[data-rec-time]')
    .forEach((el) => (el.textContent = duration(Math.max(0, Math.floor((now - recStart) / 1000)))));
  document
    .querySelectorAll('[data-until]')
    .forEach((el) => (el.textContent = duration(Math.max(0, Math.ceil((el.dataset.until - now) / 1000)))));
  for (const a of d.alarms.filter((x) => x.at <= now)) {
    d.alarms = d.alarms.filter((x) => x.id !== a.id);
    save('clocks', a.name);
    if (!api.state.settings.dnd) sound('tick');
  }
  for (const x of d.capsules)
    if (!x.notified && x.date <= now) {
      x.notified = true;
      save('moments', 'Пора открыть капсулу «' + x.title + '»');
    }
  for (const x of d.snooze.filter((x) => x.at <= now)) {
    d.snooze = d.snooze.filter((y) => y.id !== x.id);
    api.toast(x.message);
  }
}

export function capture() {
  const recording = recorder?.state === 'recording';
  return (
    heading(
      'capture',
      'Диктофон, запись экрана и мгновенные снимки прямо в браузере. Доступ запрашивается только по нажатию.',
      open('paint', 'Редактор снимков'),
    ) +
    (recording
      ? `<div class="an-rec-banner"><span class="an-rec-dot"></span><b>Идёт запись</b><strong class="an-numbers" data-rec-time>${duration(Math.max(0, Math.floor((Date.now() - recStart) / 1000)))}</strong>${btn('stop', 'Остановить запись', '', true, { glyph: 'pause', variant: 'danger' })}</div>`
      : `<div class="an-capture-grid">
          <button type="button" class="an-capture-tile" data-an="audio">${icon('music')}<b>Диктофон</b><small>Запись звука с микрофона в WebM</small></button>
          <button type="button" class="an-capture-tile" data-an="screen">${icon('display')}<b>Запись экрана</b><small>Видео окна или всего экрана</small></button>
          <button type="button" class="an-capture-tile" data-an="shot">${icon('photo')}<b>Снимок экрана</b><small>Сохранить в KNFS 2 и открыть в Альбоме</small></button>
        </div>`) +
    (clip
      ? card(
          'Готовая запись',
          `<${clip.type.startsWith('audio') ? 'audio' : 'video'} controls src="${preview}"></${clip.type.startsWith('audio') ? 'audio' : 'video'}>
          <div class="an-flex">
            ${btn('download', 'Скачать запись', '', false, { glyph: 'download', variant: 'primary' })}
            ${clip.type.startsWith('video') && document.pictureInPictureEnabled ? '<button type="button" class="an-btn" data-pip="1">' + icon('external') + '<span>Картинка в картинке</span></button>' : ''}
            ${chip(formatBytes(clip.size))}
          </div>`,
        )
      : '')
  );
}

let generation = 0;
function releaseStream() {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
}

export function stopCapture() {
  generation++;
  if (recorder?.state === 'recording') recorder.stop();
  releaseStream();
  if (preview) URL.revokeObjectURL(preview);
  clip = null;
  preview = null;
  recStart = 0;
}

async function record(mode) {
  if (mode === 'stop') {
    if (recorder?.state === 'recording') recorder.stop();
    return;
  }
  if (mode === 'download') {
    download('Karrenta-' + Date.now() + (clip.type.includes('mp4') ? '.mp4' : '.webm'), clip, clip.type);
    return;
  }
  if (!navigator.mediaDevices) throw Error('Для записи нужен localhost или HTTPS');
  const g = ++generation;
  const source =
    mode === 'audio'
      ? await navigator.mediaDevices.getUserMedia({ audio: true })
      : await navigator.mediaDevices.getDisplayMedia({ video: true });
  if (g !== generation) {
    source.getTracks().forEach((t) => t.stop());
    return;
  }
  stream = source;
  try {
    if (mode === 'shot') {
      const video = document.createElement('video');
      video.srcObject = source;
      video.muted = true;
      await video.play();
      if (g !== generation) return;
      const c = document.createElement('canvas');
      c.width = video.videoWidth;
      c.height = video.videoHeight;
      c.getContext('2d').drawImage(video, 0, 0);
      releaseStream();
      const f = api.fs.importFile(
        { name: 'Снимок ' + Date.now() + '.webp', type: 'image', src: c.toDataURL('image/webp', 0.94) },
        'pictures',
      );
      api.open('paint', { fileId: f.id });
      return;
    }
    const chunks = [],
      r = (recorder = new MediaRecorder(source));
    r.ondataavailable = (e) => chunks.push(e.data);
    r.onstop = () => {
      if (g !== generation) return;
      releaseStream();
      if (preview) URL.revokeObjectURL(preview);
      clip = new Blob(chunks, { type: r.mimeType });
      preview = URL.createObjectURL(clip);
      recStart = 0;
      api.refresh('capture');
    };
    source.getTracks()[0].onended = () => {
      if (r.state === 'recording') r.stop();
    };
    recStart = Date.now();
    r.start(1000);
    api.refresh('capture');
  } catch (e) {
    releaseStream();
    throw e;
  }
}

export function archive() {
  const docs = api.state.files.filter((f) => !f.deleted && f.type === 'text');
  return (
    heading('archive', 'Упаковка и распаковка ZIP целиком локально в браузере. До 200 файлов и 32 МБ.', chip('KNFS 2 совместим')) +
    `<div class="an-grid-2">
      <form data-anform="zip">
        <h3>${icon('upload')} Создать архив ZIP</h3>
        ${field('Файлы с компьютера', '<input type="file" name="files" multiple>')}
        <details class="an-details" open><summary>Документы KNFS 2 (${docs.length})</summary>
          <div class="an-doc-list">${
            docs
              .map(
                (f) =>
                  `<label class="an-check"><input type="checkbox" name="doc" value="${esc(f.id)}"><span>${esc(f.name)}</span><small>${formatBytes((f.content || '').length)}</small></label>`,
              )
              .join('') || '<small>Текстовых документов нет</small>'
          }</div>
        </details>
        <button class="an-btn an-btn-primary">${icon('download')}<span>Создать и скачать ZIP</span></button>
      </form>
      <section class="an-box">
        <div class="an-box-head"><h2>${icon('folder')} Распаковать ZIP</h2>${zipFiles.length ? chip(`Файлов: ${zipFiles.length}`) : ''}</div>
        ${field('Выберите архив .zip', '<input type="file" name="unzip" accept=".zip">')}
        <progress hidden class="an-progress"></progress>
        <div class="an-zip-list">${
          zipFiles.length
            ? zipFiles
                .map((x, i) =>
                  row(
                    `<div class="an-file-meta">${icon('file')}<div><b>${esc(x.name)}</b><small>${formatBytes(x.data.length)}</small></div></div>`,
                    btn('importKnfs', 'В KNFS 2', i, false, { glyph: 'folderPlus' }) +
                      btn('extract', 'Скачать', i, false, { glyph: 'download' }),
                  ),
                )
                .join('')
            : empty('explorer', 'Архив не открыт', 'Выберите .zip файл, чтобы просмотреть содержимое, скачать или импортировать в KNFS 2.')
        }</div>
      </section>
    </div>`
  );
}

export async function unzip(file) {
  if (!file) return;
  if (file.size > 32e6) throw Error('Архив больше 32 МБ');
  const { Unzip, UnzipInflate } = await import('../vendor/zip.js');
  const results = [];
  let total = 0;
  const progress = document.querySelector('.an-archive progress');
  if (progress) {
    progress.hidden = false;
    progress.max = file.size;
  }
  const reader = new Unzip((entry) => {
    if (entry.name.endsWith('/')) return;
    if (results.length >= 200 || entry.originalSize > 32e6 - total) throw Error('Превышен лимит распаковки');
    const parts = [],
      x = { name: entry.name.split(/[\\/]/).pop() };
    results.push(x);
    entry.ondata = (err, bytes, last) => {
      if (err) throw err;
      if ((total += bytes.length) > 32e6) throw Error('Слишком много данных');
      parts.push(bytes);
      if (last) x.data = new Blob(parts);
    };
    entry.start();
  });
  reader.register(UnzipInflate);
  const bytes = new Uint8Array(await file.arrayBuffer());
  try {
    for (let i = 0; i < bytes.length; i += 4096) {
      if (progress && i % 1048576 === 0) {
        progress.value = i;
        await new Promise((r) => setTimeout(r, 0));
      }
      reader.push(bytes.subarray(i, i + 4096), i + 4096 >= bytes.length);
    }
  } finally {
    if (progress) progress.hidden = true;
  }
  if (!results.length || results.some((x) => !x.data)) throw Error('Архив пуст или повреждён');
  for (const x of results) x.data = new Uint8Array(await x.data.arrayBuffer());
  zipFiles = results;
  api.refresh('archive');
}

async function zip(fd) {
  const files = fd.getAll('files').filter((f) => f.size);
  for (const id of fd.getAll('doc')) {
    const f = api.state.files.find((x) => x.id === id);
    if (f) files.push(new File([f.content], f.name));
  }
  if (!files.length || files.length > 200 || files.reduce((t, f) => t + f.size, 0) > 32e6)
    throw Error('Выберите от 1 до 200 файлов общим размером до 32 МБ');
  const data = Object.create(null);
  for (const f of files) {
    let name = f.name;
    while (Object.hasOwn(data, name) || name in Object.prototype) name = '_' + name;
    data[name] = new Uint8Array(await f.arrayBuffer());
  }
  const { zipSync } = await import('../vendor/zip.js');
  download('Karrenta.zip', zipSync(data), 'application/zip');
  api.toast('Архив готов');
}

const curve = (a, b) => {
  const x1 = a.x + 100,
    y1 = a.y + 76,
    x2 = b.x + 100,
    y2 = b.y + 76;
  const cx = (x1 + x2) / 2,
    cy = (y1 + y2) / 2 - Math.min(48, Math.hypot(x2 - x1, y2 - y1) * 0.14);
  return `<path d="M${x1} ${y1} Q${cx} ${cy} ${x2} ${y2}"/>`;
};

export function board() {
  const d = db();
  return `<div class="an-board-bar an-line">
    <div class="an-flex">
      ${btn('add', 'Стикер', '', false, { glyph: 'plus', variant: 'primary' })}
      <div class="an-stick-colors" role="group" aria-label="Цвет нового стикера">${STICK_COLORS.map(
        ([hex, label], i) =>
          `<button type="button" class="an-swatch ${stickColor === i ? 'is-active' : ''}" data-an="stickColor" data-value="${i}" style="--sw:${hex}" title="${label}" aria-label="${label}" aria-pressed="${stickColor === i}"></button>`,
      ).join('')}</div>
    </div>
    <div class="an-flex">
      ${btn('out', '', '', false, { glyph: 'zoomOut', ariaLabel: 'Уменьшить' })}
      ${btn('center', Math.round(zoom * 100) + ' %')}
      ${btn('in', '', '', false, { glyph: 'zoomIn', ariaLabel: 'Увеличить' })}
      ${chip(`${d.cards.length} · связей: ${d.edges.length}`)}
    </div>
  </div>
  <div class="an-canvas"><div class="an-plane" style="transform:translate3d(${pan.x}px,${pan.y}px,0) scale(${zoom})"><svg>${d.edges
    .map(([a, b]) => [a, b].map((id) => d.cards.find((x) => x.id === id)))
    .filter((pair) => pair.every(Boolean))
    .map(([a, b]) => curve(a, b))
    .join('')}</svg>
  ${d.cards
    .map((x, i) => {
      const col = STICK_COLORS[x.color ?? i % 4][0];
      return `<div class="an-card ${link === x.id ? 'is-linking' : ''}" data-card="${esc(x.id)}" style="left:${+x.x}px;top:${+x.y}px;--paper:${col}">
        <div class="an-card-head"><span class="an-card-grip" aria-hidden="true">⋮⋮</span><div class="an-flex">${btn('link', '↗', x.id, link === x.id, { title: 'Связать со стикером' })}${btn('remove', '×', x.id, false, { title: 'Удалить стикер' })}</div></div>
        <textarea aria-label="Стикер" placeholder="Идея или заметка…">${esc(x.text)}</textarea>
      </div>`;
    })
    .join('')}</div>
  ${!d.cards.length ? '<div class="an-canvas-hint">Нажмите «+ Стикер», перетаскивайте карточки за верхнюю полосу и соединяйте их кнопкой ↗</div>' : ''}</div>`;
}

export function bindBoard(root) {
  const canvas = root.querySelector('.an-canvas');
  if (!canvas) return;
  canvas.onpointerdown = (e) => {
    if (e.target.closest('button,textarea')) return;
    const cardEl = e.target.closest('[data-card]'),
      p = cardEl ? db().cards.find((x) => x.id === cardEl.dataset.card) : pan;
    if (!p) return;
    const el = cardEl || canvas.firstElementChild,
      scale = (canvas.getBoundingClientRect().width / canvas.offsetWidth) * (cardEl ? zoom : 1);
    const x = p.x,
      y = p.y;
    let raf = 0,
      last = null;
    canvas.setPointerCapture(e.pointerId);
    canvas.onpointermove = (m) => {
      last = m;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        if (!last) return;
        p.x = Math.round(x + (last.clientX - e.clientX) / scale);
        p.y = Math.round(y + (last.clientY - e.clientY) / scale);
        if (cardEl) {
          el.style.left = p.x + 'px';
          el.style.top = p.y + 'px';
        } else el.style.transform = `translate3d(${p.x}px,${p.y}px,0) scale(${zoom})`;
      });
    };
    canvas.onlostpointercapture = () => {
      cancelAnimationFrame(raf);
      canvas.onpointermove = null;
      save('board');
    };
  };
  canvas.oninput = (e) => {
    const cardEl = e.target.closest('[data-card]');
    const x = cardEl && db().cards.find((c) => c.id === cardEl.dataset.card);
    if (x) {
      x.text = e.target.value;
      api.persist();
    }
  };
}

export function toolAction(id, a, v) {
  const d = db();
  if (id === 'capture') return record(a);
  if (a === 'watch') {
    if (started) {
      watch += Date.now() - started;
      started = 0;
    } else started = Date.now();
  }
  if (a === 'lap') {
    const t = elapsed();
    if (t > 0 || started) laps.unshift(t);
    if (laps.length > 20) laps.length = 20;
  }
  if (a === 'reset') {
    started = watch = 0;
    laps = [];
  }
  if (a === 'quickTimer') {
    const mins = Number(v) || 5;
    d.alarms.push({ id: uid(), at: Date.now() + mins * 60000, name: `Таймер · ${mins} мин` });
    save(id, `Таймер на ${mins} мин запущен`);
    return;
  }
  if (a === 'cancel') d.alarms = d.alarms.filter((x) => x.id !== v);
  if (a === 'extract') {
    const x = zipFiles[+v];
    if (x) download(x.name, x.data, 'application/octet-stream');
  }
  if (a === 'importKnfs') {
    const x = zipFiles[+v];
    if (!x) return;
    if (/\.(png|jpe?g|webp|gif)$/i.test(x.name)) {
      let bin = '';
      for (let i = 0; i < x.data.length; i++) bin += String.fromCharCode(x.data[i]);
      const ext = x.name.match(/\.([^.]+)$/)?.[1]?.toLowerCase() || 'png';
      const mime = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
      api.fs.importFile({ name: x.name, type: 'image', src: `data:${mime};base64,${btoa(bin)}` }, 'downloads');
    } else {
      const text = new TextDecoder('utf-8', { fatal: false }).decode(x.data);
      api.fs.importFile({ name: x.name, type: 'text', content: text }, 'downloads');
    }
    api.toast(`«${x.name}» импортирован в Загрузки KNFS 2`);
    return;
  }
  if (a === 'stickColor') stickColor = +v % STICK_COLORS.length;
  if (a === 'add') {
    const n = (d.cards.length % 6) * 26;
    d.cards.push({
      id: uid(),
      text: '',
      color: stickColor,
      x: Math.round((45 + n - pan.x) / zoom),
      y: Math.round((45 + n - pan.y) / zoom),
    });
  }
  if (a === 'center') {
    zoom = 1;
    pan = { x: 40, y: 40 };
  }
  if (a === 'in' || a === 'out') zoom = Math.max(0.35, Math.min(3, zoom + (a === 'in' ? 0.15 : -0.15)));
  if (a === 'link') {
    if (link && link !== v) {
      const i = d.edges.findIndex((e) => e.includes(link) && e.includes(v));
      if (i < 0) d.edges.push([link, v]);
      else d.edges.splice(i, 1);
    }
    link = link ? '' : v;
  }
  if (a === 'remove') {
    d.cards = d.cards.filter((x) => x.id !== v);
    d.edges = d.edges.filter((e) => !e.includes(v));
    link = '';
  }
  save(id);
}

export function toolForm(id, form) {
  const fd = new FormData(form);
  if (id === 'archive') return zip(fd);
  const alarm = fd.get('alarm'),
    min = Number(fd.get('min'));
  if (!alarm && !min) throw Error('Укажите длительность или время будильника');
  let at = alarm ? Date.parse(day() + 'T' + alarm) : Date.now() + min * 60000;
  if (at <= Date.now()) at += 86400000;
  db().alarms.push({ id: uid(), at, name: fd.get('name') || (alarm ? 'Будильник' : 'Таймер завершён') });
  form.reset();
  save(id);
}
