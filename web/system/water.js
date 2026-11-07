// Водяной движок SkeuoMint. В 4.1 три режима воды — три разные механики:
//  • «Спокойная» (calm) — неподвижная гладь: блики стоят, нажатие отвечает мягким свечением без колец;
//  • «Стилизованная» (styled) — нарисованная вода: блики плывут, от нажатий бегут кольца ряби, всплески;
//  • «Живая» (living) — настоящая волна (water-sim.js): след от курсора и пальца, капли от нажатий,
//    отражения от краёв Dock и капли, редкие капли сами по себе, круги по обоям от касания пустого стола.
// Всё рисуется поверх или под содержимым и не меняет разметку приложений.
import { rect as screenRect, point } from './scale.js';
import { addSurface, drop, initWaterSim, refreshColors, clearAll } from './water-sim.js';

let layer = null, os = null, audio = null;
const mode = () => os?.desktop.dataset.waterMode || 'styled';
const motionOff = () => !os || !os.settings().motion || matchMedia('(prefers-reduced-motion: reduce)').matches;
const living = () => !motionOff() && mode() === 'living';

// Что отвечает рябью: кнопки, значки Dock, плитки, клавиши. Поля ввода и текст — нет.
const RIPPLE = 'button:not(:disabled), [role="button"], [role="switch"], .kd-item, .launcher-app, .desktop-shortcut, a.soft-button, a.primary-button';
const NO_RIPPLE = '.resize-edge, .window-titlebar, [data-dock-drag], .terminal-output, input, textarea, select, [contenteditable]';

export function ripple(el, x, y) {
  if (!layer || motionOff() || os.desktop.dataset.ripple === 'false') return;
  // Живая вода: на Dock и в капле нажатие — это капля в настоящую воду.
  if (living() && el.closest('#dock, #corner-drop') && drop(x, y, 1.1, 2.6)) return;
  const r = screenRect(el);
  if (r.width < 8 || r.height < 8 || r.width > 900) return;
  const calm = mode() === 'calm';
  const host = document.createElement('span');
  host.className = 'sm-ripple' + (calm ? ' sm-ripple-calm' : '');
  const style = getComputedStyle(el);
  Object.assign(host.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', borderRadius: style.borderRadius });
  const size = Math.hypot(Math.max(x - r.left, r.right - x), Math.max(y - r.top, r.bottom - y)) * 2;
  const ring = document.createElement('i');
  Object.assign(ring.style, { left: x - r.left - size / 2 + 'px', top: y - r.top - size / 2 + 'px', width: size + 'px', height: size + 'px' });
  host.append(ring);
  layer.append(host);
  setTimeout(() => host.remove(), 720);
}
// Всплеск: окно ушло в Dock, окно появилось. Спокойная вода — только мягкий круг, живая — ещё и волна.
export function splash(x, y, size = 48, kind = '') {
  if (!layer || motionOff()) return;
  if (living()) drop(x, y, 1.8, 3.4);
  const calm = mode() === 'calm';
  const el = document.createElement('span');
  el.className = 'sm-splash' + (calm ? ' sm-splash-soft' : kind ? ' sm-splash-' + kind : '');
  Object.assign(el.style, { left: x - size / 2 + 'px', top: y - size / 2 + 'px', width: size + 'px', height: size + 'px' });
  el.innerHTML = calm ? '<i></i>' : '<i></i><i></i><i></i>';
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

// Поверхности живой воды: Dock, капля и её капсула. Капля перестраивает разметку — следим за ней.
function watchSurfaces() {
  const dock = document.querySelector('#dock');
  if (dock) addSurface(dock);
  const corner = document.querySelector('#corner-drop');
  const scan = () => corner?.querySelectorAll('.sm-drop-bead, .sm-drop-capsule').forEach(addSurface);
  if (corner) { scan(); new MutationObserver(scan).observe(corner, { childList: true }); }
}

// Режим сменился: спокойной и стилизованной воде волна не нужна, цвета берутся из новой темы.
export function waterChanged() {
  if (!os) return;
  if (!living()) clearAll();
  refreshColors();
}

export function initWater(options) {
  os = options;
  layer = document.createElement('div');
  layer.className = 'sm-water-layer';
  layer.setAttribute('aria-hidden', 'true');
  os.desktop.append(layer);
  document.querySelector('#sm-water-defs')?.remove();
  initWaterSim({ isEnabled: living });
  watchSurfaces();
  document.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    const p = point(e);
    // Живая вода: касание пустого рабочего стола расходится кругами по обоям.
    if (living() && (e.target.id === 'workspace' || e.target.id === 'desktop' || e.target.closest?.('.desktop-intro')) && !e.target.closest?.('.window, .kw, .desktop-shortcut')) {
      splash(p.x, p.y, 120, 'soft');
      return;
    }
    const el = e.target.closest?.(RIPPLE);
    if (!el || e.target.closest(NO_RIPPLE) || !os.desktop.contains(el)) return;
    ripple(el, p.x, p.y);
    sound('tick');
  }, { passive: true });
  // Тема, оттенок или режим воды поменялись — подхватываем без перезагрузки.
  new MutationObserver(waterChanged).observe(os.desktop, { attributes: true, attributeFilter: ['data-water-mode', 'data-water-tint', 'class'] });
  // Каустика стоит на паузе, пока вкладка скрыта: незачем гонять анимацию в фоне.
  document.addEventListener('visibilitychange', () => { os.desktop.classList.toggle('sm-paused', document.hidden); });
}
