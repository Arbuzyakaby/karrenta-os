import { state, fs, persist, $, desktop } from './state.js';
import { icon, esc, apps, appIcon, fileArt } from '../ui/icons.js';
import { refresh } from './render.js';
import { applyAppearance } from '../ui/customization.js';
import { updateWorkArea, windows, focused } from './window-manager.js';
import { scheduleWidgets } from './widgets.js';
import { renderDockBar, clockParts, trayClock, unreadCount } from './panels.js';
import { renderCornerDrop } from './corner-drop.js';
import { updateBridgeOrb } from './bridge-orb.js';
import { setLang, getLang, ensureLangLoaded, formatDateLocale, formatDateTimeLocale, translateTree, installDomI18n } from '../core/i18n.js';
import { sound } from './effects.js';

let toastTimer;
let toastClickBound = false;
export function toast(message, source) {
  const app = Object.hasOwn(apps, source) ? source : windows.get(focused)?.app || 'system';
  state.notifications.unshift({ message, app, at: Date.now() });
  state.notifications = state.notifications.slice(0, 100);
  persist();
  const el = $('#toast'), s = state.settings;
  renderDock();
  if (!s.dnd && s.notifySound) sound('tick');
  if (!el || s.dnd || s.notifyBanners === false) return;
  if (!toastClickBound) {
    toastClickBound = true;
    el.addEventListener('click', () => {
      clearTimeout(toastTimer);
      el.classList.remove('visible');
    });
  }
  el.innerHTML = `<span class="as-toast-icon">${icon('spark')}</span><span>${esc(s.hideNotificationText ? 'Новое уведомление' : message)}</span>`;
  el.classList.add('visible');
  clearTimeout(toastTimer);
  const seconds = Math.max(1.5, Math.min(30, Number(s.notifyDuration) || 4));
  toastTimer = setTimeout(() => {
    el.classList.remove('visible');
  }, seconds * 1000);
}

let explorerConfig, lastLang;

function syncNightLight(s) {
  if (typeof document === 'undefined') return;
  const warmth = Math.max(0, Math.min(100, Number(s.warmthLevel ?? 0))) / 100;
  const baseNight = Number(s.nightLightStrength ?? 22) / 100;
  const h = new Date().getHours();
  const nightActive = Boolean(s.nightLight && (s.nightLightSchedule !== 'evening' || h >= 20 || h < 7));
  const strength = nightActive || warmth > 0 ? Math.min(0.65, (nightActive ? baseNight : 0) + warmth * 0.25).toFixed(2) : '0';
  desktop.style.setProperty('--night-strength', strength);
  document.documentElement.style.setProperty('--night-strength', strength);
  let nightEl = document.querySelector('.as-nightlight');
  if (Number(strength) > 0 && !nightEl) {
    nightEl = document.createElement('div');
    nightEl.className = 'as-nightlight';
    nightEl.setAttribute('aria-hidden', 'true');
    document.body.append(nightEl);
  }
  if (nightEl) nightEl.classList.toggle('on', Number(strength) > 0);
}

export function applySliderFast(key, rawValue) {
  if (!desktop) return false;
  const v = Number(rawValue);
  if (!Number.isFinite(v)) return false;
  const s = state.settings;
  const set = (prop, val) => desktop.style.setProperty(prop, String(val));
  switch (key) {
    case 'dockSize': set('--dock-icon-size', v + 'px'); break;
    case 'dockSpacing': set('--dock-gap', v + 'px'); break;
    case 'wallpaperDim': set('--wall-bright', (v / 100).toFixed(2)); break;
    case 'wallpaperSaturation': set('--wall-sat', (v / 100).toFixed(2)); break;
    case 'wallpaperVignette': set('--wall-vignette', (v / 100).toFixed(2)); break;
    case 'motionScale': set('--motion-scale', s.motion ? 100 / Math.max(10, v) : 0); break;
    case 'textSize': set('--text-size', v / 100); break;
    case 'textScale': set('--kos-text-scale', (v / 100).toFixed(3)); break;
    case 'desktopIconGap': set('--desk-icon-gap', v + 'px'); break;
    case 'snapThreshold': set('--snap-threshold', v + 'px'); break;
    case 'windowGap': set('--window-snap-gap', v + 'px'); break;
    case 'brightness': set('--screen-brightness', Math.max(45, v) / 100); break;
    case 'nightLightStrength':
    case 'warmthLevel':
      syncNightLight({ ...s, [key]: v });
      break;
    case 'volume':
    case 'soundVolume':
    case 'notifyDuration':
      break;
    default:
      return false;
  }
  if (typeof document !== 'undefined') {
    const prev = document.querySelector('[data-live-preview]');
    if (prev) {
      const win = prev.querySelector('.alp-win');
      if (win && key === 'textScale') win.style.setProperty('--alp-scale', (v / 100).toFixed(2));
      if (key === 'wallpaperVignette') {
        const vig = prev.querySelector('.alp-vignette');
        if (vig) vig.style.opacity = (v / 100).toFixed(2);
      }
    }
  }
  return true;
}

export function applySettings() {
  const lang = state.settings.language || 'ru';
  setLang(lang);
  if (typeof document !== 'undefined' && document.documentElement) document.documentElement.lang = getLang();
  applyAppearance(desktop, state.settings);
  updateWorkArea();
  const { wallpaper } = state.settings;
  desktop.dataset.wallpaper = wallpaper || 'editorial';
  if (state.settings.customWallpaper) desktop.style.setProperty('--wallpaper-image', `url("${state.settings.customWallpaper.replace(/["\n\r\\]/g, '')}")`);
  else desktop.style.removeProperty('--wallpaper-image');
  desktop.classList.toggle('dark', state.settings.dark);
  desktop.classList.toggle('no-motion', !state.settings.motion);
  const bright = Number(state.settings.brightness);
  desktop.style.setProperty('--screen-brightness', Math.max(45, Number.isFinite(bright) ? bright : 100) / 100);
  syncNightLight(state.settings);
  if (state.settings.colorFilter && state.settings.colorFilter !== 'none') desktop.dataset.colorFilter = state.settings.colorFilter;
  else delete desktop.dataset.colorFilter;
  document.dispatchEvent(new Event('kos-appearance'));
  renderDesktopWidgets();
  renderDesktopShortcuts();
  renderDock();
  updateClock();
  const next = JSON.stringify(Object.entries(state.settings).filter(([key]) => key.startsWith('explorer')));
  const langChanged = lastLang !== undefined && lang !== lastLang;
  lastLang = lang;
  if (langChanged) {
    ensureLangLoaded(lang).then(() => {
      for (const winId of windows.keys()) refresh(winId);
      updateClock();
      if (typeof document !== 'undefined' && document.body) {
        installDomI18n(document.body);
        translateTree(document.body);
      }
    });
  } else if (lang !== 'ru') {
    ensureLangLoaded(lang).then(() => {
      if (typeof document !== 'undefined' && document.body) {
        installDomI18n(document.body);
        translateTree(document.body);
      }
    });
  }
  if (next !== explorerConfig) { explorerConfig = next; refresh('files'); }
}

function desktopItems() {
  const aliases = state.settings.shortcutNames || {};
  const items = state.settings.desktopApps.filter(id => Object.hasOwn(apps, id)).map(id => ({
    key: 'app:' + id, label: aliases[id] || apps[id].title, attr: 'data-open', id, glyph: appIcon(id),
  }));
  for (const f of state.files.filter(f => !f.deleted && (f.parent === state.desktopFolder || state.settings.desktopFiles?.includes(f.id)))) {
    items.push({
      key: 'file:' + f.id, label: f.name, attr: 'data-open-file', id: f.id,
      glyph: '<span class="app-icon as-file-icon file-shortcut-icon">' + fileArt(f) + '</span>',
    });
  }
  const order = new Map((state.settings.shortcutOrder || []).map((key, i) => [key, i]));
  return items.sort((a, b) => (order.get(a.key) ?? Infinity) - (order.get(b.key) ?? Infinity));
}

let lastShortcutsHtml = '';
export function renderDesktopShortcuts() {
  const host = $('#desktop-shortcuts');
  if (!host) return;
  const html = desktopItems().map(it =>
    '<div class="desktop-shortcut-wrap"><button ' + it.attr + '="' + esc(it.id) + '" class="desktop-shortcut" aria-label="Открыть ' + esc(it.label) + '">' + it.glyph + '<span>' + esc(it.label) + '</span></button>' +
    '<button class="shortcut-remove" data-shortcut-menu="' + esc(it.key) + '" aria-label="Действия с ' + esc(it.label) + '">' + icon('more') + '</button></div>').join('');
  if (html !== lastShortcutsHtml) { lastShortcutsHtml = html; host.innerHTML = html; }
}

export function shortcutMenu(key) {
  const items = desktopItems(), index = items.findIndex(it => it.key === key), item = items[index];
  if (!item) return;
  const app = item.attr === 'data-open';
  let file = false;
  if (!app) { try { file = fs.get(item.id); } catch { return; } }
  const dialog = document.createElement('dialog');
  dialog.className = 'shortcut-dialog';
  dialog.innerHTML = '<form><label>Название<input name="label" maxlength="180" required></label><button class="primary-button">Сохранить</button></form>' +
    '<div><button data-step="-1">Раньше</button><button data-step="1">Позже</button></div>' +
    '<button data-remove>' + (!app && file.parent === state.desktopFolder ? 'В корзину' : 'Убрать ярлык') + '</button><button data-close>Закрыть</button><p role="alert"></p>';
  dialog.setAttribute('aria-label', 'Действия с ' + item.label);
  desktop.append(dialog);
  const input = dialog.querySelector('input'); input.value = item.label;
  dialog.querySelector('[data-step="-1"]').disabled = index === 0;
  dialog.querySelector('[data-step="1"]').disabled = index === items.length - 1;
  const finish = () => { dialog.close(); dialog.remove(); persist(); renderDesktopShortcuts(); };
  dialog.onclose = () => dialog.remove();
  dialog.querySelector('form').onsubmit = e => {
    e.preventDefault(); const name = input.value.trim(); if (!name) return;
    try {
      if (app) (state.settings.shortcutNames ||= {})[item.id] = name;
      else if (file.name !== name) { if (name.includes('/') || name.includes('\\')) throw new Error('Недопустимое имя'); fs.move(item.id, fs.path(file.parent) + '/' + name); }
      finish();
    } catch (error) { dialog.querySelector('[role=alert]').textContent = error.message; }
  };
  dialog.onclick = e => {
    if (e.target.hasAttribute('data-close')) dialog.close();
    if (e.target.hasAttribute('data-remove')) {
      if (app) state.settings.desktopApps = state.settings.desktopApps.filter(id => id !== item.id);
      else {
        if (file.parent === state.desktopFolder) fs.trash(file.id);
        state.settings.desktopFiles = (state.settings.desktopFiles || []).filter(id => id !== item.id);
      }
      finish();
    }
    if (e.target.dataset.step) {
      const to = index + Number(e.target.dataset.step);
      items.splice(to, 0, ...items.splice(index, 1));
      state.settings.shortcutOrder = items.map(it => it.key); finish();
    }
  };
  dialog.showModal(); input.select();
}

export function pinDesktopApp(id) {
  if (!Object.hasOwn(apps, id) || id === 'trash') return false;
  if (state.settings.desktopApps.includes(id)) { toast('Уже на рабочем столе'); return false; }
  state.settings.desktopApps.push(id); persist(); renderDesktopShortcuts(); toast('Ярлык добавлен'); return true;
}

export function renderDesktopWidgets() { scheduleWidgets(); }

let lastDockHtml = '';
export function renderDock() {
  const dockEl = $('#dock');
  if (!dockEl) return;
  const html = renderDockBar({ settings: state.settings, windows, focused, unread: unreadCount(state) });
  if (html !== lastDockHtml) { lastDockHtml = html; dockEl.innerHTML = html; }
  renderCornerDrop({ settings: state.settings, unread: unreadCount(state), windowCount: windows.size });
  updateBridgeOrb();
  updateClock();
}

export function updateClock() {
  const now = new Date();
  const zone = state.settings.clockZone === 'local' ? undefined : state.settings.clockZone || 'Europe/Minsk';
  const lang = state.settings.language;
  const time = formatDateTimeLocale(now, { hour: '2-digit', minute: '2-digit', timeZone: zone, hour12: state.settings.clockFormat === '12' }, lang);
  const clockEl = $('#desktop-clock'); if (clockEl && clockEl.textContent !== time) clockEl.textContent = time;
  const dateStyle = { long: { weekday: 'long', day: 'numeric', month: 'long' }, short: { weekday: 'short', day: 'numeric', month: 'short' }, numeric: { day: '2-digit', month: '2-digit', year: 'numeric' } }[state.settings.dateStyle] || { weekday: 'long', day: 'numeric', month: 'long' };
  const dateStr = formatDateLocale(now, { ...dateStyle, timeZone: zone }, lang);
  const dateEl = $('#desktop-date'); if (dateEl && dateEl.textContent !== dateStr) dateEl.textContent = dateStr;
  const tray = $('#tray-time');
  if (tray) {
    const p = clockParts(now, innerWidth < 700 ? { ...state.settings, trayClock: 'time', traySeconds: false } : state.settings);
    const html = `<b>${esc(p.time)}</b>${p.date ? `<small>${esc(p.date)}</small>` : ''}`;
    if (tray.innerHTML !== html) tray.innerHTML = html;
  }
  document.querySelectorAll('[data-drop-clock]').forEach(el => {
    const text = el.dataset.dropClock === 'full' ? trayClock(now, { ...state.settings, trayClock: 'full' }) : clockParts(now, { ...state.settings, traySeconds: false }).time;
    if (el.textContent !== text) el.textContent = text;
  });
  const lockClock = $('.lock-clock'); if (lockClock && lockClock.textContent !== time) lockClock.textContent = time;
  const sb = document.querySelector('[data-sb-time]'); if (sb && sb.textContent !== time) sb.textContent = time;
}

const DROP_TYPES = ['application/x-karrenta-app', 'application/x-karrenta-file'];
export const dragKind = e => [...(e.dataTransfer?.types || [])].find(type => DROP_TYPES.includes(type));
export const desktopDropZone = e => dragKind(e) && e.target.closest?.('#workspace') && !e.target.closest('.window, #dock, #corner-drop, #overlays');
export function addToDesktop(kind, data, move = false) {
  if (kind === 'application/x-karrenta-app') return pinDesktopApp(data.getData(kind));
  try {
    const ids = JSON.parse(data.getData(kind));
    fs.toDesktop(ids, move ? 'move' : 'copy');
    toast(move ? 'Перемещено на рабочий стол' : 'Скопировано на рабочий стол');
    return true;
  } catch (error) { toast(error.message); return false; }
}
