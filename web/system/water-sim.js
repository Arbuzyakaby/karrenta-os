// Живая вода (4.1): настоящая волна на поверхности Dock и капли.
// Сетка высот с волновым уравнением: палец и курсор оставляют след, нажатие бросает каплю,
// волны расходятся, отражаются от краёв и затухают. Рисуется в маленький canvas поверх значков (overlay),
// браузер растягивает его с мягким сглаживанием. Когда вода успокоилась, цикл останавливается.

const CELL = 5;            // размер ячейки сетки в CSS-пикселях
const DAMPING = 0.988;     // затухание за шаг: чем ближе к 1, тем дольше бежит волна
const STEPS = 1;           // шагов симуляции за кадр — скорость волны
const REST = 0.006;        // ниже этой высоты волны вода считается спокойной

const surfaces = new Set();
let frame = 0, active = false, ambientTimer = 0, enabled = () => false;

class Surface {
  constructor(host) {
    this.host = host;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'sm-sim';
    this.canvas.setAttribute('aria-hidden', 'true');
    this.ctx = this.canvas.getContext('2d', { alpha: true, willReadFrequently: false });
    this.cols = 0; this.rows = 0; this.energy = 0;
    this.attach();
    // Dock и капля перерисовывают содержимое через innerHTML — canvas возвращается на место.
    this.watch = new MutationObserver(() => { if (this.canvas.parentNode !== this.host) this.attach(); });
    this.watch.observe(host, { childList: true });
    this.sizer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => this.resize()) : null;
    this.sizer?.observe(host);
    this.resize();
  }
  attach() { this.host.prepend(this.canvas); }
  resize() {
    const w = this.host.offsetWidth, h = this.host.offsetHeight;
    const cols = Math.max(4, Math.ceil(w / CELL) + 2), rows = Math.max(4, Math.ceil(h / CELL) + 2);
    if (cols === this.cols && rows === this.rows) return;
    // Лупа Dock меняет его ширину на каждом движении курсора — волна переносится в новую сетку, а не пропадает.
    const old = this.cur ? { cur: this.cur, prev: this.prev, cols: this.cols, rows: this.rows } : null;
    this.cols = cols; this.rows = rows;
    this.cur = new Float32Array(cols * rows); this.prev = new Float32Array(cols * rows);
    if (old) {
      const dx = Math.round((cols - old.cols) / 2), dy = Math.round((rows - old.rows) / 2);
      for (let y = 1; y < old.rows - 1; y++) {
        const ny = y + dy; if (ny < 1 || ny >= rows - 1) continue;
        for (let x = 1; x < old.cols - 1; x++) {
          const nx = x + dx; if (nx < 1 || nx >= cols - 1) continue;
          this.cur[ny * cols + nx] = old.cur[y * old.cols + x]; this.prev[ny * cols + nx] = old.prev[y * old.cols + x];
        }
      }
    }
    this.canvas.width = cols; this.canvas.height = rows;
    this.image = this.ctx.createImageData(cols, rows);
    this.colors();
  }
  // Цвета берутся из темы: блик — белый (в тёмной теме мятный), тень — глубокая вода.
  colors() {
    const style = getComputedStyle(this.host);
    const deep = (style.getPropertyValue('--sm-water-deep') || '79 184 160').trim().split(/[\s,]+/).map(Number);
    const dark = Boolean(this.host.closest('#desktop.dark'));
    this.deep = deep.length >= 3 ? deep : [79, 184, 160];
    this.light = dark ? [170, 255, 225] : [255, 255, 255];
    this.gain = dark ? 0.75 : 1;
  }
  // Капля или след в точке экрана (x, y), радиус в ячейках.
  disturb(x, y, strength = 1, radius = 2.2) {
    const r = this.host.getBoundingClientRect();
    if (!r.width || x < r.left - 4 || x > r.right + 4 || y < r.top - 4 || y > r.bottom + 4) return false;
    const sx = r.width / (this.cols - 2), sy = r.height / (this.rows - 2);
    const cx = (x - r.left) / sx + 1, cy = (y - r.top) / sy + 1, rr = Math.ceil(radius);
    for (let j = -rr; j <= rr; j++) for (let i = -rr; i <= rr; i++) {
      const gx = Math.round(cx + i), gy = Math.round(cy + j);
      if (gx < 1 || gy < 1 || gx >= this.cols - 1 || gy >= this.rows - 1) continue;
      const d = Math.hypot(gx - cx, gy - cy) / radius;
      if (d < 1) this.cur[gy * this.cols + gx] -= strength * (Math.cos(d * Math.PI) + 1) * 0.5;
    }
    this.energy = Math.max(this.energy, strength);
    return true;
  }
  step() {
    const { cols, rows } = this;
    let cur = this.cur, prev = this.prev, energy = 0;
    for (let s = 0; s < STEPS; s++) {
      for (let y = 1; y < rows - 1; y++) {
        let i = y * cols + 1;
        for (let x = 1; x < cols - 1; x++, i++) {
          const v = ((cur[i - 1] + cur[i + 1] + cur[i - cols] + cur[i + cols]) * 0.5 - prev[i]) * DAMPING;
          prev[i] = v;
        }
      }
      const t = cur; cur = prev; prev = t;
    }
    this.cur = cur; this.prev = prev;
    // Энергия — самая высокая волна, а не среднее: одна капля на длинном Dock иначе гасла бы сразу.
    for (let i = 0; i < cur.length; i++) { const v = cur[i] < 0 ? -cur[i] : cur[i]; if (v > energy) energy = v; }
    this.energy = energy;
    return this.energy > REST;
  }
  // Свет падает сверху слева: склон к свету — блик, от света — тень глубокой воды.
  draw() {
    const { cols, rows, cur } = this, data = this.image.data;
    const [lr, lg, lb] = this.light, [dr, dg, db] = this.deep, gain = this.gain;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const i = y * cols + x, o = i * 4;
        const gx = (x > 0 && x < cols - 1) ? cur[i + 1] - cur[i - 1] : 0;
        const gy = (y > 0 && y < rows - 1) ? cur[i + cols] - cur[i - cols] : 0;
        const shade = (gx * 0.7 + gy * 0.9) * 5.5;
        if (shade > 0) { data[o] = lr; data[o + 1] = lg; data[o + 2] = lb; data[o + 3] = Math.min(230, shade * 255 * gain); }
        else { data[o] = dr; data[o + 1] = dg; data[o + 2] = db; data[o + 3] = Math.min(190, -shade * 220 * gain); }
      }
    }
    this.ctx.putImageData(this.image, 0, 0);
  }
  clear() { this.cur.fill(0); this.prev.fill(0); this.energy = 0; this.ctx.clearRect(0, 0, this.cols, this.rows); }
  destroy() { this.watch.disconnect(); this.sizer?.disconnect(); this.canvas.remove(); }
}

function loop() {
  frame = 0;
  if (!enabled() || document.hidden) { active = false; return; }
  let moving = false;
  for (const s of surfaces) {
    if (!s.host.isConnected || !s.host.offsetWidth) continue;
    if (s.energy > REST) { const alive = s.step(); s.draw(); if (alive) moving = true; else s.clear(); }
  }
  active = moving;
  if (moving) frame = requestAnimationFrame(loop);
}
const wake = () => { if (!frame && enabled() && !document.hidden) { active = true; frame = requestAnimationFrame(loop); } };

// Редкие капли сами по себе — вода живая, даже когда к ней не прикасаются.
function ambient() {
  clearTimeout(ambientTimer);
  ambientTimer = setTimeout(() => {
    if (enabled() && !document.hidden) {
      const list = [...surfaces].filter(s => s.host.isConnected && s.host.offsetWidth > 60);
      const s = list[Math.floor(Math.random() * list.length)];
      if (s) {
        const r = s.host.getBoundingClientRect();
        s.disturb(r.left + r.width * (0.1 + Math.random() * 0.8), r.top + r.height * (0.25 + Math.random() * 0.5), 0.35 + Math.random() * 0.3, 1.6);
        wake();
      }
    }
    ambient();
  }, 3200 + Math.random() * 4200);
}

export function addSurface(host) {
  for (const s of surfaces) if (!s.host.isConnected) { s.destroy(); surfaces.delete(s); }
  if (!host || [...surfaces].some(s => s.host === host)) return;
  surfaces.add(new Surface(host));
}
// Капля в точке экрана: отвечает та поверхность, над которой точка.
export function drop(x, y, strength = 1, radius = 2.4) {
  if (!enabled()) return false;
  let hit = false;
  for (const s of surfaces) if (s.host.isConnected && s.disturb(x, y, strength, radius)) hit = true;
  if (hit) wake();
  return hit;
}
export function refreshColors() { for (const s of surfaces) s.colors(); }
export function clearAll() { cancelAnimationFrame(frame); frame = 0; active = false; for (const s of surfaces) s.clear(); }

export function initWaterSim({ isEnabled }) {
  enabled = isEnabled;
  // След от курсора и пальца: сила зависит от скорости, медленное движение почти не волнует воду.
  let lx = 0, ly = 0, lt = 0;
  addEventListener('pointermove', e => {
    if (!enabled()) return;
    const now = performance.now(), dt = Math.max(8, now - lt), speed = Math.hypot(e.clientX - lx, e.clientY - ly) / dt;
    lx = e.clientX; ly = e.clientY; lt = now;
    if (speed < 0.05 || !e.target.closest?.('#dock, #corner-drop')) return;
    drop(e.clientX, e.clientY, Math.min(0.55, speed * 0.32), 1.6);
  }, { passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  ambient();
}
