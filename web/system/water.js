// Водяной движок SkeuoMint (4.0): рябь от нажатий, всплески, фильтр «Живой воды» и тихие звуки капель.
// Всё рисуется в одном слое поверх рабочего стола и не меняет разметку приложений.
import { rect as screenRect, point } from './scale.js';

let layer = null, os = null, audio = null;
const reduce = () => !os || !os.settings().motion || os.desktop.dataset.waterMode === 'calm' || matchMedia('(prefers-reduced-motion: reduce)').matches;

// Что отвечает рябью: кнопки, значки Dock, плитки, клавиши. Поля ввода и текст — нет.
const RIPPLE = 'button:not(:disabled), [role="button"], [role="switch"], .kd-item, .launcher-app, .desktop-shortcut, a.soft-button, a.primary-button';
const NO_RIPPLE = '.resize-edge, .window-titlebar, [data-dock-drag], .terminal-output, input, textarea, select, [contenteditable]';

export function ripple(el, x, y) {
  if (!layer || reduce() || os.desktop.dataset.ripple === 'false') return;
  const r = screenRect(el);
  if (r.width < 8 || r.height < 8 || r.width > 900) return;
  const host = document.createElement('span');
  host.className = 'sm-ripple';
  const style = getComputedStyle(el);
  Object.assign(host.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', borderRadius: style.borderRadius });
  const size = Math.hypot(Math.max(x - r.left, r.right - x), Math.max(y - r.top, r.bottom - y)) * 2;
  const drop = document.createElement('i');
  Object.assign(drop.style, { left: x - r.left - size / 2 + 'px', top: y - r.top - size / 2 + 'px', width: size + 'px', height: size + 'px' });
  host.append(drop);
  layer.append(host);
  setTimeout(() => host.remove(), 720);
}
// Всплеск: кольца на воде в точке (окно ушло в Dock, окно появилось).
export function splash(x, y, size = 48, kind = '') {
  if (!layer || reduce()) return;
  const el = document.createElement('span');
  el.className = 'sm-splash' + (kind ? ' sm-splash-' + kind : '');
  Object.assign(el.style, { left: x - size / 2 + 'px', top: y - size / 2 + 'px', width: size + 'px', height: size + 'px' });
  el.innerHTML = '<i></i><i></i><i></i>';
  layer.append(el);
  setTimeout(() => el.remove(), 1100);
}

// Звуки воды: синтез в WebAudio — капля (падающий тон) и всплеск (мягкий шум). Без файлов.
export function sound(kind = 'drop') {
  const s = os?.settings();
  if (!s?.waterSounds || !s.soundVolume) return;
  try {
    audio ||= new AudioContext();
    if (audio.state === 'suspended') audio.resume();
    const t = audio.currentTime, gain = audio.createGain(), volume = s.soundVolume / 100 * .22;
    gain.connect(audio.destination);
    if (kind === 'splash') {
      const length = Math.round(audio.sampleRate * .32), buffer = audio.createBuffer(1, length, audio.sampleRate), data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
      const noise = audio.createBufferSource(), filter = audio.createBiquadFilter();
      noise.buffer = buffer; filter.type = 'bandpass'; filter.frequency.setValueAtTime(1800, t); filter.frequency.exponentialRampToValueAtTime(500, t + .3); filter.Q.value = 1.2;
      gain.gain.setValueAtTime(volume * .9, t); gain.gain.exponentialRampToValueAtTime(.0001, t + .32);
      noise.connect(filter).connect(gain); noise.start(t); noise.stop(t + .34);
    } else {
      const osc = audio.createOscillator();
      osc.type = 'sine';
      const from = kind === 'tick' ? 1400 : 1100, to = kind === 'tick' ? 900 : 320;
      osc.frequency.setValueAtTime(from, t); osc.frequency.exponentialRampToValueAtTime(to, t + (kind === 'tick' ? .04 : .11));
      gain.gain.setValueAtTime(.0001, t); gain.gain.exponentialRampToValueAtTime(volume * (kind === 'tick' ? .45 : 1), t + .008); gain.gain.exponentialRampToValueAtTime(.0001, t + (kind === 'tick' ? .06 : .16));
      osc.connect(gain); osc.start(t); osc.stop(t + .18);
    }
  } catch { /* Звук недоступен — интерфейс работает без него. */ }
}

// Фильтр «Живой воды»: турбулентность медленно дышит, смещение искажает фон под поверхностью.
function waterFilter() {
  if (document.querySelector('#sm-water-defs')) return;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.id = 'sm-water-defs';
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('width', '0'); svg.setAttribute('height', '0');
  svg.style.position = 'absolute';
  svg.innerHTML = `<filter id="sm-water" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency="0.011 0.016" numOctaves="2" seed="4" result="noise"><animate attributeName="baseFrequency" dur="18s" values="0.011 0.016;0.014 0.012;0.011 0.016" repeatCount="indefinite"/></feTurbulence>
    <feGaussianBlur in="noise" stdDeviation="2" result="soft"/>
    <feDisplacementMap in="SourceGraphic" in2="soft" scale="22" xChannelSelector="R" yChannelSelector="G"/>
  </filter>`;
  document.body.append(svg);
}

export function initWater(options) {
  os = options;
  layer = document.createElement('div');
  layer.className = 'sm-water-layer';
  layer.setAttribute('aria-hidden', 'true');
  os.desktop.append(layer);
  waterFilter();
  document.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    const el = e.target.closest?.(RIPPLE);
    if (!el || e.target.closest(NO_RIPPLE) || !os.desktop.contains(el)) return;
    const p = point(e);
    ripple(el, p.x, p.y);
    sound('tick');
  }, { passive: true });
  // Каустика стоит на паузе, пока вкладка скрыта: незачем гонять анимацию в фоне.
  document.addEventListener('visibilitychange', () => { os.desktop.classList.toggle('sm-paused', document.hidden); });
}
