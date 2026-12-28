import { api, download } from '../apps/shared.js';
import { esc } from '../ui/icons.js';
import { db, btn, row, field, uid, save, open, heading, stamp, day } from './common.js';
import { sound } from '../system/effects.js';
let recorder,
  clip,
  stream,
  preview,
  watch = 0,
  started = 0,
  zoom = 1,
  pan = { x: 40, y: 40 },
  link = '',
  zipFiles = [];
const elapsed = () => Math.floor((watch + (started ? Date.now() - started : 0)) / 1000);
const duration = (t) =>
  [Math.floor(t / 3600), Math.floor(t / 60) % 60, t % 60].map((x) => String(x).padStart(2, '0')).join(':');
const time = (tz, now = new Date()) => now.toLocaleTimeString('ru-RU', { timeZone: tz, hour12: false });
export function clocks() {
  const d = db();
  return (
    heading('clocks') +
    `<div class="an-world">${[
      ['Минск', 'Europe/Minsk'],
      ['Лондон', 'Europe/London'],
      ['Токио', 'Asia/Tokyo'],
      ['Нью-Йорк', 'America/New_York'],
    ]
      .map(([n, z]) => `<div>${n}<b data-zone="${z}">${time(z)}</b></div>`)
      .join('')}</div>
  <h2>Секундомер</h2><div class="an-flex"><strong class="an-numbers" data-watch>${duration(elapsed())}</strong>${btn('watch', started ? 'Пауза' : 'Старт')}${btn('reset', 'Сброс')}</div>
  <h2>Таймеры и будильники</h2><p>Оставьте вкладку KarrentaOS открытой. Звук зависит от настроек браузера и системы.</p>
  <form data-anform="timer"><div class="an-flex"><input name="name" placeholder="Название" maxlength="60">${field('Минуты', '<input name="min" type="number" step="0.01" min="0.01" max="1440" placeholder="5">')}<span>или</span>${field('Будильник', '<input name="alarm" type="time">')}<button>Добавить</button></div></form>
  ${d.alarms.map((x) => row(`${esc(x.name)} · ${stamp(x.at)} <b data-until="${Number(x.at)}"></b>`, btn('cancel', 'Отменить', x.id))).join('')}`
  );
}
export function tick() {
  const now = Date.now(),
    d = db();
  document.querySelectorAll('[data-zone]').forEach((el) => (el.textContent = time(el.dataset.zone)));
  document.querySelectorAll('[data-watch]').forEach((el) => (el.textContent = duration(elapsed())));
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
  return (
    heading(
      'capture',
      'Браузер запросит доступ только после нажатия кнопки. Запись можно скачать до закрытия окна.',
    ) +
    `<div class="an-flex">${recorder?.state === 'recording' ? btn('stop', 'Остановить запись') : btn('audio', 'Диктофон') + btn('screen', 'Записать экран') + btn('shot', 'Снимок экрана')}${clip ? btn('download', 'Скачать запись') : ''}</div>
   ${clip ? `<${clip.type.startsWith('audio') ? 'audio' : 'video'} controls src="${preview}"></${clip.type.startsWith('audio') ? 'audio' : 'video'}>` : ''}${clip?.type.startsWith('video') && document.pictureInPictureEnabled ? '<button class="an-btn" data-pip="1">Картинка в картинке</button>' : ''}${open('paint', 'Редактор снимков')}`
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
      api.refresh('capture');
    };
    source.getTracks()[0].onended = () => {
      if (r.state === 'recording') r.stop();
    };
    r.start(1000);
    api.refresh('capture');
  } catch (e) {
    releaseStream();
    throw e;
  }
}
export function archive() {
  return (
    heading('archive', 'ZIP обрабатывается в этом браузере. До 200 файлов и 32 МБ после распаковки.') +
    `<form data-anform="zip">${field('Файлы с компьютера', '<input type="file" name="files" multiple>')}<details><summary>Документы KarrentaOS</summary>${api.state.files
      .filter((f) => !f.deleted && f.type === 'text')
      .map((f) => `<label><input type="checkbox" name="doc" value="${esc(f.id)}"> ${esc(f.name)}</label>`)
      .join('')}</details><button>Создать ZIP</button></form>
  <h2>Распаковать</h2>${field('Архив ZIP', '<input type="file" name="unzip" accept=".zip">')}<progress hidden></progress>${zipFiles.map((x, i) => row(esc(x.name) + ' · ' + x.data.length + ' Б', btn('extract', 'Скачать', i))).join('')}`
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
    files.push(new File([f.content], f.name));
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
const line = (a, b) => `<path d="M${a.x + 90} ${a.y + 60} L${b.x + 90} ${b.y + 60}"/>`;
export function board() {
  const d = db();
  return `<div class="an-line">${btn('add', '+ Стикер')}${btn('out', '−')}${btn('center', Math.round(zoom * 100) + ' %')}${btn('in', '+')}<small>Тяните за край. Для связи нажмите ↗ на двух стикерах.</small></div>
  <div class="an-canvas"><div class="an-plane" style="transform:translate(${pan.x}px,${pan.y}px) scale(${zoom})"><svg>${d.edges
    .map(([a, b]) => [a, b].map((id) => d.cards.find((x) => x.id === id)))
    .filter((pair) => pair.every(Boolean))
    .map(([a, b]) => line(a, b))
    .join('')}</svg>
  ${d.cards.map((x, i) => `<div class="an-card" data-card="${esc(x.id)}" style="left:${+x.x}px;top:${+x.y}px;--paper:${['#ffe399', '#a6efe3', '#f7c4c6', '#c7cafa'][i % 4]}">${btn('link', '↗', x.id, link === x.id)}${btn('remove', '×', x.id)}<textarea aria-label="Стикер">${esc(x.text)}</textarea></div>`).join('')}</div></div>`;
}
export function bindBoard(root) {
  const canvas = root.querySelector('.an-canvas');
  canvas.onpointerdown = (e) => {
    if (e.target.closest('button,textarea')) return;
    const card = e.target.closest('[data-card]'),
      p = card ? db().cards.find((x) => x.id === card.dataset.card) : pan;
    const el = card || canvas.firstElementChild,
      scale = (canvas.getBoundingClientRect().width / canvas.offsetWidth) * (card ? zoom : 1);
    const x = p.x,
      y = p.y;
    canvas.setPointerCapture(e.pointerId);
    canvas.onpointermove = (m) => {
      p.x = Math.round(x + (m.clientX - e.clientX) / scale);
      p.y = Math.round(y + (m.clientY - e.clientY) / scale);
      if (card) {
        el.style.left = p.x + 'px';
        el.style.top = p.y + 'px';
      } else el.style.transform = `translate(${p.x}px,${p.y}px) scale(${zoom})`;
    };
    canvas.onlostpointercapture = () => {
      canvas.onpointermove = null;
      save('board');
    };
  };
  canvas.oninput = (e) => {
    const x = db().cards.find((x) => x.id === e.target.parentElement.dataset.card);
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
  if (a === 'reset') started = watch = 0;
  if (a === 'cancel') d.alarms = d.alarms.filter((x) => x.id !== v);
  if (a === 'extract') {
    const x = zipFiles[+v];
    download(x.name, x.data, 'application/octet-stream');
  }
  if (a === 'add') {
    const n = (d.cards.length % 6) * 24;
    d.cards.push({ id: uid(), text: '', x: (45 + n - pan.x) / zoom, y: (45 + n - pan.y) / zoom });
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
