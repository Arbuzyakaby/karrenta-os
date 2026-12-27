// Мини-шар моста Windows (3.7): маленький синий шар у края экрана поверх окон. Появляется, когда мост подключён,
// а его окно закрыто или свёрнуто. Принимает те же перетаскивания, что и окно; флешки всплывают вокруг него.
import { state, persist, desktop } from './state.js';
import { windows } from './window-manager.js';
import { ui } from '../apps/extras-shared.js';
import { bridgeEvents, absorb, acceptsDrop, progress } from '../apps/windows/client.js';
import { attachHole, setPull, swallow } from '../apps/windows/hole.js';
import { icon, esc } from '../ui/icons.js';
import { point, viewWidth, viewHeight } from './scale.js';
import { toast } from './desktop.js';

let orb, canvas, ring, moons, openBridge = () => {};
const prefs = () => (state.settings.bridgeOrb ||= {});
const SIZE = 64;

export function initBridgeOrb({ open }) {
  openBridge = open;
  orb = document.createElement('div');
  orb.className = 'bh-orb';
  orb.hidden = true;
  orb.innerHTML = `<button class="bh-orb-core" aria-label="Мост Windows: бросьте сюда файл или текст, нажмите, чтобы открыть"><canvas aria-hidden="true"></canvas><svg class="bh-orb-ring" viewBox="0 0 72 72" aria-hidden="true"><circle cx="36" cy="36" r="33"/></svg></button><div class="bh-orb-moons"></div>`;
  desktop.append(orb);
  canvas = orb.querySelector('canvas'); ring = orb.querySelector('.bh-orb-ring circle'); moons = orb.querySelector('.bh-orb-moons');
  bindMove(); bindDrop();
  bridgeEvents.addEventListener('change', updateBridgeOrb);
  bridgeEvents.addEventListener('transfer', updateBridgeOrb);
  addEventListener('resize', place);
  updateBridgeOrb();
}
// Орб виден, когда мост подключён, окно моста не на экране и пользователь его не выключил.
export function updateBridgeOrb() {
  if (!orb) return;
  const bridgeWindow = windows.get('windows'), shown = bridgeWindow && !bridgeWindow.minimized;
  const visible = ui.windows.connected && prefs().enabled !== false && !shown && innerWidth >= 700;
  if (orb.hidden === visible) { orb.hidden = !visible; if (visible) { place(); attachHole(canvas, { small: true }); } }
  if (!visible) return;
  const { active, ratio } = progress();
  orb.classList.toggle('busy', active > 0);
  orb.classList.toggle('waiting', Boolean(ui.windows.reconnecting));
  ring.style.strokeDashoffset = String(207 * (1 - ratio));
  orb.title = active ? `Передаётся: ${active}` : ui.windows.reconnecting ? 'Мост переподключается…' : 'Мост Windows';
  const removable = (ui.windows.devices || []).filter(d => d.kind === 'removable').slice(0, 4);
  const key = removable.map(d => d.drive + d.label).join('|');
  if (moons.dataset.key !== key) {
    moons.dataset.key = key;
    moons.innerHTML = removable.map((d, i) => `<span class="bh-moon" style="--i:${i};--n:${removable.length}" data-drive="${d.drive}" title="Бросьте сюда — файл скопируется на ${d.drive}:">${icon('usb')}<b>${d.drive}:</b><small>${esc(d.label || 'Флешка')}</small></span>`).join('');
  }
}
// Позиция хранится долями экрана, чтобы орб оставался у края при любом масштабе и размере окна.
function place() {
  const p = prefs(), vw = viewWidth(), vh = viewHeight();
  const x = Math.round((p.x ?? 1) * vw - SIZE / 2), y = Math.round((p.y ?? 0.62) * vh - SIZE / 2);
  orb.style.left = Math.max(30, Math.min(vw - SIZE - 30, x)) + 'px';
  orb.style.top = Math.max(50, Math.min(vh - SIZE - 6, y)) + 'px';
}
function bindMove() {
  const core = orb.querySelector('.bh-orb-core');
  let start = null, moved = false;
  core.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    const p = point(e); start = { x: p.x, y: p.y, left: parseFloat(orb.style.left) || 0, top: parseFloat(orb.style.top) || 0 }; moved = false;
    try { core.setPointerCapture(e.pointerId); } catch {}
  });
  core.addEventListener('pointermove', e => {
    if (!start) return;
    const p = point(e), dx = p.x - start.x, dy = p.y - start.y;
    if (!moved && Math.hypot(dx, dy) < 6) return;
    moved = true; orb.classList.add('moving');
    orb.style.left = start.left + dx + 'px'; orb.style.top = start.top + dy + 'px';
  });
  const end = () => {
    if (!start) return;
    if (moved) {
      // Отпущенный орб прилипает к ближайшему боковому краю.
      const vw = viewWidth(), vh = viewHeight(), cx = parseFloat(orb.style.left) + SIZE / 2, cy = parseFloat(orb.style.top) + SIZE / 2;
      Object.assign(prefs(), { x: cx < vw / 2 ? 0 : 1, y: Math.max(0.1, Math.min(0.92, cy / vh)) });
      persist(); orb.classList.remove('moving'); place();
    }
    start = null;
  };
  core.addEventListener('pointerup', end);
  core.addEventListener('pointercancel', end);
  core.addEventListener('lostpointercapture', end);
  core.addEventListener('click', e => { if (moved) { e.preventDefault(); moved = false; return; } openBridge(); });
  // Правая кнопка (или удержание пальцем) прячет орб; вернуть его можно в меню окна моста.
  core.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); prefs().enabled = false; persist(); updateBridgeOrb(); toast('Мини-шар скрыт. Вернуть: меню окна моста'); });
}
function bindDrop() {
  let depth = 0;
  const reset = () => { depth = 0; orb.classList.remove('pulling'); moons.querySelectorAll('.hover').forEach(m => m.classList.remove('hover')); setPull(canvas, 0); };
  orb.addEventListener('dragenter', e => { if (!acceptsDrop(e.dataTransfer)) return; depth++; orb.classList.add('pulling'); setPull(canvas, 1); });
  orb.addEventListener('dragleave', () => { if (--depth <= 0) reset(); });
  orb.addEventListener('dragover', e => {
    if (!acceptsDrop(e.dataTransfer)) return;
    e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy';
    const moon = e.target.closest?.('.bh-moon');
    moons.querySelectorAll('.bh-moon').forEach(m => m.classList.toggle('hover', m === moon));
  });
  orb.addEventListener('drop', e => {
    if (!acceptsDrop(e.dataTransfer)) return;
    e.preventDefault(); e.stopPropagation();
    document.body.classList.remove('app-dragging');
    const moon = e.target.closest?.('.bh-moon'), label = e.dataTransfer.files?.[0]?.name || e.dataTransfer.getData('text/plain')?.slice(0, 30) || 'Файл';
    swallow(label, { x: e.clientX, y: e.clientY }, moon || canvas);
    reset();
    absorb(e.dataTransfer, moon ? { kind: 'device', drive: moon.dataset.drive } : { kind: 'shared' });
  });
  // Пока что-то тащат по экрану, орб чуть оживает: видно, куда бросать.
  document.addEventListener('dragstart', () => { if (!orb.hidden) orb.classList.add('ready'); });
  document.addEventListener('dragenter', e => { if (!orb.hidden && acceptsDrop(e.dataTransfer)) orb.classList.add('ready'); });
  const calm = () => { orb.classList.remove('ready'); reset(); };
  document.addEventListener('dragend', calm);
  document.addEventListener('drop', calm);
  document.addEventListener('dragleave', e => { if (!e.relatedTarget) calm(); });
}
