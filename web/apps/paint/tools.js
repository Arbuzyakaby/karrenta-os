// Альбом 2.0 — инструменты на холсте. Штрих рисуется в отдельный буфер и попадает в слой целиком при
// отпускании: прозрачность маркера не копится внутри одного штриха, а отмена убирает штрих одним шагом.
import { TOOL, SHAPES, optionKey, FONTS, hexToRgba, floodFill, snapAngle, shapeBox, arrowHead, dabs, smoothPoint, growBox, rgbToHex } from './engine.js';
import { makeCanvas, composite, activeLayer, recordPixels, touch } from './document.js';

const PAINT = ['brush', 'pencil', 'marker', 'spray', 'eraser'];
export const isPaintTool = tool => PAINT.includes(tool);
const ctx2d = c => c.getContext('2d');

function dab(c, x, y, r, color, hardness) {
  if (r <= 0) return;
  if (hardness >= 97 || r < 1.6) { c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); return; }
  const [R, G, B] = hexToRgba(color), g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${R},${G},${B},1)`); g.addColorStop(Math.max(.01, hardness / 100), `rgba(${R},${G},${B},1)`); g.addColorStop(1, `rgba(${R},${G},${B},0)`);
  c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
}
function sprayDots(c, x, y, r, color, amount) {
  c.fillStyle = color;
  for (let i = 0; i < amount; i++) { const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * r, s = Math.random() < .2 ? 1.8 : 1.1; c.fillRect(x + Math.cos(a) * d, y + Math.sin(a) * d, s, s); }
}
// Фигура в буфер: контур, заливка или оба (заливка — вторым цветом).
function drawShape(c, tool, a, b, o, colors, mods) {
  const width = o.size, mode = o.mode || 'stroke';
  c.clearRect(0, 0, c.canvas.width, c.canvas.height);
  c.lineWidth = width; c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = colors.primary; c.fillStyle = mode === 'both' ? colors.secondary : colors.primary;
  if (tool === 'line' || tool === 'arrow') {
    const [x1, y1] = mods.shift ? snapAngle(a.x, a.y, b.x, b.y) : [b.x, b.y];
    c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(x1, y1); c.stroke();
    if (tool === 'arrow' && Math.hypot(x1 - a.x, y1 - a.y) > 2) {
      const [p, q] = arrowHead(a.x, a.y, x1, y1, width);
      c.fillStyle = colors.primary; c.beginPath(); c.moveTo(x1, y1); c.lineTo(...p); c.lineTo(...q); c.closePath(); c.fill(); c.stroke();
    }
    return { x: Math.min(a.x, x1), y: Math.min(a.y, y1), w: Math.abs(x1 - a.x), h: Math.abs(y1 - a.y) };
  }
  const box = shapeBox(a.x, a.y, b.x, b.y, { square: mods.shift, center: mods.alt });
  c.beginPath();
  if (tool === 'rect') { const r = Math.min(box.w, box.h, width * 2) * .25; c.roundRect ? c.roundRect(box.x, box.y, box.w, box.h, r) : c.rect(box.x, box.y, box.w, box.h); }
  else c.ellipse(box.x + box.w / 2, box.y + box.h / 2, Math.max(.5, box.w / 2), Math.max(.5, box.h / 2), 0, 0, Math.PI * 2);
  if (mode !== 'stroke') c.fill();
  if (mode !== 'fill') c.stroke();
  return box;
}

// env: P (состояние Альбома), doc(), display (видимый холст), stage, sheet, cursorEl,
// changed(label) — шаг завершён, pick(hex) — пипетка, status(text), zoom()
export function attachTools(env) {
  const { stage } = env;
  let g = null, frame = 0, sprayTimer = 0, work = null, buffer = null;
  const doc = () => env.doc();
  const opts = () => env.P.options[optionKey(env.tool())];
  const colors = () => ({ primary: env.P.primary, secondary: env.P.secondary });
  const ensure = () => {
    const d = doc();
    if (!work || work.width !== d.w || work.height !== d.h) { work = makeCanvas(d.w, d.h); buffer = makeCanvas(d.w, d.h); }
    return d;
  };
  const point = (e, raw = false) => {
    const r = env.display.getBoundingClientRect(), d = doc();
    const x = (e.clientX - r.left) * d.w / r.width, y = (e.clientY - r.top) * d.h / r.height;
    const p = e.pointerType === 'pen' ? Math.max(.08, e.pressure || .5) : 1;
    return raw ? { x, y, p } : { x, y, p };
  };
  // Слой со штрихом в процессе: копия слоя + буфер с нужным наложением и прозрачностью.
  const preview = () => {
    if (!g?.buffered) return null;
    const c = ctx2d(work); c.save(); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.clearRect(0, 0, work.width, work.height); c.drawImage(g.layer.canvas, 0, 0);
    c.globalAlpha = g.alpha; c.globalCompositeOperation = g.op; c.drawImage(buffer, 0, 0); c.restore();
    return { id: g.layer.id, canvas: work };
  };
  const draw = () => { frame = 0; composite(doc(), env.display, preview()); };
  const redraw = () => { if (!frame) frame = requestAnimationFrame(draw); };
  env.redraw = redraw; env.drawNow = draw;

  const moveCursor = e => {
    const el = env.cursorEl; if (!el) return;
    const tool = env.tool(), show = isPaintTool(tool) && !env.P.spaceHand && e.pointerType !== 'touch';
    el.hidden = !show; if (!show) return;
    const r = env.display.getBoundingClientRect(), d = doc(), k = r.width / d.w, size = Math.max(4, opts().size * k);
    const s = env.sheet.getBoundingClientRect(), u = s.width / env.sheet.offsetWidth || 1;
    el.style.width = el.style.height = size / u + 'px';
    el.style.left = (e.clientX - s.left) / u + 'px'; el.style.top = (e.clientY - s.top) / u + 'px';
  };
  const coords = e => { const { x, y } = point(e), d = doc(); env.status(x >= 0 && y >= 0 && x < d.w && y < d.h ? `${Math.floor(x)}, ${Math.floor(y)}` : ''); };

  const pickAt = (x, y) => {
    const d = doc(); if (x < 0 || y < 0 || x >= d.w || y >= d.h) return;
    const px = env.display.getContext('2d').getImageData(Math.floor(x), Math.floor(y), 1, 1).data;
    if (px[3] === 0) { env.toast('Здесь прозрачно — цвет не взят'); return; }
    env.pick(rgbToHex(px[0], px[1], px[2]));
  };
  const commit = label => {
    const d = doc(), { layer, box } = g;
    if (box && recordPixels(d, layer, { x: box.x - 2, y: box.y - 2, w: box.w + 4, h: box.h + 4 }, label)) {
      const c = ctx2d(layer.canvas); c.save(); c.globalAlpha = g.alpha; c.globalCompositeOperation = g.op; c.drawImage(buffer, 0, 0); c.restore();
      touch(d); env.changed(label);
    }
  };
  const stopSpray = () => { clearInterval(sprayTimer); sprayTimer = 0; };
  const capture = e => { try { stage.setPointerCapture(e.pointerId); } catch {} };

  const paintTo = (pt) => {
    const o = opts(), tool = g.tool, c = ctx2d(buffer);
    const next = smoothPoint(g.smooth, pt, o.smoothing ?? 0); g.smooth = next;
    const radius = p => Math.max(.5, o.size / 2 * (tool === 'pencil' ? 1 : (.25 + .75 * p)));
    if (tool === 'spray') { sprayDots(c, next.x, next.y, o.size / 2, g.color, Math.ceil(o.size * .5)); g.box = growBox(g.box, next.x, next.y, o.size / 2 + 2); g.last = next; return; }
    const spacing = Math.max(.6, o.size * (tool === 'pencil' ? .25 : .12));
    const { points, carry } = dabs(g.last, next, spacing, g.carry); g.carry = carry;
    for (const q of points) { const r = radius(q.p); dab(c, q.x, q.y, r, g.color, o.hardness ?? 100); g.box = growBox(g.box, q.x, q.y, r + 2); }
    g.last = next;
  };

  const down = e => {
    if (g || (e.button !== 0 && e.button !== 1)) return;
    const d = ensure(), tool = env.tool(), layer = activeLayer(d), pt = point(e);
    stage.focus({ preventScroll: true });
    if (e.button === 1 || env.P.spaceHand || tool === 'hand') { e.preventDefault(); g = { tool: 'hand', x: e.clientX, y: e.clientY, sl: stage.scrollLeft, st: stage.scrollTop }; capture(e); stage.classList.add('grabbing'); return; }
    if (tool === 'picker' || (e.altKey && isPaintTool(tool))) { pickAt(pt.x, pt.y); return; }
    if (tool === 'text') { e.preventDefault(); env.text(pt); return; }
    if (!layer.visible) { env.toast('Слой скрыт — включите его, чтобы рисовать'); return; }
    e.preventDefault();
    if (tool === 'fill') {
      const o = opts(), c = ctx2d(layer.canvas), data = c.getImageData(0, 0, d.w, d.h);
      const res = floodFill(data.data, d.w, d.h, pt.x, pt.y, hexToRgba(env.P.primary, Math.round(255 * (o.opacity ?? 100) / 100)), o.tolerance ?? 24);
      if (!res.count) return;
      recordPixels(d, layer, res.box, 'Заливка');
      c.putImageData(data, 0, 0, res.box.x, res.box.y, res.box.w, res.box.h);
      touch(d); env.changed('Заливка'); redraw(); return;
    }
    if (tool === 'move') {
      const copy = makeCanvas(d.w, d.h); ctx2d(copy).drawImage(layer.canvas, 0, 0);
      g = { tool, layer, copy, start: pt, dx: 0, dy: 0, recorded: false };
      capture(e); return;
    }
    const o = opts(), eraser = tool === 'eraser';
    ctx2d(buffer).clearRect(0, 0, d.w, d.h);
    g = { tool, layer, buffered: true, box: null, carry: 0, start: pt, last: pt, smooth: null, color: eraser ? '#000000' : env.P.primary, alpha: (o.opacity ?? 100) / 100, op: eraser ? 'destination-out' : tool === 'marker' ? 'multiply' : 'source-over' };
    capture(e);
    if (SHAPES.includes(tool)) { g.mods = { shift: e.shiftKey, alt: e.altKey }; return; }
    // Shift: прямая от последней точки прошлого штриха.
    if (e.shiftKey && env.P.lastPoint && tool !== 'spray') { g.last = { ...env.P.lastPoint, p: pt.p }; paintTo(pt); }
    else { g.smooth = pt; paintTo({ ...pt }); if (tool !== 'spray') { const r = Math.max(.5, o.size / 2 * (tool === 'pencil' ? 1 : (.25 + .75 * pt.p))); dab(ctx2d(buffer), pt.x, pt.y, r, g.color, o.hardness ?? 100); g.box = growBox(g.box, pt.x, pt.y, r + 2); } }
    if (tool === 'spray') sprayTimer = setInterval(() => { if (g?.tool === 'spray') { paintTo({ ...g.last }); redraw(); } }, 40);
    redraw();
  };
  const move = e => {
    moveCursor(e); coords(e);
    if (!g) return;
    if (g.tool === 'hand') { stage.scrollLeft = g.sl - (e.clientX - g.x); stage.scrollTop = g.st - (e.clientY - g.y); return; }
    if (g.tool === 'move') {
      const pt = point(e), d = doc(); let dx = Math.round(pt.x - g.start.x), dy = Math.round(pt.y - g.start.y);
      if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      if (!g.recorded && (dx || dy)) { recordPixels(d, g.layer, { x: 0, y: 0, w: d.w, h: d.h }, 'Перемещение слоя'); g.recorded = true; }
      const c = ctx2d(g.layer.canvas); c.clearRect(0, 0, d.w, d.h); c.drawImage(g.copy, dx, dy); g.dx = dx; g.dy = dy;
      env.status(`Сдвиг ${dx}, ${dy}`); redraw(); return;
    }
    if (SHAPES.includes(g.tool)) { const pt = point(e); g.mods = { shift: e.shiftKey, alt: e.altKey }; g.end = pt; g.box = drawShape(ctx2d(buffer), g.tool, g.start, pt, opts(), colors(), g.mods); g.box = { x: g.box.x - opts().size, y: g.box.y - opts().size, w: g.box.w + opts().size * 2, h: g.box.h + opts().size * 2 }; redraw(); return; }
    const events = e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e];
    for (const ev of events) paintTo(point(ev));
    redraw();
  };
  const up = () => {
    if (!g) return;
    stopSpray(); stage.classList.remove('grabbing');
    const tool = g.tool;
    if (tool === 'move') { if (g.recorded) { touch(doc()); env.changed('Перемещение слоя'); } g = null; env.status(''); return; }
    if (tool === 'hand') { g = null; return; }
    if (SHAPES.includes(tool) && !g.end) { g = null; redraw(); return; }
    const label = TOOL[tool]?.label || 'Рисование';
    commit(label);
    if (isPaintTool(tool)) env.P.lastPoint = g.last && { x: g.last.x, y: g.last.y };
    g = null; ctx2d(buffer).clearRect(0, 0, buffer.width, buffer.height); redraw();
  };
  const cancel = () => { if (!g) return; stopSpray(); if (g.tool === 'move') { const d = doc(), c = ctx2d(g.layer.canvas); c.clearRect(0, 0, d.w, d.h); c.drawImage(g.copy, 0, 0); if (g.recorded) d.history.takeUndo(); } g = null; if (buffer) ctx2d(buffer).clearRect(0, 0, buffer.width, buffer.height); redraw(); };

  stage.addEventListener('pointerdown', down);
  stage.addEventListener('pointermove', move);
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', cancel);
  stage.addEventListener('lostpointercapture', up);
  stage.addEventListener('pointerleave', () => { if (env.cursorEl) env.cursorEl.hidden = true; if (!g) env.status(''); });
  stage.addEventListener('contextmenu', e => { if (e.target.closest('.pa-sheet')) e.preventDefault(); });

  // Текст: поле поверх холста, Enter — в слой, Shift+Enter — новая строка, Esc — отмена.
  env.commitText = (pt, value) => {
    const d = ensure(), layer = activeLayer(d), o = env.P.options.text;
    if (!value.trim()) return;
    const c = ctx2d(buffer); c.clearRect(0, 0, d.w, d.h);
    c.font = `${o.bold ? 700 : 500} ${o.size}px ${(FONTS[o.font] || FONTS.astra)[1]}`; c.fillStyle = env.P.primary; c.textBaseline = 'top';
    const lines = value.split('\n'), lh = o.size * 1.22; let wmax = 0;
    lines.forEach((line, i) => { c.fillText(line, pt.x, pt.y + i * lh); wmax = Math.max(wmax, c.measureText(line).width); });
    g = { tool: 'text', layer, buffered: true, alpha: (o.opacity ?? 100) / 100, op: 'source-over', box: { x: pt.x - 4, y: pt.y - 4, w: wmax + 8, h: lines.length * lh + 8 } };
    commit('Текст'); g = null; c.clearRect(0, 0, d.w, d.h); redraw();
  };
  env.cancelGesture = cancel;
  draw();
  return env;
}
