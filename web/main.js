import { panelAction, closeOverlay, showSystem, showLauncher, showControls, showCalendarPopup, showNotifications, showOverview, lockScreen, setOverlay, shuttingDown, contextMenu, overlay, showPanelMenu } from './system/overlays.js';
import { snapWindow, windows, focusWindow, openApp, focused, minimizeWindow, closeWindow, updateWorkArea, windowTitle, setWindowNotice } from './system/window-manager.js';
import { appOf, windowsOf, MULTI } from './system/instances.js';
import { windowSnapshot, restoreWindowState } from './apps/shared.js';
import { state, persist, desktop, fs, storageWarning, setPersistedAgent, $ } from './system/state.js';
import { openFile } from './apps/files/index.js';
import { initApps } from './apps/index.js';
import { renderDesktopShortcuts, toast, applySettings, renderDesktopWidgets, renderDock, updateClock, dragKind, desktopDropZone, addToDesktop } from './system/desktop.js';
import { refresh } from './system/render.js';
import { isTextField, initTouch } from './system/touch.js';
import { apps, icon, appIcon } from './ui/icons.js';
import { release } from './core/release.js';
import { initWidgets } from './system/widgets.js';
import { initControls } from './ui/controls.js';
import { initDockDrag } from './system/panels.js';
import { resolveScale } from './system/scale.js';
import { initBridgeOrb, updateBridgeOrb } from './system/bridge-orb.js';

document.addEventListener('click', e => {
  const panel=e.target.closest('[data-panel]');if(panel){if(!panel.disabled)panelAction(panel.dataset.panel);return;}
  const arrange=e.target.closest('[data-arrange]');if(arrange){snapWindow(arrange.dataset.app,arrange.dataset.arrange);return;}
  const restore=e.target.closest('[data-restore-window]');if(restore){closeOverlay();focusWindow(restore.dataset.restoreWindow);return;}
  const note=e.target.closest('[data-search-note]');if(note){openApp('notes',{noteId:note.dataset.searchNote});return;}
  const file=e.target.closest('[data-search-file]');if(file){closeOverlay();openApp('files');openFile(file.dataset.searchFile);return;}
  const removeShortcut = e.target.closest('[data-remove-shortcut]');
  if (removeShortcut) {
    const [kind, id] = removeShortcut.dataset.removeShortcut.split(/:(.*)/s);
    if (kind === 'app') state.settings.desktopApps = state.settings.desktopApps.filter(item => item !== id);
    else state.settings.desktopFiles = (state.settings.desktopFiles || []).filter(item => item !== id);
    persist(); renderDesktopShortcuts();
    return;
  }
  const openFileShortcut = e.target.closest('[data-open-file]');
  if (openFileShortcut) { openApp('files'); openFile(openFileShortcut.dataset.openFile); return; }
  const open = e.target.closest('[data-open]');
  if (open) {
    const id = open.dataset.open;
    if (open.closest('#dock')) { dockOpen(id, e.shiftKey); return; }
    openApp(id,open.dataset.noteWindows?{noteId:open.dataset.noteWindows}:{});
    return;
  }
  const shell = e.target.closest('[data-shell]')?.dataset.shell;
  if (shell === 'dismiss') closeOverlay();
  if (shell === 'system') showSystem();
  if (shell === 'launcher' || shell === 'search') showLauncher(shell === 'search');
  if (shell === 'controls') showControls();
  if (shell === 'calendar') showCalendarPopup();
  if (shell === 'notifications') showNotifications();
  if (shell === 'overview') showOverview();
  if(shell==='guest'){const url=new URL(location.href);url.search='?guest=1';window.open(url.href,'_blank','noopener');closeOverlay();}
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
  if (toggle) { state.settings[toggle] = !state.settings[toggle]; if (toggle === 'dark') state.settings.theme = state.settings.dark ? 'dark' : 'light'; persist(); applySettings(); setOverlay(null); showControls(); refresh('settings'); }
});
// Значок в Dock: открыть или показать окно; у активного приложения — следующее его окно, а после последнего свернуть.
// Shift+клик и средняя кнопка открывают новое окно Блокнота или Файлов.
function dockOpen(id, newWindow) {
  if (newWindow && MULTI.has(id) && windows.size) { openApp(id, { newWindow: true }); return; }
  const own = windowsOf(id, windows.keys()).sort((a, b) => Number(windows.get(a).el.style.zIndex) - Number(windows.get(b).el.style.zIndex));
  if (!own.length || !focused || appOf(focused) !== id || windows.get(focused).minimized) { openApp(id); return; }
  const shown = own.filter(w => !windows.get(w).minimized);
  if (shown.length > 1) focusWindow(shown[0]);
  else minimizeWindow(focused);
}
document.addEventListener('auxclick', e => {
  const open = e.button === 1 && e.target.closest('#dock [data-open]');
  if (open && MULTI.has(open.dataset.open)) { e.preventDefault(); openApp(open.dataset.open, { newWindow: true }); }
});
document.addEventListener('input', e => {
  const key = e.target.dataset.systemRange;
  if (key) { state.settings[key] = Number(e.target.value); persist(); applySettings(); }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeOverlay();
  if ((e.ctrlKey || e.metaKey) && e.code === 'Space') { e.preventDefault(); showLauncher(true); }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && appOf(focused) === 'notes') { e.preventDefault(); if(persist())toast('Заметка сохранена'); }
  if(e.altKey&&e.shiftKey&&focused&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();snapWindow(focused,e.key==='ArrowLeft'?'left':'right');}
  if(e.ctrlKey&&e.altKey&&e.code==='KeyO'){e.preventDefault();showOverview();}
  if(e.key==='Enter'&&shuttingDown)document.querySelector('[data-unlock]')?.click();
});
document.addEventListener('contextmenu', contextMenu);
// Пока открыта экранная клавиатура, экран лишь кажется меньше: окна не подгоняются, чтобы они не прыгали.
window.addEventListener('resize',()=>{if(desktop.classList.contains('keyboard-open')||(desktop.dataset.touch==='true'&&isTextField(document.activeElement)))return;if(resolveScale(state.settings.uiScale,{width:innerWidth,height:innerHeight})!==Number(desktop.dataset.scale||100)){applySettings();refresh('settings');}else updateWorkArea();});
initApps({ state, fs, isSaved:()=>!storageWarning, clearAgentHistory(){state.agent={chats:[],active:'',model:''};setPersistedAgent(structuredClone(state.agent));persist();}, persist, toast, open: openApp, refresh, applySettings, close: id=>{(windows.has(id)?[id]:windowsOf(id,windows.keys())).forEach(closeWindow);}, windowsInfo:()=>[...windows.entries()].map(([id,w])=>({app:appOf(id),window:id,title:windowTitle(id),minimized:w.minimized,maximized:w.maximized,focused:id===focused})), icon, appIcon, widgets:renderDesktopWidgets, desktop:renderDesktopShortcuts, orb:()=>updateBridgeOrb() });
document.querySelectorAll('[data-release-version]').forEach(el=>el.textContent=release.version);
applySettings();
initWidgets({state,persist,toast,open:openApp,refresh,fs});
initControls(desktop);
initBridgeOrb({open:()=>openApp('windows')});
initTouch({desktop,focused:()=>focused&&!windows.get(focused)?.minimized?focused:null,minimize:minimizeWindow,overview:showOverview,controls:()=>{setOverlay(null);showControls();},closeOverlay});
try{matchMedia('(prefers-color-scheme: dark)').addEventListener('change',()=>{if(state.settings.theme==='auto')applySettings();});}catch{}
renderDock();
setInterval(updateClock, 1000);
setWindowNotice(toast);
// Окна открываются как были: каждое окно Блокнота и Файлов — на своей заметке и в своей папке.
const previousApps=Array.isArray(state.openApps)?state.openApps.filter(id=>apps[appOf(id)]):['files'];
state.windowInstances ||= {};
for(const id of previousApps){restoreWindowState(id,state.windowInstances[id]);openApp(appOf(id),{winId:id});}
const rememberWindows=()=>{state.windowInstances=windowSnapshot();persist();};
addEventListener('pagehide',rememberWindows);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')rememberWindows();});
document.addEventListener('dragstart', e => {
  const app = e.target.closest?.('[data-drag-app]');
  if (!app) return;
  e.dataTransfer.setData('application/x-karrenta-app', app.dataset.dragApp);
  e.dataTransfer.effectAllowed = 'copy';
  document.body.classList.add('app-dragging');
});
document.addEventListener('dragover', e => {
  if (!dragKind(e)) return;
  // Приложение, брошенное на Dock, закрепляется в нём.
  const onDock=dragKind(e)==='application/x-karrenta-app'&&e.target.closest?.('#dock');$('#dock').classList.toggle('kd-drop',Boolean(onDock));
  if(onDock){e.preventDefault();e.dataTransfer.dropEffect='copy';desktop.classList.remove('drop-ready');return;}
  if (desktopDropZone(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; desktop.classList.add('drop-ready'); }
  else desktop.classList.remove('drop-ready');
});
document.addEventListener('dragleave', e => { if (!e.relatedTarget) desktop.classList.remove('drop-ready'); });
document.addEventListener('drop', e => {
  const kind = dragKind(e);
  if (!kind) return;
  document.body.classList.remove('app-dragging');
  desktop.classList.remove('drop-ready');$('#dock').classList.remove('kd-drop');
  if(kind==='application/x-karrenta-app'&&e.target.closest?.('#dock')){e.preventDefault();const id=e.dataTransfer.getData(kind);if(apps[id]&&id!=='trash'){if(state.settings.pinnedApps.includes(id))toast('Уже в Dock');else{panelAction('pin:'+id);toast(apps[id].title+' теперь в Dock');}}if(overlay==='launcher')closeOverlay();return;}
  if (!desktopDropZone(e)) return;
  e.preventDefault();
  if (addToDesktop(kind, e.dataTransfer) && overlay === 'launcher') closeOverlay();
});
document.addEventListener('dragend', () => { document.body.classList.remove('app-dragging'); desktop.classList.remove('drop-ready'); $('#dock').classList.remove('kd-drop'); });
// Dock переезжает к любому краю: мышью за ручку, пальцем после удержания. Сам перенос и анимация — в panels.js.
initDockDrag({desktop,dock:$('#dock'),closeOverlay,barBottom:()=>Number.parseFloat(desktop.style.getPropertyValue('--work-top'))||48,menu:(kind,app,x,y)=>{setOverlay(null);showPanelMenu(kind,app,x,y);},place(patch){Object.assign(state.settings,patch);persist();applySettings();refresh('settings');}});
