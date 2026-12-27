// Все рабочие области Альбома разделяют документ, историю изменений и черновик.
import { api } from '../extras-shared.js';
import { TOOLS, TOOL, TOOL_DEFAULTS, clampSide, nextZoom, fitZoom, clampZoom, pushRecent, optionKey, MAX_LAYERS } from './engine.js';
import * as D from './document.js';
import { attachTools } from './tools.js';
import { renderAlbum } from './view.js';
import { renderStudio, applyBrush, previewStroke } from './studio.js';

const PREFS = 'karrenta-album-prefs';
export const P = {
  tool: 'brush', primary: '#4c6fff', secondary: '#ffffff', recent: [], options: structuredClone(TOOL_DEFAULTS),
  zoom: null, grid: false, panel: true, menu: null, dialog: null, preset: 'album', background: 'white', openAsLayer: false,
  lastPoint: null, spaceHand: false, scroll: null, pendingFile: null, drawer: false,
};
try { const saved = JSON.parse(localStorage.getItem(PREFS) || '{}'); for (const key of ['tool', 'primary', 'secondary', 'recent', 'grid', 'panel']) if (saved[key] !== undefined) P[key] = saved[key]; if (saved.options) for (const k of Object.keys(P.options)) Object.assign(P.options[k], saved.options[k] || {}); if (!TOOL[P.tool]) P.tool = 'brush'; } catch {}
const savePrefs = () => { try { localStorage.setItem(PREFS, JSON.stringify({ tool: P.tool, primary: P.primary, secondary: P.secondary, recent: P.recent, grid: P.grid, panel: P.panel, options: P.options })); } catch {} };

let doc = null, loading = null, env = null, draftTimer = 0;
const bound = new WeakSet();
export const albumDoc = () => doc;
const refresh = () => api.refresh('paint');
const images = () => api.state.files.filter(f => !f.deleted && f.type === 'image' && f.src);
function ensureDoc() {
  if (doc || loading) return;
  loading = (P.pendingFile ? Promise.resolve(null) : D.loadDraft()).then(draft => { doc = draft || D.createDoc(1200, 800, 'white'); loading = null; if (P.pendingFile) { const id = P.pendingFile; P.pendingFile = null; return openFile(id); } refresh(); });
}
const scheduleDraft = () => { clearTimeout(draftTimer); draftTimer = setTimeout(() => { if (doc) D.saveDraft(doc); }, 1200); };

export function renderPaint() {
  ensureDoc();
  const design = api.state.settings.design;
  const pictures = P.dialog === 'open' ? images() : [];
  if (!doc || design === 'astrasky' || !design) return renderAlbum(P, doc, pictures);
  return renderStudio(P, doc, pictures, design);
}
// Открыть картинку из Галереи (или из Проводника) — новым рисунком или слоем.
export function launchPaint(params = {}) { if (params.fileId) { if (doc) setTimeout(() => openFile(params.fileId, false), 0); else P.pendingFile = params.fileId; } }

async function openFile(id, asLayer = P.openAsLayer) {
  const file = api.state.files.find(f => f.id === id && !f.deleted);
  if (!file?.src) { api.toast('Это изображение нельзя открыть в Альбоме'); refresh(); return; }
  if (!(asLayer && doc) && doc?.dirty && !confirm('Нынешний рисунок не сохранён в Галерею. Открыть другое изображение вместо него?')) { refresh(); return; }
  try {
    const img = await D.loadImage(file.src);
    if (asLayer && doc) { D.addLayer(doc, img, file.name.replace(/\.[^.]+$/, '')); api.toast(`«${file.name}» добавлено новым слоем`); }
    else { doc = D.docFromImage(img, file.name.replace(/\.[^.]+$/, '')); doc.fileId = file.id; P.zoom = null; P.scroll = null; }
    P.dialog = null; scheduleDraft(); refresh();
  } catch (error) { api.toast(error.message); }
}
async function openBlob(blob, name, asLayer) {
  if (!asLayer && doc?.dirty && !confirm('Нынешний рисунок не сохранён в Галерею. Открыть другое изображение вместо него?')) return;
  const url = URL.createObjectURL(blob);
  try {
    const img = await D.loadImage(url);
    if (asLayer && doc) D.addLayer(doc, img, name || 'Вставка'); else { doc = D.docFromImage(img, name || ''); P.zoom = null; P.scroll = null; }
    P.dialog = null; scheduleDraft(); refresh();
  } catch (error) { api.toast(error.message); } finally { URL.revokeObjectURL(url); }
}
function save(copy = false) {
  if (!doc) return;
  try {
    const src = D.toDataURL(doc), existing = !copy && doc.fileId && api.state.files.find(f => f.id === doc.fileId && !f.deleted && f.type === 'image');
    if (existing) { existing.src = src; existing.updated = Date.now(); api.persist(); api.toast(`Сохранено: ${existing.name}`); }
    else {
      const base = (doc.name || 'Рисунок').replace(/[\/\\\x00-\x1f]/g, '_').slice(0, 120);
      const file = api.fs.importFile({ name: `${base}${copy ? ' — копия' : ''}.png`, type: 'image', src }, 'pictures');
      if (!copy) { doc.fileId = file.id; doc.name = file.name.replace(/\.png$/i, ''); }
      api.toast(`«${file.name}» — в Галерее, папка «Изображения»`);
    }
    if (!copy) doc.dirty = false;
    api.refresh('gallery'); api.refresh('files'); scheduleDraft(); refresh();
  } catch (error) { api.toast(error.message || 'Не удалось сохранить: мало места'); }
}
function download(type) {
  if (!doc) return;
  const a = document.createElement('a'); a.href = D.toDataURL(doc, type === 'jpeg' ? 'image/jpeg' : 'image/png'); a.download = `${doc.name || 'Рисунок'}.${type === 'jpeg' ? 'jpg' : 'png'}`; a.click();
}
// Шаг завершён: обновить миниатюры, кнопки отмены и заголовок без полной перерисовки окна.
function changed(root) {
  scheduleDraft();
  const pa = root?.querySelector('.pa'); if (!pa) return;
  drawThumbs(pa);
  const undo = pa.querySelector('.pa-undo'), redoBtn = pa.querySelector('.pa-redo');
  if (undo) { undo.disabled = !doc.history.canUndo; undo.title = undo.ariaLabel = doc.history.canUndo ? `Отменить: ${doc.history.label(doc.history.undoStack).toLowerCase()} (Ctrl+Z)` : 'Отменить'; }
  if (redoBtn) { redoBtn.disabled = !doc.history.canRedo; redoBtn.title = doc.history.canRedo ? `Вернуть: ${doc.history.label(doc.history.redoStack).toLowerCase()} (Ctrl+Y)` : 'Вернуть'; }
  const title = pa.querySelector('.pa-title'); if (title) title.textContent = (doc.name || 'Без названия') + (doc.dirty ? ' •' : '');
  pa.querySelector('[data-extra="pa-save"]')?.classList.toggle('accent', doc.dirty);
}
function drawThumbs(pa) {
  pa.querySelectorAll('canvas[data-thumb]').forEach(t => {
    const layer = doc.layers[Number(t.dataset.thumb)]; if (!layer) return;
    const c = t.getContext('2d'), k = Math.min(t.width / doc.w, t.height / doc.h), w = doc.w * k, h = doc.h * k;
    c.clearRect(0, 0, t.width, t.height); c.drawImage(layer.canvas, (t.width - w) / 2, (t.height - h) / 2, w, h);
  });
}
const setColor = (hex, which = 'primary') => { P[which] = hex.toLowerCase(); P.recent = pushRecent(P.recent, hex); savePrefs(); };
function setTool(id) { if (!TOOL[id]) return; P.tool = id; P.inspector = 'tool'; P.studioDrawer = false; P.menu = null; savePrefs(); refresh(); }
const docAction = (fn, root) => { try { fn(); scheduleDraft(); refresh(); } catch (error) { api.toast(error.message); } };

// Масштаб с якорем: точка холста под курсором остаётся на месте.
function applyZoom(root, z, anchor = null, autoFit = false) {
  P.autoFit = autoFit;
  const pa = root.querySelector('.pa'), stage = pa?.querySelector('.pa-stage'), sheet = stage?.querySelector('.pa-sheet'), canvas = sheet?.querySelector('canvas');
  if (!canvas) { P.zoom = clampZoom(z); refresh(); return; }
  const before = canvas.getBoundingClientRect(), sr = stage.getBoundingClientRect(), u = sr.width / stage.offsetWidth || 1;
  const ax = anchor ? anchor.x : sr.left + sr.width / 2, ay = anchor ? anchor.y : sr.top + sr.height / 2;
  const fx = (ax - before.left) / before.width, fy = (ay - before.top) / before.height;
  P.zoom = clampZoom(z);
  sheet.style.setProperty('--z', P.zoom); sheet.classList.toggle('pixelated', P.zoom >= 3);
  const after = canvas.getBoundingClientRect();
  stage.scrollLeft += (after.left + fx * after.width - ax) / u; stage.scrollTop += (after.top + fy * after.height - ay) / u;
  pa.querySelectorAll('.pa-zoom-label, .pa-status span:last-child').forEach(el => { el.textContent = `${Math.round(P.zoom * 100)} %`; });
  P.scroll = { x: stage.scrollLeft, y: stage.scrollTop };
}
function fit(root) {
  const stage = root.querySelector('.pa-stage');
  if (!stage || !doc || !stage.clientWidth || !stage.clientHeight) return;
  const padding = stage.closest('.studio') ? 32 : 96;
  applyZoom(root, fitZoom(doc.w, doc.h, stage.clientWidth, stage.clientHeight, padding), null, true);
}

const studioResize = typeof ResizeObserver !== "undefined" && new ResizeObserver(entries => {
  for (const {target} of entries) {
    const studio = target.closest('.studio');
    if (!target.isConnected || !studio) continue;
    if (studio.clientWidth > 760 && P.studioDrawer) {
      P.studioDrawer = false;
      studio.classList.remove('art-drawer');
    }
    if (P.autoFit && studio.parentElement) fit(studio.parentElement);
  }
});

function textInput(root, pt) {
  const sheet = root.querySelector('.pa-sheet'); if (!sheet) return;
  root.querySelector('.pa-text-input')?.remove();
  const o = P.options.text, z = P.zoom || 1, area = document.createElement('textarea');
  area.className = 'pa-text-input'; area.rows = 1; area.spellcheck = false; area.setAttribute('aria-label', 'Текст');
  Object.assign(area.style, { left: pt.x * z + 'px', top: pt.y * z + 'px', fontSize: o.size * z + 'px', color: P.primary, fontWeight: o.bold ? 700 : 500 });
  area.dataset.font = o.font; sheet.append(area);
  let done = false;
  const finish = keep => { if (done) return; done = true; const value = area.value; area.remove(); if (keep) env?.commitText(pt, value); };
  area.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); finish(false); } if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); finish(true); } });
  area.addEventListener('input', () => { area.style.height = 'auto'; area.style.height = area.scrollHeight + 'px'; area.style.width = Math.max(40, area.scrollWidth + 8) + 'px'; });
  area.addEventListener('blur', () => finish(true));
  requestAnimationFrame(() => area.focus());
}

export function paintClick(action, key, root) {
  if (!action?.startsWith('pa-') || !doc) return;
  const keepMenu = action === 'pa-menu';
  if (!keepMenu && P.menu) P.menu = null;
  switch (action) {
    case 'pa-studio-panel':
      if (root.querySelector('.pa').clientWidth <= 760) P.studioDrawer = !P.studioDrawer;
      else P.studioHidden = !P.studioHidden;
      refresh(); return;
    case 'pa-inspect':
      P.inspector = key;
      P.studioDrawer = root.querySelector('.pa').clientWidth <= 760;
      P.studioHidden = false;
      refresh(); return;
    case 'pa-brush': applyBrush(P,key); savePrefs(); refresh(); return;
    case 'pa-tool': setTool(key); return;
    // В узком окне панель — шторка поверх холста и открывается только по кнопке; в широком — колонка.
    case 'pa-panel': if ((root.querySelector('.pa')?.offsetWidth || 1000) <= 760) P.drawer = !P.drawer; else { P.panel = !P.panel; savePrefs(); } refresh(); return;
    case 'pa-menu': {
      if (P.menu?.id === key) { P.menu = null; refresh(); return; }
      const pa = root.querySelector('.pa'), button = root.querySelector(`[data-extra="pa-menu"][data-id="${key}"]`);
      if (!pa || !button) return;
      const pr = pa.getBoundingClientRect(), br = button.getBoundingClientRect(), u = pr.width / pa.offsetWidth || 1;
      P.menu = { id: key, x: Math.max(6, Math.min((br.left - pr.left) / u, pa.offsetWidth - 260)), y: (br.bottom - pr.top) / u + 6 }; refresh(); return;
    }
    case 'pa-new': P.dialog = 'new'; refresh(); return;
    case 'pa-open': P.dialog = 'open'; refresh(); return;
    case 'pa-resize': P.dialog = 'resize'; refresh(); return;
    case 'pa-layer-rename': P.dialog = 'rename'; refresh(); return;
    case 'pa-dialog-close': P.dialog = null; refresh(); return;
    case 'pa-dialog-backdrop': return;
    case 'pa-upload': root.querySelector('[data-pa-file]')?.click(); return;
    case 'pa-open-file': openFile(key, P.openAsLayer); return;
    case 'pa-save': save(false); return;
    case 'pa-save-copy': save(true); return;
    case 'pa-download': download(key); refresh(); return;
    case 'pa-wallpaper': { try { const src = D.toDataURL(doc, 'image/jpeg'); api.state.settings.customWallpaper = src; api.persist(); api.applySettings(); api.toast('Рисунок теперь на обоях'); } catch (error) { api.toast(error.message || 'Не удалось установить обои'); } refresh(); return; }
    case 'pa-undo': { const label = D.undo(doc); if (label) api.toast(`Отменено: ${label.toLowerCase()}`); scheduleDraft(); refresh(); return; }
    case 'pa-redo': { D.redo(doc); scheduleDraft(); refresh(); return; }
    case 'pa-zoom': applyZoom(root, nextZoom(P.zoom || 1, Number(key))); return;
    case 'pa-zoom-set': P.menu = null; refresh(); requestAnimationFrame(() => key === 'fit' ? fit(root) : applyZoom(root, Number(key))); return;
    case 'pa-grid': P.grid = !P.grid; savePrefs(); refresh(); return;
    case 'pa-swap': [P.primary, P.secondary] = [P.secondary, P.primary]; savePrefs(); refresh(); return;
    case 'pa-color': setColor(key); refresh(); return;
    case 'pa-opt': { const [k, v] = String(key).split('='); P.options[optionKey(P.tool)][k] = v === 'true' ? true : v === 'false' ? false : v; savePrefs(); refresh(); return; }
    case 'pa-layer': doc.active = Number(key); refresh(); return;
    case 'pa-eye': { const layer = doc.layers[Number(key)]; D.recordProps(doc, layer, layer.visible ? 'Слой скрыт' : 'Слой показан'); layer.visible = !layer.visible; D.touch(doc); scheduleDraft(); refresh(); return; }
    case 'pa-layer-add': docAction(() => D.addLayer(doc)); return;
    case 'pa-layer-dup': docAction(() => D.duplicateLayer(doc)); return;
    case 'pa-layer-delete': docAction(() => D.deleteLayer(doc)); return;
    case 'pa-layer-up': docAction(() => D.moveLayer(doc, 1)); return;
    case 'pa-layer-down': docAction(() => D.moveLayer(doc, -1)); return;
    case 'pa-layer-merge': docAction(() => D.mergeDown(doc)); return;
    case 'pa-clear': docAction(() => D.clearLayer(doc)); return;
    case 'pa-flip': docAction(() => D.flip(doc, key)); return;
    case 'pa-rotate': docAction(() => { D.rotate(doc, Number(key)); P.zoom = null; }); return;
    case 'pa-effect': if (!D.filtersSupported()) { api.toast('Этот браузер не умеет эффекты холста'); refresh(); return; } docAction(() => D.applyEffect(doc, key, 'Эффект')); return;
  }
}

function submit(form, el, root) {
  const data = new FormData(el);
  if (form === 'new') {
    const w = clampSide(data.get('w')), h = clampSide(data.get('h')); P.preset = String(data.get('preset') || 'album'); P.background = String(data.get('bg') || 'white');
    doc = D.createDoc(w, h, P.background); P.zoom = null; P.scroll = null; P.dialog = null; P.lastPoint = null; scheduleDraft(); refresh(); return;
  }
  if (form === 'resize') { const w = clampSide(data.get('w')), h = clampSide(data.get('h')); P.dialog = null; if (w !== doc.w || h !== doc.h) { D.resizeCanvas(doc, w, h); P.zoom = null; } scheduleDraft(); refresh(); return; }
  if (form === 'rename') { const name = String(data.get('name') || '').trim().slice(0, 60); const layer = doc.layers[doc.active]; if (layer && name && name !== layer.name) { D.recordProps(doc, layer, 'Имя слоя'); layer.name = name; D.touch(doc); scheduleDraft(); } P.dialog = null; refresh(); }
}

function onKey(e, root) {
  const typing = e.target.closest('input, textarea, select');
  if (e.key === 'Escape') { if (P.dialog || P.menu) { e.preventDefault(); P.dialog = null; P.menu = null; refresh(); } else if (P.studioDrawer && root.querySelector('.studio')) { P.studioDrawer = false; refresh(); } else env?.cancelGesture(); return; }
  if (typing || P.dialog) return;
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  const take = fn => { e.preventDefault(); e.stopPropagation(); fn(); };
  if (mod && (k === 'z' || k === 'я')) return take(() => paintClick(e.shiftKey ? 'pa-redo' : 'pa-undo', '', root));
  if (mod && (k === 'y' || k === 'н')) return take(() => paintClick('pa-redo', '', root));
  if (mod && (k === 's' || k === 'ы')) return take(() => save(e.shiftKey));
  if (mod && (k === 'o' || k === 'щ')) return take(() => paintClick('pa-open', '', root));
  if (mod && e.shiftKey && (k === 'n' || k === 'т')) return take(() => paintClick('pa-layer-add', '', root));
  if (mod && (k === 'n' || k === 'т')) return take(() => paintClick('pa-new', '', root));
  if (mod && (k === 'e' || k === 'у')) return take(() => paintClick('pa-layer-merge', '', root));
  if (mod && (k === '0')) return take(() => fit(root));
  if (mod && (k === '1')) return take(() => applyZoom(root, 1));
  if (mod && (k === '=' || k === '+')) return take(() => applyZoom(root, nextZoom(P.zoom || 1, 1)));
  if (mod && (k === '-' || k === '_')) return take(() => applyZoom(root, nextZoom(P.zoom || 1, -1)));
  if (mod && (k === "'" || k === 'э')) return take(() => paintClick('pa-grid', '', root));
  if (mod) return;
  if (e.key === ' ' && !e.repeat) { e.preventDefault(); P.spaceHand = true; root.querySelector('.pa')?.classList.add('space-hand'); return; }
  if (e.key === 'Delete' || e.key === 'Backspace') return take(() => paintClick('pa-clear', '', root));
  if (k === 'x' || k === 'ч') return take(() => paintClick('pa-swap', '', root));
  if (e.key === '[' || e.key === ']' || k === 'х' || k === 'ъ') return take(() => { const o = P.options[optionKey(P.tool)]; if (o.size === undefined) return; const step = Math.max(1, Math.round(o.size * .15)); o.size = Math.max(1, Math.min(200, o.size + ((e.key === ']' || k === 'ъ') ? step : -step))); savePrefs(); refresh(); });
  if (P.tool === 'move' && e.key.startsWith('Arrow')) return take(() => nudge(e.key, e.shiftKey ? 10 : 1, root));
  // Буквы инструментов работают и в русской раскладке: по коду клавиши.
  const letter = e.code?.startsWith('Key') ? e.code.slice(3).toLowerCase() : k;
  const tool = TOOLS.find(t => t.key === letter);
  if (tool) take(() => setTool(tool.id));
}
function nudge(key, step, root) {
  const layer = D.activeLayer(doc), dx = key === 'ArrowLeft' ? -step : key === 'ArrowRight' ? step : 0, dy = key === 'ArrowUp' ? -step : key === 'ArrowDown' ? step : 0;
  D.recordPixels(doc, layer, { x: 0, y: 0, w: doc.w, h: doc.h }, 'Перемещение слоя');
  const copy = D.makeCanvas(doc.w, doc.h); copy.getContext('2d').drawImage(layer.canvas, 0, 0);
  const c = layer.canvas.getContext('2d'); c.clearRect(0, 0, doc.w, doc.h); c.drawImage(copy, dx, dy); D.touch(doc); env?.redraw(); changed(root);
}

export function bindPaint(root) {
  const pa = root.querySelector('.pa'); if (!pa || !doc) return;
  const stage = pa.querySelector('.pa-stage'), sheet = pa.querySelector('.pa-sheet'), display = pa.querySelector('.pa-canvas');
  if (pa.classList.contains('studio')) {
    previewStroke(pa,P);
    if (!bound.has(stage) && studioResize) {
      studioResize.disconnect();
      studioResize.observe(stage);
    }
    const popup = pa.querySelector('.pa-menu');
    if (popup) popup.style.top = Math.max(4, Math.min(P.menu.y,pa.clientHeight - popup.offsetHeight - 4)) + 'px';
  }
  // Окно обновляется на месте (морфинг): элементы живут дольше одной отрисовки, поэтому обработчики
  // вешаются на элемент один раз, а ссылки на холст и курсор обновляются при каждой отрисовке.
  const parts = { sheet, display, cursorEl: pa.querySelector('.pa-cursor'), status: text => { const el = root.querySelector('[data-pa-coords]'); if (el) el.textContent = text; } };
  if (!bound.has(stage)) {
    bound.add(stage);
    env = attachTools({
      P, stage, ...parts, doc: () => doc, tool: () => (P.spaceHand ? 'hand' : P.tool),
      changed: () => changed(root), pick: hex => { setColor(hex); refresh(); api.toast(`Цвет ${hex}`); },
      toast: api.toast, text: pt => textInput(root, pt),
    });
    stage.addEventListener('scroll', () => { P.scroll = { x: stage.scrollLeft, y: stage.scrollTop }; }, { passive: true });
    stage.addEventListener('wheel', e => { if (!(e.ctrlKey || e.metaKey)) return; e.preventDefault(); applyZoom(root, (P.zoom || 1) * (e.deltaY < 0 ? 1.12 : 1 / 1.12), { x: e.clientX, y: e.clientY }); }, { passive: false });
    stage.addEventListener('dragover', e => { if ([...(e.dataTransfer?.items || [])].some(i => i.type.startsWith('image/'))) { e.preventDefault(); stage.classList.add('drop'); } });
    stage.addEventListener('dragleave', () => stage.classList.remove('drop'));
    stage.addEventListener('drop', e => { const file = [...(e.dataTransfer?.files || [])].find(f => f.type.startsWith('image/')); stage.classList.remove('drop'); if (!file) return; e.preventDefault(); e.stopPropagation(); openBlob(file, file.name.replace(/\.[^.]+$/, ''), true); });
  } else Object.assign(env, parts);
  env.drawNow();
  drawThumbs(pa);
  // Вид: первый раз — по размеру окна, потом — где был.
  if (P.zoom == null) requestAnimationFrame(() => { fit(root); const s = root.querySelector('.pa-stage'); if (s) { s.scrollLeft = (s.scrollWidth - s.clientWidth) / 2; s.scrollTop = (s.scrollHeight - s.clientHeight) / 2; P.scroll = { x: s.scrollLeft, y: s.scrollTop }; } });
  else if (P.scroll) { stage.scrollLeft = P.scroll.x; stage.scrollTop = P.scroll.y; }
  // Новые элементы диалога «Новый» получают свои обработчики (они появляются и исчезают).
  pa.querySelectorAll('input[name="preset"]').forEach(r => { if (bound.has(r)) return; bound.add(r); r.addEventListener('change', () => { const f = r.form; f.w.value = r.dataset.w; f.h.value = r.dataset.h; }); });
  pa.querySelectorAll('[data-pa-size]').forEach(i => { if (bound.has(i)) return; bound.add(i); i.addEventListener('input', () => { const checked = pa.querySelector('input[name="preset"]:checked'); if (checked) checked.checked = false; }); });
  if (P.dialog) requestAnimationFrame(() => { if (!pa.querySelector('.pa-dialog')?.contains(document.activeElement)) pa.querySelector('.pa-dialog input:not([type="radio"]):not([type="checkbox"]), .pa-dialog button')?.focus(); });
  if (bound.has(pa)) return;
  bound.add(pa);
  pa.addEventListener('keydown', e => onKey(e, root));
  pa.addEventListener('keyup', e => { if (e.key === ' ') { P.spaceHand = false; pa.classList.remove('space-hand'); } });
  // Ползунки и цвета меняются сразу, без перерисовки окна: открытая палитра браузера не закрывается.
  pa.addEventListener('input', e => {
    const f = e.target.dataset.paInput; if (!f) return;
    if (pa.classList.contains('studio')) requestAnimationFrame(() => previewStroke(pa,P));
    const v = e.target.value, out = pa.querySelector(`[data-pa-out="${f}"]`);
    if (f === 'primary' || f === 'secondary') { P[f] = v; pa.style.setProperty(`--pa-${f}`, v); pa.querySelectorAll(`[data-pa-input="${f}"]`).forEach(i => { if (i !== e.target) i.value = v; i.closest('.pa-big-chip')?.style.setProperty('--c', v); }); if (f === 'primary') { const hex = pa.querySelector('.pa-hex'); if (hex) hex.value = v; } return; }
    if (['size', 'opacity', 'hardness', 'smoothing', 'tolerance'].includes(f)) { P.options[optionKey(P.tool)][f] = Number(v); if (out) out.textContent = v + (f === 'size' ? ' px' : ' %'); return; }
    if (f === 'layer-opacity') { const layer = D.activeLayer(doc); P.propStart ??= { id: layer.id, opacity: layer.opacity }; layer.opacity = Number(v); if (out) out.textContent = v + ' %'; env?.redraw(); return; }
    if (f === 'as-layer') P.openAsLayer = e.target.checked;
  });
  pa.addEventListener('change', e => {
    const f = e.target.dataset.paInput;
    if (f === 'primary' || f === 'secondary') { setColor(e.target.value, f); refresh(); return; }
    if (['size', 'opacity', 'hardness', 'smoothing', 'tolerance', 'font'].includes(f)) { if (f === 'font') P.options.text.font = e.target.value; savePrefs(); return; }
    if (f === 'hex') { const v = e.target.value.trim(); if (/^#?[\da-f]{6}$/i.test(v)) { setColor(v.startsWith('#') ? v : '#' + v); refresh(); } else { api.toast('Цвет в виде #4c6fff'); e.target.value = P.primary; } return; }
    if (f === 'layer-opacity') { const layer = D.activeLayer(doc), start = P.propStart; P.propStart = null; if (start && start.id === layer.id && start.opacity !== layer.opacity) { const now = layer.opacity; layer.opacity = start.opacity; D.recordProps(doc, layer, 'Непрозрачность слоя'); layer.opacity = now; D.touch(doc); scheduleDraft(); } refresh(); return; }
    if (f === 'layer-blend') { const layer = D.activeLayer(doc); D.recordProps(doc, layer, 'Режим наложения'); layer.blend = e.target.value; D.touch(doc); scheduleDraft(); refresh(); return; }
    if (e.target.matches('[data-pa-file]') && e.target.files?.[0]) { const file = e.target.files[0]; openBlob(file, file.name.replace(/\.[^.]+$/, ''), P.openAsLayer); }
  });
  pa.addEventListener('submit', e => { const form = e.target.dataset.paForm; if (!form) return; e.preventDefault(); e.stopPropagation(); submit(form, e.target, root); });
  pa.addEventListener('dblclick', e => { if (e.target.closest('.pa-layer-main')) paintClick('pa-layer-rename', '', root); });
  pa.addEventListener('contextmenu', e => { const sw = e.target.closest('[data-extra="pa-color"]'); if (sw) { e.preventDefault(); setColor(sw.dataset.id, 'secondary'); refresh(); } });
  // Закрыть меню щелчком мимо.
  pa.addEventListener('pointerdown', e => { if (P.menu && !e.target.closest('.pa-menu, [data-extra="pa-menu"]')) { P.menu = null; pa.querySelector('.pa-menu')?.remove(); } }, true);
  // Картинка из буфера или перетащенная с компьютера — новым слоем.
  pa.addEventListener('paste', e => { const item = [...(e.clipboardData?.items || [])].find(i => i.type.startsWith('image/')); if (!item) return; e.preventDefault(); if (doc.layers.length >= MAX_LAYERS) { api.toast(`Не больше ${MAX_LAYERS} слоёв`); return; } openBlob(item.getAsFile(), 'Вставка', true); });
  if (!P.dialog && root.closest('.window')?.classList.contains('active') && !root.contains(document.activeElement)) stage.focus({ preventScroll: true });
}
