// Альбом 2.0 — чистая логика без DOM: инструменты, палитра, масштаб, заливка, геометрия фигур и бюджет истории.
// Всё здесь проверяется тестами в Node; холсты, слои и события живут в document.js, tools.js и index.js.

export const MAX_SIDE = 4096;
export const MAX_LAYERS = 12;
export const PRESETS = [
  ['album', 'Альбом', 1200, 800], ['hd', 'Full HD', 1920, 1080], ['square', 'Квадрат', 1080, 1080],
  ['story', 'Сторис', 1080, 1920], ['a4', 'Лист A4', 1240, 1754], ['icon', 'Значок', 512, 512],
];
export const BACKGROUNDS = [['white', 'Белый', '#ffffff'], ['paper', 'Бумага', '#fbf8f1'], ['sky', 'Небо', '#eaf1ff'], ['night', 'Ночь', '#10183a'], ['transparent', 'Прозрачный', null]];
export const BLENDS = [['source-over', 'Обычный'], ['multiply', 'Умножение'], ['screen', 'Осветление'], ['overlay', 'Перекрытие'], ['darken', 'Затемнение'], ['lighten', 'Замена светлым'], ['color-dodge', 'Осветление основы'], ['difference', 'Разница']];
// Инструменты: группа задаёт, какие настройки показывает строка параметров.
export const TOOLS = [
  { id: 'brush', label: 'Кисть', icon: 'brush', key: 'b', group: 'paint', hint: 'Shift — прямая от прошлой точки, Alt — пипетка' },
  { id: 'pencil', label: 'Карандаш', icon: 'pencil', key: 'p', group: 'paint', hint: 'Тонкая твёрдая линия' },
  { id: 'marker', label: 'Маркер', icon: 'marker', key: 'm', group: 'paint', hint: 'Полупрозрачный, не темнеет внутри одного штриха' },
  { id: 'spray', label: 'Распылитель', icon: 'spray', key: 's', group: 'paint', hint: 'Держите на месте, чтобы краски стало больше' },
  { id: 'eraser', label: 'Ластик', icon: 'eraser', key: 'e', group: 'paint', hint: 'Стирает до прозрачности' },
  { id: 'fill', label: 'Заливка', icon: 'bucket', key: 'g', group: 'fill', hint: 'Заливает область похожего цвета на текущем слое' },
  { id: 'picker', label: 'Пипетка', icon: 'eyedropper', key: 'i', group: 'none', hint: 'Берёт цвет с картинки' },
  { id: 'line', label: 'Линия', icon: 'line', key: 'l', group: 'shape', hint: 'Shift — шаг 45°' },
  { id: 'rect', label: 'Прямоугольник', icon: 'square', key: 'r', group: 'shape', hint: 'Shift — квадрат, Alt — от центра' },
  { id: 'ellipse', label: 'Эллипс', icon: 'circle', key: 'o', group: 'shape', hint: 'Shift — круг, Alt — от центра' },
  { id: 'arrow', label: 'Стрелка', icon: 'arrowRight', key: 'a', group: 'shape', hint: 'Shift — шаг 45°' },
  { id: 'text', label: 'Текст', icon: 'type', key: 't', group: 'text', hint: 'Щёлкните по холсту и пишите. Enter — готово, Shift+Enter — новая строка' },
  { id: 'move', label: 'Перемещение', icon: 'move', key: 'v', group: 'none', hint: 'Двигает весь текущий слой. Стрелки — на 1 px, с Shift — на 10 px' },
  { id: 'hand', label: 'Рука', icon: 'hand', key: 'h', group: 'none', hint: 'Двигает вид. Пробел — рука на время' },
];
export const TOOL = Object.fromEntries(TOOLS.map(t => [t.id, t]));
export const SHAPES = ['line', 'rect', 'ellipse', 'arrow'];
// Настройки каждого инструмента запоминаются отдельно: у ластика свой размер, у маркера своя прозрачность.
export const TOOL_DEFAULTS = {
  brush: { size: 14, opacity: 100, hardness: 75, smoothing: 35 },
  pencil: { size: 3, opacity: 100, hardness: 100, smoothing: 10 },
  marker: { size: 24, opacity: 45, hardness: 100, smoothing: 30 },
  spray: { size: 36, opacity: 100, hardness: 100, smoothing: 0 },
  eraser: { size: 30, opacity: 100, hardness: 85, smoothing: 25 },
  fill: { tolerance: 24, opacity: 100 },
  shape: { size: 5, opacity: 100, mode: 'stroke' },
  text: { size: 44, opacity: 100, font: 'astra', bold: false },
};
export const optionKey = tool => SHAPES.includes(tool) ? 'shape' : tool;
const FONT_BASE = {
  astra: ['Manrope', "'Manrope', 'Onest', 'Roboto', system-ui, sans-serif"],
  display: ['Unbounded', "'Unbounded', 'Onest', 'Roboto', sans-serif"],
  serif: ['С засечками', "Georgia, 'Times New Roman', serif"],
  mono: ['Моноширинный', "'Cascadia Code', Consolas, monospace"],
  hand: ['Рукописный', "'Segoe Print', 'Comic Sans MS', 'Segoe UI', cursive"],
};
const FONT_TT = {
  astra: "'Onest', 'Roboto', 'Segoe UI', sans-serif",
  display: "'Onest', 'Roboto', 'Segoe UI', sans-serif",
  serif: "'Times New Roman', 'Noto Serif', serif",
  mono: "'Cascadia Code', Consolas, monospace",
  hand: "'Onest', 'Roboto', 'Segoe UI', sans-serif",
};
export function fontFamilyFor(id, lang = (typeof document !== 'undefined' && document?.documentElement?.lang) || '') {
  const key = FONT_BASE[id] ? id : 'astra';
  const code = String(lang || '').toLowerCase();
  if (code === 'tt' || code.startsWith('tt-')) return FONT_TT[key] || FONT_BASE[key][1];
  return FONT_BASE[key][1];
}
export const FONTS = Object.fromEntries(
  Object.entries(FONT_BASE).map(([id, [label, fallback]]) => {
    const entry = [label, fallback];
    Object.defineProperty(entry, 1, {
      enumerable: true,
      configurable: true,
      get() { return fontFamilyFor(id); },
    });
    return [id, entry];
  }),
);
export const PALETTE = ['#10183a', '#5b6488', '#a3aec8', '#ffffff', '#4c6fff', '#2ec5e6', '#8b6bff', '#ff6fa3', '#e8365c', '#ff8a5c', '#ffb547', '#ffd66e', '#3fbf7f', '#1a9f8a', '#7b4a2e', '#f2d4b6'];
export const EFFECTS = [['grayscale(1)', 'Чёрно-белое'], ['sepia(1)', 'Сепия'], ['invert(1)', 'Инверсия'], ['blur(2px)', 'Размытие'], ['brightness(1.15)', 'Ярче'], ['brightness(.87)', 'Темнее'], ['contrast(1.25)', 'Контрастнее'], ['saturate(1.5)', 'Сочнее'], ['saturate(.5)', 'Приглушить цвета']];

// ——— Масштаб ———
export const ZOOMS = [.1, .125, .25, .33, .5, .67, .75, 1, 1.25, 1.5, 2, 3, 4, 6, 8];
export const clampZoom = z => Math.min(8, Math.max(.1, Number(z) || 1));
export function nextZoom(z, dir) {
  const current = clampZoom(z);
  if (dir > 0) return ZOOMS.find(v => v > current + 1e-6) ?? 8;
  return [...ZOOMS].reverse().find(v => v < current - 1e-6) ?? .1;
}
// Холст целиком в видимой области с полями; больше 100 % по умолчанию не увеличиваем.
export function fitZoom(w, h, viewW, viewH, pad = 48) {
  if (!w || !h || viewW <= pad || viewH <= pad) return 1;
  return clampZoom(Math.min(1, (viewW - pad) / w, (viewH - pad) / h));
}
export const zoomLabel = z => `${Math.round(clampZoom(z) * 100)} %`;

// ——— Цвет ———
export function hexToRgba(hex, alpha = 255) {
  const m = /^#?([\da-f]{3}|[\da-f]{6})$/i.exec(String(hex).trim());
  if (!m) return [0, 0, 0, alpha];
  const h = m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), alpha];
}
export const rgbToHex = (r, g, b) => '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
// Недавние цвета: новый — первым, без повторов, не больше max.
export function pushRecent(list = [], color, max = 10) {
  const c = String(color).toLowerCase();
  if (!/^#[\da-f]{6}$/.test(c)) return list;
  return [c, ...list.filter(x => x !== c)].slice(0, max);
}

// ——— Заливка ———
// Заливка по строкам (scanline): закрашивает связную область, похожую на цвет в точке (x, y).
// Допуск 0–100 — насколько цвет может отличаться (по наибольшей разнице каналов, с учётом прозрачности).
// Меняет data на месте и возвращает число закрашенных точек и прямоугольник изменений.
export function floodFill(data, w, h, x, y, rgba, tolerance = 0) {
  x = Math.floor(x); y = Math.floor(y);
  if (x < 0 || y < 0 || x >= w || y >= h) return { count: 0, box: null };
  const start = (y * w + x) * 4, target = [data[start], data[start + 1], data[start + 2], data[start + 3]];
  const limit = Math.round(Math.max(0, Math.min(100, tolerance)) * 2.55);
  if (target.every((v, i) => v === rgba[i]) ) return { count: 0, box: null };
  const near = i => Math.abs(data[i] - target[0]) <= limit && Math.abs(data[i + 1] - target[1]) <= limit && Math.abs(data[i + 2] - target[2]) <= limit && Math.abs(data[i + 3] - target[3]) <= limit;
  const done = new Uint8Array(w * h), stack = [x, y];
  let count = 0, minX = x, maxX = x, minY = y, maxY = y;
  while (stack.length) {
    const py = stack.pop(), px = stack.pop();
    let lx = px;
    while (lx >= 0 && !done[py * w + lx] && near((py * w + lx) * 4)) lx--;
    lx++;
    let up = false, down = false;
    for (let cx = lx; cx < w; cx++) {
      const p = py * w + cx;
      if (done[p] || !near(p * 4)) break;
      done[p] = 1; const i = p * 4;
      data[i] = rgba[0]; data[i + 1] = rgba[1]; data[i + 2] = rgba[2]; data[i + 3] = rgba[3];
      count++; if (cx < minX) minX = cx; if (cx > maxX) maxX = cx; if (py < minY) minY = py; if (py > maxY) maxY = py;
      if (py > 0) { const q = p - w; const ok = !done[q] && near(q * 4); if (ok && !up) { stack.push(cx, py - 1); up = true; } else if (!ok) up = false; }
      if (py < h - 1) { const q = p + w; const ok = !done[q] && near(q * 4); if (ok && !down) { stack.push(cx, py + 1); down = true; } else if (!ok) down = false; }
    }
  }
  return { count, box: count ? { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 } : null };
}

// ——— Геометрия ———
// Линия со Shift прилипает к шагу 45°.
export function snapAngle(x0, y0, x1, y1, step = Math.PI / 4) {
  const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
  if (!len) return [x1, y1];
  const a = Math.round(Math.atan2(dy, dx) / step) * step;
  return [x0 + Math.cos(a) * len, y0 + Math.sin(a) * len];
}
// Прямоугольник фигуры из двух точек: Shift — квадрат, Alt — от центра.
export function shapeBox(x0, y0, x1, y1, { square = false, center = false } = {}) {
  let dx = x1 - x0, dy = y1 - y0;
  if (square) { const s = Math.max(Math.abs(dx), Math.abs(dy)); dx = Math.sign(dx || 1) * s; dy = Math.sign(dy || 1) * s; }
  if (center) return { x: x0 - Math.abs(dx), y: y0 - Math.abs(dy), w: Math.abs(dx) * 2, h: Math.abs(dy) * 2 };
  return { x: Math.min(x0, x0 + dx), y: Math.min(y0, y0 + dy), w: Math.abs(dx), h: Math.abs(dy) };
}
// Наконечник стрелки: две точки по сторонам от конца линии.
export function arrowHead(x0, y0, x1, y1, width) {
  const a = Math.atan2(y1 - y0, x1 - x0), len = Math.max(10, width * 3.6), spread = Math.PI / 7;
  return [[x1 - len * Math.cos(a - spread), y1 - len * Math.sin(a - spread)], [x1 - len * Math.cos(a + spread), y1 - len * Math.sin(a + spread)]];
}
// Точки-отпечатки кисти между двумя положениями с шагом spacing; нажим плавно меняется вдоль отрезка.
export function dabs(from, to, spacing, carry = 0) {
  const dx = to.x - from.x, dy = to.y - from.y, len = Math.hypot(dx, dy), out = [];
  if (!len) return { points: out, carry };
  let t = spacing - carry;
  while (t <= len) { const k = t / len; out.push({ x: from.x + dx * k, y: from.y + dy * k, p: from.p + (to.p - from.p) * k }); t += spacing; }
  return { points: out, carry: len - (t - spacing) };
}
// Сглаживание дрожания руки: точка подтягивается к указателю тем медленнее, чем сильнее сглаживание (0–100).
export function smoothPoint(prev, raw, amount) {
  if (!prev) return { ...raw };
  const k = 1 - Math.max(0, Math.min(100, amount)) / 100 * .82;
  return { x: prev.x + (raw.x - prev.x) * k, y: prev.y + (raw.y - prev.y) * k, p: raw.p };
}
// Прямоугольник, накрывающий набор точек с запасом pad, обрезанный по холсту.
export function clipBox(box, w, h) {
  if (!box) return null;
  const x = Math.max(0, Math.floor(box.x)), y = Math.max(0, Math.floor(box.y));
  const r = Math.min(w, Math.ceil(box.x + box.w)), b = Math.min(h, Math.ceil(box.y + box.h));
  return r > x && b > y ? { x, y, w: r - x, h: b - y } : null;
}
export function growBox(box, x, y, pad) {
  const n = { x: x - pad, y: y - pad, w: pad * 2, h: pad * 2 };
  if (!box) return n;
  const l = Math.min(box.x, n.x), t = Math.min(box.y, n.y), r = Math.max(box.x + box.w, n.x + n.w), b = Math.max(box.y + box.h, n.y + n.h);
  return { x: l, y: t, w: r - l, h: b - t };
}
// Размер нового холста: целые числа от 16 до MAX_SIDE.
export const clampSide = v => Math.max(16, Math.min(MAX_SIDE, Math.round(Number(v) || 0)));
// Картинка больше MAX_SIDE уменьшается с сохранением пропорций.
export function fitSize(w, h, max = MAX_SIDE) {
  const k = Math.min(1, max / Math.max(w, h));
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
}
export const nextLayerName = layers => { let n = layers.length; const names = new Set(layers.map(l => l.name)); while (names.has(`Слой ${n}`)) n++; return `Слой ${n}`; };

// ——— История ———
// Два стека с ограничением по шагам и по памяти: старые шаги вытесняются, когда бюджет кончается.
export class History {
  constructor({ steps = 50, bytes = 220 * 1024 * 1024 } = {}) { this.steps = steps; this.bytes = bytes; this.undoStack = []; this.redoStack = []; }
  get used() { return [...this.undoStack, ...this.redoStack].reduce((n, e) => n + (e.bytes || 0), 0); }
  push(entry) {
    this.undoStack.push(entry); this.redoStack = [];
    while (this.undoStack.length > this.steps || (this.used > this.bytes && this.undoStack.length > 1)) this.undoStack.shift();
  }
  takeUndo() { return this.undoStack.pop() || null; }
  takeRedo() { return this.redoStack.pop() || null; }
  // После отмены сюда кладётся обратный шаг, чтобы его можно было вернуть.
  keepRedo(entry) { this.redoStack.push(entry); }
  keepUndo(entry) { this.undoStack.push(entry); }
  clear() { this.undoStack = []; this.redoStack = []; }
  get canUndo() { return this.undoStack.length > 0; }
  get canRedo() { return this.redoStack.length > 0; }
  label(stack) { return stack.at(-1)?.label || ''; }
}
