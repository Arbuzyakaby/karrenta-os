// Панели KarrentaOS 3.5: верхняя панель и Dock построены на одной системе.
// Общие материал, кнопки, меню по правой кнопке (или удержанию) и настройки; Dock перетаскивается пальцем и мышью.
import { icon, appIcon, apps, esc } from '../ui/icons.js';
import { haptic } from './touch.js';
import { appOf } from './instances.js';
import { px, viewWidth, viewHeight, rect as screenRect } from './scale.js';

export const DEFAULT_PINNED = ['files', 'browser', 'notes', 'gallery', 'music', 'calendar', 'calculator', 'terminal', 'settings'];

// Подпись часов в верхней панели: только время, с датой или с днём недели.
export function trayClock(now, settings) {
  const zone = settings.clockZone === 'local' ? undefined : settings.clockZone || 'Europe/Minsk';
  const time = now.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: settings.barSeconds ? '2-digit' : undefined, timeZone: zone, hour12: settings.clockFormat === '12' });
  if (settings.barClock === 'time') return time;
  const date = now.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', timeZone: zone }).replace('.', '');
  if (settings.barClock === 'full') return `${now.toLocaleDateString('ru-RU', { weekday: 'short', timeZone: zone })} ${date}  ${time}`;
  return `${date}  ${time}`;
}

const group = (cls, items) => (items.filter(Boolean).length ? `<div class="kp-group ${cls}">${items.filter(Boolean).join('')}</div>` : '');

// Верхняя панель: три зоны (слева, по центру, справа). Что показывать в каждой — решает пользователь.
export function renderTopBar({ settings: s, focused, windowCount = 0 }) {
  const app = focused && apps[appOf(focused)];
  const clock = `<button class="kp-btn kp-clock" data-shell="calendar" id="tray-time" aria-label="Дата и время"></button>`;
  const center = { clock, app: app ? `<span class="kp-title">${esc(app.title)}</span>` : '<span class="kp-title">Рабочий стол</span>', none: '' }[s.barCenter];
  const left = [
    s.barShowBrand && `<button class="kp-btn kp-brand" data-shell="system" aria-label="Меню KarrentaOS"><span class="kp-mark">k.</span><span class="kp-brand-name">Karrenta<span>OS</span></span></button>`,
    s.barShowApp && s.barCenter !== 'app' && `<button class="kp-btn kp-app" data-shell="current">${app ? appIcon(appOf(focused), 'kp-app-icon') : `<span class="kp-app-icon kp-app-desk">${icon('desktop')}</span>`}<span>${app ? esc(app.title) : 'Рабочий стол'}</span></button>`,
  ];
  const right = [
    windowCount > 1 && `<button class="kp-btn kp-icon" data-shell="overview" aria-label="Обзор окон">${icon('layout')}</button>`,
    s.barShowSearch && `<button class="kp-btn kp-icon" data-shell="search" aria-label="Поиск">${icon('search')}</button>`,
    s.barShowControls && `<button class="kp-btn kp-tray" data-shell="controls" aria-label="Центр управления">${icon(s.wifi ? 'wifi' : 'cloud')}${icon(s.volume ? 'volume' : 'mute')}<span class="kp-battery">${icon('battery')}</span></button>`,
    s.barClock !== 'hidden' && s.barCenter !== 'clock' && clock,
    s.barShowNotifications && `<button class="kp-btn kp-icon" data-shell="notifications" aria-label="Уведомления">${icon('bell')}</button>`,
  ];
  return group('kp-left', left) + (center ? `<div class="kp-group kp-center">${center}</div>` : '') + group('kp-right', right);
}

// Список значков Dock: закреплённые, затем открытые, затем корзина. Разделители только между непустыми частями.
export function dockApps(settings, running) {
  const pinned = settings.dockPinned === false ? [] : settings.pinnedApps || DEFAULT_PINNED;
  const recent = running.filter(id => id !== 'trash' && !pinned.includes(id));
  return { pinned, recent: settings.dockPinned === false || settings.dockRecent !== false ? recent : [] };
}

export function renderDockBar({ settings: s, windows, focused }) {
  // Значок один на приложение, даже если окон несколько: точки под ним показывают, сколько окон открыто.
  const running = [...new Set([...windows.keys()].map(appOf))];
  const { pinned, recent } = dockApps(s, running);
  const item = id => {
    const own = [...windows.entries()].filter(([key]) => appOf(key) === id).map(([, w]) => w);
    const count = own.length, minimized = count > 0 && own.every(w => w.minimized);
    return `<button class="kd-item ${count ? 'running' : ''} ${minimized ? 'minimized' : ''} ${appOf(focused) === id ? 'focused' : ''} ${count > 1 ? 'kd-multi' : ''}" data-open="${id}" data-dock-app="${id}" aria-label="${esc(apps[id].title)}${count > 1 ? `, окон: ${count}` : count ? ', открыто' : ''}">${appIcon(id)}<span class="kd-label">${esc(apps[id].title)}</span><span class="kd-dot">${count > 1 ? '<i></i>'.repeat(Math.min(count, 3) - 1) : ''}</span></button>`;
  };
  const parts = [
    s.dockLauncher ? `<button class="kd-item kd-launcher" data-shell="launcher" aria-label="Все приложения"><span class="kd-launcher-icon">${icon('grid')}</span><span class="kd-label">Все приложения</span></button>` : '',
    pinned.map(item).join(''),
    recent.map(item).join(''),
    s.dockTrash ? item('trash') : '',
  ].filter(Boolean);
  return `<span class="kd-handle" data-dock-drag role="button" tabindex="0" aria-label="Переместить Dock: стрелки или перетаскивание" title="Перетащите Dock к другому краю"><i></i></span>${parts.join('<span class="kd-sep" aria-hidden="true"></span>')}`;
}

// Меню панели — одно для обеих: по правой кнопке мыши или удержанию пальцем.
const seg = (key, value, options) => `<div class="kp-menu-seg" role="radiogroup">${options.map(([v, label, ico]) => `<button role="radio" aria-checked="${value === v}" class="${value === v ? 'selected' : ''}" data-panel="set:${key}=${v}">${ico ? icon(ico) : ''}<span>${label}</span></button>`).join('')}</div>`;
const check = (key, label, s) => `<button class="kp-menu-item" role="menuitemcheckbox" aria-checked="${Boolean(s[key])}" data-panel="toggle:${key}"><span class="kp-check">${s[key] ? icon('check') : ''}</span>${label}</button>`;
export function panelMenu(kind, { settings: s, app, running, minimized, windowList = [], multi = false }) {
  if (kind === 'app' && apps[app]) {
    const pinned = (s.pinnedApps || []).includes(app), many = windowList.length > 1;
    const list = many ? `<span class="kp-menu-label">Окна</span>${windowList.map(w => `<button class="kp-menu-item kp-menu-window ${w.focused ? 'current' : ''}" data-panel="open-window:${w.id}">${icon(w.minimized ? 'minus' : 'restore')}<span>${esc(w.title)}</span>${w.detail ? `<small>${esc(w.detail)}</small>` : ''}</button>`).join('')}<hr>` : '';
    return `<div class="kp-menu"><div class="kp-menu-head">${appIcon(app)}<b>${esc(apps[app].title)}</b></div>${list}
      ${many ? '' : `<button class="kp-menu-item" data-panel="open:${app}">${icon(running ? 'restore' : 'external')}${running ? 'Показать окно' : 'Открыть'}</button>`}
      ${multi && running ? `<button class="kp-menu-item" data-panel="new-window:${app}">${icon('plus')}Новое окно<kbd>Shift+клик</kbd></button>` : ''}
      ${running && !minimized ? `<button class="kp-menu-item" data-panel="minimize:${app}">${icon('minus')}${many ? 'Свернуть все' : 'Свернуть'}</button>` : ''}
      ${running ? `<button class="kp-menu-item" data-panel="close:${app}">${icon('close')}${many ? 'Закрыть все окна' : 'Закрыть окно'}</button>` : ''}
      ${app !== 'trash' ? `<button class="kp-menu-item" data-panel="${pinned ? 'unpin' : 'pin'}:${app}">${icon(pinned ? 'minus' : 'plus')}${pinned ? 'Убрать из Dock' : 'Оставить в Dock'}</button>` : ''}
      <hr><button class="kp-menu-item" data-panel="settings:dock">${icon('settings')}Настроить Dock…</button></div>`;
  }
  if (kind === 'dock') return `<div class="kp-menu"><div class="kp-menu-head"><span class="kp-menu-glyph">${icon('grid')}</span><b>Dock</b></div>
    <span class="kp-menu-label">Край экрана</span>${seg('dockPosition', s.dockPosition, [['left', 'Слева'], ['bottom', 'Снизу'], ['right', 'Справа']])}
    <span class="kp-menu-label">Вид</span>${seg('dockStyle', s.dockStyle, [['floating', 'Парящий'], ['bar', 'Полоса'], ['minimal', 'Без фона']])}
    ${check('dockAutoHide', 'Прятать автоматически', s)}${check('dockLabels', 'Подписи под значками', s)}
    <hr><button class="kp-menu-item" data-panel="settings:dock">${icon('settings')}Настроить Dock…</button></div>`;
  return `<div class="kp-menu"><div class="kp-menu-head"><span class="kp-menu-glyph">${icon('list')}</span><b>Верхняя панель</b></div>
    <span class="kp-menu-label">Вид</span>${seg('barStyle', s.barStyle, [['islands', 'Острова'], ['floating', 'Парящая'], ['full', 'Строка']])}
    <span class="kp-menu-label">В центре</span>${seg('barCenter', s.barCenter, [['clock', 'Часы'], ['app', 'Окно'], ['none', 'Пусто']])}
    ${check('barSeconds', 'Секунды в часах', s)}${check('barAutoHide', 'Прятать автоматически', s)}
    <hr><button class="kp-menu-item" data-panel="settings:topbar">${icon('settings')}Настроить верхнюю панель…</button></div>`;
}

// Куда поставить Dock: ближайший к пальцу край (кроме верхнего) и место вдоль него — начало, центр или конец.
export function dockZone(x, y, width, height) {
  const toBottom = height - y, toSide = Math.min(x, width - x);
  const position = toBottom <= toSide ? 'bottom' : x < width / 2 ? 'left' : 'right';
  const along = position === 'bottom' ? x / width : y / height;
  const align = along < 0.34 ? 'left' : along > 0.66 ? 'right' : 'center';
  return { position, align };
}

const reduceMotion = () => document.querySelector('#desktop')?.classList.contains('no-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;

// Перетаскивание Dock. Мышь: за ручку или пустое место панели. Палец: за ручку сразу, а за значок или
// пустое место — после короткого удержания (Dock приподнимается). Удержание без движения открывает меню.
export function initDockDrag(os) {
  const { desktop, dock } = os;
  let session = null, suppressClick = false, zones = null, ghost = null, current = null;
  const canDrag = () => innerWidth >= 700;

  const showZones = rect => {
    zones = document.createElement('div');
    zones.className = 'kd-zones';
    zones.innerHTML = '<i data-zone="left"></i><i data-zone="bottom"></i><i data-zone="right"></i>';
    ghost = document.createElement('div');
    ghost.className = 'kd-ghost';
    zones.append(ghost);
    desktop.append(zones);
    session.length = Math.max(rect.width, rect.height);
    session.thickness = Math.min(rect.width, rect.height);
  };
  const placeGhost = ({ position, align }) => {
    const vw = viewWidth(), vh = viewHeight();
    const len = Math.min(session.length, (position === 'bottom' ? vw : vh) - 40), t = session.thickness, gap = 10;
    const top = os.barBottom() + gap;
    let left, topPx, w, h;
    if (position === 'bottom') {
      w = len; h = t; topPx = vh - h - gap;
      left = align === 'left' ? gap : align === 'right' ? vw - w - gap : (vw - w) / 2;
    } else {
      w = t; h = Math.min(len, vh - top - gap); left = position === 'left' ? gap : vw - w - gap;
      topPx = align === 'left' ? top : align === 'right' ? vh - h - gap : top + (vh - top - h - gap) / 2;
    }
    Object.assign(ghost.style, { left: left + 'px', top: topPx + 'px', width: w + 'px', height: h + 'px' });
    zones.querySelectorAll('[data-zone]').forEach(z => z.classList.toggle('active', z.dataset.zone === position));
  };
  const begin = () => {
    session.dragging = true;
    clearTimeout(session.timer);
    const rect = screenRect(dock);
    session.rect = rect;
    os.closeOverlay();
    dock.classList.add('kd-dragging');
    desktop.classList.add('dock-moving');
    showZones(rect);
  };
  const update = e => {
    const dx = px(e.clientX - session.x), dy = px(e.clientY - session.y);
    dock.style.transform = `translate(${dx}px, ${dy}px) scale(1.04)`;
    const zone = dockZone(e.clientX, e.clientY, innerWidth, innerHeight);
    if (!current || zone.position !== current.position || zone.align !== current.align) {
      if (current) haptic(5);
      current = zone;
      placeGhost(zone);
    }
  };
  const cleanup = () => {
    clearTimeout(session?.timer);
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', up);
    removeEventListener('pointercancel', cancel);
    dock.classList.remove('kd-lifted', 'kd-dragging');
    desktop.classList.remove('dock-moving');
    zones?.remove();
    zones = ghost = current = null;
    session = null;
  };
  // Плавный переезд: панель летит из места, где её отпустили, на новое место (приём FLIP).
  const settle = (from, apply) => {
    dock.style.transform = '';
    apply();
    const to = screenRect(dock);
    if (reduceMotion()) return;
    const dx = from.left + from.width / 2 - (to.left + to.width / 2), dy = from.top + from.height / 2 - (to.top + to.height / 2);
    dock.animate([{ transform: `translate(${dx}px, ${dy}px) scale(.96)`, opacity: 0.55 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.22,1.2,.36,1)' });
  };
  const finish = () => {
    const from = screenRect(dock), zone = current;
    cleanup();
    if (!zone) return;
    haptic(12);
    settle(from, () => os.place({ dockPosition: zone.position, dockAlign: zone.align }));
  };
  function move(e) {
    if (!session || e.pointerId !== session.id) return;
    const dist = Math.hypot(e.clientX - session.x, e.clientY - session.y);
    if (!session.dragging) {
      // Палец сдвинулся до удержания — это прокрутка панели или обычное касание, а не перенос.
      if (!session.armed) { if (dist > 8) cleanup(); return; }
      if (dist < 6 || !canDrag()) return;
      begin();
    }
    e.preventDefault();
    update(e);
  }
  function up(e) {
    if (!session || e.pointerId !== session.id) return;
    if (session.dragging) { suppress(); finish(); return; }
    const { held, item, x, y } = session;
    cleanup();
    if (held) { suppress(); os.menu(item ? 'app' : 'dock', item, x, y); }
  }
  function cancel() {
    if (!session) return;
    const wasDragging = session.dragging;
    cleanup();
    if (wasDragging && !reduceMotion()) dock.animate([{ transform: dock.style.transform || 'none' }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
    dock.style.transform = '';
  }
  const suppress = () => { suppressClick = true; setTimeout(() => { suppressClick = false; }, 450); };

  dock.addEventListener('pointerdown', e => {
    if (e.button !== 0 || session) return;
    const handle = e.target.closest('[data-dock-drag]'), item = e.target.closest('.kd-item');
    const touch = e.pointerType !== 'mouse';
    if (!touch && item) return; // мышь на значке — обычный щелчок
    if (!canDrag() && !touch) return;
    session = { id: e.pointerId, x: e.clientX, y: e.clientY, item: item?.dataset.dockApp || null, armed: Boolean(handle) || !touch, held: false, dragging: false, timer: 0 };
    if (handle) e.preventDefault();
    if (touch && !handle) session.timer = setTimeout(() => {
      if (!session) return;
      session.armed = session.held = true;
      haptic(10);
      dock.classList.add('kd-lifted');
    }, 320);
    addEventListener('pointermove', move, { passive: false });
    addEventListener('pointerup', up);
    addEventListener('pointercancel', cancel);
  });
  // После удержания палец ведёт Dock, а не прокручивает страницу: иначе браузер прервёт жест.
  addEventListener('touchmove', e => { if (session?.armed) e.preventDefault(); }, { passive: false });
  // Удержание пальцем обрабатывается здесь (меню или перенос), поэтому системное меню браузера не нужно.
  dock.addEventListener('contextmenu', e => { if (session) { e.preventDefault(); e.stopPropagation(); } });
  dock.addEventListener('click', e => { if (suppressClick) { e.preventDefault(); e.stopPropagation(); suppressClick = false; } }, true);
  addEventListener('keydown', e => { if (e.key === 'Escape' && session?.dragging) cancel(); });

  // Подсказка с названием — отдельный слой поверх всего, чтобы прокручиваемый Dock её не обрезал.
  const tip = document.createElement('div');
  tip.className = 'kd-tip';
  tip.setAttribute('aria-hidden', 'true');
  desktop.append(tip);
  const hideTip = () => tip.classList.remove('visible');
  const showTip = item => {
    if (!item || session?.dragging || desktop.dataset.dockLabels === 'true') { hideTip(); return; }
    tip.textContent = item.querySelector('.kd-label')?.textContent || '';
    const side = innerWidth < 700 ? 'bottom' : desktop.dataset.dockPosition || 'bottom';
    tip.dataset.side = side;
    tip.classList.add('visible');
    const r = screenRect(item), t = screenRect(tip);
    const [x, y] = side === 'left' ? [r.right + 14, r.top + (r.height - t.height) / 2] : side === 'right' ? [r.left - 14 - t.width, r.top + (r.height - t.height) / 2] : [r.left + (r.width - t.width) / 2, r.top - 14 - t.height];
    tip.style.left = Math.max(6, Math.min(viewWidth() - t.width - 6, x)) + 'px';
    tip.style.top = Math.max(6, y) + 'px';
  };
  dock.addEventListener('pointerover', e => { if (e.pointerType === 'mouse') showTip(e.target.closest('.kd-item')); });
  dock.addEventListener('pointerleave', hideTip);
  dock.addEventListener('pointerdown', hideTip);
  dock.addEventListener('focusin', e => { if (e.target.matches(':focus-visible')) showTip(e.target.closest('.kd-item')); });
  dock.addEventListener('focusout', hideTip);

  // Клавиатура: ручка Dock двигает панель стрелками.
  dock.addEventListener('keydown', e => {
    if (!e.target.closest('[data-dock-drag]')) return;
    const position = { ArrowLeft: 'left', ArrowRight: 'right', ArrowDown: 'bottom' }[e.key];
    if (!position) return;
    e.preventDefault();
    settle(screenRect(dock), () => os.place({ dockPosition: position }));
    dock.querySelector('[data-dock-drag]')?.focus();
  });
}
