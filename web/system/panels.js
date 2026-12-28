// Панели KarrentaOS 4.0: верхней панели больше нет. Часы, поиск, статус и уведомления живут в трее Dock
// или в капле в углу (corner-drop.js). Меню по правой кнопке (или удержанию) и перетаскивание Dock — здесь.
import { icon, appIcon, apps, esc } from '../ui/icons.js';
import { brandLogo } from '../ui/brand.js';
import { haptic } from './touch.js';
import { appOf } from './instances.js';
import { px, viewWidth, viewHeight, rect as screenRect } from './scale.js';
import { DEFAULT_PINNED } from '../core/settings-schema.js';

export { DEFAULT_PINNED };

import { formatDateLocale, formatDateTimeLocale } from '../core/i18n.js';
export function clockParts(now, settings) {
  const zone = settings.clockZone === 'local' ? undefined : settings.clockZone || 'Europe/Minsk';
  const lang = settings.language;
  const time = formatDateTimeLocale(now, { hour: '2-digit', minute: '2-digit', second: settings.traySeconds ? '2-digit' : undefined, timeZone: zone, hour12: settings.clockFormat === '12' }, lang);
  const date = formatDateLocale(now, { day: 'numeric', month: 'short', timeZone: zone }, lang).replace('.', '');
  const weekday = formatDateLocale(now, { weekday: 'short', timeZone: zone }, lang);
  return { time, date: settings.trayClock === 'time' ? '' : settings.trayClock === 'full' ? `${weekday}, ${date}` : date };
}
// Подпись часов одной строкой: только время, с датой или с днём недели.
export function trayClock(now, settings) {
  const { time, date } = clockParts(now, settings);
  return date ? `${date}  ${time}` : time;
}
export const unreadCount = state => (state.notifications || []).filter(n => n.at > (state.notificationsSeen || 0)).length;

// Трей в конце Dock: быстрый вопрос агенту, поиск, статус, уведомления и часы.
export function renderTray(s, unread = 0) {
  const items = [
    s.trayShowAgent && `<button class="kd-tray-btn" data-shell="ask" aria-label="Спросить агента">${icon('spark')}</button>`,
    s.trayShowSearch && `<button class="kd-tray-btn" data-shell="search" aria-label="Поиск">${icon('search')}</button>`,
    s.trayShowStatus && `<button class="kd-tray-btn kd-status" data-shell="controls" aria-label="Центр управления">${icon(s.wifi ? 'wifi' : 'cloud')}${icon(s.volume ? 'volume' : 'mute')}<span class="kd-battery">${icon('battery')}</span></button>`,
    s.trayShowNotifications && `<button class="kd-tray-btn kd-bell" data-shell="notifications" aria-label="Уведомления${unread ? `, новых: ${unread}` : ''}">${icon('bell')}${unread ? `<b class="kd-badge">${unread > 9 ? '9+' : unread}</b>` : ''}</button>`,
    s.trayClock !== 'hidden' && `<button class="kd-clock" data-shell="calendar" id="tray-time" aria-label="Дата и время"></button>`,
  ].filter(Boolean);
  return items.length ? `<div class="kd-tray" role="group" aria-label="Трей">${items.join('')}</div>` : '';
}

// Список значков Dock: закреплённые, затем открытые, затем корзина. Разделители только между непустыми частями.
export function dockApps(settings, running) {
  const pinned = settings.dockPinned === false ? [] : (Array.isArray(settings.pinnedApps) ? settings.pinnedApps : DEFAULT_PINNED).filter(id => Object.hasOwn(apps, id));
  const recent = running.filter(id => id !== 'trash' && Object.hasOwn(apps, id) && !pinned.includes(id));
  return { pinned, recent: settings.dockPinned === false || settings.dockRecent !== false ? recent : [] };
}

export function renderDockBar({ settings: s, folders=[], windows, focused, unread = 0 }) {
  // Значок один на приложение, даже если окон несколько: точки под ним показывают, сколько окон открыто.
  const running = [...new Set([...windows.keys()].map(appOf))];
  const { pinned, recent } = dockApps(s, running);
  const item = id => {
    const own = [...windows.entries()].filter(([key]) => appOf(key) === id).map(([, w]) => w);
    const count = own.length, minimized = count > 0 && own.every(w => w.minimized);
    return `<button class="kd-item ${count ? 'running' : ''} ${minimized ? 'minimized' : ''} ${appOf(focused) === id ? 'focused' : ''} ${count > 1 ? 'kd-multi' : ''}" data-open="${id}" data-dock-app="${id}" aria-label="${esc(apps[id].title)}${count > 1 ? `, окон: ${count}` : count ? ', открыто' : ''}">${appIcon(id)}<span class="kd-label">${esc(apps[id].title)}</span><span class="kd-dot">${count > 1 ? '<i></i>'.repeat(Math.min(count, 3) - 1) : ''}</span></button>`;
  };
  const parts = [
    s.dockLauncher ? `<button class="kd-item kd-launcher" data-shell="launcher" aria-label="Все приложения"><span class="kd-launcher-icon">${icon('brand')}</span><span class="kd-label">Все приложения</span></button>` : '',
    folders.map(f=>`<button class="kd-item" data-an-folder="${esc(f.id)}" aria-label="${esc(f.name)}">${appIcon('files')}<span class="kd-label">${esc(f.name)}</span></button>`).join(''),
    pinned.filter(id=>!folders.some(f=>f.apps.includes(id))||running.includes(id)).map(item).join(''),
    recent.map(item).join(''),
    s.dockTrash ? item('trash') : '',
    s.shellMode !== 'corner' ? renderTray(s, unread) : '',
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
    <span class="kp-menu-label">Край экрана</span>${seg('dockPosition', s.dockPosition, [['left', 'Слева'], ['top', 'Сверху'], ['bottom', 'Снизу'], ['right', 'Справа']])}
    <span class="kp-menu-label">Вид</span>${seg('dockStyle', s.dockStyle, [['floating', 'Парящий'], ['bar', 'Полоса'], ['minimal', 'Без фона']])}
    <span class="kp-menu-label">Часы и статус</span>${seg('shellMode', s.shellMode, [['tray', 'В трее'], ['corner', 'В углу']])}
    <span class="kp-menu-label">Прятать</span>${seg('dockAutoHide', s.dockAutoHide, [['never', 'Нет'], ['smart', 'Умно'], ['always', 'Всегда']])}
    ${check('dockLabels', 'Подписи под значками', s)}${check('dockMagnify', 'Увеличение под курсором', s)}${check('dockLocked', 'Закрепить на месте', s)}
    <hr><button class="kp-menu-item" data-panel="settings:dock">${icon('settings')}Настроить Dock…</button><button class="kp-menu-item" data-panel="settings:shell">${icon('clock')}Трей и уголок…</button></div>`;
  if (kind === 'system') return systemMenu();
  return '';
}
// Меню системы: раньше открывалось знаком k. на верхней панели, теперь — с лаунчера, капли и трея.
export function systemMenu(version = '') {
  return `<div class="kp-menu system-menu"><div class="kp-menu-head"><span class="kp-menu-glyph kp-mark">${brandLogo(24, 'color')}</span><b>KarrentaOS</b>${version ? `<small>${esc(version)}</small>` : ''}</div>
    <button class="kp-menu-item" data-open="about">${icon('info')}О KarrentaOS</button><button class="kp-menu-item" data-open="settings">${icon('settings')}Настройки</button><hr>
    <button class="kp-menu-item" data-shell="showdesktop">${icon('desktop')}Показать рабочий стол<kbd>Ctrl+Alt+D</kbd></button><button class="kp-menu-item" data-shell="overview">${icon('layout')}Обзор окон<kbd>Ctrl+Alt+O</kbd></button><hr>
    <button class="kp-menu-item" data-shell="guest">${icon('leaf')}Гостевой сеанс</button><button class="kp-menu-item" data-shell="lock">${icon('lock')}Заблокировать</button><button class="kp-menu-item" data-shell="restart">${icon('refresh')}Перезагрузить</button><button class="kp-menu-item" data-shell="power">${icon('power')}Выключить</button></div>`;
}

// Куда поставить Dock: ближайший к пальцу край (5.2 — и верхний) и место вдоль него — начало, центр или конец.
export function dockZone(x, y, width, height) {
  const edges = [['bottom', height - y], ['top', y], ['left', x], ['right', width - x]];
  const position = edges.reduce((best, edge) => edge[1] < best[1] ? edge : best)[0];
  const along = position === 'bottom' || position === 'top' ? x / width : y / height;
  const align = along < 0.34 ? 'left' : along > 0.66 ? 'right' : 'center';
  return { position, align };
}

const reduceMotion = () => document.querySelector('#desktop')?.classList.contains('no-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;

// Перетаскивание Dock. Мышь: за ручку или пустое место панели. Палец: за ручку сразу, а за значок или
// пустое место — после короткого удержания (Dock приподнимается). Удержание без движения открывает меню.
export function initDockDrag(os) {
  const { desktop, dock } = os;
  let session = null, suppressClick = false, zones = null, ghost = null, current = null;
  const canDrag = () => innerWidth >= 700 && !os.locked?.();

  const showZones = rect => {
    zones = document.createElement('div');
    zones.className = 'kd-zones';
    zones.innerHTML = '<i data-zone="left"></i><i data-zone="top"></i><i data-zone="bottom"></i><i data-zone="right"></i>';
    ghost = document.createElement('div');
    ghost.className = 'kd-ghost';
    zones.append(ghost);
    desktop.append(zones);
    session.length = Math.max(rect.width, rect.height);
    session.thickness = Math.min(rect.width, rect.height);
  };
  const placeGhost = ({ position, align }) => {
    const vw = viewWidth(), vh = viewHeight();
    const horizontal = position === 'bottom' || position === 'top';
    const len = Math.min(session.length, (horizontal ? vw : vh) - 40), t = session.thickness, gap = 10;
    const top = gap;
    let left, topPx, w, h;
    if (horizontal) {
      w = len; h = t; topPx = position === 'top' ? gap : vh - h - gap;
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
    dock.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(1.03)`;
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
    session = { id: e.pointerId, x: e.clientX, y: e.clientY, item: item?.dataset.dockApp || null, armed: (Boolean(handle) || !touch) && canDrag(), held: false, dragging: false, timer: 0 };
    if (handle) e.preventDefault();
    if (touch && !handle) session.timer = setTimeout(() => {
      if (!session) return;
      session.held = true; session.armed = canDrag();
      haptic(10);
      dock.classList.add('kd-lifted');
    }, 320);
    addEventListener('pointermove', move, { passive: false });
    addEventListener('pointerup', up);
    addEventListener('pointercancel', cancel);
  });
  // После удержания палец ведёт Dock, а не прокручивает страницу: иначе браузер прервёт жест.
  // 4.1: слушатель только на самом Dock — глобальный non-passive touchmove тормозил прокрутку всего экрана.
  dock.addEventListener('touchmove', e => { if (session?.armed) e.preventDefault(); }, { passive: false });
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
    if (!item || session?.dragging || desktop.dataset.dockLabels === 'true' || desktop.dataset.dockTooltips === 'false') { hideTip(); return; }
    tip.textContent = item.querySelector('.kd-label')?.textContent || '';
    const side = innerWidth < 700 ? 'bottom' : desktop.dataset.dockPosition || 'bottom';
    tip.dataset.side = side;
    tip.classList.add('visible');
    const r = screenRect(item), t = screenRect(tip);
    const [x, y] = side === 'left' ? [r.right + 14, r.top + (r.height - t.height) / 2] : side === 'right' ? [r.left - 14 - t.width, r.top + (r.height - t.height) / 2] : side === 'top' ? [r.left + (r.width - t.width) / 2, r.bottom + 14] : [r.left + (r.width - t.width) / 2, r.top - 14 - t.height];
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
    const position = { ArrowLeft: 'left', ArrowRight: 'right', ArrowDown: 'bottom', ArrowUp: 'top' }[e.key];
    if (!position || os.locked?.()) return;
    e.preventDefault();
    settle(screenRect(dock), () => os.place({ dockPosition: position }));
    dock.querySelector('[data-dock-drag]')?.focus();
  });
}

// Увеличение значков как под линзой: значок под курсором растёт сильнее всех, соседи — меньше.
// Каждый значок получает --m (масштаб); раздвигание соседей и подъём рисует CSS.
export function magnifyScale(distance, size, amount) {
  const range = size * 3.2;
  if (amount <= 0 || distance >= range) return 1;
  return 1 + amount * (Math.cos(Math.PI * distance / range) + 1) / 2;
}
export function initDockMagnify({ dock, desktop }) {
  let frame = 0, last = null;
  const reset = () => { cancelAnimationFrame(frame); frame = 0; last = null; dock.classList.remove('kd-magnifying'); dock.querySelectorAll('.kd-item').forEach(item => item.style.removeProperty('--m')); };
  const apply = () => {
    frame = 0;
    if (!last) return;
    const amount = Number.parseFloat(getComputedStyle(desktop).getPropertyValue('--dock-magnify')) || 0;
    if (!amount || desktop.classList.contains('dock-no-magnify') || dock.classList.contains('kd-dragging') || innerWidth < 700) { reset(); return; }
    const vertical = ['left', 'right'].includes(desktop.dataset.dockPosition);
    const size = Number.parseFloat(getComputedStyle(desktop).getPropertyValue('--dock-icon-size')) || 50;
    const items = [...dock.querySelectorAll('.kd-item')];
    const centers = items.map(item => {
      const r = screenRect(item);
      return vertical ? r.top + r.height / 2 : r.left + r.width / 2;
    });
    dock.classList.add('kd-magnifying');
    const pointer = vertical ? last.y : last.x;
    for (let i = 0; i < items.length; i++) {
      const m = magnifyScale(Math.abs(pointer - centers[i]), size, amount);
      items[i].style.setProperty('--m', m.toFixed(3));
    }
  };
  dock.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    last = { x: px(e.clientX), y: px(e.clientY) };
    if (!frame) frame = requestAnimationFrame(apply);
  });
  dock.addEventListener('pointerleave', reset);
  dock.addEventListener('pointerdown', reset);
  // Спрятанный Dock выглядывает, когда указатель подходит к его краю экрана.
  const sensor = document.createElement('div');
  sensor.className = 'kd-sensor';
  sensor.setAttribute('aria-hidden', 'true');
  desktop.append(sensor);
  sensor.addEventListener('pointerenter', () => desktop.classList.add('dock-peek'));
  dock.addEventListener('pointerleave', e => { if (!e.relatedTarget?.closest?.('.kd-sensor, #overlays')) setTimeout(() => { if (!dock.matches(':hover')) desktop.classList.remove('dock-peek'); }, 380); });
}

// 4.1: Dock никогда не обрезается. Если значки с треем не помещаются вдоль края, Dock плавно ужимает
// значки и промежутки (--kd-fit, не меньше 0,55). Меряем без лупы, повторяем, пока ширина не сойдётся.
export function fitDock(dock = document.querySelector('#dock')) {
  if (!dock || !dock.isConnected) return;
  const desktop = dock.closest('#desktop');
  const side = desktop?.dataset.dockPosition || 'bottom';
  const vertical = (side === 'left' || side === 'right') && innerWidth >= 700;
  if (desktop?.dataset.dockStyle === 'bar' && innerWidth >= 700) { dock.style.removeProperty('--kd-fit'); dock.classList.remove('kd-fit'); return; }
  const edge = 10, top = vertical ? (Number.parseFloat(desktop?.style.getPropertyValue('--work-top')) || 8) : 0;
  const room = vertical ? viewHeight() - top - edge * 2 : viewWidth() - edge * 2;
  let fit = 1;
  const magnifying = dock.classList.contains('kd-magnifying');
  dock.classList.remove('kd-magnifying');
  dock.style.setProperty('--kd-fit', '1');
  for (let i = 0; i < 4; i++) {
    const need = vertical ? dock.scrollHeight : dock.scrollWidth;
    if (need <= room + .5) break;
    fit = Math.max(.55, fit * (room / need) - .005);
    dock.style.setProperty('--kd-fit', fit.toFixed(3));
    if (fit <= .55) break;
  }
  dock.classList.toggle('kd-magnifying', magnifying);
  dock.classList.toggle('kd-fit', fit < 1);
  if (fit >= 1) dock.style.removeProperty('--kd-fit');
}
let fitQueued = 0;
export function fitDockSoon() { cancelAnimationFrame(fitQueued); fitQueued = requestAnimationFrame(() => fitDock()); }
if (typeof window !== 'undefined') addEventListener('resize', fitDockSoon);

// 5.2: значок запускаемого приложения подпрыгивает от края экрана, как в настоящем Dock.
export function bounceDockIcon(app) {
  const desktop = document.querySelector('#desktop'), dock = document.querySelector('#dock');
  const glyph = dock?.querySelector(`[data-dock-app="${CSS.escape(app)}"] .app-icon`);
  if (!glyph || !desktop || desktop.dataset.dockBounce === 'false' || reduceMotion()) return;
  const side = innerWidth < 700 ? 'bottom' : desktop.dataset.dockPosition || 'bottom';
  const lift = Math.round((Number.parseFloat(getComputedStyle(desktop).getPropertyValue('--dock-icon-size')) || 48) * .32);
  const move = { bottom: [0, -lift], top: [0, lift], left: [lift, 0], right: [-lift, 0] }[side] || [0, -lift];
  const at = k => ({ translate: `${move[0] * k}px ${move[1] * k}px` });
  glyph.animate([at(0), at(1), at(0), at(.45), at(0)], { duration: 760, easing: 'cubic-bezier(.3,.7,.4,1)' });
}
