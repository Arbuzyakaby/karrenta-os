import { agentSettings } from './agent-settings.js';
import { genieFrames } from './motion.js';
import { icon, appIcon, apps, esc } from './icons.js';
import { initApps, renderApp, bindApp, launchApp, cleanupApp, openFile } from './apps.js';
import { fitBounds, resizeBounds, elementBounds, workArea } from './window-geometry.js';
import { initWidgets, renderWidgetLayer, scheduleWidgets } from './widgets.js';
import { applyAppearance, appearanceDefaults } from './customization.js';
import { renderTopBar, renderDockBar, panelMenu, trayClock, initDockDrag } from './panels.js';
import { release } from './release.js';
import { migrateState } from './migrations.js';
import { createKNFS } from './knfs.js';
import { initControls, enhanceControls, autoFocus } from './ui-controls.js';
import { morph as patchContent } from './morph.js';
import { initTouch, isTextField } from './touch.js';

const $ = (s) => document.querySelector(s);
const desktop = $('#desktop');
const guestSession=new URLSearchParams(location.search).has('guest');
const storage=guestSession?sessionStorage:localStorage;
const STORAGE = guestSession?'karrenta-os-guest-v2':'karrenta-os-v1';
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
try { saved = JSON.parse(storage.getItem(STORAGE)); } catch { /* Use a fresh desktop if saved data is damaged. */ }
const state = migrateState(saved?.notes && saved?.files ? saved : structuredClone(initial));
state.settings = { ...initial.settings, ...state.settings };
state.windowLayout ||= {};
state.windowSpaces ||= {};
state.notifications ||= [];
state.workspace = Math.max(0,Math.min(2,state.workspace||0));
let storageWarning = false;
let persistedAgent=saved?.agent;
function persist() {
  try { const snapshot={...state};if(!agentSettings(state).saveHistory)snapshot.agent=persistedAgent;storage.setItem(STORAGE,JSON.stringify(snapshot));if(agentSettings(state).saveHistory)persistedAgent=state.agent?JSON.parse(JSON.stringify(state.agent)):undefined;storageWarning=false; return true; }
  catch { storageWarning=true; const el=$('#toast');if(el){el.textContent='Хранилище заполнено. Скачайте резервную копию в Настройках.';el.classList.add('visible');}return false; }
}
const windows = new Map();
const fs = createKNFS(state,{persist,changed(){for(const id of ['files','gallery','trash','notes'])refresh(id);renderDesktopShortcuts();}});
let z = 10;
let focused = null;
let overlay = null;
let previousFocus = null;
let toastTimer;
let shuttingDown = false;
function toast(message) {
  state.notifications.unshift({message,at:Date.now()});state.notifications=state.notifications.slice(0,30);persist();
  const el = $('#toast');
  el.innerHTML = `${icon('check')}<span>${esc(message)}</span>`;
  el.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('visible'), 3400);
}
// Ключ элемента внутри окна: путь по тегам, постоянным классам и номеру среди соседей того же тега.
// По нему после перерисовки находятся те же списки и панели, чтобы вернуть прокрутку, раскрытые блоки и фокус.
const VOLATILE_CLASS=/^(selected|active|open|busy|done|running|focused|current|on|checked|dragging|drop-target|is-.*)$/;
function nodeKey(node,root){
  const parts=[];
  for(let n=node;n&&n!==root;n=n.parentElement){
    let i=0;for(let s=n.previousElementSibling;s;s=s.previousElementSibling)if(s.tagName===n.tagName)i++;
    parts.push(n.tagName+'.'+[...n.classList].filter(c=>!VOLATILE_CLASS.test(c)).join('.')+(n.dataset.view?'@'+n.dataset.view:'')+':'+i);
  }
  return parts.reverse().join('>');
}
function captureView(el){
  const scrolls=[],opened=[];
  for(const node of el.querySelectorAll('*')){
    if(node.scrollTop||node.scrollLeft)scrolls.push({key:nodeKey(node,el),top:node.scrollTop,left:node.scrollLeft,bottom:node.scrollHeight-node.clientHeight-node.scrollTop<4});
    if(node.tagName==='DETAILS'&&node.open)opened.push(nodeKey(node,el));
  }
  const active=document.activeElement,focus=el.contains(active)&&active!==el?{key:nodeKey(active,el),start:active.selectionStart,end:active.selectionEnd,field:active.matches('textarea,input')}:null;
  return {top:el.scrollTop,left:el.scrollLeft,scrolls,opened,focus};
}
function restoreView(el,view){
  el.scrollTop=view.top;el.scrollLeft=view.left;
  if(view.scrolls.length||view.opened.length||view.focus){
    const byKey=new Map();for(const node of el.querySelectorAll('*'))byKey.set(nodeKey(node,el),node);
    for(const key of view.opened){const node=byKey.get(key);if(node?.tagName==='DETAILS')node.open=true;}
    for(const s of view.scrolls){const node=byKey.get(s.key);if(node){node.scrollTop=s.bottom&&s.top>0?node.scrollHeight:s.top;node.scrollLeft=s.left;}}
    const f=view.focus&&byKey.get(view.focus.key);
    if(f&&!f.disabled&&document.activeElement!==f&&(view.focus.field||!document.activeElement||document.activeElement===document.body||!el.contains(document.activeElement))){f.focus({preventScroll:true});if(view.focus.field)try{f.setSelectionRange(view.focus.start,view.focus.end);}catch{}}
  }
}
function refresh(id) {
  const win=windows.get(id),el = win?.el.querySelector('.app-content');
  if (!el) return;
  // Скрытые окна не перерисовываются впустую: они обновятся, когда снова станут видимыми.
  if((win.minimized&&!win.el.classList.contains('minimizing'))||win.workspace!==state.workspace){win.dirty=true;return;}
  win.dirty=false;
  const view=captureView(el),log=el.querySelector('.agent-log');
  const logState=log?{top:log.scrollTop,follow:agentSettings(state).autoScroll&&log.scrollHeight-log.clientHeight-log.scrollTop<80}:null;
  const viewName=el.querySelector('[data-view]')?.dataset.view;
  // Обновление на месте: поле в фокусе остаётся тем же элементом, и экранная клавиатура не закрывается.
  try { patchContent(el, renderApp(id)); } catch { el.innerHTML = renderApp(id); }
  bindApp(id, el);
  enhanceControls(el);
  restoreView(el,view);
  const nextLog=el.querySelector('.agent-log');if(nextLog&&logState)nextLog.scrollTop=logState.follow?nextLog.scrollHeight:logState.top;
  // Смена раздела внутри приложения получает короткий мягкий переход.
  const pane=el.querySelector('[data-view]');
  if(viewName&&pane&&viewName!==pane.dataset.view){pane.scrollTop=0;animate(pane,[{opacity:0,transform:'translateY(6px)'},{opacity:1,transform:'none'}],220);}
}
function flushDirty(){windows.forEach((w,id)=>{if(w.dirty&&!w.minimized&&w.workspace===state.workspace)refresh(id);});}
function applySettings() {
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
function renderDesktopShortcuts(){
  const appIds=state.settings.desktopApps.filter(id=>apps[id]);
  const files=(state.settings.desktopFiles||[]).map(id=>state.files.find(f=>f.id===id&&!f.deleted)).filter(Boolean);
  const appItems=appIds.map(id=>`<div class="desktop-shortcut-wrap"><button data-open="${id}" class="desktop-shortcut" aria-label="Открыть ${apps[id].title}">${appIcon(id)}<span>${apps[id].title}</span></button><button class="shortcut-remove" data-remove-shortcut="app:${id}" aria-label="Убрать ${apps[id].title} с рабочего стола">×</button></div>`);
  const fileItems=files.map(f=>`<div class="desktop-shortcut-wrap"><button data-open-file="${esc(f.id)}" class="desktop-shortcut file-shortcut" aria-label="Открыть ${esc(f.name)}"><span class="app-icon files file-shortcut-icon">${icon(f.type==='folder'?'folder':f.type==='image'||f.type==='art'?'photo':'file')}</span><span>${esc(f.name)}</span></button><button class="shortcut-remove" data-remove-shortcut="file:${esc(f.id)}" aria-label="Убрать ${esc(f.name)} с рабочего стола">×</button></div>`);
  $('#desktop-shortcuts').innerHTML=[...appItems,...fileItems].join('');
}
function renderDesktopWidgets(){scheduleWidgets();}
const EASE_OUT='cubic-bezier(.22,1,.36,1)';
function animate(el,keyframes,duration=160,easing=EASE_OUT){if(state.settings.motion&&!matchMedia('(prefers-reduced-motion: reduce)').matches)return el.animate(keyframes,{duration,easing});}
function switchWorkspace(index) {
  const changed=index!==state.workspace,previous=state.workspace;
  state.workspace=Math.max(0,Math.min(2,index));
  windows.forEach(w=>w.el.classList.toggle('workspace-hidden',w.workspace!==state.workspace));
  flushDirty();
  if(changed){const dir=index>previous?1:-1;windows.forEach(w=>{if(w.workspace===state.workspace&&!w.minimized)animate(w.el,[{opacity:0,transform:`translateX(${dir*28}px)`},{opacity:1,transform:'none'}],280);});}
  const visible=[...windows.entries()].filter(([,w])=>w.workspace===state.workspace&&!w.minimized).sort((a,b)=>Number(a[1].el.style.zIndex)-Number(b[1].el.style.zIndex));
  focused=visible.at(-1)?.[0]||null;
  windows.forEach((w,id)=>w.el.classList.toggle('active',id===focused));
  persist();renderDock();renderMenubar();closeOverlay();
}
function focusWindow(id) {
  const win = windows.get(id);
  if (!win) return;
  if(win.workspace!==state.workspace)switchWorkspace(win.workspace);
  const wasMinimized=win.minimized;
  win.effect?.cancel();win.el.classList.remove('minimizing');
  focused = id;
  win.minimized = false;
  win.el.classList.remove('minimized');
  if(win.dirty)refresh(id);
  if(wasMinimized)win.effect=genie(win,id,true);
  win.el.style.zIndex = ++z;
  windows.forEach((w, name) => w.el.classList.toggle('active', name === id));
  renderDock();
  renderMenubar();
}
const preferred = {
  files: [900, 620], notes: [700, 560], browser: [1050, 680], gallery: [790, 550],
  settings: [760, 550], music: [660, 480], calendar: [1020, 650], calculator: [325, 475], agent: [900, 680],
  terminal: [720, 460], trash: [620, 450], about: [530, 460],
  tasks:[640,620],focus:[580,650],paint:[820,620],windows:[780,650],
};
function minimumSize(id) { return { width: id === 'calculator' ? 290 : 320, height: id === 'calculator' ? 360 : 300 }; }
function viewportSize() {
  const viewport={width:innerWidth,height:innerHeight,touch:matchMedia('(hover:none)').matches};
  viewport.area=workArea(viewport,state.settings,$('#dock').getBoundingClientRect());return viewport;
}
function updateWorkArea() {
  const vp=viewportSize(),a=vp.area;
  const dock=$('#dock');if(innerWidth>=700&&state.settings.dockPosition!=='bottom')dock.scrollLeft=0;else dock.scrollTop=0;
  for(const [key,value] of Object.entries({left:a.left,top:a.top,right:innerWidth-a.right,bottom:innerHeight-a.bottom,width:a.width,height:a.height}))desktop.style.setProperty('--work-'+key,value+'px');
  windows.forEach((w,id)=>{w.effect?.cancel();w.effect=null;if(w.minimized){w.el.classList.add('minimized');w.el.classList.remove('minimizing');}if(w.snap&&!w.maximized)setBounds(w.el,snapBounds(w.snap));else if(!w.maximized)setBounds(w.el,fitBounds(readBounds(w.el),vp,minimumSize(id)));});
}
function readBounds(el) { return elementBounds(el); }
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
      let frame = 0, last = null; const vp = viewportSize(), min = minimumSize(id);
      const apply = () => { frame = 0; if (last) setBounds(win.el, resizeBounds(rect, edge, last.clientX - x, last.clientY - y, vp, min)); };
      const move = e => { last = e; if (!frame) frame = requestAnimationFrame(apply); };
      const finish = () => {
        cancelAnimationFrame(frame); apply(); controller.abort(); win.el.classList.remove('resizing'); desktop.classList.remove('is-resizing');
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
  setBounds(el,fitBounds(!small&&state.windowLayout[id]?state.windowLayout[id]:{left,top,width:w,height:h},viewportSize(),minimumSize(id)));
  el.innerHTML = `<div class="window-titlebar"><div class="window-app-label">${icon(apps[id].icon)}<span>${apps[id].title}</span></div><div class="window-controls"><button data-window="arrange" aria-label="Расположение окна" title="Расположение окна">${icon('layout')}</button><button data-window="minimize" aria-label="Свернуть">${icon('minus')}</button><button data-window="maximize" aria-label="Развернуть">${icon('maximize')}</button><button data-window="close" class="close-window" aria-label="Закрыть">${icon('close')}</button></div></div><div class="app-content"></div><div class="resize-handle" aria-hidden="true"></div>`;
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
  const win = { el, minimized: false, maximized: false, restore: null, workspace:state.windowSpaces[id]??state.workspace };
  windows.set(id, win);
  state.windowSpaces[id]=win.workspace;
  state.openApps=[...windows.keys()];persist();
  el.addEventListener('pointerdown', () => { el.style.animation = 'none'; if (focused !== id) focusWindow(id); });
  el.querySelectorAll('[data-window]').forEach(button => button.addEventListener('click', () => {
    if (button.dataset.window === 'close') closeWindow(id);
    if (button.dataset.window === 'minimize') minimizeWindow(id);
    if (button.dataset.window === 'maximize') maximizeWindow(id);
    if (button.dataset.window === 'arrange') showArrange(id);
  }));
  const titlebar = el.querySelector('.window-titlebar');
  titlebar.addEventListener('dblclick', event => { if (!event.target.closest('button')) maximizeWindow(id); });
  titlebar.addEventListener('pointerdown', event => {
    if (event.target.closest('button') || win.maximized || innerWidth < 700) return;
    event.preventDefault();
    el.style.animation = 'none';
    const x = event.clientX, y = event.clientY, rect = readBounds(el);
    titlebar.setPointerCapture(event.pointerId);
    // Перемещение раз в кадр: события указателя приходят чаще, чем экран успевает перерисоваться.
    let frame=0,last=null;const vp=viewportSize(),min=minimumSize(id);el.classList.add('dragging');desktop.classList.add('is-dragging');
    const move = e => {
      last=e;if(frame)return;
      frame=requestAnimationFrame(()=>{frame=0;win.snap=null;setBounds(el,fitBounds({...rect,left:rect.left+last.clientX-x,top:rect.top+last.clientY-y},vp,min));showSnapPreview(last.clientX,last.clientY);});
    };
    titlebar.addEventListener('pointermove', move);
    const finish=e=>{cancelAnimationFrame(frame);frame=0;el.classList.remove('dragging');desktop.classList.remove('is-dragging');if(last)setBounds(el,fitBounds({...rect,left:rect.left+last.clientX-x,top:rect.top+last.clientY-y},vp,min));titlebar.removeEventListener('pointermove',move);titlebar.removeEventListener('pointerup',finish);titlebar.removeEventListener('pointercancel',cancel);$('#snap-preview')?.remove();const side=snapTarget(e.clientX,e.clientY);if(side)snapWindow(id,side);else rememberWindow(id);};
    const cancel=()=>{cancelAnimationFrame(frame);el.classList.remove('dragging');desktop.classList.remove('is-dragging');titlebar.removeEventListener('pointermove',move);titlebar.removeEventListener('pointerup',finish);titlebar.removeEventListener('pointercancel',cancel);$('#snap-preview')?.remove();};
    titlebar.addEventListener('pointerup',finish);titlebar.addEventListener('pointercancel',cancel);
  });
  bindResize(id, win);
  refresh(id);
  focusWindow(id);
  if (small) maximizeWindow(id);
  animate(el,[{opacity:0,transform:'translateY(10px)'},{opacity:1,transform:'none'}],260);
}
function closeWindow(id) {
  const win = windows.get(id);
  if (!win) return;
  cleanupApp(id);
  win.effect?.cancel();win.el.classList.add('closing');win.el.style.pointerEvents='none';const fade=animate(win.el,[{opacity:1,transform:'none'},{opacity:0,transform:'translateY(6px)'}],150,'cubic-bezier(.4,0,1,1)');if(fade){fade.finished.then(()=>win.el.remove(),()=>win.el.remove());setTimeout(()=>win.el.remove(),400);}else win.el.remove();
  windows.delete(id);
  state.openApps=[...windows.keys()];persist();
  if (focused === id) focused = [...windows.keys()].filter(k => !windows.get(k).minimized&&windows.get(k).workspace===state.workspace).at(-1) || null;
  if (focused) focusWindow(focused);
  renderDock();
  renderMenubar();
}
// Эффект «лампы джина»: окно сужается в горлышко и уходит в значок панели. При разворачивании проигрывается в обратную сторону.
function dockTarget(id) {
  const icon = document.querySelector(`#dock [data-open="${id}"] .app-icon`) || document.querySelector('#dock .kd-launcher') || desktop;
  const r = icon.getBoundingClientRect();
  return { x: Math.max(8,Math.min(innerWidth-8,r.left+r.width/2)), y:Math.max(48,Math.min(innerHeight-8,r.top+r.height/2)) };
}
function genie(win, id, restoring) {
  if (!state.settings.motion || matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  const target=dockTarget(id),side=innerWidth<700?'bottom':state.settings.dockPosition||'bottom';
  const frames=genieFrames(win.el.getBoundingClientRect(),target,side,restoring);
  const effect=win.el.animate(frames,{duration:480,easing:restoring?'cubic-bezier(.16,1,.3,1)':'cubic-bezier(.55,0,.8,.4)',fill:'forwards'});
  if(restoring)effect.finished.then(()=>{effect.cancel();if(win.effect===effect)win.effect=null;},()=>{});
  return effect;
}
function minimizeWindow(id) {
  const win = windows.get(id);
  win.minimized = true;
  win.el.classList.add('minimizing');
  win.effect=genie(win,id,false);
  if(win.effect)win.effect.finished.then(()=>{if(win.minimized)win.el.classList.add('minimized');win.el.classList.remove('minimizing');},()=>{});
  else {win.el.classList.add('minimized');win.el.classList.remove('minimizing');}
  focused = [...windows.keys()].filter(k => !windows.get(k).minimized&&windows.get(k).workspace===state.workspace).at(-1) || null;
  if (focused) focusWindow(focused);
  renderDock();
  renderMenubar();
}
function maximizeWindow(id) {
  const win = windows.get(id);
  win.effect?.cancel();win.effect=null;win.maximized = !win.maximized;morph(win.el);
  win.el.classList.toggle('maximized', win.maximized);
  const button = win.el.querySelector('[data-window="maximize"]');
  button.innerHTML = icon(win.maximized ? 'restore' : 'maximize');
  button.setAttribute('aria-label', win.maximized ? 'Восстановить размер' : 'Развернуть');
}
// Короткий переход размеров при разворачивании и привязке окна.
function morph(el){if(!state.settings.motion||matchMedia('(prefers-reduced-motion: reduce)').matches)return;el.classList.add('morphing');clearTimeout(el.morphTimer);el.morphTimer=setTimeout(()=>el.classList.remove('morphing'),340);}
function snapTarget(x,y){const a=viewportSize().area;return y<a.top+8?'maximize':x<a.left+16?'left':x>a.right-16?'right':null;}
function snapBounds(side){const a=viewportSize().area,width=Math.floor((a.width-8)/2);return {left:side==='right'?a.left+width+8:a.left,top:a.top,width,height:a.height};}
function showSnapPreview(x,y){const side=snapTarget(x,y);if(!side){$('#snap-preview')?.remove();return;}let el=$('#snap-preview');if(!el){el=document.createElement('div');el.id='snap-preview';el.className='snap-preview';desktop.append(el);}setBounds(el,side==='maximize'?viewportSize().area:snapBounds(side));}
function snapWindow(id,side){
  const win=windows.get(id);if(!win)return;
  if(side==='maximize'){if(!win.maximized)maximizeWindow(id);closeOverlay();return;}
  if(win.maximized)maximizeWindow(id);
  win.snap=side==='restore'?null:side;
  if(side==='restore'){morph(win.el);if(win.restore)setBounds(win.el,fitBounds(win.restore,viewportSize(),minimumSize(id)));win.restore=null;}
  else {win.restore ||= readBounds(win.el);morph(win.el);setBounds(win.el,fitBounds(snapBounds(side),viewportSize(),minimumSize(id)));}
  rememberWindow(id);closeOverlay();
}
function showArrange(id){showOverlay('arrange',`<div class="popup-title"><h2>${esc(apps[id].title)}</h2><span class="small-muted">Расположение</span></div><div class="arrange-options">${[['left','Левая половина'],['right','Правая половина'],['maximize','На весь экран'],['restore','Обычный размер']].map(([key,label])=>`<button data-arrange="${key}" data-app="${id}"><span class="arrange-diagram ${key}"><i></i></span>${label}</button>`).join('')}</div><p class="small-muted">Переместить на рабочий стол</p><div class="workspace-targets">${[0,1,2].map(n=>`<button data-move-workspace="${n}" data-app="${id}" class="${windows.get(id).workspace===n?'selected':''}">${n+1}<span>${['Личное','Работа','Идеи'][n]}</span></button>`).join('')}</div>`,'arrange-popup');}
function showOverview(){showOverlay('overview',`<div class="popup-title"><h2>Открытые окна</h2><span class="small-muted">${windows.size} приложений</span></div><div class="overview-grid">${[...windows.entries()].map(([id,w])=>`<button data-restore-window="${id}" class="overview-window"><span class="overview-preview">${appIcon(id)}<span>${w.minimized?'Свёрнуто':w.el.dataset.size||''}</span></span><b>${apps[id].title}</b><small>${['Личное','Работа','Идеи'][w.workspace]} · стол ${w.workspace+1}</small></button>`).join('')||'<p class="empty-message">Пока нет открытых окон</p>'}</div>`,'overview-popup');}
function renderMenubar() {
  const spaceCounts=[0,1,2].map(n=>[...windows.values()].filter(w=>w.workspace===n).length);
  $('#menubar').innerHTML = renderTopBar({settings:state.settings,focused,workspace:state.workspace,spaceCounts});
  updateClock();
}
function renderDock() {
  $('#dock').innerHTML = renderDockBar({settings:state.settings,windows,focused});
}
// Меню панелей по правой кнопке или удержанию: одно и то же для верхней панели и Dock.
let panelMenuAt=null;
function showPanelMenu(kind,app,x,y){
  panelMenuAt={kind,app,x,y};
  const w=app&&windows.get(app);
  if(!showOverlay('panel-menu',panelMenu(kind,{settings:state.settings,app,running:Boolean(w),minimized:w?.minimized}),'context-popup panel-popup'))return;
  const el=$('.panel-popup');if(!el)return;
  const r=el.getBoundingClientRect();
  el.style.left=Math.max(8,Math.min(x,innerWidth-r.width-8))+'px';
  el.style.top=Math.max(8,Math.min(y,innerHeight-r.height-8))+'px';
}
const PANEL_KEYS={bar:['barStyle','barSize','barCenter','barClock','barSeconds','barAutoHide','barShowBrand','barShowApp','barShowSearch','barShowControls','barShowNotifications','menuOpacity','panelMaterial'],dock:['dockStyle','dockSize','dockAlign','dockAutoHide','dockMagnify','dockPosition','dockOpacity','dockSpacing','dockRadius','dockIndicator','dockPinned','dockLauncher','dockTrash','dockRecent','dockLabels','pinnedApps','panelMaterial']};
function panelAction(action){
  const [cmd,rest='']=action.split(/:(.*)/s),[key,value]=rest.split('='),s=state.settings;
  if(cmd==='open'){closeOverlay();openApp(key);return;}
  if(cmd==='minimize'){closeOverlay();minimizeWindow(key);return;}
  if(cmd==='close'){closeOverlay();closeWindow(key);return;}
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
function updateClock() {
  const now = new Date();
  const zone=state.settings.clockZone==='local'?undefined:state.settings.clockZone||'Europe/Minsk';
  const time = now.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone:zone,hour12:state.settings.clockFormat==='12' });
  $('#desktop-clock').textContent = time;
  $('#desktop-date').textContent = now.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', timeZone:zone });
  if ($('#tray-time')) $('#tray-time').textContent = trayClock(now,innerWidth<700?{...state.settings,barClock:'time',barSeconds:false}:state.settings);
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
function showLauncher(searchMode = false) {
  showOverlay('launcher', `<div class="launcher-heading"><div><span class="brand-symbol">k.</span><h2>Ваше пространство</h2></div><span class="version-badge">KarrentaOS ${release.version}</span></div><div class="launcher-search">${icon('search')}<input id="launcher-search" placeholder="Приложения, заметки, файлы…" aria-label="Поиск по KarrentaOS"><kbd>Esc</kbd></div><div id="launcher-grid" class="launcher-grid">${launcher()}</div><div class="launcher-footer"><div class="user-info"><span class="avatar">${esc(state.settings.name[0] || 'Г')}</span><span>${esc(state.settings.name)}<small>Личная учётная запись</small></span></div><div><button data-shell="lock" aria-label="Заблокировать">${icon('lock')}</button><button data-shell="power" aria-label="Питание">${icon('power')}</button></div></div>`, 'launcher-popup');
  autoFocus($('#launcher-search'));
  $('#launcher-search')?.addEventListener('input', e => { $('#launcher-grid').innerHTML = launcher(e.target.value); });
}
function showControls() {
  showOverlay('controls', `<div class="popup-title"><h2>Центр управления</h2><button data-open="settings" aria-label="Настройки">${icon('settings')}</button></div><div class="control-tiles"><button data-setting-toggle="wifi" class="control-tile ${state.settings.wifi ? 'on' : ''}">${icon('wifi')}<span>Wi-Fi<small>${state.settings.wifi ? 'Karrenta Network' : 'Выключен'}</small></span></button><button data-setting-toggle="bluetooth" class="control-tile ${state.settings.bluetooth ? 'on' : ''}">${icon('bluetooth')}<span>Bluetooth<small>${state.settings.bluetooth ? 'Включён' : 'Выключен'}</small></span></button><button data-setting-toggle="dnd" class="control-tile ${state.settings.dnd ? 'on' : ''}">${icon('moon')}<span>Не беспокоить<small>${state.settings.dnd ? 'Включено' : 'Выключено'}</small></span></button><button data-setting-toggle="dark" class="control-tile ${state.settings.dark ? 'on' : ''}">${icon('desktop')}<span>Оформление<small>${state.settings.dark ? 'Тёмное' : 'Светлое'}</small></span></button></div><label class="slider-label">${icon('sun')}<span>Яркость</span><input data-system-range="brightness" type="range" min="45" max="100" value="${state.settings.brightness}" aria-label="Яркость"></label><label class="slider-label">${icon('volume')}<span>Громкость</span><input data-system-range="volume" type="range" min="0" max="100" value="${state.settings.volume}" aria-label="Громкость"></label><div class="control-footer">${icon('battery')}<span>Питание подключено</span><strong>100%</strong></div><p class="control-note">Настройки виртуального рабочего стола</p>`, 'controls-popup');
}
function showSystem() {
  showOverlay('system', `<div class="system-menu"><div class="system-brand"><span class="brand-symbol">k.</span><b>KarrentaOS</b></div><button data-open="about">${icon('info')}О KarrentaOS<span>${release.version}</span></button><button data-open="settings">${icon('settings')}Системные настройки</button><hr><button data-shell="showdesktop">${icon('desktop')}Показать рабочий стол</button><button data-shell="guest">${icon('leaf')}Гостевой сеанс</button><button data-shell="lock">${icon('lock')}Заблокировать</button><button data-shell="restart">${icon('refresh')}Перезагрузить</button><button data-shell="power">${icon('power')}Выключить</button></div>`, 'system-popup');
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
  el.querySelector('[data-unlock]').focus({preventScroll:true});
}
function showCalendarPopup() {
  showOverlay('calendar', `<div class="popup-title"><h2>Сегодня</h2><button data-open="calendar" aria-label="Открыть календарь">${icon('external')}</button></div><div class="today-date">${new Date().toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', weekday: 'long', timeZone: 'Europe/Minsk' })}</div><p class="quiet-message">Хороший день, чтобы начать что-то своё.</p><button class="soft-button" data-open="calendar">Открыть календарь ${icon('chevron')}</button>`, 'calendar-popup');
}
function showNotifications() {
  showOverlay('notifications', `<div class="popup-title"><h2>Уведомления</h2><span class="small-muted">${state.notifications.length}</span></div><div class="notification-history">${state.notifications.length?state.notifications.map(n=>`<article class="notification-card">${icon('check')}<div><p>${esc(n.message)}</p><small>${new Date(n.at).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})}</small></div></article>`).join(''):'<div class="app-empty">'+icon('bell')+'<h2>Всё спокойно</h2><p>Здесь появятся события KarrentaOS.</p></div>'}</div>`, 'notifications-popup');
}
function contextMenu(event) {
  const panel=event.target.closest('#dock, #menubar'),dockApp=event.target.closest('[data-dock-app]')?.dataset.dockApp;
  if(panel){event.preventDefault();overlay=null;showPanelMenu(panel.id==='menubar'?'bar':dockApp?'app':'dock',dockApp,event.clientX,event.clientY);return;}
  if (event.target.closest('.window, .popup, .lock-screen')) return;
  event.preventDefault();
  showOverlay('context', `<div class="system-menu"><button data-open="notes">${icon('note')}Новая заметка</button><button data-w-action="gallery">${icon('layout')}Добавить виджет</button><button data-w-action="edit">${icon('edit')}Изменить виджеты</button><button data-open="files">${icon('folder')}Открыть файлы</button><hr><button data-open="settings">${icon('photo')}Изменить обои</button><button data-shell="showdesktop">${icon('desktop')}Показать рабочий стол</button><button data-shell="fullscreen">${icon('maximize')}Полный экран</button></div>`, 'context-popup');
  const el = $('.context-popup');
  if (el) { el.style.left = Math.min(event.clientX, innerWidth - 250) + 'px'; el.style.top = Math.min(event.clientY, innerHeight - 245) + 'px'; }
}
document.addEventListener('click', e => {
  const panel=e.target.closest('[data-panel]');if(panel){if(!panel.disabled)panelAction(panel.dataset.panel);return;}
  const workspace=e.target.closest('[data-workspace]');if(workspace){switchWorkspace(Number(workspace.dataset.workspace));return;}
  const arrange=e.target.closest('[data-arrange]');if(arrange){snapWindow(arrange.dataset.app,arrange.dataset.arrange);return;}
  const move=e.target.closest('[data-move-workspace]');if(move){const w=windows.get(move.dataset.app);if(w){w.workspace=Number(move.dataset.moveWorkspace);state.windowSpaces[move.dataset.app]=w.workspace;switchWorkspace(state.workspace);}return;}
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
    if (open.closest('#dock') && windows.has(id) && focused === id && !windows.get(id).minimized) minimizeWindow(id);
    else openApp(id,open.dataset.noteWindows?{noteId:open.dataset.noteWindows}:{});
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
  if (toggle) { state.settings[toggle] = !state.settings[toggle]; if (toggle === 'dark') state.settings.theme = state.settings.dark ? 'dark' : 'light'; persist(); applySettings(); overlay = null; showControls(); refresh('settings'); }
});
document.addEventListener('input', e => {
  const key = e.target.dataset.systemRange;
  if (key) { state.settings[key] = Number(e.target.value); persist(); applySettings(); }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeOverlay();
  if ((e.ctrlKey || e.metaKey) && e.code === 'Space') { e.preventDefault(); showLauncher(true); }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && focused === 'notes') { e.preventDefault(); if(persist())toast('Заметка сохранена'); }
  if(e.altKey&&!e.ctrlKey&&['Digit1','Digit2','Digit3'].includes(e.code)){e.preventDefault();switchWorkspace(Number(e.code.slice(-1))-1);}
  if(e.altKey&&e.shiftKey&&focused&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();snapWindow(focused,e.key==='ArrowLeft'?'left':'right');}
  if(e.ctrlKey&&e.altKey&&e.code==='KeyO'){e.preventDefault();showOverview();}
  if(e.key==='Enter'&&shuttingDown)document.querySelector('[data-unlock]')?.click();
});
document.addEventListener('contextmenu', contextMenu);
// Пока открыта экранная клавиатура, экран лишь кажется меньше: окна не подгоняются, чтобы они не прыгали.
window.addEventListener('resize',()=>{if(desktop.classList.contains('keyboard-open')||(desktop.dataset.touch==='true'&&isTextField(document.activeElement)))return;updateWorkArea();});


initApps({ state, fs, isSaved:()=>!storageWarning, clearAgentHistory(){state.agent={chats:[],active:'',model:''};persistedAgent=structuredClone(state.agent);persist();}, persist, toast, open: openApp, refresh, applySettings, close: closeWindow, windowsInfo:()=>[...windows.entries()].map(([id,w])=>({app:id,title:apps[id].title,workspace:w.workspace+1,minimized:w.minimized,maximized:w.maximized,focused:id===focused})), icon, appIcon, widgets:renderDesktopWidgets, desktop:renderDesktopShortcuts });
document.querySelectorAll('[data-release-version]').forEach(el=>el.textContent=release.version);
applySettings();
initWidgets({state,persist,toast,open:openApp,refresh,fs});
initControls(desktop);
initTouch({desktop,focused:()=>focused&&!windows.get(focused)?.minimized?focused:null,minimize:minimizeWindow,overview:showOverview,workspace:()=>state.workspace,switchWorkspace,controls:()=>{overlay=null;showControls();},closeOverlay});
try{matchMedia('(prefers-color-scheme: dark)').addEventListener('change',()=>{if(state.settings.theme==='auto')applySettings();});}catch{}
renderDock();
setInterval(updateClock, 1000);
const previousApps=Array.isArray(state.openApps)?state.openApps.filter(id=>apps[id]):['files'];
const previousWorkspace=state.workspace;
for(const id of previousApps)openApp(id);
switchWorkspace(previousWorkspace);

// Перетаскивание приложений из Пуска и файлов на рабочий стол.
const DROP_TYPES = ['application/x-karrenta-app', 'application/x-karrenta-file'];
const dragKind = e => [...(e.dataTransfer?.types || [])].find(type => DROP_TYPES.includes(type));
const desktopDropZone = e => dragKind(e) && e.target.closest?.('#workspace') && !e.target.closest('.window, #dock, #menubar, #overlays');
function addToDesktop(kind, data) {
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
initDockDrag({desktop,dock:$('#dock'),closeOverlay,barBottom:()=>Number.parseFloat(desktop.style.getPropertyValue('--work-top'))||48,menu:(kind,app,x,y)=>{overlay=null;showPanelMenu(kind,app,x,y);},place(patch){Object.assign(state.settings,patch);persist();applySettings();refresh('settings');}});
