// Мост с Windows 3.7: подключение, живые события, очередь передач и разбор того, что перетащили на шар.
// Модуль не рисует интерфейс: окно моста и мини-орб подписываются на bridgeEvents и перерисовываются сами.
import { api, ui } from '../extras-shared.js';

export const bridgeEvents = new EventTarget();
const KNFS_MAX = 2 * 1024 * 1024;
const TEXT_MAX = 100000;
const KNFS_TEXT = /\.(txt|md|json|csv|js|mjs|py|css|html|log|xml|ya?ml|ts|ini)$/i;
const KNFS_IMAGE = /\.(png|jpe?g|webp|gif|bmp)$/i;
let token = '', events = null, retry = 0, retryTimer = 0;
const w = () => ui.windows;
let changeQueued = false;
// Перерисовка не чаще восьми раз в секунду: прогресс передачи приходит десятки раз в секунду.
export function changed() {
  if (changeQueued) return;
  changeQueued = true;
  setTimeout(() => { changeQueued = false; bridgeEvents.dispatchEvent(new Event('change')); }, 120);
}
export const isLocal = () => ['127.0.0.1', 'localhost'].includes(location.hostname);

async function session() {
  const data = await (await fetch('/bridge/session', { signal: AbortSignal.timeout(5000) })).json();
  if (!data.token) throw new Error(data.error || 'Мост не ответил');
  token = data.token; w().session = data;
}
// Запрос к мосту. Если сервер перезапускали, токен устарел: получаем новый и повторяем один раз.
export async function bridge(path, options = {}, again = true) {
  const res = await fetch('/bridge/' + path, { ...options, headers: { 'Content-Type': 'application/json', 'X-Karrenta-Token': token, ...options.headers }, signal: options.signal || AbortSignal.timeout(10000) });
  if (res.status === 401 && again) { await session(); return bridge(path, options, false); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Не удалось подключиться');
  return data;
}
export async function loadFiles() { w().files = (await bridge('files?path=' + encodeURIComponent(w().path || ''))).files; }
export async function loadDevices() { if (w().status?.platform === 'win32') w().devices = (await bridge('devices')).devices || []; }
export async function loadBridge() {
  w().status = await bridge('status');
  await Promise.all([loadFiles(), loadDevices().catch(() => { w().devices = []; })]);
}
export async function connect({ quiet = false } = {}) {
  const s = w(); s.busy = true; s.error = ''; changed();
  try {
    await session(); await loadBridge();
    s.connected = true; s.reconnecting = false; retry = 0;
    api.state.settings.bridgeAuto = true; api.persist();
    listen();
  } catch (error) {
    s.connected = false;
    if (!quiet) s.error = error.name === 'TimeoutError' || error instanceof TypeError ? 'Мост не отвечает. Запустите Start-Karrenta.cmd.' : error.message;
  } finally { s.busy = false; changed(); }
}
export function disconnect() {
  clearTimeout(retryTimer); events?.close(); events = null; token = '';
  for (const t of w().transfers) if (t.status === 'active') t.xhr?.abort();
  Object.assign(w(), { connected: false, reconnecting: false, status: null, files: [], devices: [], clipboard: '' });
  api.state.settings.bridgeAuto = false; api.persist(); changed();
}
// Живые события: изменения общей папки и подключение флешек. Если сервер пропал — переподключаемся сами.
function listen() {
  events?.close();
  events = new EventSource('/bridge/events?token=' + encodeURIComponent(token));
  events.addEventListener('files', () => loadFiles().then(changed).catch(() => {}));
  events.addEventListener('devices', e => { try { w().devices = JSON.parse(e.data).devices || []; changed(); } catch {} });
  events.addEventListener('hello', () => { if (w().reconnecting) { w().reconnecting = false; changed(); } });
  events.onerror = () => {
    if (events?.readyState !== EventSource.CLOSED) { w().reconnecting = true; changed(); return; }
    events = null; scheduleReconnect();
  };
}
function scheduleReconnect() {
  if (!w().connected) return;
  w().reconnecting = true; changed();
  clearTimeout(retryTimer);
  retryTimer = setTimeout(async () => {
    try { await session(); await loadBridge(); w().reconnecting = false; retry = 0; listen(); changed(); }
    catch { retry++; scheduleReconnect(); }
  }, Math.min(30000, 1500 * 2 ** retry));
}
// При запуске локальной ОС мост подключается сам, если в прошлый раз его не отключали.
export function autoConnect() { if (isLocal() && api.state.settings.bridgeAuto && !w().connected && !w().busy) connect({ quiet: true }); }

/* ---------- Передачи ---------- */
const safeName = name => { let n = String(name || 'Файл').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/, '').slice(0, 130) || 'Файл'; if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(n)) n = 'Файл-' + n; return n; };
const where = target => target.kind === 'device' ? `диск ${target.drive}:` : target.kind === 'knfs' ? 'KNFS' : 'Karrenta Shared';
function track(name, size, target) {
  const t = { id: crypto.randomUUID(), name, size, loaded: 0, status: 'active', target, to: where(target), started: performance.now(), speed: 0 };
  w().transfers.unshift(t); w().transfers = w().transfers.slice(0, 20); changed();
  return t;
}
function finish(t, status, error) {
  t.status = status; t.error = error; t.loaded = status === 'done' ? t.size : t.loaded; t.xhr = null; changed();
  bridgeEvents.dispatchEvent(new CustomEvent('transfer', { detail: t }));
}
// Отправка потоком через XMLHttpRequest: только он сообщает, сколько уже ушло.
function upload(t, url, blob) {
  return new Promise((yes, no) => {
    const x = new XMLHttpRequest(); t.xhr = x;
    x.open('POST', url);
    x.setRequestHeader('X-Karrenta-Token', token);
    x.setRequestHeader('Content-Type', 'application/octet-stream');
    x.upload.onprogress = e => { t.loaded = e.loaded; const sec = (performance.now() - t.started) / 1000; t.speed = sec > 0.2 ? e.loaded / sec : 0; changed(); };
    x.onload = () => { let data = {}; try { data = JSON.parse(x.responseText || '{}'); } catch {} x.status < 300 ? yes(data) : no(new Error(data.error || 'Windows не приняла файл')); };
    x.onerror = () => no(new Error('Связь с Windows прервалась'));
    x.onabort = () => no(Object.assign(new Error('Отменено'), { cancelled: true }));
    x.send(blob);
  });
}
async function sendBlob(blob, name, target) {
  const file = safeName(name), t = track(file, blob.size, target);
  if (blob.size > (w().session?.limits?.upload || 512 * 1024 * 1024)) { finish(t, 'error', 'Больше 512 МБ'); return null; }
  try {
    const url = target.kind === 'device' ? `/bridge/device-upload?drive=${encodeURIComponent(target.drive)}&name=${encodeURIComponent(file)}` : `/bridge/upload?path=${encodeURIComponent(target.path || '')}&name=${encodeURIComponent(file)}`;
    let result;
    try { result = await upload(t, url, blob); }
    catch (error) { if (/Подключите Windows заново/.test(error.message)) { await session(); t.started = performance.now(); result = await upload(t, url, blob); } else throw error; }
    t.saved = result.name; finish(t, 'done'); return result;
  } catch (error) { finish(t, error.cancelled ? 'cancelled' : 'error', error.message); return null; }
}
export function cancelTransfer(id) { w().transfers.find(t => t.id === id)?.xhr?.abort(); }
export function clearTransfers() { w().transfers = w().transfers.filter(t => t.status === 'active'); changed(); }

// Файл KNFS как Blob: текст — UTF-8, изображение — из data: или по адресу картинки.
async function knfsBlob(file) {
  if (file.type === 'text') return new Blob([file.content || ''], { type: 'text/plain;charset=utf-8' });
  if (file.type === 'image' && file.src) return (await fetch(file.src)).blob();
  return null;
}
async function sendKnfs(ids, target) {
  let sent = 0;
  for (const id of ids) {
    const f = api.state.files.find(x => x.id === id && !x.deleted); if (!f) continue;
    if (f.type === 'folder') {
      if (target.kind !== 'shared') { api.toast(`«${f.name}»: папку можно отправить только в общую папку`); continue; }
      const folder = [target.path, safeName(f.name)].filter(Boolean).join('/');
      try { await bridge('folder', { method: 'POST', body: JSON.stringify({ path: folder }) }); } catch (error) { if (!/EEXIST|существует/i.test(error.message)) { api.toast(error.message); continue; } }
      sent += await sendKnfs(api.state.files.filter(x => x.parent === f.id && !x.deleted).map(x => x.id), { ...target, path: folder });
      continue;
    }
    const blob = await knfsBlob(f);
    if (!blob) { api.toast(`«${f.name}» нельзя передать в Windows`); continue; }
    const name = f.type === 'image' && !/\.\w+$/.test(f.name) ? f.name + '.' + (blob.type.split('/')[1] || 'png').replace('jpeg', 'jpg').replace('svg+xml', 'svg') : f.name;
    if (await sendBlob(blob, name, target)) sent++;
  }
  return sent;
}
// Файл из Проводника, брошенный на шар: небольшой текст или картинка попадают в KNFS, остальное — в общую папку.
async function takeFromWindows(file, target) {
  if (target.kind === 'device') return sendBlob(file, file.name, target);
  const fits = file.size <= KNFS_MAX && (KNFS_TEXT.test(file.name) || KNFS_IMAGE.test(file.name));
  if (!fits) return sendBlob(file, file.name, target);
  const t = track(file.name, file.size, { kind: 'knfs' });
  try {
    const image = KNFS_IMAGE.test(file.name);
    const item = { name: file.name, type: image ? 'image' : 'text', ...(image ? { src: await new Promise((yes, no) => { const r = new FileReader(); r.onload = () => yes(r.result); r.onerror = no; r.readAsDataURL(file); }) } : { content: await file.text() }) };
    const saved = api.fs.importFile(item, 'downloads'); api.persist();
    t.saved = saved.name; finish(t, 'done'); api.refresh('files'); api.refresh('gallery');
    return saved;
  } catch (error) { finish(t, 'error', error.message); return null; }
}
async function sendText(text, target) {
  const value = String(text).trim(); if (!value) return;
  // Одна ссылка открывается в браузере Windows, обычный текст попадает в буфер обмена.
  if (/^https?:\/\/\S+$/i.test(value) && value.length < 2048 && target.kind === 'shared') {
    await bridge('open-url', { method: 'POST', body: JSON.stringify({ url: value }) });
    api.toast('Ссылка открыта в браузере Windows'); return;
  }
  if (target.kind === 'shared' && new Blob([value]).size <= TEXT_MAX) {
    await bridge('clipboard', { method: 'POST', body: JSON.stringify({ text: value }) });
    w().clipboard = value; changed(); api.toast('Текст в буфере обмена Windows'); return;
  }
  const stamp = new Date().toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(/[.:]/g, '-').replace(', ', ' ');
  await sendBlob(new Blob([value], { type: 'text/plain;charset=utf-8' }), `Текст ${stamp}.txt`, target);
}
// Что можно перетащить на шар (окно моста, мини-шар или флешку рядом).
export const acceptsDrop = dt => [...(dt?.types || [])].some(type => ['Files', 'application/x-karrenta-file', 'text/plain', 'text/uri-list'].includes(type));
export async function absorb(dt, target = { kind: 'shared' }) {
  if (!w().connected) { api.toast('Сначала подключите Windows'); return; }
  target = target.kind === 'shared' ? { kind: 'shared', path: w().path || '' } : target;
  const knfs = dt.getData('application/x-karrenta-file'), files = [...(dt.files || [])], text = dt.getData('text/uri-list')?.split('\n').find(l => l && !l.startsWith('#')) || dt.getData('text/plain');
  try {
    if (knfs) { const n = await sendKnfs(JSON.parse(knfs || '[]'), target); if (n) api.toast(n === 1 ? `Отправлено: ${where(target)}` : `Отправлено файлов: ${n}`); }
    else if (files.length) { for (const file of files) await takeFromWindows(file, target); }
    else if (text) await sendText(text, target);
    else return;
  } catch (error) { api.toast(error.message); }
  if (target.kind === 'shared') loadFiles().then(changed).catch(() => {});
  if (target.kind === 'device') loadDevices().then(changed).catch(() => {});
}
// Файлы, выбранные кнопкой «С компьютера»: всегда в общую папку, без ограничения KNFS.
export async function sendPicked(files) { for (const file of files) await sendBlob(file, file.name, { kind: 'shared', path: w().path || '' }); loadFiles().then(changed).catch(() => {}); }
export const sendNote = async noteId => {
  const note = api.state.notes.find(n => n.id === noteId); if (!note) return;
  const sent = await sendKnfs([note.fileId], { kind: 'shared', path: w().path || '' });
  if (sent) { api.toast('Заметка отправлена в Windows'); w().noteId = null; loadFiles().then(changed).catch(() => {}); }
};
export async function importToKnfs(path) {
  const f = await bridge('file?name=' + encodeURIComponent(path));
  api.fs.importFile({ name: f.name, type: f.type.startsWith('image/') ? 'image' : 'text', ...(f.type.startsWith('image/') ? { src: `data:${f.type};base64,${f.content}` } : { content: f.content }) }, 'downloads');
  api.persist(); api.refresh('files'); api.refresh('gallery'); api.toast('Файл добавлен в Загрузки KNFS');
}
// Сводка для орба и вкладки: сколько передаётся и какая доля уже ушла.
export function progress() {
  const active = w().transfers.filter(t => t.status === 'active');
  const size = active.reduce((n, t) => n + t.size, 0), loaded = active.reduce((n, t) => n + t.loaded, 0);
  return { active: active.length, ratio: size ? loaded / size : 0 };
}
