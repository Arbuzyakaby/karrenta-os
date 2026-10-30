// Чёрная дыра моста: звёзды, искривлённые гравитацией, светящийся аккреционный диск с допплеровской яркостью,
// фотонное кольцо и линза — свет задней части диска, изогнутый над и под горизонтом.
// Один и тот же рисовальщик живёт в окне моста и в мини-дыре. Рисует, только пока холст на экране.
const TAU = Math.PI * 2;
const holes = new Set();
let frame = 0;

const rand = (a, b) => a + Math.random() * (b - a);
function particles(count) {
  return Array.from({ length: count }, () => ({ angle: Math.random() * TAU, radius: 1.5 + Math.random() ** 1.8 * 2.2, size: rand(0.4, 1.5), drift: rand(-0.04, 0.04), tint: Math.random() }));
}
const stars = count => Array.from({ length: count }, () => ({ x: Math.random(), y: Math.random(), b: rand(0.25, 1), s: rand(0.3, 1.2), t: Math.random() * TAU }));
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.querySelector('#desktop')?.classList.contains('no-motion');

// Подключает холст. Повторный вызов с тем же холстом ничего не делает, с новым — заводит новую дыру.
export function attachHole(canvas, { small = false, sleeping = false } = {}) {
  if (!canvas) return null;
  let hole = [...holes].find(h => h.canvas === canvas);
  if (hole) { hole.sleeping = sleeping; redrawHoles(); return hole; }
  hole = { canvas, small, sleeping, pull: 0, target: 0, flash: 0, spin: 0, wake: sleeping ? 0.25 : 1, dust: particles(small ? 140 : 520), sky: small ? [] : stars(150), last: performance.now(), time: 0 };
  holes.add(hole);
  redrawHoles();
  return hole;
}
export const holeFor = canvas => [...holes].find(h => h.canvas === canvas);
// pull 0…1: насколько сильно дыра «тянет» (над ней несут файл). flash — вспышка после поглощения.
export function setPull(canvas, value) { const h = holeFor(canvas); if (h) { h.target = value; redrawHoles(); } }
export function flash(canvas) { const h = holeFor(canvas); if (h) { h.flash = 1; redrawHoles(); } }
export function redrawHoles() { if (!frame) frame = requestAnimationFrame(loop); }

function loop(now) {
  frame = 0;
  for (const hole of holes) {
    if (!hole.canvas.isConnected) { holes.delete(hole); continue; }
    draw(hole, now);
  }
  // Когда движение выключено, дыра рисуется один раз и перерисовывается только по запросу.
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
  const moving = !still();
  const dt = moving ? Math.min(0.05, (now - hole.last) / 1000) : 0; hole.last = now; hole.time += dt;
  hole.pull += (hole.target - hole.pull) * Math.min(1, moving ? dt * 5 : 1);
  hole.flash = Math.max(0, hole.flash - dt * 1.4);
  hole.wake += ((hole.sleeping ? 0.28 : 1) - hole.wake) * Math.min(1, moving ? dt * 2 : 1);
  const pull = hole.pull, glow = hole.wake, fl = hole.flash;
  hole.spin += dt * (1 + pull * 2.6);
  const cx = w / 2, cy = h / 2;
  const r = Math.min(w * (hole.small ? 0.13 : 0.105), h * (hole.small ? 0.13 : 0.17)) * (1 + pull * 0.16 + fl * 0.1);
  const tilt = hole.small ? 0.36 : 0.24;

  // Звёзды за дырой: рядом с горизонтом их свет отклоняется наружу, как в гравитационной линзе.
  for (const s of hole.sky) {
    let x = s.x * w - cx, y = s.y * h - cy;
    const d = Math.hypot(x, y) || 1, push = (r * r * 2.4) / d;
    x += x / d * push; y += y / d * push;
    if (Math.hypot(x, y) < r * 1.25) continue;
    const tw = 0.6 + 0.4 * Math.sin(hole.time * 1.3 + s.t);
    ctx.fillStyle = `rgba(226,222,255,${s.b * tw * (0.35 + glow * 0.45)})`;
    ctx.fillRect(cx + x, cy + y, s.s, s.s);
  }

  // Мягкое свечение вокруг дыры.
  const halo = ctx.createRadialGradient(cx, cy, r, cx, cy, r * 6);
  halo.addColorStop(0, `rgba(255,170,90,${0.2 * glow + pull * 0.18 + fl * 0.25})`);
  halo.addColorStop(0.35, `rgba(150,90,230,${0.09 * glow + pull * 0.1})`);
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo; ctx.fillRect(0, 0, w, h);

  // Полосы диска: плавное свечение под частицами. Сторона, летящая к нам (левая), ярче — эффект Допплера.
  const band = (front) => {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 7; k++) {
      const rr = r * (1.55 + k * 0.32), heat = 1 - k / 7;
      const g = ctx.createLinearGradient(cx - rr, cy, cx + rr, cy);
      const a = (0.1 + heat * 0.22) * glow * (front ? 1 : 0.7);
      g.addColorStop(0, `rgba(255,${200 - k * 12},${150 - k * 14},${a * 1.7})`);
      g.addColorStop(0.5, `rgba(255,${150 - k * 10},${90 - k * 6},${a})`);
      g.addColorStop(1, `rgba(${200 - k * 10},${90},${200},${a * 0.45})`);
      ctx.strokeStyle = g; ctx.lineWidth = r * (0.34 - k * 0.03);
      ctx.beginPath(); ctx.ellipse(cx, cy, rr, rr * tilt, 0, front ? 0 : Math.PI, front ? Math.PI : TAU); ctx.stroke();
    }
    ctx.restore();
  };
  const dust = front => {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const p of hole.dust) {
      if (moving) {
        p.angle += dt * (1.15 / p.radius ** 1.5) * (1 + pull * 2.4) * (0.35 + glow * 0.65);
        p.radius += p.drift * dt - (pull > 0.2 ? dt * 0.45 * pull : 0);
        if (p.radius < 1.3) { p.radius = rand(3, 3.7); p.angle = Math.random() * TAU; }
        if (p.radius > 3.8) p.radius = 1.6;
      }
      const s = Math.sin(p.angle);
      if ((s >= 0) !== front) continue;
      const c = Math.cos(p.angle), heat = Math.max(0, 1 - (p.radius - 1.3) / 2.4);
      const doppler = 1 + 0.75 * -c;
      const x = cx + c * p.radius * r, y = cy + s * p.radius * r * tilt;
      const alpha = Math.min(1, (0.18 + heat * 0.7) * doppler * (front ? 1 : 0.6) * (0.3 + glow * 0.7));
      ctx.fillStyle = p.tint > 0.85 ? `rgba(190,160,255,${alpha})` : `rgba(255,${Math.round(160 + heat * 85)},${Math.round(90 + heat * 120)},${alpha})`;
      ctx.beginPath(); ctx.arc(x, y, p.size * (hole.small ? 0.7 : 1) * (0.7 + heat * 0.6), 0, TAU); ctx.fill();
    }
    ctx.restore();
  };

  band(false); dust(false);

  // Линза: задняя часть диска, видимая над горизонтом (яркая арка) и под ним (слабая).
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
  const arc = (radius, from, to, alpha, width) => {
    const g = ctx.createLinearGradient(cx - radius, cy, cx + radius, cy);
    g.addColorStop(0, `rgba(255,214,160,${alpha * 1.5})`); g.addColorStop(0.5, `rgba(255,170,100,${alpha})`); g.addColorStop(1, `rgba(190,110,230,${alpha * 0.45})`);
    ctx.strokeStyle = g; ctx.lineWidth = width;
    ctx.beginPath(); ctx.ellipse(cx, cy, radius, radius * 0.94, 0, from, to); ctx.stroke();
  };
  arc(r * 1.32, Math.PI * 1.02, Math.PI * 1.98, 0.42 * glow + pull * 0.2, r * 0.2);
  arc(r * 1.55, Math.PI * 1.08, Math.PI * 1.92, 0.16 * glow, r * 0.16);
  arc(r * 1.2, Math.PI * 0.08, Math.PI * 0.92, 0.2 * glow, r * 0.1);
  ctx.restore();

  // Горизонт событий и фотонное кольцо.
  ctx.save();
  ctx.shadowColor = `rgba(255,190,120,${0.9 * glow})`; ctx.shadowBlur = r * 0.6;
  ctx.strokeStyle = `rgba(255,236,206,${0.9 * glow + fl * 0.1})`; ctx.lineWidth = Math.max(1, r * 0.05);
  ctx.beginPath(); ctx.arc(cx, cy, r * 1.05, 0, TAU); ctx.stroke();
  ctx.restore();
  const core = ctx.createRadialGradient(cx, cy, r * 0.6, cx, cy, r * 1.02);
  core.addColorStop(0, '#000'); core.addColorStop(0.92, '#020104'); core.addColorStop(1, 'rgba(10,6,16,0.9)');
  ctx.fillStyle = core; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill();

  band(true); dust(true);
}

// Предмет, брошенный в дыру, улетает к центру по спирали и исчезает. Работает и для окна, и для мини-дыры.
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
  const frames = Array.from({ length: 13 }, (_, i) => {
    const k = i / 12, angle = k * Math.PI * 2.2, dist = (1 - k) ** 1.4;
    const dx = (sx - cx) * dist, dy = (sy - cy) * dist;
    const x = cx + dx * Math.cos(angle) - dy * Math.sin(angle), y = cy + (dx * Math.sin(angle) + dy * Math.cos(angle)) * 0.45;
    return { transform: `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${1 - k * 0.94}, ${1 - k * 0.98}) rotate(${k * 300}deg)`, opacity: k > 0.88 ? 0 : 1, filter: `blur(${k * 2.5}px)` };
  });
  chip.animate(frames, { duration: 1050, easing: 'cubic-bezier(.5,0,.75,.35)', fill: 'forwards' }).finished.finally(() => chip.remove());
}
