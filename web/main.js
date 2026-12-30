import { panelAction, closeOverlay, showSystem, showLauncher, showControls, showCalendarPopup, showNotifications, showOverview, lockScreen, setOverlay, shuttingDown, contextMenu, overlay, showPanelMenu } from './system/overlays.js';
import { snapWindow, windows, focusWindow, openApp, focused, minimizeWindow, closeWindow, updateWorkArea, windowTitle, setWindowNotice, minimizeOthers, showDesktop, windowBounds, setWindowBounds, arrangeWindows, currentArea } from './system/window-manager.js';
import { appOf, windowsOf, MULTI } from './system/instances.js';
import { windowSnapshot, restoreWindowState } from './apps/shared.js';
import { state, persist, desktop, fs, checkpoint, exportBackup, flushWrites, installBackup, storageWarning, setPersistedAgent, $ } from './system/state.js';
import { openFile } from './apps/files/index.js';
import { initApps } from './apps/index.js';
import { renderDesktopShortcuts, toast, applySettings, applySliderFast, renderDesktopWidgets, renderDock, updateClock, dragKind, desktopDropZone, shortcutMenu, pinDesktopApp, addToDesktop } from './system/desktop.js';
import { refresh } from './system/render.js';
import { isTextField, initTouch } from './system/touch.js';
import { apps, icon, appIcon } from './ui/icons.js';
import { release } from './core/release.js';
import { ui } from './apps/extras-shared.js';
import {bridgeEvents, isLocal} from './apps/windows/client.js';
import { initWidgets, widgetApi } from './system/widgets.js';
import { scheduleTick } from './agent/schedule.js';
import { initControls } from './ui/controls.js';
import { initDockDrag, initDockMagnify } from './system/panels.js';
import { resolveScale } from './system/scale.js';
import { initBridgeOrb, updateBridgeOrb } from './system/bridge-orb.js';
import { initCornerDrop, initHotCorners } from './system/corner-drop.js';
import { initEffects } from './system/effects.js';
import { initTelemetry } from './system/telemetry.js';
import { initDesktopNative } from './system/desktop-native.js';
import { fetchSoulGreeting, fetchSoulQuote, petFrogMaster, sendSystemLove } from './core/soul.js';

const targetEl = e => (e?.target instanceof Element ? e.target : e?.target?.parentElement || null);

document.addEventListener('click', e => {
  const el = targetEl(e);
  if (!el) return;
  const frogBtn = el.closest('[data-frog-pet]');
  if (frogBtn) {
    frogBtn.classList.remove('is-hop');
    void frogBtn.offsetWidth;
    frogBtn.classList.add('is-hop');
    petFrogMaster().then(res => toast(`${res.quote} (${res.pets})`, 'about'));
    return;
  }
  const loveBtn = el.closest('[data-soul-love]');
  if (loveBtn) {
    sendSystemLove().then(res => {
      document.querySelectorAll('[data-soul-love-count]').forEach(n => { n.textContent = String(res.count); });
      toast(res.message, 'about');
    });
    return;
  }
  const cycleEl = el.closest('[data-soul-cycle]');
  if (cycleEl) {
    const appKey = cycleEl.dataset.soulCycle || 'desktop';
    const req = appKey === 'desktop' ? fetchSoulGreeting(state.settings?.name) : fetchSoulQuote(appKey);
    req.then(res => { if (res?.phrase) cycleEl.textContent = res.phrase; });
    return;
  }
  const panel=el.closest('[data-panel]');if(panel){if(!panel.disabled)panelAction(panel.dataset.panel);return;}
  const arrange=el.closest('[data-arrange]');if(arrange){snapWindow(arrange.dataset.app,arrange.dataset.arrange);return;}
  const restore=el.closest('[data-restore-window]');if(restore){closeOverlay();focusWindow(restore.dataset.restoreWindow);return;}
  const ask=el.closest('[data-launcher-ask]');if(ask){askAgent(ask.dataset.launcherAsk);return;}
  const note=el.closest('[data-search-note]');if(note){openApp('notes',{noteId:note.dataset.searchNote});return;}
  const file=el.closest('[data-search-file]');if(file){closeOverlay();openApp('files');openFile(file.dataset.searchFile);return;}
  const pin = el.closest('[data-pin-desktop]');
  if (pin) { pinDesktopApp(pin.dataset.pinDesktop); closeOverlay(); return; }
  const menu = el.closest('[data-shortcut-menu]');
  if (menu) { shortcutMenu(menu.dataset.shortcutMenu); return; }
  const openFileShortcut = el.closest('[data-open-file]');
  if (openFileShortcut) { openApp('files'); openFile(openFileShortcut.dataset.openFile); return; }
  const open = el.closest('[data-open]');
  if (open) {
    const id = open.dataset.open;
    if (open.closest('#dock')) { dockOpen(id, e.shiftKey); return; }
    openApp(id, open.dataset.noteWindows ? { noteId: open.dataset.noteWindows } : open.dataset.settingsSection ? { section: open.dataset.settingsSection } : {});
    return;
  }
  const shellEl = el.closest('[data-shell]');
  const shell = shellEl?.dataset.shell;
  if (shell === 'dismiss') closeOverlay();
  if (shell === 'system') showSystem(shellEl);
  if (shell === 'ask') askAgent();
  if (shell === 'launcher' || shell === 'search') showLauncher(shell === 'search');
  if (shell === 'controls') showControls();
  if (shell === 'calendar') showCalendarPopup();
  if (shell === 'notifications') showNotifications();
  if (shell === 'overview') showOverview();
  if(shell==='guest'){const url=new URL(location.href);url.search='?guest=1';window.open(url.href,'_blank','noopener');closeOverlay();}
  if (shell === 'lock') lockScreen();
  if (shell === 'power') lockScreen(true);
  if (shell === 'showdesktop') { showDesktop(); closeOverlay(); }
  if (shell === 'current' && focused) { focusWindow(focused); }
  if (shell === 'restart') { closeOverlay(); windows.forEach((_, id) => closeWindow(id)); openApp('files'); openApp('notes'); toast('KarrentaOS готова к работе'); }
  if (shell === 'fullscreen') {
    closeOverlay();
    const p = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
    p?.catch(() => toast('Полноэкранный режим недоступен в этом окне'));
  }
  const toggle = el.closest('[data-setting-toggle]')?.dataset.settingToggle;
  if (toggle) { state.settings[toggle] = !state.settings[toggle]; if (toggle === 'dark') state.settings.theme = state.settings.dark ? 'dark' : 'light'; persist(); applySettings(); setOverlay(null); showControls(); refresh('settings'); }
});
// Быстрый вопрос агенту из трея, капли или Ctrl+Alt+A: с текстом — сразу отправить, без текста — открыть поле ввода.
function askAgent(text=''){
  closeOverlay();
  if(text){openApp('agent',{prompt:text});return;}
  openApp('agent');requestAnimationFrame(()=>document.querySelector('.window-agent .agent-composer textarea')?.focus({preventScroll:true}));
}
const HOT={desktop:()=>showDesktop(),overview:()=>showOverview(),launcher:()=>showLauncher(),controls:()=>{setOverlay(null);showControls();},notifications:()=>{setOverlay(null);showNotifications();},agent:()=>askAgent(),lock:()=>lockScreen()};
// Значок в Dock: открыть или показать окно; у активного приложения — следующее его окно, а после последнего свернуть.
// Shift+клик и средняя кнопка открывают новое окно Блокнота или Файлов.
function dockOpen(id, newWindow) {
  if (newWindow && MULTI.has(id) && windows.size) { openApp(id, { newWindow: true }); return; }
  const own = windowsOf(id, windows.keys()).sort((a, b) => Number(windows.get(a).el.style.zIndex) - Number(windows.get(b).el.style.zIndex));
  if (!own.length || !focused || appOf(focused) !== id || windows.get(focused).minimized) { openApp(id); return; }
  const shown = own.filter(w => !windows.get(w).minimized);
  if (shown.length > 1) focusWindow(shown[0]);
  // 5.2: «Нажатие на открытое приложение» — свернуть окно (как раньше) или оставить его впереди.
  else if (state.settings.dockClick !== 'focus') minimizeWindow(focused);
}
document.addEventListener('auxclick', e => {
  const open = e.button === 1 && targetEl(e)?.closest('#dock [data-open]');
  if (open && MULTI.has(open.dataset.open)) { e.preventDefault(); openApp(open.dataset.open, { newWindow: true }); }
});
let rangeFrame = 0, rangeSave = 0;
document.addEventListener('input', e => {
  const key = targetEl(e)?.dataset?.systemRange;
  // Яркость и громкость в Центре управления: применяем раз за кадр, сохраняем после паузы — ползунок не отстаёт.
  if (key) { const val = Number(e.target.value); state.settings[key] = val; if (!rangeFrame) rangeFrame = requestAnimationFrame(() => { rangeFrame = 0; if (!applySliderFast(key, state.settings[key])) applySettings(); }); clearTimeout(rangeSave); rangeSave = setTimeout(persist, 450); }
});
document.addEventListener('keydown', async e => {
  if (e.key === 'Escape') closeOverlay();
  if ((e.ctrlKey || e.metaKey) && e.code === 'Space') { e.preventDefault(); showLauncher(true); }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && appOf(focused) === 'notes') { e.preventDefault(); if(persist() && await flushWrites())toast('Заметка сохранена'); }
  const snap={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'maximize',ArrowDown:'restore'}[e.key];
  if(e.altKey&&e.shiftKey&&focused&&snap){e.preventDefault();snapWindow(focused,snap);}
  if(e.ctrlKey&&e.altKey&&e.code==='KeyO'){e.preventDefault();showOverview();}
  if(e.ctrlKey&&e.altKey&&e.code==='KeyD'){e.preventDefault();showDesktop();}
  if(e.ctrlKey&&e.altKey&&e.code==='KeyM'&&focused){e.preventDefault();minimizeOthers(focused);}
  if(e.ctrlKey&&e.altKey&&e.code==='KeyA'){e.preventDefault();askAgent();}
  if(e.key==='Enter'&&shuttingDown)document.querySelector('[data-unlock]')?.click();
});
document.addEventListener('contextmenu', contextMenu);
// Пока открыта экранная клавиатура, экран лишь кажется меньше: окна не подгоняются, чтобы они не прыгали.
window.addEventListener('resize',()=>{if(desktop.classList.contains('keyboard-open')||(desktop.dataset.touch==='true'&&isTextField(document.activeElement)))return;if(resolveScale(state.settings.uiScale,{width:innerWidth,height:innerHeight})!==Number(desktop.dataset.scale||100)){applySettings();refresh('settings');}else updateWorkArea();});
// Окна и оболочка для агента 4.0: фокус, привязка, точные границы, раскладка, рабочий стол и текст окна.
const desk={focus:focusWindow,minimize:minimizeWindow,snap:snapWindow,bounds:windowBounds,setBounds:setWindowBounds,arrange:arrangeWindows,minimizeOthers,showDesktop,close:closeWindow,area:currentArea,
  shell:part=>{setOverlay(null);({launcher:()=>showLauncher(),controls:showControls,notifications:showNotifications,overview:showOverview,lock:()=>lockScreen()})[part]?.();},
  screen:id=>document.querySelector(`.window[data-win="${CSS.escape(id)}"] .app-content`)?.innerText||''};
const osApi={ state, fs, exportBackup, flushWrites, installBackup, isSaved:()=>!storageWarning, clearAgentHistory(){state.agent={chats:[],active:'',model:''};setPersistedAgent(structuredClone(state.agent));persist();}, persist, toast, open: openApp, refresh, applySettings, applySliderFast, close: id=>{(windows.has(id)?[id]:windowsOf(id,windows.keys())).forEach(closeWindow);}, windowsInfo:()=>[...windows.entries()].map(([id,w])=>({app:appOf(id),window:id,title:windowTitle(id),minimized:w.minimized,maximized:w.maximized,focused:id===focused,bounds:windowBounds(id)})), desk, widgetApi, icon, appIcon, widgets:renderDesktopWidgets, desktop:renderDesktopShortcuts, orb:()=>updateBridgeOrb() };
initApps(osApi);
// Расписание агента: напоминание — уведомлением, задача — запуском агента с её текстом.
const runScheduled=item=>{if(item.action==='agent'){toast('Агент берётся за запланированное: '+item.text.slice(0,60));openApp('agent',{prompt:'Запланированная задача: '+item.text});}else toast('Напоминание: '+item.text);};
setTimeout(()=>scheduleTick(osApi,runScheduled),3000);setInterval(()=>scheduleTick(osApi,runScheduled),15000);
document.title = 'KarrentaOS ' + release.label;
document.querySelectorAll('[data-release-version]').forEach(el=>el.textContent=release.version==='26.12.0'?'26.12':release.label);
applySettings();
initWidgets({state,persist,toast,open:openApp,refresh,fs,music:osApi.music,bridgeStatus:()=>!isLocal()?'Нужен локальный запуск':ui.windows.reconnecting?'Переподключение':ui.windows.connected?'Подключён':'Отключён'});
bridgeEvents.addEventListener('change',renderDesktopWidgets);
initControls(desktop);
initBridgeOrb({open:()=>openApp('windows')});
initCornerDrop({ask:askAgent});
initDockMagnify({dock:$('#dock'),desktop});
initHotCorners({settings:()=>state.settings,desktop,run:action=>HOT[action]?.()});
initEffects({desktop,settings:()=>state.settings});
osApi.telemetry = initTelemetry(osApi);
void initDesktopNative(osApi, { openSpotlight: () => showLauncher(true) });
const webSunsetEl = $('#web-sunset-banner');
if (webSunsetEl) {
  if (window.__KARRENTA_DESKTOP__?.native) {
    webSunsetEl.remove();
  } else {
    let seen = false;
    try { seen = localStorage.getItem('kos-web-sunset-seen') === '1'; } catch {}
    if (seen) {
      webSunsetEl.remove();
    } else {
      try { localStorage.setItem('kos-web-sunset-seen', '1'); } catch {}
      webSunsetEl.querySelector('[data-dismiss-web-sunset]')?.addEventListener('click', () => {
        webSunsetEl.hidden = true;
        try { localStorage.setItem('kos-web-sunset-seen', '1'); } catch {}
      });
    }
  }
}
initTouch({desktop,focused:()=>focused&&!windows.get(focused)?.minimized?focused:null,minimize:minimizeWindow,overview:showOverview,controls:()=>{setOverlay(null);showControls();},closeOverlay});
try{matchMedia('(prefers-color-scheme: dark)').addEventListener('change',()=>{if(state.settings.theme==='auto')applySettings();});}catch{}
renderDock();
setInterval(updateClock, 1000);
setWindowNotice(toast);
// Окна открываются как были: каждое окно Блокнота и Файлов — на своей заметке и в своей папке.
// 5.0: «Открывать окна после перезагрузки», автозапуск и экран блокировки при запуске — из Настроек.
const previousApps=state.settings.restoreWindows===false?[]:Array.isArray(state.openApps)?state.openApps.filter(id=>apps[appOf(id)]):['files'];
state.windowInstances ||= {};
for(const id of previousApps){restoreWindowState(id,state.windowInstances[id]);openApp(appOf(id),{winId:id});}
for(const app of state.settings.startupApps||[])if(apps[app]&&!previousApps.some(id=>appOf(id)===app))openApp(app);
if(state.settings.lockOnStart)setTimeout(()=>lockScreen(),60);
const rememberWindows=()=>{state.windowInstances=windowSnapshot();persist();};
addEventListener('pagehide',()=>{rememberWindows();checkpoint();});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')rememberWindows();});
document.addEventListener('dragstart', e => {
  const app = targetEl(e)?.closest('[data-drag-app]');
  if (!app) return;
  e.dataTransfer.setData('application/x-karrenta-app', app.dataset.dragApp);
  e.dataTransfer.effectAllowed = 'copy';
  document.body.classList.add('app-dragging');
});
document.addEventListener('dragover', e => {
  if (!dragKind(e)) return;
  // Приложение, брошенное на Dock, закрепляется в нём.
  const onDock=dragKind(e)==='application/x-karrenta-app'&&targetEl(e)?.closest('#dock');$('#dock').classList.toggle('kd-drop',Boolean(onDock));
  if(onDock){e.preventDefault();e.dataTransfer.dropEffect='copy';desktop.classList.remove('drop-ready');return;}
  if (desktopDropZone(e)) { e.preventDefault(); e.dataTransfer.dropEffect = e.shiftKey && dragKind(e)==='application/x-karrenta-file'?'move':'copy'; desktop.classList.add('drop-ready'); }
  else desktop.classList.remove('drop-ready');
});
document.addEventListener('dragleave', e => { if (!e.relatedTarget) desktop.classList.remove('drop-ready'); });
document.addEventListener('drop', e => {
  const kind = dragKind(e);
  if (!kind) return;
  document.body.classList.remove('app-dragging');
  desktop.classList.remove('drop-ready');$('#dock').classList.remove('kd-drop');
  if(kind==='application/x-karrenta-app'&&targetEl(e)?.closest('#dock')){e.preventDefault();const id=e.dataTransfer.getData(kind);if(apps[id]&&id!=='trash'){if(state.settings.pinnedApps.includes(id))toast('Уже в Dock');else{panelAction('pin:'+id);toast(apps[id].title+' теперь в Dock');}}if(overlay==='launcher')closeOverlay();return;}
  if (!desktopDropZone(e)) return;
  e.preventDefault();
  if (addToDesktop(kind, e.dataTransfer,e.shiftKey) && overlay === 'launcher') closeOverlay();
});
document.addEventListener('dragend', () => { document.body.classList.remove('app-dragging'); desktop.classList.remove('drop-ready'); $('#dock').classList.remove('kd-drop'); });
// Dock переезжает к любому краю: мышью за ручку, пальцем после удержания. Сам перенос и анимация — в panels.js.
initDockDrag({desktop,dock:$('#dock'),closeOverlay,locked:()=>state.settings.dockLocked===true,topInset:()=>Number.parseFloat(desktop.style.getPropertyValue('--work-top'))||8,menu:(kind,app,x,y)=>{setOverlay(null);showPanelMenu(kind,app,x,y);},place(patch){Object.assign(state.settings,patch);persist();applySettings();refresh('settings');}});
