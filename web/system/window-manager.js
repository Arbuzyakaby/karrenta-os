import { state, persist, $, desktop } from './state.js';
import { refresh } from './render.js';
import { renderDock, renderMenubar } from './desktop.js';
import { closeOverlay, shuttingDown, showArrange } from './overlays.js';
import { workArea, fitBounds, elementBounds, resizeBounds } from './geometry.js';
import { apps, icon } from '../ui/icons.js';
import { launchApp, cleanupApp } from '../apps/index.js';
import { useWindow, forgetWindow } from '../apps/shared.js';
import { genieFrames } from './motion.js';
import { appOf, windowsOf, nextWindowId, windowNumber, MULTI, MAX_WINDOWS } from './instances.js';
import { viewWidth, viewHeight, point, rect as screenRect } from './scale.js';

// Окна по их id: у большинства приложений id окна совпадает с id приложения, у Блокнота и Файлов бывают «notes~2».
export const windows = new Map();
let z = 10;
export let focused = null;
const EASE_OUT='cubic-bezier(.22,1,.36,1)';
export function animate(el,keyframes,duration=160,easing=EASE_OUT){if(state.settings.motion&&!matchMedia('(prefers-reduced-motion: reduce)').matches)return el.animate(keyframes,{duration,easing});}
export function focusWindow(id) {
  const win = windows.get(id);
  if (!win) return;
  useWindow(id);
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
  tasks:[640,620],focus:[580,650],paint:[820,620],windows:[460,640],
};
function minimumSize(id) { const app=appOf(id); return { width: app === 'calculator' ? 290 : app === 'windows' ? 340 : 320, height: app === 'calculator' ? 360 : app === 'windows' ? 440 : 300 }; }
function viewportSize() {
  const viewport={width:viewWidth(),height:viewHeight(),touch:matchMedia('(hover:none)').matches};
  viewport.area=workArea(viewport,state.settings,screenRect($('#dock')));return viewport;
}
export function updateWorkArea() {
  const vp=viewportSize(),a=vp.area;
  const dock=$('#dock');if(innerWidth>=700&&state.settings.dockPosition!=='bottom')dock.scrollLeft=0;else dock.scrollTop=0;
  for(const [key,value] of Object.entries({left:a.left,top:a.top,right:vp.width-a.right,bottom:vp.height-a.bottom,width:a.width,height:a.height}))desktop.style.setProperty('--work-'+key,value+'px');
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
      const { x, y } = point(event);
      const controller = new AbortController();
      const signal = controller.signal;
      handle.setPointerCapture(event.pointerId);
      win.el.classList.add('resizing'); desktop.classList.add('is-resizing');
      desktop.style.setProperty('--resize-cursor', getComputedStyle(handle).cursor);
      let frame = 0, last = null; const vp = viewportSize(), min = minimumSize(id);
      const apply = () => { frame = 0; if (last) { const p = point(last); setBounds(win.el, resizeBounds(rect, edge, p.x - x, p.y - y, vp, min)); } };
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
// Окно приложения, которое было активным последним (оно выше остальных).
export function latestWindow(app) {
  return windowsOf(app, windows.keys()).sort((a, b) => Number(windows.get(a).el.style.zIndex) - Number(windows.get(b).el.style.zIndex)).at(-1) || null;
}
let notify = () => {};
export function setWindowNotice(fn) { notify = fn; }
// Какое окно открыть: заданное (при восстановлении), новое (params.newWindow у Блокнота и Файлов) или уже открытое.
function targetWindow(app, params) {
  if (params.winId && appOf(params.winId) === app && (params.winId === app || MULTI.has(app))) return params.winId;
  const latest = latestWindow(app);
  if (!latest) return app;
  if (!params.newWindow || !MULTI.has(app)) return latest;
  const next = nextWindowId(app, windows.keys());
  if (!next) notify(`Можно открыть не больше ${MAX_WINDOWS} окон «${apps[app].title}»`);
  return next || latest;
}
export function openApp(app, params = {}) {
  if (!apps[app] || shuttingDown) return null;
  closeOverlay();
  const id = targetWindow(app, params), fresh = !windows.has(id);
  useWindow(id, fresh);
  launchApp(app, params);
  if (!fresh) { if (Object.keys(params).length) refresh(id); focusWindow(id); return id; }
  const el = document.createElement('section');
  const [width, height] = preferred[app];
  const n = windowNumber(id);
  el.className = `window glass window-${app}`;
  el.dataset.app = app;
  el.dataset.win = id;
  el.setAttribute('aria-label', apps[app].title + (n > 1 ? ' ' + n : ''));
  const vw = viewWidth(), vh = viewHeight(), small = innerWidth < 700;
  const w = Math.min(width, vw - 40);
  const h = Math.min(height, vh - (app === 'files' && !small ? 285 : 160));
  const offset = windows.size * 26;
  const left = app === 'files' ? Math.max(185, vw * .205) : app === 'notes' ? Math.min(vw - w - 45, vw * .67) : (vw - w) / 2 + (offset % 70);
  const top = app === 'files' ? Math.max(120, vh * .195) : app === 'notes' ? Math.max(200, vh * .35) : Math.max(65, (vh - h) / 2 - 15 + (offset % 55));
  el.style.cssText = `width:${w}px;height:${h}px;left:${Math.max(10, Math.min(left, vw - w - 10))}px;top:${Math.min(top, vh - h - 105)}px;z-index:${++z}`;
  // Второе и следующие окна без своей раскладки встают каскадом от окна, открытого последним.
  const base = windows.get(latestWindow(app)), from = base && elementBounds(base.el);
  const layout = state.windowLayout[id] || (id !== app && from ? { ...from, left: from.left + 32, top: from.top + 32 } : null);
  setBounds(el,fitBounds(!small&&layout?layout:{left,top,width:w,height:h},viewportSize(),minimumSize(id)));
  el.innerHTML = `<div class="window-titlebar"><div class="window-app-label">${icon(apps[app].icon)}<span>${apps[app].title}</span>${n > 1 ? `<small class="window-number" aria-hidden="true">${n}</small>` : ''}</div><div class="window-controls"><button data-window="arrange" aria-label="Расположение окна" title="Расположение окна">${icon('layout')}</button><button data-window="minimize" aria-label="Свернуть">${icon('minus')}</button><button data-window="maximize" aria-label="Развернуть">${icon('maximize')}</button><button data-window="close" class="close-window" aria-label="Закрыть">${icon('close')}</button></div></div><div class="app-content"></div><div class="resize-handle" aria-hidden="true"></div>`;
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
  const win = { el, app, minimized: false, maximized: false, restore: null };
  windows.set(id, win);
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
    const { x, y } = point(event), rect = readBounds(el);
    titlebar.setPointerCapture(event.pointerId);
    // Перемещение раз в кадр: события указателя приходят чаще, чем экран успевает перерисоваться.
    let frame=0,last=null;const vp=viewportSize(),min=minimumSize(id);el.classList.add('dragging');desktop.classList.add('is-dragging');
    const place = e => { const p = point(e); setBounds(el,fitBounds({...rect,left:rect.left+p.x-x,top:rect.top+p.y-y},vp,min)); return p; };
    const move = e => {
      last=e;if(frame)return;
      frame=requestAnimationFrame(()=>{frame=0;win.snap=null;const p=place(last);showSnapPreview(p.x,p.y);});
    };
    titlebar.addEventListener('pointermove', move);
    const finish=e=>{cancelAnimationFrame(frame);frame=0;el.classList.remove('dragging');desktop.classList.remove('is-dragging');if(last)place(last);titlebar.removeEventListener('pointermove',move);titlebar.removeEventListener('pointerup',finish);titlebar.removeEventListener('pointercancel',cancel);$('#snap-preview')?.remove();const end=point(e),side=snapTarget(end.x,end.y);if(side)snapWindow(id,side);else rememberWindow(id);};
    const cancel=()=>{cancelAnimationFrame(frame);el.classList.remove('dragging');desktop.classList.remove('is-dragging');titlebar.removeEventListener('pointermove',move);titlebar.removeEventListener('pointerup',finish);titlebar.removeEventListener('pointercancel',cancel);$('#snap-preview')?.remove();};
    titlebar.addEventListener('pointerup',finish);titlebar.addEventListener('pointercancel',cancel);
  });
  bindResize(id, win);
  refresh(id);
  focusWindow(id);
  if (small) maximizeWindow(id);
  animate(el,[{opacity:0,transform:'translateY(10px)'},{opacity:1,transform:'none'}],260);
  return id;
}
export function closeWindow(id) {
  const win = windows.get(id);
  if (!win) return;
  if (windowsOf(win.app, windows.keys()).length === 1) cleanupApp(win.app);
  win.effect?.cancel();win.el.classList.add('closing');win.el.style.pointerEvents='none';const fade=animate(win.el,[{opacity:1,transform:'none'},{opacity:0,transform:'translateY(6px)'}],150,'cubic-bezier(.4,0,1,1)');if(fade){fade.finished.then(()=>win.el.remove(),()=>win.el.remove());setTimeout(()=>win.el.remove(),400);}else win.el.remove();
  windows.delete(id);
  // Дополнительное окно забывается целиком; основное хранит раскладку для следующего открытия.
  forgetWindow(id);
  if (id !== win.app) { delete state.windowLayout[id]; delete state.windowInstances?.[id]; }
  state.openApps=[...windows.keys()];persist();
  if (focused === id) focused = topWindow();
  if (focused) focusWindow(focused);
  renderDock();
  renderMenubar();
}
// Верхнее из несвёрнутых окон: оно получает фокус, когда активное закрыли или свернули.
function topWindow() {
  return [...windows.entries()].filter(([, w]) => !w.minimized).sort((a, b) => Number(a[1].el.style.zIndex) - Number(b[1].el.style.zIndex)).at(-1)?.[0] || null;
}
// Эффект «лампы джина»: окно сужается в горлышко и уходит в значок панели. При разворачивании проигрывается в обратную сторону.
function dockTarget(id) {
  const icon = document.querySelector(`#dock [data-open="${appOf(id)}"] .app-icon`) || document.querySelector('#dock .kd-launcher') || desktop;
  const r = screenRect(icon);
  return { x: Math.max(8,Math.min(viewWidth()-8,r.left+r.width/2)), y:Math.max(48,Math.min(viewHeight()-8,r.top+r.height/2)) };
}
function genie(win, id, restoring) {
  if (!state.settings.motion || matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  const target=dockTarget(id),side=innerWidth<700?'bottom':state.settings.dockPosition||'bottom';
  const frames=genieFrames(screenRect(win.el),target,side,restoring);
  const effect=win.el.animate(frames,{duration:480,easing:restoring?'cubic-bezier(.16,1,.3,1)':'cubic-bezier(.55,0,.8,.4)',fill:'forwards'});
  if(restoring)effect.finished.then(()=>{effect.cancel();if(win.effect===effect)win.effect=null;},()=>{});
  return effect;
}
export function minimizeWindow(id) {
  const win = windows.get(id);
  if (!win) return;
  win.minimized = true;
  win.el.classList.add('minimizing');
  win.effect=genie(win,id,false);
  if(win.effect)win.effect.finished.then(()=>{if(win.minimized)win.el.classList.add('minimized');win.el.classList.remove('minimizing');},()=>{});
  else {win.el.classList.add('minimized');win.el.classList.remove('minimizing');}
  focused = topWindow();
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
export function snapWindow(id,side){
  const win=windows.get(id);if(!win)return;
  if(side==='maximize'){if(!win.maximized)maximizeWindow(id);closeOverlay();return;}
  if(win.maximized)maximizeWindow(id);
  win.snap=side==='restore'?null:side;
  if(side==='restore'){morph(win.el);if(win.restore)setBounds(win.el,fitBounds(win.restore,viewportSize(),minimumSize(id)));win.restore=null;}
  else {win.restore ||= readBounds(win.el);morph(win.el);setBounds(win.el,fitBounds(snapBounds(side),viewportSize(),minimumSize(id)));}
  rememberWindow(id);closeOverlay();
}
// Номер окна для подписи в обзоре и меню Dock.
export const windowTitle = id => apps[appOf(id)].title + (windowNumber(id) > 1 ? ' ' + windowNumber(id) : '');
