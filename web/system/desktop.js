import { state, persist, $, desktop } from './state.js';
import { icon, esc, apps, appIcon } from '../ui/icons.js';
import { applyAppearance } from '../ui/customization.js';
import { updateWorkArea, windows, focused } from './window-manager.js';
import { scheduleWidgets } from './widgets.js';
import { renderTopBar, renderDockBar, trayClock } from './panels.js';

let toastTimer;
export function toast(message) {
  state.notifications.unshift({message,at:Date.now()});state.notifications=state.notifications.slice(0,30);persist();
  const el = $('#toast');
  el.innerHTML = `${icon('check')}<span>${esc(message)}</span>`;
  el.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('visible'), 3400);
}
export function applySettings() {
  renderDock();
  applyAppearance(desktop,state.settings);
  updateWorkArea();
  desktop.dataset.wallpaper = state.settings.wallpaper;
  if (state.settings.customWallpaper) desktop.style.setProperty('--wallpaper-image', `url("${state.settings.customWallpaper.replace(/["\n\r\\]/g, '')}")`);
  else desktop.style.removeProperty('--wallpaper-image');
  desktop.classList.toggle('dark', state.settings.dark);
  desktop.classList.toggle('no-grain', !state.settings.grain);
  desktop.classList.toggle('no-motion', !state.settings.motion);
  desktop.style.setProperty('--screen-brightness', Math.max(45, state.settings.brightness) / 100);
  renderMenubar();
  renderDesktopWidgets();
  renderDesktopShortcuts();renderDock();updateClock();
}
export function renderDesktopShortcuts(){
  const appIds=state.settings.desktopApps.filter(id=>apps[id]);
  const files=(state.settings.desktopFiles||[]).map(id=>state.files.find(f=>f.id===id&&!f.deleted)).filter(Boolean);
  const appItems=appIds.map(id=>`<div class="desktop-shortcut-wrap"><button data-open="${id}" class="desktop-shortcut" aria-label="Открыть ${apps[id].title}">${appIcon(id)}<span>${apps[id].title}</span></button><button class="shortcut-remove" data-remove-shortcut="app:${id}" aria-label="Убрать ${apps[id].title} с рабочего стола">×</button></div>`);
  const fileItems=files.map(f=>`<div class="desktop-shortcut-wrap"><button data-open-file="${esc(f.id)}" class="desktop-shortcut file-shortcut" aria-label="Открыть ${esc(f.name)}"><span class="app-icon files file-shortcut-icon">${icon(f.type==='folder'?'folder':f.type==='image'||f.type==='art'?'photo':'file')}</span><span>${esc(f.name)}</span></button><button class="shortcut-remove" data-remove-shortcut="file:${esc(f.id)}" aria-label="Убрать ${esc(f.name)} с рабочего стола">×</button></div>`);
  $('#desktop-shortcuts').innerHTML=[...appItems,...fileItems].join('');
}
export function renderDesktopWidgets(){scheduleWidgets();}
export function renderMenubar() {
  const spaceCounts=[0,1,2].map(n=>[...windows.values()].filter(w=>w.workspace===n).length);
  $('#menubar').innerHTML = renderTopBar({settings:state.settings,focused,workspace:state.workspace,spaceCounts});
  updateClock();
}
export function renderDock() {
  $('#dock').innerHTML = renderDockBar({settings:state.settings,windows,focused});
}
export function updateClock() {
  const now = new Date();
  const zone=state.settings.clockZone==='local'?undefined:state.settings.clockZone||'Europe/Minsk';
  const time = now.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone:zone,hour12:state.settings.clockFormat==='12' });
  $('#desktop-clock').textContent = time;
  $('#desktop-date').textContent = now.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', timeZone:zone });
  if ($('#tray-time')) $('#tray-time').textContent = trayClock(now,innerWidth<700?{...state.settings,barClock:'time',barSeconds:false}:state.settings);
  if ($('.lock-clock')) $('.lock-clock').textContent = time;
}
// Перетаскивание приложений из Пуска и файлов на рабочий стол.
const DROP_TYPES = ['application/x-karrenta-app', 'application/x-karrenta-file'];
export const dragKind = e => [...(e.dataTransfer?.types || [])].find(type => DROP_TYPES.includes(type));
export const desktopDropZone = e => dragKind(e) && e.target.closest?.('#workspace') && !e.target.closest('.window, #dock, #menubar, #overlays');
export function addToDesktop(kind, data) {
  if (kind === 'application/x-karrenta-app') {
    const id = data.getData(kind);
    if (!apps[id] || id === 'trash') return false;
    if (state.settings.desktopApps.includes(id)) { toast('Уже на рабочем столе'); return false; }
    state.settings.desktopApps.push(id);
  } else {
    const ids = JSON.parse(data.getData(kind) || '[]');
    state.settings.desktopFiles ||= [];
    const added = ids.filter(id => state.files.some(f => f.id === id && !f.deleted) && !state.settings.desktopFiles.includes(id));
    if (!added.length) { toast('Уже на рабочем столе'); return false; }
    state.settings.desktopFiles.push(...added);
  }
  persist(); renderDesktopShortcuts(); toast('Добавлено на рабочий стол');
  return true;
}
