import { esc, apps, appIcon, icon } from '../ui/icons.js';
import { windows, openApp, minimizeWindow, closeWindow, focusWindow, focused, windowTitle } from './window-manager.js';
import { appOf, windowsOf, MULTI } from './instances.js';
import { px, viewWidth, viewHeight, rect as screenRect } from './scale.js';
import { panelMenu } from './panels.js';
import { state, $, persist, desktop } from './state.js';
import { appearanceDefaults } from '../ui/customization.js';
import { toast, applySettings } from './desktop.js';
import { refresh } from './render.js';
import { autoFocus } from '../ui/controls.js';
import { release } from '../core/release.js';

export let overlay = null;
export function setOverlay(value) { overlay = value; }
let previousFocus = null;
export let shuttingDown = false;
export function showArrange(id){showOverlay('arrange',`<div class="popup-title"><h2>${esc(windowTitle(id))}</h2><span class="small-muted">Расположение</span></div><div class="arrange-options">${[['left','Левая половина'],['right','Правая половина'],['maximize','На весь экран'],['restore','Обычный размер']].map(([key,label])=>`<button data-arrange="${key}" data-app="${id}"><span class="arrange-diagram ${key}"><i></i></span>${label}</button>`).join('')}</div>`,'arrange-popup');}
const windowsLabel=n=>`${n} ${n%10===1&&n%100!==11?'окно':n%10>=2&&n%10<=4&&(n%100<10||n%100>=20)?'окна':'окон'}`;
export function showOverview(){showOverlay('overview',`<div class="popup-title"><h2>Открытые окна</h2><span class="small-muted">${windowsLabel(windows.size)}</span></div><div class="overview-grid">${[...windows.entries()].map(([id,w])=>`<button data-restore-window="${id}" class="overview-window"><span class="overview-preview">${appIcon(appOf(id))}<span>${w.minimized?'Свёрнуто':w.el.dataset.size||''}</span></span><b>${esc(windowTitle(id))}</b><small>${w.minimized?'Свёрнуто':'Открыто'}</small></button>`).join('')||'<p class="empty-message">Пока нет открытых окон</p>'}</div>`,'overview-popup');}
// Меню панелей по правой кнопке или удержанию: одно и то же для верхней панели и Dock.
let panelMenuAt=null;
export function showPanelMenu(kind,app,x,y){
  panelMenuAt={kind,app,x,y};
  const own=app?windowsOf(app,windows.keys()):[];
  const windowList=own.map(id=>({id,title:windowTitle(id),minimized:windows.get(id).minimized,focused:id===focused,detail:windows.get(id).el.querySelector('.note-title')?.value||windows.get(id).el.dataset.place||''}));
  if(!showOverlay('panel-menu',panelMenu(kind,{settings:state.settings,app,running:own.length>0,minimized:own.length>0&&own.every(id=>windows.get(id).minimized),windowList,multi:MULTI.has(app)}),'context-popup panel-popup'))return;
  const el=$('.panel-popup');if(!el)return;
  const r=screenRect(el);
  el.style.left=Math.max(8,Math.min(px(x),viewWidth()-r.width-8))+'px';
  el.style.top=Math.max(8,Math.min(px(y),viewHeight()-r.height-8))+'px';
}
const PANEL_KEYS={bar:['barStyle','barSize','barCenter','barClock','barSeconds','barAutoHide','barShowBrand','barShowApp','barShowSearch','barShowControls','barShowNotifications','menuOpacity','panelMaterial'],dock:['dockStyle','dockSize','dockAlign','dockAutoHide','dockMagnify','dockPosition','dockOpacity','dockSpacing','dockRadius','dockIndicator','dockPinned','dockLauncher','dockTrash','dockRecent','dockLabels','pinnedApps','panelMaterial']};
export function panelAction(action){
  const [cmd,rest='']=action.split(/:(.*)/s),[key,value]=rest.split('='),s=state.settings;
  if(cmd==='open'){closeOverlay();openApp(key);return;}
  if(cmd==='open-window'){closeOverlay();focusWindow(key);return;}
  if(cmd==='new-window'){closeOverlay();openApp(key,{newWindow:true});return;}
  // Меню значка действует на все окна приложения.
  if(cmd==='minimize'){closeOverlay();windowsOf(key,windows.keys()).forEach(id=>{if(!windows.get(id).minimized)minimizeWindow(id);});return;}
  if(cmd==='close'){closeOverlay();windowsOf(key,windows.keys()).forEach(closeWindow);return;}
  if(cmd==='settings'){openApp('settings',{section:key});return;}
  if(cmd==='set')s[key]=value==='true'?true:value==='false'?false:value;
  if(cmd==='toggle')s[key]=!s[key];
  if(cmd==='pin')s.pinnedApps=[...s.pinnedApps.filter(id=>id!==key),key];
  if(cmd==='unpin')s.pinnedApps=s.pinnedApps.filter(id=>id!==key);
  if(cmd==='move'){const list=[...s.pinnedApps],i=list.indexOf(key),j=i+Number(value);if(i<0||j<0||j>=list.length)return;[list[i],list[j]]=[list[j],list[i]];s.pinnedApps=list;}
  if(cmd==='reset'){for(const k of PANEL_KEYS[key]||[])s[k]=Array.isArray(appearanceDefaults[k])?[...appearanceDefaults[k]]:appearanceDefaults[k];toast(key==='bar'?'Верхняя панель как была':'Dock как был');}
  persist();applySettings();refresh('settings');
  // Меню остаётся открытым и показывает новое состояние, если изменение сделано из него.
  if(overlay==='panel-menu'&&panelMenuAt&&['set','toggle'].includes(cmd)){const {kind,app,x,y}=panelMenuAt;overlay=null;showPanelMenu(kind,app,x,y);}
  else if(overlay==='panel-menu')closeOverlay();
}
export function closeOverlay() {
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
  requestAnimationFrame(() => autoFocus($('.popup input, .popup button')));
  return true;
}
function launcher(search = '') {
  const list = Object.entries(apps).filter(([id, a]) => id !== 'trash' && (a.title + ' ' + id).toLowerCase().includes(search.toLowerCase()));
  const markup = list.map(([id, a]) => `<button class="launcher-app" data-open="${id}" draggable="true" data-drag-app="${id}">${appIcon(id)}<span>${a.title}</span></button>`).join('');
  if(!search.trim())return markup;
  const query=search.toLowerCase();
  const notes=state.notes.filter(n=>!n.deleted&&(n.title+' '+n.body).toLowerCase().includes(query)).slice(0,5);
  const files=state.files.filter(f=>!f.deleted&&(f.name+' '+(f.content||'')).toLowerCase().includes(query)).slice(0,5);
  const results=notes.map(n=>`<button class="search-result" data-search-note="${esc(n.id)}">${icon('note')}<span><b>${esc(n.title)}</b><small>${esc(n.body.slice(0,80))}</small></span></button>`).join('')+files.map(f=>`<button class="search-result" data-search-file="${esc(f.id)}">${icon(f.type==='folder'?'folder':'file')}<span><b>${esc(f.name)}</b><small>Файлы</small></span></button>`).join('');
  return (markup?'<div class="search-app-results">'+markup+'</div>':'')+(results?'<div class="search-document-results">'+results+'</div>':'')||'<p class="empty-message">Ничего не найдено. Попробуйте другое слово.</p>';
}
export function showLauncher(searchMode = false) {
  showOverlay('launcher', `<div class="launcher-heading"><div><span class="brand-symbol">k.</span><h2>Ваше пространство</h2></div><span class="version-badge">KarrentaOS ${release.version}</span></div><div class="launcher-search">${icon('search')}<input id="launcher-search" placeholder="Приложения, заметки, файлы…" aria-label="Поиск по KarrentaOS"><kbd>Esc</kbd></div><div id="launcher-grid" class="launcher-grid">${launcher()}</div><div class="launcher-footer"><div class="user-info"><span class="avatar">${esc(state.settings.name[0] || 'Г')}</span><span>${esc(state.settings.name)}<small>Личная учётная запись</small></span></div><div><button data-shell="lock" aria-label="Заблокировать">${icon('lock')}</button><button data-shell="power" aria-label="Питание">${icon('power')}</button></div></div>`, 'launcher-popup');
  autoFocus($('#launcher-search'));
  $('#launcher-search')?.addEventListener('input', e => { $('#launcher-grid').innerHTML = launcher(e.target.value); });
}
export function showControls() {
  showOverlay('controls', `<div class="popup-title"><h2>Центр управления</h2><button data-open="settings" aria-label="Настройки">${icon('settings')}</button></div><div class="control-tiles"><button data-setting-toggle="wifi" class="control-tile ${state.settings.wifi ? 'on' : ''}">${icon('wifi')}<span>Wi-Fi<small>${state.settings.wifi ? 'Karrenta Network' : 'Выключен'}</small></span></button><button data-setting-toggle="bluetooth" class="control-tile ${state.settings.bluetooth ? 'on' : ''}">${icon('bluetooth')}<span>Bluetooth<small>${state.settings.bluetooth ? 'Включён' : 'Выключен'}</small></span></button><button data-setting-toggle="dnd" class="control-tile ${state.settings.dnd ? 'on' : ''}">${icon('moon')}<span>Не беспокоить<small>${state.settings.dnd ? 'Включено' : 'Выключено'}</small></span></button><button data-setting-toggle="dark" class="control-tile ${state.settings.dark ? 'on' : ''}">${icon('desktop')}<span>Оформление<small>${state.settings.dark ? 'Тёмное' : 'Светлое'}</small></span></button></div><label class="slider-label">${icon('sun')}<span>Яркость</span><input data-system-range="brightness" type="range" min="45" max="100" value="${state.settings.brightness}" aria-label="Яркость"></label><label class="slider-label">${icon('volume')}<span>Громкость</span><input data-system-range="volume" type="range" min="0" max="100" value="${state.settings.volume}" aria-label="Громкость"></label><div class="control-footer">${icon('battery')}<span>Питание подключено</span><strong>100%</strong></div><p class="control-note">Настройки виртуального рабочего стола</p>`, 'controls-popup');
}
export function showSystem() {
  showOverlay('system', `<div class="system-menu"><div class="system-brand"><span class="brand-symbol">k.</span><b>KarrentaOS</b></div><button data-open="about">${icon('info')}О KarrentaOS<span>${release.version}</span></button><button data-open="settings">${icon('settings')}Системные настройки</button><hr><button data-shell="showdesktop">${icon('desktop')}Показать рабочий стол</button><button data-shell="guest">${icon('leaf')}Гостевой сеанс</button><button data-shell="lock">${icon('lock')}Заблокировать</button><button data-shell="restart">${icon('refresh')}Перезагрузить</button><button data-shell="power">${icon('power')}Выключить</button></div>`, 'system-popup');
}
export function lockScreen(power = false) {
  closeOverlay();
  const el = document.createElement('div');
  el.className = 'lock-screen';
  el.innerHTML = power ? `<span class="lock-brand">k.</span><h1>До скорого.</h1><p>Ваше пространство будет ждать.</p><button class="primary-button" data-unlock>${icon('power')} Включить KarrentaOS</button>` : `<div class="lock-date">${esc($('#desktop-date').textContent)}</div><div class="lock-clock">${esc($('#desktop-clock').textContent)}</div><div class="lock-user"><span class="avatar">${esc(state.settings.name[0] || 'Г')}</span><b>${esc(state.settings.name)}</b></div><button class="primary-button" data-unlock>${icon('lock')} Вернуться в пространство</button><p>Нажмите Enter, чтобы продолжить</p>`;
  desktop.append(el);
  shuttingDown = true;
  const unlock = () => { el.remove(); shuttingDown = false; };
  el.querySelector('[data-unlock]').addEventListener('click', unlock);
  el.querySelector('[data-unlock]').focus({preventScroll:true});
}
export function showCalendarPopup() {
  showOverlay('calendar', `<div class="popup-title"><h2>Сегодня</h2><button data-open="calendar" aria-label="Открыть календарь">${icon('external')}</button></div><div class="today-date">${new Date().toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', weekday: 'long', timeZone: 'Europe/Minsk' })}</div><p class="quiet-message">Хороший день, чтобы начать что-то своё.</p><button class="soft-button" data-open="calendar">Открыть календарь ${icon('chevron')}</button>`, 'calendar-popup');
}
export function showNotifications() {
  showOverlay('notifications', `<div class="popup-title"><h2>Уведомления</h2><span class="small-muted">${state.notifications.length}</span></div><div class="notification-history">${state.notifications.length?state.notifications.map(n=>`<article class="notification-card">${icon('check')}<div><p>${esc(n.message)}</p><small>${new Date(n.at).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})}</small></div></article>`).join(''):'<div class="app-empty">'+icon('bell')+'<h2>Всё спокойно</h2><p>Здесь появятся события KarrentaOS.</p></div>'}</div>`, 'notifications-popup');
}
export function contextMenu(event) {
  const panel=event.target.closest('#dock, #menubar'),dockApp=event.target.closest('[data-dock-app]')?.dataset.dockApp;
  if(panel){event.preventDefault();overlay=null;showPanelMenu(panel.id==='menubar'?'bar':dockApp?'app':'dock',dockApp,event.clientX,event.clientY);return;}
  if (event.target.closest('.window, .popup, .lock-screen')) return;
  event.preventDefault();
  showOverlay('context', `<div class="system-menu"><button data-open="notes">${icon('note')}Новая заметка</button><button data-w-action="gallery">${icon('layout')}Добавить виджет</button><button data-w-action="edit">${icon('edit')}Изменить виджеты</button><button data-open="files">${icon('folder')}Открыть файлы</button><hr><button data-open="settings">${icon('photo')}Изменить обои</button><button data-shell="showdesktop">${icon('desktop')}Показать рабочий стол</button><button data-shell="fullscreen">${icon('maximize')}Полный экран</button></div>`, 'context-popup');
  const el = $('.context-popup');
  if (el) { el.style.left = Math.min(px(event.clientX), viewWidth() - 250) + 'px'; el.style.top = Math.min(px(event.clientY), viewHeight() - 245) + 'px'; }
}
