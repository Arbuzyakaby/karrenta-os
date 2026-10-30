// Шар моста Windows: объёмная сфера из множества светящихся точек в духе HarmonyOS.
// Точки лежат равномерно (спираль Фибоначчи), сфера медленно вращается и «дышит» мягкими волнами;
// ближние точки крупнее и ярче, дальние — мельче и прозрачнее. Когда над шаром несут файл, он раздувается
// и волнуется сильнее; после броска по нему проходит волна. Один рисовальщик для окна моста и мини-шара.
const TAU = Math.PI * 2, GOLDEN = Math.PI * (3 - Math.sqrt(5));
const holes = new Set();
let frame = 0;

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.querySelector('#desktop')?.classList.contains('no-motion');
function sphere(count) {
  return Array.from({ length: count }, (_, i) => {
    const y = 1 - (i + 0.5) / count * 2, ring = Math.sqrt(1 - y * y), a = i * GOLDEN;
    return { x: Math.cos(a) * ring, y, z: Math.sin(a) * ring, lat: Math.acos(y), lon: a % TAU, seed: Math.random() * TAU };
  });
}
// Цвет по положению на экране: сверху голубой, в центре фирменный синий, снизу сиреневый.
const mix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
const CYAN = [94, 208, 255], BLUE = [10, 89, 247], VIOLET = [120, 98, 255], GREY = [150, 162, 184];
const tone = t => t < 0.5 ? mix(CYAN, BLUE, t * 2) : mix(BLUE, VIOLET, (t - 0.5) * 2);

export function attachHole(canvas, { small = false, sleeping = false } = {}) {
  if (!canvas) return null;
  let hole = [...holes].find(h => h.canvas === canvas);
  if (hole) { hole.sleeping = sleeping; redrawHoles(); return hole; }
  hole = { canvas, small, sleeping, pull: 0, target: 0, wave: -1, wake: sleeping ? 0 : 1, time: Math.random() * 10, last: performance.now(), spin: Math.random() * TAU, dots: sphere(small ? 320 : 1100) };
  holes.add(hole);
  redrawHoles();
  return hole;
}
export const holeFor = canvas => [...holes].find(h => h.canvas === canvas);
// pull 0…1: над шаром несут файл. flash — волна по шару после броска.
export function setPull(canvas, value) { const h = holeFor(canvas); if (h) { h.target = value; redrawHoles(); } }
export function flash(canvas) { const h = holeFor(canvas); if (h) { h.wave = 0; redrawHoles(); } }
export function redrawHoles() { if (!frame) frame = requestAnimationFrame(loop); }

function loop(now) {
  frame = 0;
  for (const hole of holes) {
    if (!hole.canvas.isConnected) { holes.delete(hole); continue; }
    draw(hole, now);
  }
  // Без движения шар рисуется один раз и перерисовывается только по запросу.
  if (holes.size && !still()) frame = requestAnimationFrame(loop);
}

function draw(hole, now) {
  const { canvas } = hole, dpr = Math.min(2, devicePixelRatio || 1);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const moving = !still(), dt = moving ? Math.min(0.05, (now - hole.last) / 1000) : 0;
  hole.last = now; hole.time += dt;
  const ease = k => Math.min(1, moving ? dt * k : 1);
  hole.pull += (hole.target - hole.pull) * ease(5);
  hole.wake += ((hole.sleeping ? 0 : 1) - hole.wake) * ease(1.6);
  if (hole.wave >= 0) { hole.wave += dt * 1.1; if (hole.wave > 1.4) hole.wave = -1; }
  const { pull, wake, time } = hole;
  hole.spin += dt * (0.22 + pull * 0.9) * (0.4 + wake * 0.6);
  const cx = w / 2, cy = h * (hole.small ? 0.5 : 0.5);
  // В окне шар не шире промежутка между столбиками дисков.
  const R = (hole.small ? Math.min(w, h) * 0.25 : Math.min(w * 0.18, h * 0.3)) * (1 + pull * 0.12);
  const dark = document.querySelector('#desktop')?.classList.contains('dark');

  // Мягкое свечение позади — шар будто подсвечен изнутри.
  const glow = ctx.createRadialGradient(cx, cy, R * 0.1, cx, cy, R * 1.7);
  glow.addColorStop(0, `rgba(10,89,247,${(dark ? 0.32 : 0.16) * (0.4 + wake * 0.6) + pull * 0.12})`);
  glow.addColorStop(0.6, `rgba(94,160,255,${(dark ? 0.1 : 0.06) + pull * 0.05})`);
  glow.addColorStop(1, 'rgba(10,89,247,0)');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(cx, cy, R * 1.7, 0, TAU); ctx.fill();

  const cosS = Math.cos(hole.spin), sinS = Math.sin(hole.spin), tilt = 0.32 + Math.sin(time * 0.3) * 0.06, cosT = Math.cos(tilt), sinT = Math.sin(tilt);
  const amp = 0.035 + pull * 0.07, dotBase = hole.small ? 0.9 : 1.25;
  // Сначала дальние точки, потом ближние — так передние ложатся поверх.
  const projected = [];
  for (const d of hole.dots) {
    // Дыхание: мягкие волны по долготе и широте; волна после броска идёт сверху вниз.
    let rr = 1 + amp * Math.sin(d.lat * 3 + time * 1.6) * Math.sin(d.lon * 2 + time * 1.1) + 0.012 * Math.sin(time * 1.2);
    if (hole.wave >= 0) rr += 0.14 * Math.exp(-((d.lat / Math.PI - hole.wave) ** 2) * 40) * (1.4 - hole.wave);
    rr *= 1 + pull * 0.04 * Math.sin(d.seed + time * 6);
    const x0 = d.x * rr, y0 = d.y * rr, z0 = d.z * rr;
    const x1 = x0 * cosS - z0 * sinS, z1 = x0 * sinS + z0 * cosS;
    const y2 = y0 * cosT - z1 * sinT, z2 = y0 * sinT + z1 * cosT;
    projected.push([x1, y2, z2]);
  }
  projected.sort((a, b) => a[2] - b[2]);
  for (const [x, y, z] of projected) {
    const depth = (z + 1.2) / 2.4, persp = 1 + z * 0.12;
    const px = cx + x * R * persp, py = cy + y * R * persp;
    const t = Math.min(1, Math.max(0, (py - (cy - R)) / (2 * R) * 0.85 + (px - (cx - R)) / (2 * R) * 0.15));
    const [r0, g0, b0] = mix(GREY, tone(t), wake);
    const alpha = (0.12 + depth ** 1.6 * 0.88) * (0.55 + wake * 0.45);
    ctx.fillStyle = `rgba(${r0},${g0},${b0},${alpha})`;
    ctx.beginPath(); ctx.arc(px, py, dotBase * (0.45 + depth * 0.9), 0, TAU); ctx.fill();
  }
}

// Брошенный предмет плавно уходит в шар: уменьшается по дуге и растворяется.
export function swallow(label, from, canvas) {
  const target = canvas?.getBoundingClientRect(); if (!target) return;
  flash(canvas);
  if (still()) return;
  const chip = document.createElement('div');
  chip.className = 'bh-swallow';
  chip.textContent = label;
  document.body.append(chip);
  const cx = target.left + target.width / 2, cy = target.top + target.height / 2;
  const sx = from?.x ?? cx + target.width / 3, sy = from?.y ?? cy - target.height / 3;
  const frames = Array.from({ length: 11 }, (_, i) => {
    const k = i / 10, angle = k * Math.PI * 0.6, dist = (1 - k) ** 1.3;
    const dx = (sx - cx) * dist, dy = (sy - cy) * dist;
    const x = cx + dx * Math.cos(angle) - dy * Math.sin(angle), y = cy + dx * Math.sin(angle) + dy * Math.cos(angle);
    return { transform: `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${1 - k * 0.9})`, opacity: k > 0.75 ? (1 - k) * 4 : 1 };
  });
  chip.animate(frames, { duration: 700, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'forwards' }).finished.finally(() => chip.remove());
}
