import { icon, appIcon, apps, esc } from './icons.js';
import { initApps, renderApp, bindApp, launchApp, cleanupApp } from './apps.js';
import { fitBounds, resizeBounds } from './window-geometry.js';

const $ = (s) => document.querySelector(s);
const desktop = $('#desktop');
const STORAGE = 'karrenta-os-v1';
const initial = {
  settings: { wallpaper: 'sage', dark: false, grain: true, volume: 40, brightness: 100, wifi: true, bluetooth: false, dnd: false, name: 'Гость' },
  notes: [
    { id: 'welcome', title: 'Маленькие планы', body: 'Не всё нужно делать сразу.\n\n☑ Найти своё пространство\n☑ Немного замедлиться\n☐ Записать хорошую идею\n☐ Сделать что-нибудь своё\n\nЗдесь можно просто начать писать.\nОстальное подождёт.', updated: Date.now() },
    { id: 'ideas', title: 'Идеи на потом', body: 'Место, где идеи могут немного пожить.\n\n— Собрать фотографии из поездки\n— Сделать плейлист для дождливого дня\n— Попробовать что-то новое', updated: Date.now() - 3600000 },
  ],
  files: [
    { id: 'docs', name: 'Документы', type: 'folder', parent: 'home', count: 2 },
    { id: 'pictures', name: 'Изображения', type: 'folder', parent: 'home', count: 3 },
    { id: 'projects', name: 'Мои проекты', type: 'folder', parent: 'home', count: 1 },
    { id: 'downloads', name: 'Загрузки', type: 'folder', parent: 'home', count: 0 },
    { id: 'readme', name: 'Привет, Karrenta.txt', type: 'text', parent: 'docs', content: 'Добро пожаловать в KarrentaOS.\n\nЭто ваше маленькое цифровое пространство.\n\nОткрывайте приложения из док-панели. Перетаскивайте окна за заголовок. Двойное нажатие на заголовок развернёт окно.\n\nБлокнот сохраняет записи автоматически. В файлах можно создавать папки и документы, загружать и скачивать файлы.\n\nCtrl+Space — поиск приложений\nCtrl+S — сохранить заметку\nEscape — закрыть меню\n\nВсе ваши данные хранятся в этом браузере.', favorite: true },
    { id: 'todo', name: 'Список дел.txt', type: 'text', parent: 'docs', content: 'Планы на сегодня\n\n1. Осмотреться в KarrentaOS\n2. Написать первую заметку\n3. Сделать паузу', favorite: false },
    { id: 'wallpaper', name: 'Тихая форма.png', type: 'image', parent: 'pictures', src: './wallpaper.png', favorite: true },
    { id: 'landscape', name: 'Линия горизонта', type: 'art', parent: 'pictures', art: 'landscape', favorite: false },
    { id: 'abstract', name: 'Солнечный день', type: 'art', parent: 'pictures', art: 'abstract', favorite: false },
    { id: 'project-note', name: 'Новый замысел.txt', type: 'text', parent: 'projects', content: 'Каждый большой проект начинается с маленькой идеи.\n\nЧто хочется создать?', favorite: false },
  ],
};
let saved;
try { saved = JSON.parse(localStorage.getItem(STORAGE)); } catch { /* Use a fresh desktop if saved data is damaged. */ }
const state = saved?.notes && saved?.files ? saved : structuredClone(initial);
state.settings = { ...initial.settings, ...state.settings };
state.windowLayout ||= {};
let storageWarning = false;
function persist() {
  try { localStorage.setItem(STORAGE, JSON.stringify(state)); }
  catch { if (!storageWarning) { storageWarning = true; toast('Хранилище заполнено. Скачайте важные файлы.'); } }
}
const windows = new Map();
let z = 10;
let focused = null;
let overlay = null;
let previousFocus = null;
let toastTimer;
let shuttingDown = false;
function toast(message) {
  const el = $('#toast');
  el.innerHTML = `${icon('check')}<span>${esc(message)}</span>`;
  el.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('visible'), 3400);
}
function refresh(id) {
  const el = windows.get(id)?.el.querySelector('.app-content');
  if (!el) return;
  const scroll = el.scrollTop;
  el.innerHTML = renderApp(id);
  bindApp(id, el);
  el.scrollTop = scroll;
}
function applySettings() {
  desktop.dataset.wallpaper = state.settings.wallpaper;
  if (state.settings.customWallpaper) desktop.style.setProperty('--wallpaper-image', `url("${state.settings.customWallpaper.replace(/["\n\r\\]/g, '')}")`);
  desktop.classList.toggle('dark', state.settings.dark);
  desktop.classList.toggle('no-grain', !state.settings.grain);
  desktop.style.setProperty('--screen-brightness', Math.max(45, state.settings.brightness) / 100);
  renderMenubar();
}
function focusWindow(id) {
  const win = windows.get(id);
  if (!win) return;
  focused = id;
  win.minimized = false;
  win.el.classList.remove('minimized');
  win.el.style.zIndex = ++z;
  windows.forEach((w, name) => w.el.classList.toggle('active', name === id));
  renderDock();
  renderMenubar();
}
const preferred = {
  files: [810, 590], notes: [410, 440], browser: [930, 610], gallery: [790, 550],
  settings: [760, 550], music: [660, 480], calendar: [600, 540], calculator: [325, 475],
  terminal: [720, 460], trash: [620, 450], about: [530, 460],
};
function minimumSize(id) { return { width: id === 'calculator' ? 290 : 320, height: id === 'calculator' ? 360 : 300 }; }
function viewportSize() { return { width: innerWidth, height: innerHeight }; }
function readBounds(el) { return { left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight }; }
function setBounds(el, bounds) {
  for (const key of ['left', 'top', 'width', 'height']) el.style[key] = Math.round(bounds[key]) + 'px';
  el.dataset.size = `${Math.round(bounds.width)} × ${Math.round(bounds.height)}`;
}
function rememberWindow(id) {
  const win = windows.get(id);
  if (!win || win.maximized || innerWidth < 700) return;
  const { left, top, width, height } = readBounds(win.el);
  state.windowLayout[id] = { left, top, width, height };
  persist();
}
function bindResize(id, win) {
  win.el.querySelectorAll('[data-resize]').forEach(handle => {
    const edge = handle.dataset.resize;
    handle.addEventListener('pointerdown', event => {
      if (win.maximized || innerWidth < 700 || event.button !== 0) return;
      event.preventDefault(); event.stopPropagation(); focusWindow(id);
      win.el.style.animation = 'none';
      const rect = readBounds(win.el);
      const x = event.clientX, y = event.clientY;
      const controller = new AbortController();
      const signal = controller.signal;
      handle.setPointerCapture(event.pointerId);
      win.el.classList.add('resizing'); desktop.classList.add('is-resizing');
      desktop.style.setProperty('--resize-cursor', getComputedStyle(handle).cursor);
      const move = e => setBounds(win.el, resizeBounds(rect, edge, e.clientX - x, e.clientY - y, viewportSize(), minimumSize(id)));
      const finish = () => {
        controller.abort(); win.el.classList.remove('resizing'); desktop.classList.remove('is-resizing');
        desktop.style.removeProperty('--resize-cursor'); rememberWindow(id);
      };
      handle.addEventListener('pointermove', move, { signal });
      handle.addEventListener('pointerup', finish, { signal });
      handle.addEventListener('pointercancel', finish, { signal });
      handle.addEventListener('lostpointercapture', finish, { signal });
    });
    handle.addEventListener('keydown', event => {
      if (win.maximized || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      win.el.style.animation = 'none';
      const step = event.shiftKey ? 40 : 10;
      const dx = event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0;
      const dy = event.key === 'ArrowDown' ? step : event.key === 'ArrowUp' ? -step : 0;
      setBounds(win.el, resizeBounds(readBounds(win.el), 'se', dx, dy, viewportSize(), minimumSize(id)));
      rememberWindow(id);
    });
  });
}
function openApp(id, params = {}) {
  if (!apps[id] || shuttingDown) return;
  closeOverlay();
  launchApp(id, params);
  if (windows.has(id)) { if (Object.keys(params).length) refresh(id); focusWindow(id); return; }
  const el = document.createElement('section');
  const [width, height] = preferred[id];
  el.className = `window glass window-${id}`;
  el.dataset.app = id;
  el.setAttribute('aria-label', apps[id].title);
  const small = innerWidth < 700;
  const w = Math.min(width, innerWidth - 40);
  const h = Math.min(height, innerHeight - (id === 'files' && !small ? 285 : 160));
  const offset = windows.size * 26;
  const left = id === 'files' ? Math.max(185, innerWidth * .205) : id === 'notes' ? Math.min(innerWidth - w - 45, innerWidth * .67) : (innerWidth - w) / 2 + (offset % 70);
  const top = id === 'files' ? Math.max(120, innerHeight * .195) : id === 'notes' ? Math.max(200, innerHeight * .35) : Math.max(65, (innerHeight - h) / 2 - 15 + (offset % 55));
  el.style.cssText = `width:${w}px;height:${h}px;left:${Math.max(10, Math.min(left, innerWidth - w - 10))}px;top:${Math.min(top, innerHeight - h - 105)}px;z-index:${++z}`;
  if (!small && state.windowLayout[id]) setBounds(el, fitBounds(state.windowLayout[id], viewportSize(), minimumSize(id)));
  el.innerHTML = `<div class="window-titlebar"><div class="window-app-label">${icon(apps[id].icon)}<span>${apps[id].title}</span></div><div class="window-controls"><button data-window="minimize" aria-label="Свернуть">${icon('minus')}</button><button data-window="maximize" aria-label="Развернуть">${icon('maximize')}</button><button data-window="close" class="close-window" aria-label="Закрыть">${icon('close')}</button></div></div><div class="app-content"></div><div class="resize-handle" aria-hidden="true"></div>`;
  el.querySelector('.resize-handle').remove();
  for (const edge of ['n', 'e', 's', 'w', 'ne', 'nw', 'se', 'sw']) {
    const handle = document.createElement('div');
    handle.className = `resize-edge resize-${edge}`;
    handle.dataset.resize = edge;
    if (edge === 'se') {
      handle.tabIndex = 0; handle.setAttribute('role', 'button');
      handle.setAttribute('aria-label', 'Изменить размер окна');
      handle.title = 'Изменить размер · стрелки: 10 px, Shift + стрелки: 40 px';
    } else handle.setAttribute('aria-hidden', 'true');
    el.append(handle);
  }
  $('#windows').append(el);
  const win = { el, minimized: false, maximized: false, restore: null };
  windows.set(id, win);
  el.addEventListener('pointerdown', () => { el.style.animation = 'none'; if (focused !== id) focusWindow(id); });
  el.querySelectorAll('[data-window]').forEach(button => button.addEventListener('click', () => {
    if (button.dataset.window === 'close') closeWindow(id);
    if (button.dataset.window === 'minimize') minimizeWindow(id);
    if (button.dataset.window === 'maximize') maximizeWindow(id);
  }));
  const titlebar = el.querySelector('.window-titlebar');
  titlebar.addEventListener('dblclick', event => { if (!event.target.closest('button')) maximizeWindow(id); });
  titlebar.addEventListener('pointerdown', event => {
    if (event.target.closest('button') || win.maximized || innerWidth < 700) return;
    event.preventDefault();
    el.style.animation = 'none';
    const x = event.clientX, y = event.clientY, rect = readBounds(el);
    titlebar.setPointerCapture(event.pointerId);
    const move = e => {
      el.style.left = Math.max(0, Math.min(innerWidth - 120, rect.left + e.clientX - x)) + 'px';
      el.style.top = Math.max(42, Math.min(innerHeight - 130, rect.top + e.clientY - y)) + 'px';
    };
    titlebar.addEventListener('pointermove', move);
    titlebar.addEventListener('pointerup', () => { titlebar.removeEventListener('pointermove', move); rememberWindow(id); }, { once: true });
    titlebar.addEventListener('pointercancel', () => titlebar.removeEventListener('pointermove', move), { once: true });
  });
  bindResize(id, win);
  refresh(id);
  focusWindow(id);
  if (small) maximizeWindow(id);
}
function closeWindow(id) {
  const win = windows.get(id);
  if (!win) return;
  cleanupApp(id);
  win.el.remove();
  windows.delete(id);
  if (focused === id) focused = [...windows.keys()].filter(k => !windows.get(k).minimized).at(-1) || null;
  if (focused) focusWindow(focused);
  renderDock();
  renderMenubar();
}
function minimizeWindow(id) {
  const win = windows.get(id);
  win.minimized = true;
  win.el.classList.add('minimized');
  focused = [...windows.keys()].filter(k => !windows.get(k).minimized).at(-1) || null;
  if (focused) focusWindow(focused);
  renderDock();
  renderMenubar();
}
function maximizeWindow(id) {
  const win = windows.get(id);
  win.maximized = !win.maximized;
  win.el.classList.toggle('maximized', win.maximized);
  const button = win.el.querySelector('[data-window="maximize"]');
  button.innerHTML = icon(win.maximized ? 'restore' : 'maximize');
  button.setAttribute('aria-label', win.maximized ? 'Восстановить размер' : 'Развернуть');
}
function renderMenubar() {
  $('#menubar').innerHTML = `<div class="menu-left"><button class="brand-button" data-shell="system" aria-label="Меню KarrentaOS"><span class="brand-symbol">k.</span><span>Karrenta<span class="brand-os">OS</span></span></button><span class="menu-divider"></span><button data-shell="launcher">Приложения</button><button class="current-app" data-shell="current">${focused ? apps[focused].title : 'Рабочий стол'}</button></div><div class="menu-center"><span class="workspace-dot"></span> Личное пространство</div><div class="menu-right"><button data-shell="search" aria-label="Поиск">${icon('search')}</button><button class="tray-controls" data-shell="controls" aria-label="Центр управления">${icon(state.settings.wifi ? 'wifi' : 'cloud')}${icon(state.settings.volume ? 'volume' : 'mute')}<span class="battery-icon">${icon('battery')}</span></button><button class="tray-time" data-shell="calendar" id="tray-time"></button><button data-shell="notifications" class="notification-button" aria-label="Уведомления">${icon('bell')}<span></span></button></div>`;
  updateClock();
}
function renderDock() {
  const ids = ['files', 'browser', 'notes', 'gallery', 'music', 'calendar', 'calculator', 'terminal', 'settings'];
  $('#dock').innerHTML = `<button class="dock-item launcher-dock" data-shell="launcher" aria-label="Все приложения"><span class="launcher-icon">${icon('grid')}</span><span class="dock-tooltip">Все приложения</span></button><span class="dock-divider"></span>${ids.map(id => `<button class="dock-item ${windows.has(id) ? 'running' : ''} ${focused === id ? 'focused' : ''}" data-open="${id}" aria-label="${apps[id].title}" title="${apps[id].title}">${appIcon(id)}<span class="dock-tooltip">${apps[id].title}</span><span class="running-dot"></span></button>`).join('')}<span class="dock-divider"></span><button class="dock-item ${windows.has('trash') ? 'running' : ''}" data-open="trash" aria-label="Корзина">${appIcon('trash')}<span class="dock-tooltip">Корзина</span><span class="running-dot"></span></button>`;
}
function updateClock() {
  const now = new Date();
  const time = now.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Minsk' });
  $('#desktop-clock').textContent = time;
  $('#desktop-date').textContent = now.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Minsk' });
  if ($('#tray-time')) $('#tray-time').textContent = `${now.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', timeZone: 'Europe/Minsk' }).replace('.', '')}　${time}`;
  if ($('.lock-clock')) $('.lock-clock').textContent = time;
}
function closeOverlay() {
  $('#overlays').innerHTML = '';
  overlay = null;
  previousFocus?.focus?.({ preventScroll: true });
  previousFocus = null;
}
function showOverlay(type, html, cls = '') {
  if (overlay === type) { closeOverlay(); return false; }
  previousFocus = document.activeElement;
  $('#overlays').innerHTML = `<div class="overlay-dismiss" data-shell="dismiss"></div><section class="popup glass ${cls}" aria-label="${esc(type)}">${html}</section>`;
  overlay = type;
  requestAnimationFrame(() => $('.popup input, .popup button')?.focus());
  return true;
}
function launcher(search = '') {
  const list = Object.entries(apps).filter(([id, a]) => id !== 'trash' && (a.title + ' ' + id).toLowerCase().includes(search.toLowerCase()));
  const markup = list.map(([id, a]) => `<button class="launcher-app" data-open="${id}">${appIcon(id)}<span>${a.title}</span></button>`).join('');
  return markup || '<p class="empty-message">Ничего не найдено. Попробуйте другое название.</p>';
}
function showLauncher(searchMode = false) {
  showOverlay('launcher', `<div class="launcher-heading"><div><span class="brand-symbol">k.</span><h2>Ваше пространство</h2></div><span class="version-badge">KarrentaOS 1.0</span></div><div class="launcher-search">${icon('search')}<input id="launcher-search" placeholder="Найти приложение…" aria-label="Найти приложение"><kbd>Esc</kbd></div><div id="launcher-grid" class="launcher-grid">${launcher()}</div><div class="launcher-footer"><div class="user-info"><span class="avatar">${esc(state.settings.name[0] || 'Г')}</span><span>${esc(state.settings.name)}<small>Личная учётная запись</small></span></div><div><button data-shell="lock" aria-label="Заблокировать">${icon('lock')}</button><button data-shell="power" aria-label="Питание">${icon('power')}</button></div></div>`, 'launcher-popup');
  $('#launcher-search')?.focus();
  $('#launcher-search')?.addEventListener('input', e => { $('#launcher-grid').innerHTML = launcher(e.target.value); });
}
function showControls() {
  showOverlay('controls', `<div class="popup-title"><h2>Центр управления</h2><button data-open="settings" aria-label="Настройки">${icon('settings')}</button></div><div class="control-tiles"><button data-setting-toggle="wifi" class="control-tile ${state.settings.wifi ? 'on' : ''}">${icon('wifi')}<span>Wi-Fi<small>${state.settings.wifi ? 'Karrenta Network' : 'Выключен'}</small></span></button><button data-setting-toggle="bluetooth" class="control-tile ${state.settings.bluetooth ? 'on' : ''}">${icon('bluetooth')}<span>Bluetooth<small>${state.settings.bluetooth ? 'Включён' : 'Выключен'}</small></span></button><button data-setting-toggle="dnd" class="control-tile ${state.settings.dnd ? 'on' : ''}">${icon('moon')}<span>Не беспокоить<small>${state.settings.dnd ? 'Включено' : 'Выключено'}</small></span></button><button data-setting-toggle="dark" class="control-tile ${state.settings.dark ? 'on' : ''}">${icon('desktop')}<span>Оформление<small>${state.settings.dark ? 'Тёмное' : 'Светлое'}</small></span></button></div><label class="slider-label">${icon('sun')}<span>Яркость</span><input data-system-range="brightness" type="range" min="45" max="100" value="${state.settings.brightness}" aria-label="Яркость"></label><label class="slider-label">${icon('volume')}<span>Громкость</span><input data-system-range="volume" type="range" min="0" max="100" value="${state.settings.volume}" aria-label="Громкость"></label><div class="control-footer">${icon('battery')}<span>Питание подключено</span><strong>100%</strong></div><p class="control-note">Настройки виртуального рабочего стола</p>`, 'controls-popup');
}
function showSystem() {
  showOverlay('system', `<div class="system-menu"><div class="system-brand"><span class="brand-symbol">k.</span><b>KarrentaOS</b></div><button data-open="about">${icon('info')}О KarrentaOS<span>1.0</span></button><button data-open="settings">${icon('settings')}Системные настройки</button><hr><button data-shell="showdesktop">${icon('desktop')}Показать рабочий стол</button><button data-shell="lock">${icon('lock')}Заблокировать</button><button data-shell="restart">${icon('refresh')}Перезагрузить</button><button data-shell="power">${icon('power')}Выключить</button></div>`, 'system-popup');
}
function lockScreen(power = false) {
  closeOverlay();
  const el = document.createElement('div');
  el.className = 'lock-screen';
  el.innerHTML = power ? `<span class="lock-brand">k.</span><h1>До скорого.</h1><p>Ваше пространство будет ждать.</p><button class="primary-button" data-unlock>${icon('power')} Включить KarrentaOS</button>` : `<div class="lock-date">${esc($('#desktop-date').textContent)}</div><div class="lock-clock">${esc($('#desktop-clock').textContent)}</div><div class="lock-user"><span class="avatar">${esc(state.settings.name[0] || 'Г')}</span><b>${esc(state.settings.name)}</b></div><button class="primary-button" data-unlock>${icon('lock')} Вернуться в пространство</button><p>Нажмите Enter, чтобы продолжить</p>`;
  desktop.append(el);
  shuttingDown = true;
  const unlock = () => { el.remove(); shuttingDown = false; };
  el.querySelector('[data-unlock]').addEventListener('click', unlock);
  el.querySelector('[data-unlock]').focus();
}
function showCalendarPopup() {
  showOverlay('calendar', `<div class="popup-title"><h2>Сегодня</h2><button data-open="calendar" aria-label="Открыть календарь">${icon('external')}</button></div><div class="today-date">${new Date().toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', weekday: 'long', timeZone: 'Europe/Minsk' })}</div><p class="quiet-message">Хороший день, чтобы начать что-то своё.</p><button class="soft-button" data-open="calendar">Открыть календарь ${icon('chevron')}</button>`, 'calendar-popup');
}
function showNotifications() {
  showOverlay('notifications', `<div class="popup-title"><h2>Уведомления</h2><span class="small-muted">Сегодня</span></div><article class="notification-card">${appIcon('about')}<div><b>Устраивайтесь поудобнее</b><p>KarrentaOS готова к работе. Откройте приложение из док-панели или начните с новой заметки.</p><button data-open="notes">Открыть блокнот ${icon('chevron')}</button></div></article><div class="notification-bottom">${icon('check')} Все уведомления прочитаны</div>`, 'notifications-popup');
}
function contextMenu(event) {
  if (event.target.closest('.window, .dock, .menubar, .popup, .lock-screen')) return;
  event.preventDefault();
  showOverlay('context', `<div class="system-menu"><button data-open="notes">${icon('note')}Новая заметка</button><button data-open="files">${icon('folder')}Открыть файлы</button><hr><button data-open="settings">${icon('photo')}Изменить обои</button><button data-shell="showdesktop">${icon('desktop')}Показать рабочий стол</button><button data-shell="fullscreen">${icon('maximize')}Полный экран</button></div>`, 'context-popup');
  const el = $('.context-popup');
  if (el) { el.style.left = Math.min(event.clientX, innerWidth - 250) + 'px'; el.style.top = Math.min(event.clientY, innerHeight - 245) + 'px'; }
}
document.addEventListener('click', e => {
  const open = e.target.closest('[data-open]');
  if (open) {
    const id = open.dataset.open;
    if (open.closest('#dock') && windows.has(id) && focused === id && !windows.get(id).minimized) minimizeWindow(id);
    else openApp(id);
    return;
  }
  const shell = e.target.closest('[data-shell]')?.dataset.shell;
  if (shell === 'dismiss') closeOverlay();
  if (shell === 'system') showSystem();
  if (shell === 'launcher' || shell === 'search') showLauncher(shell === 'search');
  if (shell === 'controls') showControls();
  if (shell === 'calendar') showCalendarPopup();
  if (shell === 'notifications') showNotifications();
  if (shell === 'lock') lockScreen();
  if (shell === 'power') lockScreen(true);
  if (shell === 'showdesktop') { windows.forEach((_, id) => minimizeWindow(id)); closeOverlay(); }
  if (shell === 'current' && focused) { focusWindow(focused); }
  if (shell === 'restart') { closeOverlay(); windows.forEach((_, id) => closeWindow(id)); openApp('files'); openApp('notes'); toast('KarrentaOS готова к работе'); }
  if (shell === 'fullscreen') {
    closeOverlay();
    const p = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
    p?.catch(() => toast('Полноэкранный режим недоступен в этом окне'));
  }
  const toggle = e.target.closest('[data-setting-toggle]')?.dataset.settingToggle;
  if (toggle) { state.settings[toggle] = !state.settings[toggle]; persist(); applySettings(); overlay = null; showControls(); refresh('settings'); }
});
document.addEventListener('input', e => {
  const key = e.target.dataset.systemRange;
  if (key) { state.settings[key] = Number(e.target.value); persist(); applySettings(); }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeOverlay();
  if ((e.ctrlKey || e.metaKey) && e.code === 'Space') { e.preventDefault(); showLauncher(true); }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && focused === 'notes') { e.preventDefault(); persist(); toast('Заметка сохранена'); }
});
document.addEventListener('contextmenu', contextMenu);
window.addEventListener('resize', () => {
  if (innerWidth < 700) return;
  windows.forEach((w, id) => {
    if (!w.maximized) setBounds(w.el, fitBounds(readBounds(w.el), viewportSize(), minimumSize(id)));
  });
});

initApps({ state, persist, toast, open: openApp, refresh, applySettings, close: closeWindow, icon, appIcon });
$('#desktop-shortcuts').innerHTML = ['files', 'browser', 'notes', 'settings'].map(id => `<button data-open="${id}" class="desktop-shortcut" aria-label="Открыть ${apps[id].title}">${appIcon(id)}<span>${apps[id].title}</span></button>`).join('');
applySettings();
renderDock();
setInterval(updateClock, 1000);
openApp('files');
if (innerWidth >= 1250) openApp('notes');
