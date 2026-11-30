// Альбом 2.0 — рисунок: слои на отдельных холстах, история шагов, сведение, повороты, эффекты и черновик.
import { BACKGROUNDS, MAX_LAYERS, History, nextLayerName, clipBox, fitSize } from './engine.js';

export const makeCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const ctxOf = canvas => canvas.getContext('2d', { willReadFrequently: false });
let seq = 0;
const newId = () => 'l' + Date.now().toString(36) + (++seq);
const layerBytes = l => l.canvas.width * l.canvas.height * 4;

export function createLayer(w, h, name, fill = null) {
  const canvas = makeCanvas(w, h);
  if (fill) { const c = ctxOf(canvas); c.fillStyle = fill; c.fillRect(0, 0, w, h); }
  return { id: newId(), name, visible: true, opacity: 100, blend: 'source-over', canvas };
}
export function createDoc(w, h, background = 'white', name = '') {
  const bg = BACKGROUNDS.find(b => b[0] === background)?.[2] ?? null;
  const base = createLayer(w, h, 'Фон', bg);
  return { w, h, name, fileId: null, layers: [base, createLayer(w, h, 'Слой 1')], active: 1, dirty: false, version: 0, history: new History() };
}
export const activeLayer = doc => doc.layers[doc.active] || doc.layers.at(-1);
export const layerById = (doc, id) => doc.layers.find(l => l.id === id);
export function touch(doc) { doc.dirty = true; doc.version++; }

// ——— Сведение ———
// Рисует видимые слои снизу вверх. override подменяет один слой (например, слой со штрихом в процессе).
export function composite(doc, target, override = null) {
  const c = ctxOf(target);
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, target.width, target.height);
  for (const layer of doc.layers) {
    if (!layer.visible) continue;
    c.globalAlpha = layer.opacity / 100; c.globalCompositeOperation = layer.blend || 'source-over';
    c.drawImage(override && override.id === layer.id ? override.canvas : layer.canvas, 0, 0);
  }
  c.restore();
}
export function flatten(doc, background = null) {
  const out = makeCanvas(doc.w, doc.h);
  if (background) { const c = ctxOf(out); c.fillStyle = background; c.fillRect(0, 0, doc.w, doc.h); }
  const merged = makeCanvas(doc.w, doc.h); composite(doc, merged);
  ctxOf(out).drawImage(merged, 0, 0);
  return out;
}

// ——— История ———
// Шаг по точкам: запоминаем прежний участок слоя. Отмена меняет его местами с нынешним.
export function recordPixels(doc, layer, box, label) {
  const r = clipBox(box, doc.w, doc.h); if (!r) return null;
  const data = ctxOf(layer.canvas).getImageData(r.x, r.y, r.w, r.h);
  const entry = { kind: 'pixels', layerId: layer.id, ...r, data, label, bytes: r.w * r.h * 4 };
  doc.history.push(entry); return entry;
}
// Шаг по устройству рисунка (слои, размер, порядок): копия всех слоёв.
export function snapshot(doc) {
  return { w: doc.w, h: doc.h, active: doc.active, layers: doc.layers.map(l => { const canvas = makeCanvas(l.canvas.width, l.canvas.height); ctxOf(canvas).drawImage(l.canvas, 0, 0); return { ...l, canvas }; }) };
}
export function recordDoc(doc, label) {
  const snap = snapshot(doc);
  doc.history.push({ kind: 'doc', snap, label, bytes: snap.layers.reduce((n, l) => n + layerBytes(l), 0) });
}
export function recordProps(doc, layer, label) { doc.history.push({ kind: 'props', layerId: layer.id, props: { name: layer.name, visible: layer.visible, opacity: layer.opacity, blend: layer.blend }, label, bytes: 64 }); }
function apply(doc, entry) {
  if (entry.kind === 'pixels') {
    const layer = layerById(doc, entry.layerId); if (!layer) return null;
    const c = ctxOf(layer.canvas), now = c.getImageData(entry.x, entry.y, entry.w, entry.h);
    c.putImageData(entry.data, entry.x, entry.y);
    return { ...entry, data: now };
  }
  if (entry.kind === 'props') {
    const layer = layerById(doc, entry.layerId); if (!layer) return null;
    const now = { name: layer.name, visible: layer.visible, opacity: layer.opacity, blend: layer.blend };
    Object.assign(layer, entry.props); return { ...entry, props: now };
  }
  const now = snapshot(doc);
  doc.w = entry.snap.w; doc.h = entry.snap.h; doc.layers = entry.snap.layers; doc.active = Math.min(entry.snap.active, doc.layers.length - 1);
  return { ...entry, snap: now };
}
export function undo(doc) { const e = doc.history.takeUndo(); if (!e) return null; const back = apply(doc, e); if (back) doc.history.keepRedo(back); touch(doc); return e.label; }
export function redo(doc) { const e = doc.history.takeRedo(); if (!e) return null; const back = apply(doc, e); if (back) doc.history.keepUndo(back); touch(doc); return e.label; }

// ——— Слои ———
export function addLayer(doc, source = null, name = null) {
  if (doc.layers.length >= MAX_LAYERS) throw new Error(`Не больше ${MAX_LAYERS} слоёв`);
  recordDoc(doc, 'Новый слой');
  const layer = createLayer(doc.w, doc.h, name || nextLayerName(doc.layers));
  if (source) {
    const c = ctxOf(layer.canvas), [w, h] = fitSize(source.width, source.height, Math.max(doc.w, doc.h));
    const k = Math.min(1, doc.w / w, doc.h / h), dw = Math.round(w * k), dh = Math.round(h * k);
    c.drawImage(source, Math.round((doc.w - dw) / 2), Math.round((doc.h - dh) / 2), dw, dh);
  }
  doc.layers.splice(doc.active + 1, 0, layer); doc.active++; touch(doc); return layer;
}
export function duplicateLayer(doc) {
  if (doc.layers.length >= MAX_LAYERS) throw new Error(`Не больше ${MAX_LAYERS} слоёв`);
  recordDoc(doc, 'Копия слоя');
  const from = activeLayer(doc), layer = createLayer(doc.w, doc.h, from.name + ' — копия');
  Object.assign(layer, { opacity: from.opacity, blend: from.blend, visible: from.visible });
  ctxOf(layer.canvas).drawImage(from.canvas, 0, 0);
  doc.layers.splice(doc.active + 1, 0, layer); doc.active++; touch(doc);
}
export function deleteLayer(doc) {
  if (doc.layers.length <= 1) throw new Error('Нужен хотя бы один слой');
  recordDoc(doc, 'Удаление слоя');
  // Как в редакторах на ПК: после удаления выбран слой под удалённым.
  doc.layers.splice(doc.active, 1); doc.active = Math.max(0, Math.min(doc.active - 1, doc.layers.length - 1)); touch(doc);
}
export function moveLayer(doc, dir) {
  const i = doc.active, j = i + dir; if (j < 0 || j >= doc.layers.length) return;
  recordDoc(doc, dir > 0 ? 'Слой выше' : 'Слой ниже');
  [doc.layers[i], doc.layers[j]] = [doc.layers[j], doc.layers[i]]; doc.active = j; touch(doc);
}
export function mergeDown(doc) {
  const i = doc.active; if (i <= 0) throw new Error('Под этим слоем ничего нет');
  recordDoc(doc, 'Объединение слоёв');
  const top = doc.layers[i], under = doc.layers[i - 1], c = ctxOf(under.canvas);
  if (top.visible) { c.save(); c.globalAlpha = top.opacity / 100; c.globalCompositeOperation = top.blend; c.drawImage(top.canvas, 0, 0); c.restore(); }
  doc.layers.splice(i, 1); doc.active = i - 1; touch(doc);
}
export function clearLayer(doc) {
  const layer = activeLayer(doc);
  recordPixels(doc, layer, { x: 0, y: 0, w: doc.w, h: doc.h }, 'Очистка слоя');
  ctxOf(layer.canvas).clearRect(0, 0, doc.w, doc.h); touch(doc);
}

// ——— Весь рисунок: отражения, повороты, эффекты ———
function transformAll(doc, label, w, h, draw) {
  recordDoc(doc, label);
  for (const layer of doc.layers) {
    const out = makeCanvas(w, h), c = ctxOf(out);
    draw(c, layer.canvas); layer.canvas = out;
  }
  doc.w = w; doc.h = h; touch(doc);
}
export function flip(doc, axis) {
  transformAll(doc, axis === 'x' ? 'Отражение по горизонтали' : 'Отражение по вертикали', doc.w, doc.h, (c, src) => {
    if (axis === 'x') { c.translate(doc.w, 0); c.scale(-1, 1); } else { c.translate(0, doc.h); c.scale(1, -1); }
    c.drawImage(src, 0, 0);
  });
}
export function rotate(doc, dir) {
  const w = doc.h, h = doc.w;
  transformAll(doc, dir > 0 ? 'Поворот вправо' : 'Поворот влево', w, h, (c, src) => {
    if (dir > 0) { c.translate(w, 0); c.rotate(Math.PI / 2); } else { c.translate(0, h); c.rotate(-Math.PI / 2); }
    c.drawImage(src, 0, 0);
  });
}
// Размер холста: старые слои остаются по центру, лишнее обрезается, новое место прозрачное.
export function resizeCanvas(doc, w, h) {
  const dx = Math.round((w - doc.w) / 2), dy = Math.round((h - doc.h) / 2);
  transformAll(doc, 'Размер холста', w, h, (c, src) => c.drawImage(src, dx, dy));
}
export const filtersSupported = () => { try { return 'filter' in makeCanvas(1, 1).getContext('2d'); } catch { return false; } };
export function applyEffect(doc, filter, label) {
  const layer = activeLayer(doc);
  recordPixels(doc, layer, { x: 0, y: 0, w: doc.w, h: doc.h }, label);
  const copy = makeCanvas(doc.w, doc.h); ctxOf(copy).drawImage(layer.canvas, 0, 0);
  const c = ctxOf(layer.canvas); c.save(); c.clearRect(0, 0, doc.w, doc.h); c.filter = filter; c.drawImage(copy, 0, 0); c.restore(); touch(doc);
}

// ——— Картинки и файлы ———
export function loadImage(src) {
  return new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(new Error('Не удалось открыть изображение')); img.src = src; });
}
export function docFromImage(img, name = '') {
  const [w, h] = fitSize(img.naturalWidth || img.width, img.naturalHeight || img.height);
  const base = createLayer(w, h, 'Фон'); ctxOf(base.canvas).drawImage(img, 0, 0, w, h);
  return { w, h, name, fileId: null, layers: [base], active: 0, dirty: false, version: 0, history: new History() };
}
export const toDataURL = (doc, type = 'image/png') => flatten(doc, type === 'image/jpeg' ? '#ffffff' : null).toDataURL(type, .92);

// ——— Черновик: рисунок переживает перезагрузку (IndexedDB, отдельная база Альбома) ———
const DB = 'karrenta-album', STORE = 'draft';
function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('Нет IndexedDB')); return; }
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error);
  });
}
const blobOf = canvas => new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
export async function saveDraft(doc) {
  try {
    const layers = await Promise.all(doc.layers.map(async l => ({ id: l.id, name: l.name, visible: l.visible, opacity: l.opacity, blend: l.blend, blob: await blobOf(l.canvas) })));
    const db = await openDb();
    await new Promise((resolve, reject) => { const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).put({ w: doc.w, h: doc.h, name: doc.name, fileId: doc.fileId, active: doc.active, dirty: doc.dirty, layers, at: Date.now() }, 'current'); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
    db.close(); return true;
  } catch { return false; }
}
export async function loadDraft() {
  try {
    const db = await openDb();
    const data = await new Promise((resolve, reject) => { const req = db.transaction(STORE).objectStore(STORE).get('current'); req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
    db.close();
    if (!data?.layers?.length) return null;
    const layers = [];
    for (const l of data.layers) {
      const canvas = makeCanvas(data.w, data.h);
      if (l.blob) { const url = URL.createObjectURL(l.blob); try { ctxOf(canvas).drawImage(await loadImage(url), 0, 0); } finally { URL.revokeObjectURL(url); } }
      layers.push({ id: l.id || newId(), name: l.name, visible: l.visible !== false, opacity: l.opacity ?? 100, blend: l.blend || 'source-over', canvas });
    }
    return { w: data.w, h: data.h, name: data.name || '', fileId: data.fileId || null, layers, active: Math.min(data.active || 0, layers.length - 1), dirty: Boolean(data.dirty), version: 0, history: new History() };
  } catch { return null; }
}
