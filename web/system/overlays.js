import { esc, apps, appIcon, icon } from '../ui/icons.js';
import { windows, openApp, minimizeWindow, closeWindow, focusWindow, focused, windowTitle, minimizeOthers, maximizeWindow } from './window-manager.js';
import { appOf, windowsOf, MULTI } from './instances.js';
import { px, viewWidth, viewHeight, rect as screenRect } from './scale.js';
import { panelMenu, systemMenu } from './panels.js';
import { state, $, persist, desktop } from './state.js';
import { appearanceDefaults } from '../ui/customization.js';
import { toast, applySettings, renderDock } from './desktop.js';
const renderDockSoon = () => queueMicrotask(renderDock);
import { refresh } from './render.js';
import { autoFocus } from '../ui/controls.js';
import { release } from '../core/release.js';
import { gamesSummary } from '../apps/games/index.js';
import { ideSummary } from '../apps/ide/index.js';
import { brandLogo } from '../ui/brand.js';
import { formatDateLocale, formatDateTimeLocale, translateText } from '../core/i18n.js';

export let overlay = null;
export function setOverlay(value) { overlay = value; }
let previousFocus = null;
export let shuttingDown = false;
// Меню окна: значок приложения в заголовке. Привязка к половинам и четвертям, свернуть остальные, новое окно.
const SNAP_CHOICES=[['left','Левая половина'],['right','Правая половина'],['maximize','На весь экран'],['tl','Левая верхняя четверть'],['tr','Правая верхняя четверть'],['restore','Обычный размер'],['bl','Левая нижняя четверть'],['br','Правая нижняя четверть']];
export function showWindowMenu(id,from){
  const win=windows.get(id);if(!win)return;
  const app=appOf(id),others=[...windows.entries()].some(([w,x])=>w!==id&&!x.minimized);
  if(from)trigger=from;
  if(!showOverlay('window-menu',`<div class="kp-menu window-menu" role="menu"><div class="kp-menu-head">${appIcon(app)}<b>${esc(windowTitle(id))}</b></div><span class="kp-menu-label">Расположение</span><div class="wm-snap">${SNAP_CHOICES.map(([key,label])=>`<button data-arrange="${key}" data-app="${id}" aria-label="${label}" title="${label}"><span class="arrange-diagram ${key}"><i></i></span></button>`).join('')}</div><hr>${MULTI.has(app)?`<button class="kp-menu-item" data-panel="new-window:${app}">${icon('plus')}Новое окно</button>`:''}<button class="kp-menu-item" data-panel="wmin:${id}">${icon('minus')}Свернуть</button><button class="kp-menu-item" data-panel="wmax:${id}">${icon(win.maximized?'restore':'maximize')}${win.maximized?'Обычный размер':'Развернуть'}</button><button class="kp-menu-item" data-panel="others:${id}" ${others?'':'disabled'}>${icon('layout')}Свернуть остальные<kbd>Встряска</kbd></button><hr><button class="kp-menu-item" data-pinwin="${id}">${icon('pin')}${win.el.classList.contains('an-pinned')?'Открепить':'Поверх окон'}</button><label class="kp-menu-item">Непрозрачность <input type="range" min="40" max="100" value="${Number(win.el.style.opacity||1)*100}" data-win-alpha="${id}"></label><button class="kp-menu-item danger" data-panel="wclose:${id}">${icon('close')}Закрыть</button></div>`,'context-popup panel-popup window-menu-popup'))return;
  const el=$('.window-menu-popup'),a=from&&screenRect(from);if(!el||!a)return;
  const r=screenRect(el);el.style.left=Math.max(8,Math.min(a.left,viewWidth()-r.width-8))+'px';el.style.top=Math.max(8,Math.min(a.bottom+6,viewHeight()-r.height-8))+'px';
  el.style.setProperty('--origin-x',(a.left+18-Number.parseFloat(el.style.left))+'px');el.style.setProperty('--origin-y','-6px');el.classList.add('anchored');
}
export function showOverview(){showOverlay('overview',`<div class="popup-title"><h2>Открытые окна<small>${windows.size}</small></h2><button data-shell="showdesktop" aria-label="Показать рабочий стол" title="Показать рабочий стол">${icon('desktop')}</button></div><div class="overview-grid">${[...windows.entries()].map(([id,w])=>`<button data-restore-window="${id}" class="overview-window"><span class="overview-preview">${appIcon(appOf(id))}<span>${w.minimized?'Свёрнуто':w.el.dataset.size||''}</span></span><b>${esc(windowTitle(id))}</b><small>${w.minimized?'Свёрнуто':'Открыто'}</small></button>`).join('')||'<p class="empty-message">Пока нет открытых окон</p>'}</div>`,'overview-popup');}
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
import { sectionKeys, SECTIONS } from '../core/settings-schema.js';
const PANEL_KEYS={shell:sectionKeys('shell'),dock:sectionKeys('dock')};
export function panelAction(action){
  const [cmd,rest='']=action.split(/:(.*)/s),[key,value]=rest.split('='),s=state.settings;
  if(cmd==='open'){closeOverlay();openApp(key);return;}
  if(cmd==='open-window'){closeOverlay();focusWindow(key);return;}
  if(cmd==='new-window'){closeOverlay();openApp(key,{newWindow:true});return;}
  // Меню значка действует на все окна приложения.
  if(cmd==='minimize'){closeOverlay();windowsOf(key,windows.keys()).forEach(id=>{if(!windows.get(id).minimized)minimizeWindow(id);});return;}
  if(cmd==='close'){closeOverlay();windowsOf(key,windows.keys()).forEach(closeWindow);return;}
  if(cmd==='wmin'){closeOverlay();minimizeWindow(key);return;}
  if(cmd==='wmax'){closeOverlay();maximizeWindow(key);return;}
  if(cmd==='wclose'){closeOverlay();closeWindow(key);return;}
  if(cmd==='others'){closeOverlay();minimizeOthers(key);return;}
  if(cmd==='settings'){openApp('settings',{section:key});return;}
  const UNSAFE_KEYS = new Set(['__proto__','constructor','prototype']);
  if(cmd==='set'&&!UNSAFE_KEYS.has(key))s[key]=value==='true'?true:value==='false'?false:value;
  if(cmd==='toggle'&&!UNSAFE_KEYS.has(key))s[key]=!s[key];
  const currentPinned=Array.isArray(s.pinnedApps)?s.pinnedApps:[];
  if(cmd==='pin')s.pinnedApps=[...currentPinned.filter(id=>id!==key),key];
  if(cmd==='unpin')s.pinnedApps=currentPinned.filter(id=>id!==key);
  if(cmd==='move'){const list=[...currentPinned],i=list.indexOf(key),j=i+Number(value);if(i<0||j<0||j>=list.length)return;[list[i],list[j]]=[list[j],list[i]];s.pinnedApps=list;}
  if(cmd==='reset'){for(const k of PANEL_KEYS[key]||sectionKeys(key))s[k]=Array.isArray(appearanceDefaults[k])?[...appearanceDefaults[k]]:appearanceDefaults[k];toast(key==='shell'?'Трей и уголок как были':key==='dock'?'Dock как был':'Раздел «'+(SECTIONS[key]||key)+'» сброшен');}
  persist();applySettings();refresh('settings');
  // Меню остаётся открытым и показывает новое состояние, если изменение сделано из него.
  if(overlay==='panel-menu'&&panelMenuAt&&['set','toggle'].includes(cmd)){const {kind,app,x,y}=panelMenuAt;overlay=null;showPanelMenu(kind,app,x,y);}
  else if(overlay==='panel-menu')closeOverlay();
}
export function closeOverlay() {
  const host = $('#overlays');
  if (host) host.innerHTML = '';
  overlay = null;
  previousFocus?.focus?.({ preventScroll: true });
  previousFocus = null;
}
// Кнопка, с которой открыли окно: всплывающее окно появляется рядом с ней (трей, капля) и растекается из неё.
let trigger = null;
document.addEventListener('pointerdown', e => { trigger = e.target.closest?.('[data-shell], [data-dock-app], .kd-launcher') || null; }, true);
document.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') trigger = e.target.closest?.('[data-shell]') || null; }, true);
const ANCHORED = ['controls', 'calendar', 'notifications', 'system'];
export function anchorPopup(el, from) {
  if (!el || !from?.isConnected || innerWidth < 700) return;
  // Размер берём из раскладки: во время появления окно ещё уменьшено анимацией, и прямоугольник занижен.
  const a = screenRect(from), r = { width: el.offsetWidth, height: el.offsetHeight }, vw = viewWidth(), vh = viewHeight(), gap = 12;
  const inDock = from.closest('#dock'), side = inDock ? (desktop.dataset.dockPosition || 'bottom') : null;
  // 4.1: отступ считается от края самого Dock, а не от кнопки в нём — окно больше не наезжает на Dock.
  const d = inDock ? screenRect(inDock) : a;
  let left, top;
  if (side === 'left') { left = d.right + gap; top = a.top + a.height / 2 - r.height / 2; }
  else if (side === 'right') { left = d.left - gap - r.width; top = a.top + a.height / 2 - r.height / 2; }
  else if (side === 'bottom') { left = a.left + a.width / 2 - r.width / 2; top = d.top - gap - r.height; }
  else if (side === 'top') { left = a.left + a.width / 2 - r.width / 2; top = d.bottom + gap; }
  else { left = a.left + a.width / 2 - r.width / 2; top = a.top > vh / 2 ? a.top - gap - r.height : a.bottom + gap; }
  left = Math.max(8, Math.min(vw - r.width - 8, left)); top = Math.max(8, Math.min(vh - r.height - 8, top));
  Object.assign(el.style, { left: left + 'px', top: top + 'px', right: 'auto', bottom: 'auto', transform: 'none', margin: '0' });
  el.style.setProperty('--origin-x', (a.left + a.width / 2 - left) + 'px');
  el.style.setProperty('--origin-y', (a.top + a.height / 2 - top) + 'px');
  el.classList.add('anchored');
}
// 5.2: «Все приложения» встаёт у Dock на любом краю: снизу и сверху — по центру рабочей области,
// слева и справа — сразу за панелью, по центру по высоте. Раньше при Dock сбоку окно уезжало за экран.
export function placeLauncher(el) {
  const dock = $('#dock');
  if (!el || !dock || innerWidth < 700) return;
  const vw = viewWidth(), vh = viewHeight(), gap = 12, r = { width: el.offsetWidth, height: el.offsetHeight };
  const side = desktop.dataset.dockPosition || 'bottom', d = screenRect(dock);
  const css = name => Number.parseFloat(desktop.style.getPropertyValue('--work-' + name)) || 8;
  const area = { left: css('left'), top: css('top'), width: vw - css('left') - css('right'), height: vh - css('top') - css('bottom') };
  let left = area.left + area.width / 2 - r.width / 2, top = area.top + area.height - r.height - 4;
  if (side === 'top') top = d.bottom + gap;
  if (side === 'left') { left = d.right + gap; top = area.top + area.height / 2 - r.height / 2; }
  if (side === 'right') { left = d.left - gap - r.width; top = area.top + area.height / 2 - r.height / 2; }
  if (side === 'bottom') top = d.top - gap - r.height;
  left = Math.max(8, Math.min(vw - r.width - 8, left)); top = Math.max(8, Math.min(vh - r.height - 8, top));
  // Снизу окно держится за нижний край: при поиске высота меняется, а Dock не перекрывается.
  Object.assign(el.style, { left: left + 'px', top: side === 'bottom' ? 'auto' : top + 'px', right: 'auto', bottom: side === 'bottom' ? (vh - top - r.height) + 'px' : 'auto', transform: 'none', margin: '0' });
  const origin = side === 'left' ? ['0px', '50%'] : side === 'right' ? ['100%', '50%'] : side === 'top' ? ['50%', '0px'] : ['50%', '100%'];
  el.style.setProperty('--origin-x', origin[0]); el.style.setProperty('--origin-y', origin[1]);
  el.classList.add('anchored');
}
function showOverlay(type, html, cls = '') {
  if (overlay === type) { closeOverlay(); return false; }
  previousFocus = document.activeElement;
  $('#overlays').innerHTML = `<div class="overlay-dismiss" data-shell="dismiss"></div><section class="popup glass ${cls}" aria-label="${esc(type)}">${html}</section>`;
  overlay = type;
  if (ANCHORED.includes(type)) anchorPopup($('#overlays .popup'), trigger);
  if (type === 'launcher') placeLauncher($('#overlays .popup'));
  requestAnimationFrame(() => autoFocus($('.popup input, .popup button')));
  return true;
}
function tileDetail(id) {
  if (state.settings.design !== 'mosaic') return '';
  const zone = state.settings.clockZone;
  const details = {
    calendar: () => formatDateLocale(new Date(), { day: 'numeric', month: 'long', timeZone: zone === 'local' ? undefined : zone }, state.settings.language),
    notes: () => 'Записей · ' + state.notes.filter(n => !n.deleted).length,
    tasks: () => 'Осталось · ' + state.tasks.filter(t => !t.done).length,
    games: () => gamesSummary(),
    ide: () => ideSummary(),
  };
  return details[id] ? `<small>${details[id]()}</small>` : '';
}
export let stateSearch;
export function registerSearch(fn){stateSearch=fn}
function launcher(search = '') {
  search = search.trim();
  const list = Object.entries(apps).filter(([id, a]) => id !== 'trash' && (a.title + ' ' + id).toLowerCase().includes(search.toLowerCase()));
  const markup = list.map(([id, a]) => `<div class="launcher-entry" data-tile="${id}"><button class="launcher-app" data-open="${id}" draggable="true" data-drag-app="${id}">${appIcon(id)}<span>${a.title}</span>${search ? '' : tileDetail(id)}</button><button class="launcher-pin" data-pin-desktop="${id}" aria-label="Добавить ярлык ${a.title} на рабочий стол" title="На рабочий стол">${icon('plus')}</button></div>`).join('');
  if(!search.trim())return markup;
  const query=search.toLowerCase();
  const ask=`<button class="launcher-ask" data-launcher-ask="${esc(search.trim())}">${icon('spark')}<span><b>Спросить агента</b><small>«${esc(search.trim().slice(0,80))}»</small></span></button>`;
  const notes=(state.notes||[]).filter(n=>!n.deleted&&((n.title||'')+' '+(n.body||'')).toLowerCase().includes(query)).slice(0,5);
  const files=(state.files||[]).filter(f=>!f.deleted&&((f.name||'')+' '+(f.content||'')).toLowerCase().includes(query)).slice(0,5);
  const results=(stateSearch?.(search)||'')+notes.map(n=>`<button class="search-result" data-search-note="${esc(n.id)}">${icon('note')}<span><b>${esc(n.title)}</b><small>${esc((n.body||'').slice(0,80))}</small></span></button>`).join('')+files.map(f=>`<button class="search-result" data-search-file="${esc(f.id)}">${icon(f.type==='folder'?'folder':'file')}<span><b>${esc(f.name)}</b><small>Файлы</small></span></button>`).join('');
  return ((markup?'<div class="search-app-results">'+markup+'</div>':'')+(results?'<div class="search-document-results">'+results+'</div>':'')||'<p class="empty-message">Ничего не найдено. Попробуйте другое слово.</p>')+(state.settings.trayShowAgent!==false?ask:'');
}
export function showLauncher(searchMode = false) {
  const userName = state.settings.name || 'Гость';
  const avatarInitial = (userName === 'Гость' ? translateText('Гость') : userName)[0] || 'Г';
  const verShort = release.version.split('.').slice(0, 2).join('.');
  showOverlay('launcher', `<div class="launcher-heading"><div><span class="brand-symbol">${brandLogo(28, 'color')}</span><h2>Ваше пространство</h2></div><button class="version-badge" data-open="museum">${esc(verShort)} · Музей</button></div><div class="launcher-search">${icon('search')}<input id="launcher-search" placeholder="Поиск, команды, вычисления…" aria-label="Поиск по KarrentaOS"><kbd>Esc</kbd></div><div id="launcher-grid" class="launcher-grid">${launcher()}</div><div class="launcher-footer"><div class="user-info"><span class="avatar ${state.anniversary?.avatar?'an-avatar':''}">${esc(state.anniversary?.avatar||avatarInitial)}</span><span>${esc(userName)}<small>Личная учётная запись</small></span></div><div><button data-shell="lock" aria-label="Заблокировать">${icon('lock')}</button><button data-shell="power" aria-label="Питание">${icon('power')}</button></div></div>`, 'launcher-popup');
  autoFocus($('#launcher-search'));
  $('#launcher-search')?.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.isComposing || !e.target.value.trim()) return;
    const match = $('#launcher-grid .launcher-app, #launcher-grid .search-result');
    if (match) { e.preventDefault(); match.click(); }
  });
  $('#launcher-search')?.addEventListener('input', e => { $('#launcher-grid').innerHTML = launcher(e.target.value); });
}
export function showControls() {
  showOverlay('controls', `<div class="popup-title"><h2>Центр управления</h2><button data-open="settings" aria-label="Настройки" title="Настройки">${icon('settings')}</button></div><div class="control-tiles"><button data-setting-toggle="wifi" class="control-tile ${state.settings.wifi ? 'on' : ''}">${icon('wifi')}<span>Wi-Fi<small>${state.settings.wifi ? 'Karrenta Network' : 'Выключен'}</small></span></button><button data-setting-toggle="bluetooth" class="control-tile ${state.settings.bluetooth ? 'on' : ''}">${icon('bluetooth')}<span>Bluetooth<small>${state.settings.bluetooth ? 'Включён' : 'Выключен'}</small></span></button><button data-setting-toggle="dnd" class="control-tile ${state.settings.dnd ? 'on' : ''}">${icon('moon')}<span>Не беспокоить<small>${state.settings.dnd ? 'Включено' : 'Выключено'}</small></span></button><button data-setting-toggle="dark" class="control-tile ${state.settings.dark ? 'on' : ''}">${icon(state.settings.dark ? 'moon' : 'sun')}<span>Небо<small>${state.settings.dark ? 'Ночное' : 'Дневное'}</small></span></button><button data-setting-toggle="nightLight" class="control-tile ${state.settings.nightLight ? 'on' : ''}">${icon('sunrise')}<span>Ночной свет<small>${state.settings.nightLight ? 'Тёплый экран' : 'Выключен'}</small></span></button><button data-setting-toggle="meteors" class="control-tile ${state.settings.meteors ? 'on' : ''}">${icon('spark')}<span>Звездопад<small>${state.settings.meteors ? 'Включён' : 'Выключен'}</small></span></button></div><label class="slider-label">${icon('sun')}<span>Яркость</span><input data-system-range="brightness" type="range" min="45" max="100" value="${state.settings.brightness}" aria-label="Яркость"></label><label class="slider-label">${icon('volume')}<span>Громкость</span><input data-system-range="volume" type="range" min="0" max="100" value="${state.settings.volume}" aria-label="Громкость"></label><div class="control-footer">${icon('battery')}<span>Питание подключено</span><strong>100%</strong></div><div class="control-power"><button data-shell="lock">${icon('lock')}Блокировка</button><button data-shell="restart">${icon('refresh')}Перезапуск</button><button data-shell="power">${icon('power')}Выключить</button></div>`, 'controls-popup');
}
export function showSystem(from) {
  if (from) trigger = from;
  showOverlay('system', systemMenu(release.label), 'context-popup panel-popup system-popup');
}
export function lockScreen(power = false) {
  closeOverlay();
  const el = document.createElement('div');
  el.className = 'lock-screen';
  const userName = state.settings.name || 'Гость';
  const avatarInitial = (userName === 'Гость' ? translateText('Гость') : userName)[0] || 'Г';
  el.innerHTML = power ? `<span class="lock-brand">${brandLogo(56, 'color')}</span><h1>До скорого.</h1><p>Ваше пространство будет ждать.</p><button class="primary-button" data-unlock>${icon('power')} Включить KarrentaOS</button>` : `<div class="lock-date">${esc($('#desktop-date')?.textContent || '')}</div><div class="lock-clock">${esc($('#desktop-clock')?.textContent || '')}</div><div class="lock-user"><span class="avatar ${state.anniversary?.avatar?'an-avatar':''}">${esc(state.anniversary?.avatar||avatarInitial)}</span><b>${esc(userName)}</b></div><button class="primary-button" data-unlock>${icon('lock')} Вернуться в пространство</button><p>Нажмите Enter, чтобы продолжить</p>`;
  desktop.append(el);
  shuttingDown = true;
  const unlock = () => { el.remove(); shuttingDown = false; };
  el.querySelector('[data-unlock]').addEventListener('click', unlock);
  el.querySelector('[data-unlock]').focus({preventScroll:true});
}
export function showCalendarPopup() {
  const zone = state.settings.clockZone === 'local' ? undefined : (state.settings.clockZone || 'Europe/Minsk');
  const todayText = formatDateLocale(new Date(), { day: 'numeric', month: 'long', weekday: 'long', timeZone: zone }, state.settings.language);
  showOverlay('calendar', `<div class="popup-title"><h2>Сегодня</h2><button data-open="calendar" aria-label="Открыть календарь" title="Открыть календарь">${icon('external')}</button></div><div class="today-date">${esc(todayText)}</div><p class="quiet-message">Хороший день, чтобы начать что-то своё.</p><button class="soft-button" data-open="calendar">Открыть календарь ${icon('chevron')}</button>`, 'calendar-popup');
}
export function showNotifications() {
  const items = Array.isArray(state.notifications) ? state.notifications : [];
  const unseen=items.filter(n=>n.at>(state.notificationsSeen||0)).length,d=state.anniversary;
  const grouped=items.reduce((groups,n)=>{(groups[n.app||'system']??=[]).push(n);return groups},Object.create(null));
  const tools=`<div class="an-notify"><small>Новых · ${unseen} &nbsp; Не беспокоить</small><input type="time" aria-label="С" data-dnd="from" value="${esc(d.from)}"> – <input type="time" aria-label="До" data-dnd="to" value="${esc(d.to)}"></div>`;
  state.notificationsSeen = Date.now(); persist(); renderDockSoon();
  showOverlay('notifications', `<div class="popup-title"><h2>Уведомления${items.length?`<small>${items.length}</small>`:''}</h2><button data-panel="settings:notifications" aria-label="Настройки уведомлений" title="Настройки уведомлений">${icon('settings')}</button></div>${tools}<div class="notification-history">${items.length?Object.entries(grouped).map(([id,rows])=>`<div class="an-notify"><b>${esc(apps[id]?.title||'Система')}</b><button title="Звук приложения" data-note-tone="${esc(id)}">${({tick:'Щелчок',drop:'Капля',whoosh:'Ветер'})[d.tones[id]]||'По умолчанию'}</button><button data-mute="${esc(id)}">${d.muted.includes(id)?'Включить':'Без баннеров'}</button></div>`+rows.map(n=>`<article class="notification-card"><div><p>${esc(n.message)}</p><small>${formatDateTimeLocale(new Date(n.at), { hour: '2-digit', minute: '2-digit', second: '2-digit' }, state.settings.language)}</small><button data-snooze="${Number(n.at)}">Через 10 мин</button>${apps[id]?`<button data-open="${esc(id)}">Открыть</button>`:''}</div></article>`).join('')).join(''):'<div class="app-empty">'+icon('bell')+'<h2>Всё спокойно</h2><p>Здесь появятся события KarrentaOS.</p></div>'}</div>`, 'notifications-popup');
}
export function contextMenu(event) {
  const panel=event.target.closest('#dock, #corner-drop'),dockApp=event.target.closest('[data-dock-app]')?.dataset.dockApp;
  const system=event.target.closest('.kd-launcher, #corner-drop');
  if(panel){event.preventDefault();overlay=null;showPanelMenu(system?'system':dockApp?'app':'dock',dockApp,event.clientX,event.clientY);return;}
  if (event.target.closest('.window, .popup, .lock-screen')) return;
  event.preventDefault();
  showOverlay('context', `<div class="system-menu"><button data-open="notes">${icon('note')}Новая заметка</button><button data-w-action="gallery">${icon('layout')}Добавить виджет</button><button data-w-action="edit">${icon('edit')}Изменить виджеты</button><button data-open="files">${icon('folder')}Открыть файлы</button><hr><button data-open="settings">${icon('photo')}Изменить обои</button><button data-shell="showdesktop">${icon('desktop')}Показать рабочий стол</button><button data-shell="fullscreen">${icon('maximize')}Полный экран</button></div>`, 'context-popup');
  const el = $('.context-popup');
  if (el) { el.style.left = Math.max(8, Math.min(px(event.clientX), viewWidth() - 250)) + 'px'; el.style.top = Math.max(8, Math.min(px(event.clientY), viewHeight() - 245)) + 'px'; }
}
