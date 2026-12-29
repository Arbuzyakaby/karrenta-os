// Реформированный Dock 7.0 (Панель задач Мозаики 7.0):
// Жёсткая 3-секционная архитектура (Пуск | прокручиваемая лента приложений | закреплённый трей).
// Без лупы, без перетаскивания-вылезания, без 4-проходных циклов reflow — всегда 100% в пределах экрана.
import { icon, appIcon, apps, esc } from '../ui/icons.js';
import { brandLogo } from '../ui/brand.js';
import { appOf } from './instances.js';
import { viewWidth, viewHeight, rect as screenRect } from './scale.js';
import { DEFAULT_PINNED } from '../core/settings-schema.js';
import { formatDateLocale, formatDateTimeLocale } from '../core/i18n.js';

export { DEFAULT_PINNED };

export function clockParts(now, settings) {
  const zone = settings.clockZone === 'local' ? undefined : settings.clockZone || 'Europe/Minsk';
  const lang = settings.language;
  const time = formatDateTimeLocale(now, { hour: '2-digit', minute: '2-digit', second: settings.traySeconds ? '2-digit' : undefined, timeZone: zone, hour12: settings.clockFormat === '12' }, lang);
  const date = formatDateLocale(now, { day: 'numeric', month: 'short', timeZone: zone }, lang).replace('.', '');
  const weekday = formatDateLocale(now, { weekday: 'short', timeZone: zone }, lang);
  return { time, date: settings.trayClock === 'time' ? '' : settings.trayClock === 'full' ? `${weekday}, ${date}` : date };
}

export function trayClock(now, settings) {
  const { time, date } = clockParts(now, settings);
  return date ? `${date}  ${time}` : time;
}

export const unreadCount = state => (state.notifications || []).filter(n => n.at > (state.notificationsSeen || 0)).length;

export function renderTray(s, unread = 0) {
  const items = [
    s.trayShowAgent && `<button class="kd-tray-btn" data-shell="ask" aria-label="Спросить агента" title="Спросить агента">${icon('spark')}</button>`,
    s.trayShowSearch && `<button class="kd-tray-btn" data-shell="search" aria-label="Поиск" title="Поиск">${icon('search')}</button>`,
    s.trayShowStatus && `<button class="kd-tray-btn kd-status" data-shell="controls" aria-label="Центр управления" title="Центр управления">${icon(s.wifi ? 'wifi' : 'cloud')}${icon(s.volume ? 'volume' : 'mute')}</button>`,
    s.trayShowNotifications && `<button class="kd-tray-btn kd-bell" data-shell="notifications" aria-label="Уведомления${unread ? `, новых: ${unread}` : ''}" title="Уведомления">${icon('bell')}${unread ? `<b class="kd-badge">${unread > 9 ? '9+' : unread}</b>` : ''}</button>`,
    s.trayClock !== 'hidden' && `<button class="kd-clock" data-shell="calendar" id="tray-time" aria-label="Дата и время"></button>`,
  ].filter(Boolean);
  return items.length ? `<div class="kd-tray" role="group" aria-label="Трей">${items.join('')}</div>` : '';
}

export function dockApps(settings, running) {
  const pinned = settings.dockPinned === false ? [] : (Array.isArray(settings.pinnedApps) ? settings.pinnedApps : DEFAULT_PINNED).filter(id => Object.hasOwn(apps, id));
  const recent = running.filter(id => id !== 'trash' && Object.hasOwn(apps, id) && !pinned.includes(id));
  return { pinned, recent: settings.dockPinned === false || settings.dockRecent !== false ? recent : [] };
}

export function renderDockBar({ settings: s, windows, focused, unread = 0 }) {
  const running = [...new Set([...windows.keys()].map(appOf))];
  const { pinned, recent } = dockApps(s, running);
  const item = id => {
    const own = [...windows.entries()].filter(([key]) => appOf(key) === id).map(([, w]) => w);
    const count = own.length, minimized = count > 0 && own.every(w => w.minimized);
    return `<button class="kd-item ${count ? 'running' : ''} ${minimized ? 'minimized' : ''} ${appOf(focused) === id ? 'focused' : ''} ${count > 1 ? 'kd-multi' : ''}" data-open="${id}" data-dock-app="${id}" aria-label="${esc(apps[id].title)}${count > 1 ? `, окон: ${count}` : count ? ', открыто' : ''}">${appIcon(id)}<span class="kd-label">${esc(apps[id].title)}</span><span class="kd-dot">${count > 1 ? '<i></i>'.repeat(Math.min(count, 3) - 1) : ''}</span></button>`;
  };
  const startBtn = s.dockLauncher !== false
    ? `<div class="kd-start"><button class="kd-item kd-launcher" data-shell="launcher" aria-label="Все приложения" title="Пуск"><span class="kd-launcher-icon">${icon('brand')}</span><span class="kd-label">Пуск</span></button></div>`
    : '';
  const appChunks = [
    pinned.map(item).join(''),
    recent.map(item).join(''),
    s.dockTrash ? item('trash') : '',
  ].filter(Boolean);
  const strip = `<div class="kd-strip" role="group" aria-label="Приложения">${appChunks.join('<span class="kd-sep" aria-hidden="true"></span>')}</div>`;
  const tray = s.shellMode !== 'corner' ? renderTray(s, unread) : '';
  return `${startBtn}${strip}${tray}`;
}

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
      ${app !== 'trash' ? `<button class="kp-menu-item" data-panel="${pinned ? 'unpin' : 'pin'}:${app}">${icon(pinned ? 'minus' : 'plus')}${pinned ? 'Убрать из панели' : 'Закрепить в панели'}</button>` : ''}
      <hr><button class="kp-menu-item" data-panel="settings:dock">${icon('settings')}Настроить панель задач…</button></div>`;
  }
  if (kind === 'dock') {
    return `<div class="kp-menu"><div class="kp-menu-head"><span class="kp-menu-glyph">${icon('dockbar')}</span><b>Панель задач 7.0</b></div>
    <span class="kp-menu-label">Край экрана</span>${seg('dockPosition', s.dockPosition, [['left', 'Слева'], ['top', 'Сверху'], ['bottom', 'Снизу'], ['right', 'Справа']])}
    <span class="kp-menu-label">Часы и статус</span>${seg('shellMode', s.shellMode, [['tray', 'В панели'], ['corner', 'В углу']])}
    ${check('dockLabels', 'Подписи значков', s)}
    ${check('dockTooltips', 'Подсказки при наведении', s)}
    <hr><button class="kp-menu-item" data-panel="settings:dock">${icon('settings')}Настроить панель задач…</button><button class="kp-menu-item" data-panel="settings:shell">${icon('clock')}Трей и углы…</button></div>`;
  }
  if (kind === 'system') return systemMenu();
  return '';
}

export function systemMenu(version = '') {
  return `<div class="kp-menu system-menu"><div class="kp-menu-head"><span class="kp-menu-glyph kp-mark">${brandLogo(24, 'color')}</span><b>KarrentaOS</b>${version ? `<small>${esc(version)}</small>` : ''}</div>
    <button class="kp-menu-item" data-open="about">${icon('info')}О KarrentaOS</button><button class="kp-menu-item" data-open="settings">${icon('settings')}Настройки</button><hr>
    <button class="kp-menu-item" data-shell="showdesktop">${icon('desktop')}Показать рабочий стол<kbd>Ctrl+Alt+D</kbd></button><button class="kp-menu-item" data-shell="overview">${icon('layout')}Обзор окон<kbd>Ctrl+Alt+O</kbd></button><hr>
    <button class="kp-menu-item" data-shell="guest">${icon('leaf')}Гостевой сеанс</button><button class="kp-menu-item" data-shell="lock">${icon('lock')}Заблокировать</button><button class="kp-menu-item" data-shell="restart">${icon('refresh')}Перезагрузить</button><button class="kp-menu-item" data-shell="power">${icon('power')}Выключить</button></div>`;
}

export function dockZone(x, y, width, height) {
  const edges = [['bottom', height - y], ['top', y], ['left', x], ['right', width - x]];
  const position = edges.reduce((best, edge) => edge[1] < best[1] ? edge : best)[0];
  const along = position === 'bottom' || position === 'top' ? x / width : y / height;
  const align = along < 0.34 ? 'left' : along > 0.66 ? 'right' : 'center';
  return { position, align };
}

// Dock 7.3: стабильные всплывающие подсказки без дребезга и залипания при быстром ведении мыши.
export function initDockDrag(os) {
  const { desktop, dock } = os;
  const tip = document.createElement('div');
  tip.className = 'kd-tip';
  tip.setAttribute('aria-hidden', 'true');
  desktop.append(tip);

  let activeItem = null;
  let hideTimer = 0;
  let rafId = 0;

  const cancelTimers = () => {
    if (hideTimer) { clearTimeout(hideTimer); hideTimer = 0; }
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
  };

  const hideTip = () => {
    cancelTimers();
    activeItem = null;
    tip.classList.remove('visible');
  };

  const positionTip = item => {
    rafId = 0;
    if (!item || !item.isConnected || desktop.dataset.dockLabels === 'true' || desktop.dataset.dockTooltips === 'false') {
      hideTip();
      return;
    }
    const text = (item.querySelector('.kd-label')?.textContent || '').trim();
    if (!text) { hideTip(); return; }
    if (tip.textContent !== text) tip.textContent = text;
    const side = innerWidth < 700 ? 'bottom' : desktop.dataset.dockPosition || 'bottom';
    tip.dataset.side = side;
    const w = tip.offsetWidth || 80;
    const h = tip.offsetHeight || 28;
    const r = screenRect(item);
    const [x, y] = side === 'left'
      ? [r.right + 10, r.top + (r.height - h) / 2]
      : side === 'right'
        ? [r.left - 10 - w, r.top + (r.height - h) / 2]
        : side === 'top'
          ? [r.left + (r.width - w) / 2, r.bottom + 10]
          : [r.left + (r.width - w) / 2, r.top - 10 - h];
    const cx = Math.round(Math.max(6, Math.min(viewWidth() - w - 6, x)));
    const cy = Math.round(Math.max(6, Math.min(viewHeight() - h - 6, y)));
    tip.style.transform = `translate3d(${cx}px, ${cy}px, 0)`;
    tip.classList.add('visible');
  };

  const showTip = item => {
    if (!item) {
      if (!hideTimer) hideTimer = setTimeout(hideTip, 45);
      return;
    }
    if (hideTimer) { clearTimeout(hideTimer); hideTimer = 0; }
    if (item === activeItem && tip.classList.contains('visible')) return;
    activeItem = item;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(() => positionTip(activeItem));
  };

  dock.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    showTip(e.target.closest('.kd-item'));
  }, { passive: true });
  dock.addEventListener('pointerover', e => {
    if (e.pointerType !== 'mouse') return;
    showTip(e.target.closest('.kd-item'));
  });
  dock.addEventListener('pointerleave', hideTip);
  dock.addEventListener('pointerdown', hideTip);
  dock.addEventListener('scroll', hideTip, { capture: true, passive: true });
  dock.addEventListener('focusin', e => { if (e.target.matches(':focus-visible')) showTip(e.target.closest('.kd-item')); });
  dock.addEventListener('focusout', hideTip);
  window.addEventListener('blur', hideTip);
}

export function magnifyScale() { return 1; }
export function initDockMagnify() {}
export function fitDock() {}
export function fitDockSoon() {}
export function bounceDockIcon() {}
