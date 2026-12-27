// KarrentaOS 5.0 AstraSky — живое небо и всё, что зависит от времени: звёзды, облака, сияние, падающие звёзды,
// параллакс обоев, обои и тема по времени суток, ночной свет, цветовые фильтры, автоблокировка и счётчик кадров.
// syncSky можно вызывать сколько угодно раз: слой создаётся один раз, таймеры перезапускаются только при изменениях.

const doc = typeof document === 'undefined' ? null : document;
let layer = null, meteorTimer = 0, dayTimer = 0, idleTimer = 0, fpsEl = null, fpsFrame = 0, current = {};
const hour = () => new Date().getHours();
export function daypart(h = hour()) { return h >= 5 && h < 10 ? 'morning' : h >= 10 && h < 18 ? 'day' : h >= 18 && h < 22 ? 'evening' : 'night'; }
export function sunIsDown(h = hour()) { return h < 7 || h >= 20; }
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

function buildLayer(desktop) {
  layer = doc.createElement('div');
  layer.className = 'as-sky';
  layer.setAttribute('aria-hidden', 'true');
  const r = rng(20261120);
  const stars = Array.from({ length: 140 }, () => {
    const s = r() > .94 ? 2.6 + r() * 1.4 : .8 + r() * 1.4, big = s > 2.6 ? ' big' : '';
    return `<i class="as-star${big}" style="left:${(r() * 100).toFixed(2)}%;top:${(Math.pow(r(), 1.3) * 78).toFixed(2)}%;--s:${s.toFixed(2)}px;--o:${(.4 + r() * .6).toFixed(2)};--d:${(2.5 + r() * 5).toFixed(1)}s;--delay:${(-r() * 6).toFixed(1)}s"></i>`;
  }).join('');
  const clouds = Array.from({ length: 7 }, (_, i) => `<i class="as-cloud" style="--y:${(8 + r() * 60).toFixed(1)}%;--w:${(240 + r() * 380).toFixed(0)}px;--x:${(r() * 100).toFixed(0)}vw;--d:${(140 + r() * 160).toFixed(0)}s;--delay:${(-r() * 300).toFixed(0)}s;opacity:${(.35 + r() * .5).toFixed(2)}"></i>`).join('');
  layer.innerHTML = `<div class="as-aurora"></div><div class="as-stars">${stars}</div><div class="as-clouds">${clouds}</div><i class="as-meteor"></i>`;
  desktop.prepend(layer);
  const tint = doc.createElement('div'); tint.className = 'as-wall-tint'; tint.setAttribute('aria-hidden', 'true'); desktop.prepend(tint);
  // Цветовые фильтры для дальтонизма: матрицы Machado et al. 2009 (сила 1.0).
  const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '0'); svg.setAttribute('height', '0'); svg.setAttribute('aria-hidden', 'true'); svg.style.position = 'absolute';
  svg.innerHTML = `<filter id="as-protanopia"><feColorMatrix type="matrix" values="0.152 1.053 -0.205 0 0  0.115 0.786 0.099 0 0  -0.004 -0.048 1.052 0 0  0 0 0 1 0"/></filter><filter id="as-deuteranopia"><feColorMatrix type="matrix" values="0.367 0.861 -0.228 0 0  0.280 0.673 0.047 0 0  -0.012 0.043 0.969 0 0  0 0 0 1 0"/></filter><filter id="as-tritanopia"><feColorMatrix type="matrix" values="1.256 -0.077 -0.179 0 0  -0.078 0.931 0.148 0 0  0.005 0.691 0.304 0 0  0 0 0 1 0"/></filter>`;
  doc.body.append(svg);
  const night = doc.createElement('div'); night.className = 'as-nightlight'; night.setAttribute('aria-hidden', 'true'); doc.body.append(night);
  // Параллакс: небо чуть смещается за указателем.
  let frame = 0;
  addEventListener('pointermove', e => {
    if (!current.parallax || frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const x = (e.clientX / innerWidth - .5) * -18, y = (e.clientY / innerHeight - .5) * -12;
      desktop.style.setProperty('--px', x.toFixed(1) + 'px'); desktop.style.setProperty('--py', y.toFixed(1) + 'px');
    });
  }, { passive: true });
  // Ползунки AstraSky закрашивают дорожку до ручки: --fill обновляется при вводе и для новых ползунков.
  const fill = el => { const min = +el.min || 0, max = +el.max || 100; el.style.setProperty('--fill', ((el.value - min) / (max - min || 1) * 100).toFixed(1) + '%'); };
  doc.addEventListener('input', e => { if (e.target?.type === 'range') fill(e.target); }, true);
  new MutationObserver(list => { for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1) { if (n.matches?.('input[type="range"]')) fill(n); n.querySelectorAll?.('input[type="range"]').forEach(fill); } }).observe(doc.body, { childList: true, subtree: true });
  doc.querySelectorAll('input[type="range"]').forEach(fill);
  // Любое действие откладывает автоблокировку.
  for (const type of ['pointerdown', 'keydown', 'wheel', 'pointermove']) addEventListener(type, () => armIdle(), { passive: true, capture: true });
}

function scheduleMeteor() {
  clearTimeout(meteorTimer);
  const s = current;
  if (!layer || !s.meteors || s.skyMotion !== 'living' || s.powerMode === 'saver' || !s.motion) return;
  const base = { rare: 70000, normal: 30000, often: 11000 }[s.meteorRate] || 30000;
  meteorTimer = setTimeout(() => {
    const desktop = doc.querySelector('#desktop');
    const visible = desktop?.classList.contains('dark') || s.skyDayStars;
    const m = layer.querySelector('.as-meteor');
    if (visible && m && !doc.hidden) {
      m.style.setProperty('--x', (40 + Math.random() * 55).toFixed(1) + '%');
      m.style.setProperty('--y', (4 + Math.random() * 30).toFixed(1) + '%');
      m.classList.remove('go'); void m.offsetWidth; m.classList.add('go');
    }
    scheduleMeteor();
  }, base * (.6 + Math.random() * .8));
}

function armIdle() {
  clearTimeout(idleTimer);
  const minutes = Number(current.autoLock);
  if (!minutes) return;
  idleTimer = setTimeout(() => { if (!doc.querySelector('.lock-screen')) import('./overlays.js').then(m => m.lockScreen?.()).catch(() => {}); }, minutes * 60000);
}

function tickDay(desktop) {
  const part = daypart();
  desktop.dataset.daypart = part;
  const nightOn = current.nightLight && (current.nightLightSchedule !== 'evening' || sunIsDown());
  doc.querySelector('.as-nightlight')?.classList.toggle('on', Boolean(nightOn));
  if (current.theme === 'sun' && current.dark !== sunIsDown()) import('./desktop.js').then(m => m.applySettings?.()).catch(() => {});
}

function fpsMeter(on) {
  if (!on) { fpsEl?.remove(); fpsEl = null; cancelAnimationFrame(fpsFrame); return; }
  if (fpsEl) return;
  fpsEl = doc.createElement('div'); fpsEl.className = 'as-fps'; fpsEl.setAttribute('aria-hidden', 'true'); doc.body.append(fpsEl);
  let frames = 0, last = performance.now();
  const loop = now => { frames++; if (now - last >= 500) { fpsEl.textContent = Math.round(frames * 1000 / (now - last)) + ' FPS'; frames = 0; last = now; } fpsFrame = requestAnimationFrame(loop); };
  fpsFrame = requestAnimationFrame(loop);
}

const WALL_TONE = { petals: 'light', dawn: 'light', zenith: 'dark', cirrus: 'light', dusk: 'dark', aurora: 'dark', nebula: 'dark', mint: 'light', lagoon: 'light', sand: 'light', altitude: 'dark' };
const FILTERS = { none: '', grayscale: 'grayscale(1)', invert: 'invert(.92) hue-rotate(180deg)', sepia: 'sepia(.7)', protanopia: 'url(#as-protanopia)', deuteranopia: 'url(#as-deuteranopia)', tritanopia: 'url(#as-tritanopia)' };

export function syncSky(settings = {}) {
  if (!doc) return;
  const desktop = doc.querySelector('#desktop');
  if (!desktop) return;
  const previous = current;
  current = { ...settings };
  if (['mosaic', 'petals'].includes(desktop.dataset.wallpaper)) current.skyMotion = 'still';
  if (!layer) buildLayer(desktop);
  const s = current, saver = s.powerMode === 'saver';
  desktop.dataset.sky = s.skyMotion === 'living' && !saver && s.motion !== false ? 'living' : 'still';
  desktop.dataset.skyNight = String(Boolean(s.skyDayStars));
  desktop.dataset.power = s.powerMode || 'balanced';
  desktop.dataset.wallpaperTone = s.customWallpaper ? 'dark' : s.wallpaper === 'daycycle' ? (['day'].includes(daypart()) ? 'dark' : daypart() === 'morning' ? 'light' : 'dark') : WALL_TONE[s.wallpaper] || 'dark';
  const set = (k, v) => desktop.style.setProperty(k, String(v));
  set('--sky-star-level', ((s.skyStars ?? 70) / 100).toFixed(2));
  set('--sky-cloud-level', ((s.skyClouds ?? 55) / 100).toFixed(2));
  set('--sky-aurora', ((s.aurora ?? 45) / 100).toFixed(2));
  set('--wall-bright', ((s.wallpaperDim ?? 100) / 100).toFixed(2));
  set('--wall-sat', ((s.wallpaperSaturation ?? 100) / 100).toFixed(2));
  set('--night-strength', ((s.nightLightStrength ?? 22) / 100).toFixed(2));
  if (!s.parallax) { desktop.style.removeProperty('--px'); desktop.style.removeProperty('--py'); }
  desktop.style.filter = FILTERS[s.colorFilter] || '';
  doc.documentElement.style.setProperty('--night-strength', ((s.nightLightStrength ?? 22) / 100).toFixed(2));
  tickDay(desktop);
  clearInterval(dayTimer); dayTimer = setInterval(() => tickDay(desktop), 60000);
  if (previous.meteors !== s.meteors || previous.meteorRate !== s.meteorRate || previous.skyMotion !== s.skyMotion || previous.powerMode !== s.powerMode || previous.motion !== s.motion || !meteorTimer) scheduleMeteor();
  if (previous.autoLock !== s.autoLock) armIdle();
  fpsMeter(Boolean(s.devFps));
  if (s.devBuild) import('../core/release.js').then(m => { const el = doc.querySelector('.signature-version'); if (el) el.dataset.build = m.release.build; }).catch(() => {});
}
