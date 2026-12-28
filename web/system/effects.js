// Отклик интерфейса: искра от нажатия, мягкая вспышка, когда окно появляется или уходит в Dock,
// и тихие звуки интерфейса. Всё рисуется в отдельном слое поверх рабочего стола и не меняет разметку.
import { rect as screenRect, point } from './scale.js';

let layer = null, os = null, audio = null;
const motionOff = () => !os || !os.settings().motion || matchMedia('(prefers-reduced-motion: reduce)').matches;

// Что отвечает искрой: кнопки, значки Dock, плитки, клавиши. Поля ввода и текст — нет.
const SPARK = 'button:not(:disabled), [role="button"], [role="switch"], .kd-item, .launcher-app, .desktop-shortcut, a.soft-button, a.primary-button';
const NO_SPARK = '.resize-edge, .window-titlebar, [data-dock-drag], .terminal-output, input, textarea, select, [contenteditable]';

// Искра: мягкое кольцо света от точки нажатия. В Контуре — двухфазная Material-волна.
export function spark(el, x, y) {
  if (!layer || motionOff() || os.desktop.dataset.ripple === 'false') return;
  const isKontur = os.desktop.dataset.design === 'material';
  if (isKontur && os.desktop.dataset.konturRipple === 'false') return;
  const r = screenRect(el);
  if (r.width < 8 || r.height < 8 || r.width > 900) return;
  const host = document.createElement('span');
  host.className = isKontur ? 'fx-spark md-ink' : 'fx-spark';
  if (isKontur || os.desktop.dataset.material === 'true') host.style.color = getComputedStyle(el).color;
  Object.assign(host.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', borderRadius: getComputedStyle(el).borderRadius });
  const size = Math.hypot(Math.max(x - r.left, r.right - x), Math.max(y - r.top, r.bottom - y)) * 2;
  const ring = document.createElement('i');
  Object.assign(ring.style, { left: x - r.left - size / 2 + 'px', top: y - r.top - size / 2 + 'px', width: size + 'px', height: size + 'px' });
  host.append(ring);
  layer.append(host);
  if (isKontur) {
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      ring.classList.add('releasing');
      host.classList.add('releasing');
      el.removeEventListener('pointerup', release);
      el.removeEventListener('pointercancel', release);
      el.removeEventListener('pointerleave', release);
      document.removeEventListener('pointerup', release);
      document.removeEventListener('pointercancel', release);
      setTimeout(() => host.remove(), 300);
    };
    el.addEventListener('pointerup', release, { once: true });
    el.addEventListener('pointercancel', release, { once: true });
    el.addEventListener('pointerleave', release, { once: true });
    document.addEventListener('pointerup', release, { once: true });
    document.addEventListener('pointercancel', release, { once: true });
    setTimeout(release, 900);
    return;
  }
  setTimeout(() => host.remove(), 720);
}

// Вспышка: окно появилось или ушло в Dock.
export function burst(x, y, size = 48) {
  if (!layer || motionOff()) return;
  const el = document.createElement('span');
  el.className = 'fx-burst';
  Object.assign(el.style, { left: x - size / 2 + 'px', top: y - size / 2 + 'px', width: size + 'px', height: size + 'px' });
  el.innerHTML = '<i></i>';
  layer.append(el);
  setTimeout(() => el.remove(), 1100);
}

// Звуки интерфейса: синтез в WebAudio — щелчок, капля (падающий тон) и мягкий шум. Без файлов.
export function sound(kind = 'drop') {
  const s = os?.settings();
  if (!s?.uiSounds || !s.soundVolume) return;
  try {
    audio ||= new AudioContext();
    if (audio.state === 'suspended') audio.resume().catch(() => {});
    const t = audio.currentTime, gain = audio.createGain(), volume = s.soundVolume / 100 * .22;
    gain.connect(audio.destination);
    if (kind === 'whoosh') {
      const length = Math.round(audio.sampleRate * .32), buffer = audio.createBuffer(1, length, audio.sampleRate), data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
      const noise = audio.createBufferSource(), filter = audio.createBiquadFilter();
      noise.buffer = buffer; filter.type = 'bandpass'; filter.frequency.setValueAtTime(1800, t); filter.frequency.exponentialRampToValueAtTime(500, t + .3); filter.Q.value = 1.2;
      gain.gain.setValueAtTime(volume * .9, t); gain.gain.exponentialRampToValueAtTime(.0001, t + .32);
      noise.connect(filter).connect(gain); noise.start(t); noise.stop(t + .34);
    } else {
      const osc = audio.createOscillator();
      const tone=os.scheme?.();
      osc.type = tone==='pearl'?'triangle':'sine';
      osc.detune.value=tone==='glass'?500:tone==='pearl'?-600:0;
      const from = kind === 'tick' ? 1400 : 1100, to = kind === 'tick' ? 900 : 320;
      osc.frequency.setValueAtTime(from, t); osc.frequency.exponentialRampToValueAtTime(to, t + (kind === 'tick' ? .04 : .11));
      gain.gain.setValueAtTime(.0001, t); gain.gain.exponentialRampToValueAtTime(volume * (kind === 'tick' ? .45 : 1), t + .008); gain.gain.exponentialRampToValueAtTime(.0001, t + (kind === 'tick' ? .06 : .16));
      osc.connect(gain); osc.start(t); osc.stop(t + .18);
    }
  } catch { /* Звук недоступен — интерфейс работает без него. */ }
}

export function initEffects(options) {
  os = options;
  layer = document.createElement('div');
  layer.className = 'fx-layer';
  layer.setAttribute('aria-hidden', 'true');
  os.desktop.append(layer);
  document.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    const el = e.target.closest?.(SPARK);
    if (!el || e.target.closest(NO_SPARK) || !os.desktop.contains(el)) return;
    const p = point(e);
    spark(el, p.x, p.y);
    sound('tick');
  }, { passive: true });
  // Живое небо стоит на паузе, пока вкладка скрыта: незачем гонять анимацию в фоне.
  document.addEventListener('visibilitychange', () => { os.desktop.classList.toggle('tab-hidden', document.hidden); });
}
