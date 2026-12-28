import { state, fs, persist, $, desktop } from './state.js';
import { icon, esc, apps, appIcon, fileArt } from '../ui/icons.js';
import { refresh } from './render.js';
import { syncSky } from './sky.js';
import { applyAppearance } from '../ui/customization.js';
import { updateWorkArea, windows, focused } from './window-manager.js';
import { scheduleWidgets } from './widgets.js';
import { renderDockBar, clockParts, trayClock, unreadCount, fitDock } from './panels.js';
import { renderCornerDrop } from './corner-drop.js';
import { updateBridgeOrb } from './bridge-orb.js';
import { setLang, getLang, localeTag, formatDateLocale, formatDateTimeLocale, translateTree, installDomI18n } from '../core/i18n.js';

import {sound} from './effects.js';
let toastTimer;
export function toast(message,source) {
  const app=Object.hasOwn(apps,source)?source:windows.get(focused)?.app||'system';
  state.notifications.unshift({message,app,at:Date.now()});state.notifications=state.notifications.slice(0,100);persist();
  const a=state.anniversary,hm=new Date().toTimeString().slice(0,5);
  if(a?.muted.includes(app)||(a?.from&&a.to&&(a.from<a.to?hm>=a.from&&hm<a.to:hm>=a.from||hm<a.to)))return;
  const el = $('#toast'), s = state.settings;
  renderDock();
  // 5.0: подсказки слушаются раздела «Уведомления»: Не беспокоить и выключенные баннеры только пишут в историю.
  if(!s.dnd&&(s.notifySound||a?.tones?.[app]))sound(a?.tones?.[app]||'tick');
  if (!el || s.dnd || s.notifyBanners === false) return;
  el.innerHTML = `<span class="as-toast-icon">${icon('spark')}</span><span>${esc(s.hideNotificationText ? 'Новое уведомление' : message)}</span>`;
  el.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('visible'), (s.notifyDuration || 4) * 1000);
}
let explorerConfig, lastDesign, lastLang;
// KOS 6.1.1: мгновенное обновление CSS-переменных при перетаскивании ползунков без перестройки Dock/DOM/reflow.
export function applySliderFast(key, rawValue) {
  if (!desktop) return false;
  const v = Number(rawValue);
  if (!Number.isFinite(v)) return false;
  const s = state.settings;
  const set = (prop, val) => desktop.style.setProperty(prop, String(val));
  const solid = Boolean(s.reduceTransparency);
  const saver = s.powerMode === 'saver';
  switch (key) {
    case 'rounding': set('--custom-radius', v + 'px'); break;
    case 'glassOpacity': set('--glass-opacity', solid ? 1 : v / 100); break;
    case 'glassBlur': set('--glass-blur', (solid || s.ecoBlur ? 0 : saver ? Math.min(v, 8) : v) + 'px'); break;
    case 'widgetOpacity': set('--widget-alpha', solid ? 1 : v / 100); break;
    case 'menuOpacity': set('--menu-alpha', solid ? 1 : v / 100); break;
    case 'dockOpacity': set('--dock-alpha', solid ? 1 : v / 100); break;
    case 'dockSize': set('--dock-icon-size', v + 'px'); break;
    case 'dockSpacing': set('--dock-gap', v + 'px'); break;
    case 'dockRadius': set('--dock-radius', v + 'px'); break;
    case 'dockMargin': set('--dock-margin', v + 'px'); break;
    case 'dockBlur': set('--dock-blur', (solid || s.ecoBlur ? 0 : saver ? Math.min(v, 8) : v) + 'px'); break;
    case 'dockHideDelay': set('--dock-hide-delay', v + 'ms'); break;
    case 'dockMagnifyScale': set('--dock-magnify', s.dockMagnify ? v / 100 : 0); break;
    case 'mosaicTileRadius': set('--mos-radius', v + 'px'); break;
    case 'wallpaperBlur': set('--wallpaper-blur', v + 'px'); break;
    case 'wallpaperDim': set('--wall-bright', (v / 100).toFixed(2)); break;
    case 'wallpaperSaturation': set('--wall-sat', (v / 100).toFixed(2)); break;
    case 'wallpaperVignette': set('--wall-vignette', (v / 100).toFixed(2)); break;
    case 'skyStars': set('--sky-star-level', (v / 100).toFixed(2)); break;
    case 'skyClouds': set('--sky-cloud-level', (v / 100).toFixed(2)); break;
    case 'aurora': set('--sky-aurora', (v / 100).toFixed(2)); break;
    case 'windowShadow': set('--window-shadow', v / 100); break;
    case 'motionScale': set('--motion-scale', s.motion ? 100 / Math.max(10, v) : 0); break;
    case 'textSize': set('--text-size', v / 100); break;
    case 'textScale': set('--kos-text-scale', (v / 100).toFixed(3)); break;
    case 'inactiveDimLevel': set('--inactive-dim-level', (v / 100).toFixed(2)); break;
    case 'desktopIconGap': set('--desk-icon-gap', v + 'px'); break;
    case 'snapThreshold': set('--snap-threshold', v + 'px'); break;
    case 'windowGap': set('--window-snap-gap', v + 'px'); break;
    case 'brightness': set('--screen-brightness', Math.max(45, v) / 100); break;
    case 'nightLightStrength':
    case 'warmthLevel': {
      const warmth = Math.max(0, Math.min(100, Number(key === 'warmthLevel' ? v : (s.warmthLevel ?? 0)))) / 100;
      const baseNight = Number(key === 'nightLightStrength' ? v : (s.nightLightStrength ?? 22)) / 100;
      const strength = Math.min(0.65, baseNight + warmth * 0.25).toFixed(2);
      set('--night-strength', strength);
      set('--display-warmth', warmth.toFixed(2));
      if (typeof document !== 'undefined') {
        document.documentElement.style.setProperty('--night-strength', strength);
        const nightEl = document.querySelector('.as-nightlight');
        if (nightEl) nightEl.classList.toggle('on', Boolean(s.nightLight || warmth > 0));
      }
      break;
    }
    case 'volume':
    case 'soundVolume':
    case 'notifyDuration':
    case 'springiness':
      break;
    default:
      return false;
  }
  // Живое превью в Настройках обновляется точечно без перерисовки DOM.
  if (typeof document !== 'undefined') {
    const prev = document.querySelector('[data-live-preview]');
    if (prev) {
      const win = prev.querySelector('.alp-win');
      if (win) {
        if (key === 'rounding') win.style.setProperty('--alp-r', v + 'px');
        else if (key === 'glassOpacity') win.style.setProperty('--alp-op', (solid ? 1 : v / 100).toFixed(2));
        else if (key === 'glassBlur') win.style.setProperty('--alp-blur', Math.round((solid || s.ecoBlur ? 0 : v) * 0.5) + 'px');
        else if (key === 'textScale') win.style.setProperty('--alp-scale', (v / 100).toFixed(2));
      }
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
  applyAppearance(desktop,state.settings);
  updateWorkArea();
  const { wallpaper, design } = state.settings;
  desktop.dataset.wallpaper = wallpaper === 'native' ? (({ mosaic: 'mosaic', material: 'petals', astrasky: 'dawn', heritage: 'glass26' })[design] || 'mosaic') : wallpaper;
  if (state.settings.customWallpaper) desktop.style.setProperty('--wallpaper-image', `url("${state.settings.customWallpaper.replace(/["\n\r\\]/g, '')}")`);
  else desktop.style.removeProperty('--wallpaper-image');
  desktop.classList.toggle('dark', state.settings.dark);
  desktop.classList.toggle('no-grain', !state.settings.grain);
  desktop.classList.toggle('no-motion', !state.settings.motion);
  const bright = Number(state.settings.brightness);
  desktop.style.setProperty('--screen-brightness', Math.max(45, Number.isFinite(bright) ? bright : 100) / 100);
  syncSky({ ...state.settings, wallpaper: desktop.dataset.wallpaper });
  document.dispatchEvent(new Event('kos-appearance'));
  renderDesktopWidgets();
  renderDesktopShortcuts();renderDock();updateClock();
  const next = JSON.stringify(Object.entries(state.settings).filter(([key]) => key === 'design' || key.startsWith('explorer')));
  const langChanged = lastLang !== undefined && lang !== lastLang;
  lastLang = lang;
  if (design !== lastDesign || langChanged) { lastDesign = design; for (const winId of windows.keys()) refresh(winId); }
  if (next !== explorerConfig) { explorerConfig = next; refresh('files'); }
  if (typeof document !== 'undefined' && document.body) {
    installDomI18n(document.body);
    if (getLang() !== 'ru' || langChanged) translateTree(document.body);
  }
}
function desktopItems() {
  const aliases = state.settings.shortcutNames || {};
  const items = state.settings.desktopApps.filter(id=>Object.hasOwn(apps,id)).map(id=>({
    key:'app:'+id, label:aliases[id] || apps[id].title, attr:'data-open', id, glyph:appIcon(id)
  }));
  for (const f of state.files.filter(f=>!f.deleted && (f.parent===state.desktopFolder || state.settings.desktopFiles?.includes(f.id)))) {
    items.push({key:'file:'+f.id,label:f.name,attr:'data-open-file',id:f.id,
      glyph:'<span class="app-icon as-file-icon file-shortcut-icon">'+fileArt(f)+'</span>'});
  }
  const order = new Map((state.settings.shortcutOrder||[]).map((key,i)=>[key,i]));
  return items.sort((a,b)=>(order.get(a.key)??Infinity)-(order.get(b.key)??Infinity));
}
export function renderDesktopShortcuts() {
  $('#desktop-shortcuts').innerHTML = desktopItems().map(it=>
    '<div class="desktop-shortcut-wrap"><button '+it.attr+'="'+esc(it.id)+'" class="desktop-shortcut" aria-label="Открыть '+esc(it.label)+'">'+it.glyph+'<span>'+esc(it.label)+'</span></button>'+
    '<button class="shortcut-remove" data-shortcut-menu="'+esc(it.key)+'" aria-label="Действия с '+esc(it.label)+'">'+icon('more')+'</button></div>').join('');
}
export function shortcutMenu(key) {
  const items = desktopItems(), index = items.findIndex(it=>it.key===key), item=items[index];
  if (!item) return;
  const app = item.attr==='data-open';
  let file = false;
  if (!app) { try { file = fs.get(item.id); } catch { return; } }
  const dialog = document.createElement('dialog');
  dialog.className = 'shortcut-dialog';
  dialog.innerHTML = '<form><label>Название<input name="label" maxlength="180" required></label><button class="primary-button">Сохранить</button></form>'+
    '<div><button data-step="-1">Раньше</button><button data-step="1">Позже</button></div>'+
    '<button data-remove>'+(!app && file.parent===state.desktopFolder?'В корзину':'Убрать ярлык')+'</button><button data-close>Закрыть</button><p role="alert"></p>';
  dialog.setAttribute('aria-label','Действия с '+item.label);
  desktop.append(dialog);
  const input = dialog.querySelector('input'); input.value = item.label;
  dialog.querySelector('[data-step="-1"]').disabled = index===0;
  dialog.querySelector('[data-step="1"]').disabled = index===items.length-1;
  const finish = () => { dialog.close(); dialog.remove(); persist(); renderDesktopShortcuts(); };
  dialog.onclose = () => dialog.remove();
  dialog.querySelector('form').onsubmit = e => {
    e.preventDefault(); const name=input.value.trim(); if (!name) return;
    try {
      if (app) (state.settings.shortcutNames ||= {})[item.id]=name;
      else if (file.name !== name) { if (name.includes('/') || name.includes('\\')) throw new Error('Недопустимое имя'); fs.move(item.id,fs.path(file.parent)+'/'+name); }
      finish();
    } catch (error) { dialog.querySelector('[role=alert]').textContent=error.message; }
  };
  dialog.onclick = e => {
    if (e.target.hasAttribute('data-close')) dialog.close();
    if (e.target.hasAttribute('data-remove')) {
      if (app) state.settings.desktopApps=state.settings.desktopApps.filter(id=>id!==item.id);
      else {
        if (file.parent===state.desktopFolder) fs.trash(file.id);
        state.settings.desktopFiles=(state.settings.desktopFiles||[]).filter(id=>id!==file.id);
      }
      finish();
    }
    if (e.target.dataset.step) {
      const to=index+Number(e.target.dataset.step);
      items.splice(to,0,...items.splice(index,1));
      state.settings.shortcutOrder=items.map(it=>it.key); finish();
    }
  };
  dialog.showModal(); input.select();
}
export function pinDesktopApp(id) {
  if (!Object.hasOwn(apps,id) || id==='trash') return false;
  if (state.settings.desktopApps.includes(id)) { toast('Уже на рабочем столе'); return false; }
  state.settings.desktopApps.push(id); persist(); renderDesktopShortcuts(); toast('Ярлык добавлен'); return true;
}
export function renderDesktopWidgets(){scheduleWidgets();}
// Трей и капля зависят от окон и уведомлений: перерисовываются вместе с Dock.
export function renderDock() {
  $('#dock').innerHTML = renderDockBar({settings:state.settings,folders:state.anniversary?.folders,windows,focused,unread:unreadCount(state)});
  renderCornerDrop({settings:state.settings,unread:unreadCount(state),windowCount:windows.size});
  updateBridgeOrb();
  updateClock();
  fitDock();
}
export function updateClock() {
  const now = new Date();
  const zone=state.settings.clockZone==='local'?undefined:state.settings.clockZone||'Europe/Minsk';
  const lang = state.settings.language;
  const time = formatDateTimeLocale(now, { hour: '2-digit', minute: '2-digit', timeZone:zone, hour12:state.settings.clockFormat==='12' }, lang);
  const clockEl = $('#desktop-clock'); if (clockEl) clockEl.textContent = time;
  const dateStyle = { long: { weekday: 'long', day: 'numeric', month: 'long' }, short: { weekday: 'short', day: 'numeric', month: 'short' }, numeric: { day: '2-digit', month: '2-digit', year: 'numeric' } }[state.settings.dateStyle] || { weekday: 'long', day: 'numeric', month: 'long' };
  const dateEl = $('#desktop-date'); if (dateEl) dateEl.textContent = formatDateLocale(now, { ...dateStyle, timeZone:zone }, lang);
  const tray=$('#tray-time');
  if (tray) { const p=clockParts(now,innerWidth<700?{...state.settings,trayClock:'time',traySeconds:false}:state.settings);const html=`<b>${esc(p.time)}</b>${p.date?`<small>${esc(p.date)}</small>`:''}`;if(tray.innerHTML!==html)tray.innerHTML=html; }
  document.querySelectorAll('[data-drop-clock]').forEach(el=>{const text=el.dataset.dropClock==='full'?trayClock(now,{...state.settings,trayClock:'full'}):clockParts(now,{...state.settings,traySeconds:false}).time;if(el.textContent!==text)el.textContent=text;});
  if ($('.lock-clock')) $('.lock-clock').textContent = time;
  const sb = document.querySelector('[data-sb-time]'); if (sb && sb.textContent !== time) sb.textContent = time;
}
// Перетаскивание приложений из Пуска и файлов на рабочий стол.
const DROP_TYPES = ['application/x-karrenta-app', 'application/x-karrenta-file'];
export const dragKind = e => [...(e.dataTransfer?.types || [])].find(type => DROP_TYPES.includes(type));
export const desktopDropZone = e => dragKind(e) && e.target.closest?.('#workspace') && !e.target.closest('.window, #dock, #corner-drop, #overlays');
export function addToDesktop(kind, data, move = false) {
  if (kind === 'application/x-karrenta-app') return pinDesktopApp(data.getData(kind));
  try {
    const ids = JSON.parse(data.getData(kind));
    fs.toDesktop(ids,move?'move':'copy');
    toast(move?'Перемещено на рабочий стол':'Скопировано на рабочий стол');
    return true;
  } catch (error) { toast(error.message); return false; }
}
