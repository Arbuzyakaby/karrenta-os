// Звезда в углу: вторая жизнь верхней панели. Маленькая звезда с часами в выбранном углу
// раскрывается в капсулу с часами, поиском, статусом, уведомлениями, меню системы и вопросом агенту.
// Здесь же горячие углы: задержите указатель в углу экрана — сработает выбранное действие.
import { icon } from '../ui/icons.js';

let root = null, os = null, open = false, hoverTimer = 0, builtFor = '';

const structure = (s, windowCount) => [s.shellMode, s.cornerPosition, s.cornerReveal, s.trayShowSearch, s.trayShowStatus, s.trayShowNotifications, s.trayShowAgent, s.trayClock, s.wifi, s.volume, windowCount > 1].join('|');

function markup(s, windowCount) {
  const status = s.trayShowStatus ? `<button class="kos-drop-tile" data-shell="controls">${icon(s.wifi ? 'wifi' : 'cloud')}<span>Статус</span></button>` : '';
  return `<button class="kos-drop-bead" data-drop-toggle aria-expanded="false" aria-label="Часы и статус"><span class="kos-drop-time" data-drop-clock="time"></span><i class="kos-drop-dot" aria-hidden="true"></i></button>
  <div class="kos-drop-capsule" role="dialog" aria-label="Часы и статус">
    <div class="kos-drop-head">${s.trayClock !== 'hidden' ? `<button class="kos-drop-clock" data-shell="calendar"><b data-drop-clock="time"></b><small data-drop-clock="full"></small></button>` : '<b class="kos-drop-brand">KarrentaOS</b>'}<button class="kos-drop-mark" data-shell="system" aria-label="Меню KarrentaOS">k.</button></div>
    <div class="kos-drop-tiles">
      ${s.trayShowSearch ? `<button class="kos-drop-tile" data-shell="search">${icon('search')}<span>Поиск</span></button>` : ''}
      ${status}
      ${s.trayShowNotifications ? `<button class="kos-drop-tile" data-shell="notifications">${icon('bell')}<span>Уведомления</span><b class="kd-badge" data-drop-badge hidden></b></button>` : ''}
      <button class="kos-drop-tile" data-shell="overview" ${windowCount > 1 ? '' : 'disabled'}>${icon('layout')}<span>Окна</span></button>
      <button class="kos-drop-tile" data-shell="launcher">${icon('grid')}<span>Приложения</span></button>
    </div>
    ${s.trayShowAgent ? `<form class="kos-drop-ask" data-drop-ask><span class="kos-drop-ask-icon">${icon('spark')}</span><input name="q" maxlength="2000" autocomplete="off" placeholder="Спросить агента…" aria-label="Вопрос агенту"><button type="submit" aria-label="Отправить">${icon('chevron')}</button></form>` : ''}
  </div>`;
}

export function setDropOpen(value, focus = true) {
  if (!root) return;
  open = Boolean(value) && root.dataset.active === 'true';
  root.dataset.expanded = String(open); // не data-open: этот атрибут у кнопок значит «открыть приложение»
  root.querySelector('[data-drop-toggle]')?.setAttribute('aria-expanded', String(open));
  if (open && focus) requestAnimationFrame(() => root.querySelector('.kos-drop-ask input, .kos-drop-tile')?.focus({ preventScroll: true }));
}
export const dropOpen = () => open;

export function renderCornerDrop({ settings: s, unread = 0, windowCount = 0 }) {
  if (!root) root = document.querySelector('#corner-drop');
  if (!root) return;
  const active = s.shellMode === 'corner';
  root.dataset.active = String(active);
  root.dataset.corner = s.cornerPosition;
  root.dataset.reveal = s.cornerReveal;
  root.hidden = !active;
  if (!active) { if (open) setDropOpen(false); return; }
  const key = structure(s, windowCount);
  if (key !== builtFor && !root.contains(document.activeElement)) { root.innerHTML = markup(s, windowCount); builtFor = key; setDropOpen(open, false); }
  root.dataset.unread = String(unread > 0);
  const badge = root.querySelector('[data-drop-badge]');
  if (badge) { badge.hidden = !unread; badge.textContent = unread > 9 ? '9+' : String(unread); }
}

export function initCornerDrop(options) {
  os = options;
  root = document.querySelector('#corner-drop');
  if (!root) return;
  root.addEventListener('click', e => {
    if (e.target.closest('[data-drop-toggle]')) { setDropOpen(!open); return; }
    // Действие из капсулы (поиск, статус, меню) открывает своё окно — капля сворачивается.
    if (e.target.closest('[data-shell], [data-open]')) setTimeout(() => setDropOpen(false, false), 0);
  });
  root.addEventListener('submit', e => {
    const form = e.target.closest('[data-drop-ask]');
    if (!form) return;
    e.preventDefault();
    const text = form.q?.value?.trim();
    if (!text) return;
    form.reset();
    setDropOpen(false, false);
    os.ask(text);
  });
  root.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse' && root.dataset.reveal === 'hover') { clearTimeout(hoverTimer); hoverTimer = setTimeout(() => setDropOpen(true, false), 120); } });
  root.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && root.dataset.reveal === 'hover' && !root.contains(document.activeElement)) { clearTimeout(hoverTimer); hoverTimer = setTimeout(() => setDropOpen(false, false), 420); } });
  document.addEventListener('pointerdown', e => { if (open && !e.target.closest('#corner-drop, #overlays')) setDropOpen(false, false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && open) { setDropOpen(false, false); root.querySelector('[data-drop-toggle]')?.focus({ preventScroll: true }); } });
}

// Горячие углы: указатель задержался в углу экрана на 280 мс. Угол с каплей и перетаскивание окна не считаются.
const CORNER = 3, HOLD = 280;
export function cornerAt(x, y, width, height, margin = CORNER) {
  const left = x <= margin, right = x >= width - 1 - margin, top = y <= margin, bottom = y >= height - 1 - margin;
  return top && left ? 'TL' : top && right ? 'TR' : bottom && left ? 'BL' : bottom && right ? 'BR' : null;
}
export function initHotCorners({ settings, desktop, run }) {
  let timer = 0, armed = null, fired = null;
  addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    const corner = e.buttons ? null : cornerAt(e.clientX, e.clientY, innerWidth, innerHeight);
    if (corner === armed) return;
    clearTimeout(timer); armed = corner;
    if (!corner) { fired = null; return; }
    const s = settings();
    const action = s['hotCorner' + corner];
    if (!action || action === 'none' || fired === corner || desktop.classList.contains('is-dragging')) return;
    if (s.shellMode === 'corner' && s.cornerPosition === corner.toLowerCase()) return;
    timer = setTimeout(() => { fired = corner; desktop.dataset.hotCorner = corner; setTimeout(() => delete desktop.dataset.hotCorner, 600); run(action); }, HOLD);
  }, { passive: true });
}
