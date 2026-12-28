import { release } from '../core/release.js';
import { state, persist, $, desktop } from './state.js';
import { refresh } from './render.js';
import { renderDock, toast } from './desktop.js';
import { closeOverlay, shuttingDown, showWindowMenu } from './overlays.js';
import { workArea, fitBounds, elementBounds, resizeBounds } from './geometry.js';
import { apps, icon, appIcon } from '../ui/icons.js';
import { launchApp, cleanupApp, narrowApp } from '../apps/index.js';
import { useWindow, forgetWindow } from '../apps/shared.js';
import { genieFrames, detectShake, spanOf, placeWindow, openFrames, closeFrames, flipFrames } from './motion.js';
import { burst, sound } from './effects.js';
import { bounceDockIcon } from './panels.js';
import { appOf, windowsOf, nextWindowId, windowNumber, MULTI, MAX_WINDOWS } from './instances.js';
import { viewWidth, viewHeight, point, rect as screenRect } from './scale.js';

// Окна по их id: у большинства приложений id окна совпадает с id приложения, у Блокнота и Файлов бывают «notes~2».
export const windows = new Map();
let z = 10;
export let focused = null;
const EASE_OUT = 'cubic-bezier(.22,1,.36,1)';
// Анимации окон: длительность умножается на «Скорость анимаций», пружина берётся из «Упругости».
export const reducedMotion = () => !state.settings.motion || matchMedia('(prefers-reduced-motion: reduce)').matches;
export const duration = ms => Math.round(ms * 100 / (state.settings.motionScale || 100));
const spring = () => getComputedStyle(desktop).getPropertyValue('--spring').trim() || EASE_OUT;
export function animate(el, keyframes, ms = 160, easing = EASE_OUT) { if (!reducedMotion()) return el.animate(keyframes, { duration: duration(ms), easing }); }

export function focusWindow(id) {
  const win = windows.get(id);
  if (!win) return;
  useWindow(id);
  const wasMinimized = win.minimized;
  win.effect?.cancel(); win.el.classList.remove('minimizing');
  focused = id;
  win.minimized = false;
  win.el.classList.remove('minimized');
  if (win.dirty) refresh(id);
  if (wasMinimized) win.effect = genie(win, id, true);
  win.el.style.zIndex = ++z;
  windows.forEach((w, name) => w.el.classList.toggle('active', name === id));
  renderDock();
  updateDockCover();
}
const preferred = {
  museum:[1040,720], board:[960,660], studio:[860,640], timeline:[910,620],
  files: [900, 620], notes: [860, 600], browser: [1050, 680], gallery: [880, 600],
  settings: [820, 580], music: [880, 580], calendar: [1060, 680], calculator: [380, 640], agent: [900, 680],
  terminal: [720, 460], trash: [720, 520], about: [640, 700],
  tasks: [680, 680], focus: [600, 700], paint: [1080, 720], windows: [460, 640], games: [920, 680], ide: [1120, 720],
};
function minimumSize(id) { const app = appOf(id); return { width: app === 'calculator' ? 290 : app === 'windows' ? 340 : 320, height: app === 'calculator' ? 380 : app === 'windows' ? 440 : 300 }; }
// 5.2: рабочая область следует за настоящим размером Dock. Размер меряется в покое: лупа под курсором
// и перетаскивание раздувают панель, но окна от этого не прыгают.
let dockRest = null;
function dockSize() {
  const dock = $('#dock');
  if (!dock) return {};
  if (!dockRest || !dock.matches('.kd-magnifying, .kd-dragging, .kd-lifted')) dockRest = { width: dock.offsetWidth, height: dock.offsetHeight };
  return dockRest;
}
let dockWatch = null;
function watchDock() {
  const dock = $('#dock');
  if (dockWatch || !dock || typeof ResizeObserver !== 'function') return;
  let frame = 0;
  dockWatch = new ResizeObserver(() => {
    if (dock.matches('.kd-magnifying, .kd-dragging, .kd-lifted')) return;
    const was = dockRest; dockRest = null; const now = dockSize();
    if (was && Math.abs(was.width - now.width) < 1 && Math.abs(was.height - now.height) < 1) return;
    cancelAnimationFrame(frame); frame = requestAnimationFrame(() => updateWorkArea());
  });
  dockWatch.observe(dock);
}
function viewportSize() {
  const viewport = { width: viewWidth(), height: viewHeight(), touch: matchMedia('(hover:none)').matches };
  viewport.safeTop = $('#as-statusbar')?.offsetHeight || 0;
  viewport.area = workArea(viewport, state.settings, dockSize()); return viewport;
}
export const currentArea = () => viewportSize().area;
export function updateWorkArea() {
  watchDock();
  const vp = viewportSize(), a = vp.area;
  const dock = $('#dock'); if (dock) { if (innerWidth >= 700 && ['left', 'right'].includes(state.settings.dockPosition)) dock.scrollLeft = 0; else dock.scrollTop = 0; }
  for (const [key, value] of Object.entries({ left: a.left, top: a.top, right: vp.width - a.right, bottom: vp.height - a.bottom, width: a.width, height: a.height })) desktop.style.setProperty('--work-' + key, value + 'px');
  windows.forEach((w, id) => { w.effect?.cancel(); w.effect = null; if (w.minimized) { w.el.classList.add('minimized'); w.el.classList.remove('minimizing'); } if (w.snap && !w.maximized) setBounds(w.el, fitBounds(snapBounds(w.snap), vp, minimumSize(id))); else if (!w.maximized) setBounds(w.el, fitBounds(readBounds(w.el), vp, minimumSize(id))); });
  updateDockCover();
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
  updateDockCover();
}
// «Прятать Dock: когда мешает окну» — Dock уходит, если видимое окно заходит на его место у края экрана.
export function updateDockCover() {
  const smart = state.settings.dockAutoHide === 'smart' && innerWidth >= 700;
  if (!smart) { delete desktop.dataset.dockCovered; return; }
  const vw = viewWidth(), vh = viewHeight(), side = state.settings.dockPosition || 'bottom';
  const band = (state.settings.dockSize || 50) + 34;
  const covered = [...windows.values()].some(w => {
    if (w.minimized) return false;
    if (w.maximized) return true;
    const b = readBounds(w.el);
    return side === 'bottom' ? b.top + b.height > vh - band : side === 'top' ? b.top < band : side === 'left' ? b.left < band : b.left + b.width > vw - band;
  });
  desktop.dataset.dockCovered = String(covered);
}
function bindResize(id, win) {
  win.el.querySelectorAll('[data-resize]').forEach(handle => {
    const edge = handle.dataset.resize;
    handle.addEventListener('pointerdown', event => {
      if (win.maximized || innerWidth < 700 || event.button !== 0) return;
      event.preventDefault(); event.stopPropagation(); focusWindow(id);
      win.effect?.cancel(); win.el.style.animation = 'none';
      const rect = readBounds(win.el);
      const { x, y } = point(event);
      const controller = new AbortController();
      const signal = controller.signal;
      try { handle.setPointerCapture(event.pointerId); } catch { /* синтетический указатель */ }
      win.el.classList.add('resizing'); desktop.classList.add('is-resizing');
      desktop.style.setProperty('--resize-cursor', getComputedStyle(handle).cursor);
      let frame = 0, last = null, prevKey = ''; const vp = viewportSize(), min = minimumSize(id);
      const apply = () => {
        frame = 0;
        if (!last) return;
        const p = point(last);
        win.snap = null;
        const next = resizeBounds(rect, edge, p.x - x, p.y - y, vp, min);
        const key = `${Math.round(next.left)},${Math.round(next.top)},${Math.round(next.width)},${Math.round(next.height)}`;
        if (key !== prevKey) { prevKey = key; setBounds(win.el, next); }
      };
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
// Класс ширины каждого окна — для перестройки приложений под размер (шторка, меню «⋯»).
// 5.2: и класс высоты (data-vspan) — невысокие окна прячут крупные заголовки и обложки, чтобы главное помещалось.
const vspanOf = height => height < 380 ? 'xs' : height < 520 ? 's' : 'm';
const sizes = typeof ResizeObserver === 'function' ? new ResizeObserver(entries => { for (const entry of entries) { const span = spanOf(entry.contentRect.width), vspan = vspanOf(entry.contentRect.height); if (entry.target.dataset.span !== span) entry.target.dataset.span = span; if (entry.target.dataset.vspan !== vspan) entry.target.dataset.vspan = vspan;
  // 5.4.1: окно стало узким — боковые шторки (список заметок, чатов, панель Браузера) закрываются сами, чтобы не закрывать главное.
  const narrow = String(entry.target.offsetWidth < 600); if (entry.target.dataset.narrow !== narrow) { entry.target.dataset.narrow = narrow; if (narrow === 'true' && narrowApp(entry.target.dataset.app)) refresh(entry.target.dataset.win); } } }) : null;

const controls = () => `<div class="window-controls"><button data-window="minimize" class="wc-min" aria-label="Свернуть"><i>${icon('minus')}</i></button><button data-window="maximize" class="wc-max" aria-label="Развернуть"><i>${icon('maximize')}</i></button><button data-window="close" class="wc-close close-window" aria-label="Закрыть"><i>${icon('close')}</i></button></div>`;

export function openApp(app, params = {}) {
  if (!apps[app] || shuttingDown) return null;
  closeOverlay();
  const id = targetWindow(app, params), fresh = !windows.has(id);
  useWindow(id, fresh);
  launchApp(app, params);
  if (!fresh) { if (Object.keys(params).length) refresh(id); focusWindow(id); return id; }
  const el = document.createElement('section');
  const [width, height] = preferred[app] || [760, 540];
  const n = windowNumber(id);
  el.className = `window glass window-${app}`;
  el.dataset.app = app;
  el.dataset.win = id;
  el.setAttribute('aria-label', apps[app].title + (n > 1 ? ' ' + n : ''));
  const small = innerWidth < 700, vp = viewportSize();
  const place = placeWindow(app, vp.area, width, height, windows.size);
  el.style.zIndex = ++z;
  // Второе и следующие окна без своей раскладки встают каскадом от окна, открытого последним.
  const base = windows.get(latestWindow(app)), from = base && elementBounds(base.el);
  const layout = state.windowLayout[id] || (id !== app && from ? { ...from, left: from.left + 32, top: from.top + 32 } : null);
  setBounds(el, fitBounds(!small && layout ? layout : place, vp, minimumSize(id)));
  el.innerHTML = `<div class="window-titlebar"><button class="window-app-label" data-window="menu" aria-label="Меню окна «${apps[app].title}»" aria-haspopup="menu"><span class="window-app-glyph">${appIcon(app)}</span><span class="window-title-text">${apps[app].title}</span>${release.channel === 'WIP' ? '<span class="wip-tag" title="Предварительная версия">WIP</span>' : ''}${n > 1 ? `<small class="window-number" aria-hidden="true">${n}</small>` : ''}</button>${controls()}</div><div class="app-content"></div>`;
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
  sizes?.observe(el);
  el.dataset.span = spanOf(readBounds(el).width);
  const win = { el, app, minimized: false, maximized: false, restore: null };
  windows.set(id, win);
  state.openApps = [...windows.keys()]; persist();
  el.addEventListener('pointerdown', () => { el.style.animation = 'none'; if (focused !== id) focusWindow(id); });
  el.querySelectorAll('[data-window]').forEach(button => button.addEventListener('click', () => {
    const action = button.dataset.window;
    if (action === 'close') closeWindow(id);
    if (action === 'minimize') minimizeWindow(id);
    if (action === 'maximize') maximizeWindow(id);
    if (action === 'menu') showWindowMenu(id, button);
  }));
  const titlebar = el.querySelector('.window-titlebar');
  titlebar.addEventListener('dblclick', event => {
    if (event.target.closest('button')) return;
    const act = state.settings.titlebarDoubleClick;
    if (act === 'minimize') minimizeWindow(id); else if (act !== 'none') maximizeWindow(id);
  });
  titlebar.addEventListener('pointerdown', event => dragWindow(id, win, titlebar, event));
  if (app === 'files') {
    el.addEventListener('pointerdown', event => {
      if (event.target.matches('.board-top')) dragWindow(id, win, event.target, event);
    });
    el.addEventListener('dblclick', event => {
      if (event.target.matches('.board-top')) titlebar.dispatchEvent(new MouseEvent('dblclick'));
    });
  }
  bindResize(id, win);
  refresh(id);
  focusWindow(id);
  if (small) maximizeWindow(id, false);
  if (state.settings.windowOpen !== 'none' && !reducedMotion()) {
    win.effect = el.animate(openFrames(state.settings.windowOpen), { duration: duration(175), easing: EASE_OUT });
    win.effect.finished.then(() => { if (win.effect?.playState === 'finished') win.effect = null; }, () => {});
  }
  sound('drop');
  bounceDockIcon(appOf(id));
  if (state.settings.appsOpenMaximized && innerWidth >= 700 && !state.windowLayout[id]) requestAnimationFrame(() => { if (windows.get(id) && !windows.get(id).maximized) maximizeWindow(id, false); });
  return id;
}

// Перетаскивание за заголовок на GPU (translate3d без пересчёта раскладки на каждом кадре),
// с кэшированным viewport, подсказкой привязки и встряской.
let shaken = null;
function dragWindow(id, win, titlebar, event) {
  if (event.target.closest('button:not(.window-app-label)') || event.button !== 0 || win.maximized || innerWidth < 700) return;
  event.preventDefault();
  const el = win.el;
  const { x, y } = point(event), rect = readBounds(el);
  let frame = 0, last = null, moved = false, cooldown = 0, curBounds = rect;
  const vp = viewportSize(), min = minimumSize(id), samples = [];
  const compute = e => {
    const p = point(e);
    curBounds = fitBounds({ ...rect, left: rect.left + p.x - x, top: rect.top + p.y - y }, vp, min);
    return p;
  };
  const applyGpu = () => {
    const dx = Math.round(curBounds.left - rect.left);
    const dy = Math.round(curBounds.top - rect.top);
    el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
  };
  const capture = () => { try { titlebar.setPointerCapture(event.pointerId); } catch { /* синтетический указатель */ } };
  if (!event.target.closest('button')) capture();
  const slop = event.pointerType === 'touch' ? 3 : 4;
  const start = () => {
    moved = true;
    capture();
    win.effect?.cancel(); el.style.animation = 'none';
    el.classList.add('dragging'); desktop.classList.add('is-dragging');
  };
  const move = e => {
    last = e;
    if (!moved) { const p = point(e); if (Math.hypot(p.x - x, p.y - y) < slop) return; start(); }
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0; win.snap = null;
      const p = compute(last);
      applyGpu();
      showSnapPreview(p.x, p.y, vp);
      if (!state.settings.shakeToMinimize) return;
      samples.push({ x: p.x, y: p.y, t: performance.now() });
      while (samples.length && samples.at(-1).t - samples[0].t > 900) samples.shift();
      if (performance.now() > cooldown && detectShake(samples, state.settings.shakeSensitivity)) { samples.length = 0; cooldown = performance.now() + 900; shakeWindow(id); }
    });
  };
  const stop = () => {
    cancelAnimationFrame(frame); frame = 0;
    el.style.transform = '';
    el.classList.remove('dragging'); desktop.classList.remove('is-dragging');
    titlebar.removeEventListener('pointermove', move); titlebar.removeEventListener('pointerup', finish); titlebar.removeEventListener('pointercancel', cancel); titlebar.removeEventListener('lostpointercapture', cancel);
    $('#snap-preview')?.remove();
  };
  const finish = e => {
    if (moved && last) compute(last);
    stop();
    if (!moved) return;
    setBounds(el, curBounds);
    const end = point(e), side = snapTarget(end.x, end.y, vp);
    if (side) snapWindow(id, side); else rememberWindow(id);
  };
  const cancel = () => {
    stop();
    if (moved) setBounds(el, curBounds);
  };
  titlebar.addEventListener('pointermove', move);
  titlebar.addEventListener('pointerup', finish); titlebar.addEventListener('pointercancel', cancel); titlebar.addEventListener('lostpointercapture', cancel);
}
// Встряска: остальные окна сворачиваются; повторная встряска того же окна возвращает их.
export function shakeWindow(id) {
  const back = shaken?.by === id ? shaken.ids.filter(w => windows.get(w)?.minimized) : [];
  if (back.length) {
    shaken = null;
    back.forEach((w, i) => setTimeout(() => { if (!windows.has(w)) return; focusWindow(w); if (windows.has(id)) focusWindow(id); }, i * 45));
    toast('Окна вернулись');
    return back;
  }
  const ids = minimizeOthers(id);
  if (ids.length) { shaken = { by: id, ids }; toast('Остальные окна свёрнуты — потрясите ещё раз, чтобы вернуть'); }
  return ids;
}
export function closeWindow(id) {
  const win = windows.get(id);
  if (!win) return;
  document.dispatchEvent(new CustomEvent('kos-closing',{detail:id}));
  if (windowsOf(win.app, windows.keys()).length === 1) cleanupApp(win.app);
  sizes?.unobserve(win.el);
  win.effect?.cancel(); win.el.classList.add('closing'); win.el.style.pointerEvents = 'none';
  const fade = animate(win.el, closeFrames, 140, 'cubic-bezier(.4,0,1,1)');
  if (fade) { fade.finished.then(() => win.el.remove(), () => win.el.remove()); setTimeout(() => win.el.remove(), 320); } else win.el.remove();
  windows.delete(id);
  // Дополнительное окно забывается целиком; основное хранит раскладку для следующего открытия.
  forgetWindow(id);
  if (id !== win.app) { delete state.windowLayout[id]; delete state.windowInstances?.[id]; }
  state.openApps = [...windows.keys()]; persist();
  if (focused === id) focused = topWindow();
  if (focused) focusWindow(focused);
  renderDock();
  updateDockCover();
}
// Верхнее из несвёрнутых окон: оно получает фокус, когда активное закрыли или свернули.
function topWindow() {
  return [...windows.entries()].filter(([, w]) => !w.minimized).sort((a, b) => Number(a[1].el.style.zIndex) - Number(b[1].el.style.zIndex)).at(-1)?.[0] || null;
}
// Эффект «лампы джина»: окно стекает в значок Dock, а там вспыхивает искра. При разворачивании — в обратную сторону.
function dockTarget(id) {
  const target = document.querySelector(`#dock [data-open="${appOf(id)}"] .app-icon`) || document.querySelector('#dock .kd-launcher') || (state.settings.shellMode === 'corner' && document.querySelector('#corner-drop .kos-drop-bead')) || desktop;
  const r = screenRect(target);
  return { x: Math.max(8, Math.min(viewWidth() - 8, r.left + r.width / 2)), y: Math.max(8, Math.min(viewHeight() - 8, r.top + r.height / 2)) };
}
function genie(win, id, restoring) {
  if (reducedMotion()) return null;
  const target = dockTarget(id), side = innerWidth < 700 ? 'bottom' : state.settings.dockPosition || 'bottom';
  const frames = genieFrames(screenRect(win.el), target, side, restoring);
  const effect = win.el.animate(frames, { duration: duration(restoring ? 320 : 280), easing: restoring ? 'cubic-bezier(.16,1,.3,1)' : 'cubic-bezier(.4,0,.8,.4)', fill: 'forwards' });
  if (restoring) effect.finished.then(() => { effect.cancel(); if (win.effect === effect) win.effect = null; }, () => {});
  else effect.finished.then(() => { if (win.minimized) sound('whoosh'); }, () => {});
  return effect;
}
// batch: при сворачивании нескольких окон Dock перерисовывается один раз в конце.
export function minimizeWindow(id, { batch = false } = {}) {
  const win = windows.get(id);
  if (!win || win.minimized) return;
  win.minimized = true;
  win.el.classList.add('minimizing');
  win.effect = genie(win, id, false);
  if (win.effect) win.effect.finished.then(() => { if (win.minimized) win.el.classList.add('minimized'); win.el.classList.remove('minimizing'); }, () => {});
  else { win.el.classList.add('minimized'); win.el.classList.remove('minimizing'); }
  if (batch) return;
  if (focused === id || !focused) { focused = topWindow(); if (focused) focusWindow(focused); }
  renderDock();
  updateDockCover();
}
// Свернуть все окна, кроме одного, — волной, с небольшой задержкой друг за другом.
export function minimizeOthers(keep) {
  const ids = [...windows.entries()].filter(([w, win]) => w !== keep && !win.minimized).sort((a, b) => Number(b[1].el.style.zIndex) - Number(a[1].el.style.zIndex)).map(([w]) => w);
  const step = reducedMotion() ? 0 : duration(40);
  ids.forEach((w, i) => { if (step) setTimeout(() => minimizeWindow(w, { batch: true }), i * step); else minimizeWindow(w, { batch: true }); });
  const done = () => { if (keep && windows.has(keep)) focusWindow(keep); else { focused = topWindow(); renderDock(); } updateDockCover(); };
  if (step) setTimeout(done, ids.length * step + 10); else done();
  return ids;
}
// Показать рабочий стол: свернуть всё; повторно — вернуть те же окна.
let desktopShown = null;
export function showDesktop() {
  const visible = [...windows.entries()].filter(([, w]) => !w.minimized).map(([id]) => id);
  if (!visible.length && desktopShown?.length) { const back = desktopShown.filter(id => windows.get(id)?.minimized); desktopShown = null; back.forEach((id, i) => setTimeout(() => focusWindow(id), i * 40)); return back; }
  desktopShown = minimizeOthers(null);
  return desktopShown;
}
// Окно перелетает в новый прямоугольник с пружиной (FLIP).
function flip(win, change) {
  const before = screenRect(win.el);
  win.effect?.cancel(); win.effect = null;
  change();
  if (reducedMotion()) return;
  const after = screenRect(win.el);
  if (Math.abs(before.width - after.width) + Math.abs(before.left - after.left) + Math.abs(before.top - after.top) + Math.abs(before.height - after.height) < 2) return;
  win.el.classList.add('morphing');
  const effect = win.el.animate(flipFrames(before, after), { duration: duration(260), easing: EASE_OUT });
  win.effect = effect;
  effect.finished.then(() => { win.el.classList.remove('morphing'); if (win.effect === effect) win.effect = null; }, () => win.el.classList.remove('morphing'));
}
export function maximizeWindow(id, animated = true) {
  const win = windows.get(id);
  if (!win) return;
  const apply = () => {
    win.maximized = !win.maximized;
    win.el.classList.toggle('maximized', win.maximized);
    const button = win.el.querySelector('[data-window="maximize"]');
    button.innerHTML = `<i>${icon(win.maximized ? 'restore' : 'maximize')}</i>`;
    button.setAttribute('aria-label', win.maximized ? 'Восстановить размер' : 'Развернуть');
  };
  if (animated) flip(win, apply); else apply();
  updateDockCover();
}
// Привязка: к верхнему краю — весь экран, к боковому — половина, в угол — четверть.
const EDGE = 16;
function snapTarget(x, y, vp = viewportSize()) {
  const a = vp.area, q = state.settings.snapQuarters !== false;
  const left = x < a.left + EDGE, right = x > a.right - EDGE, top = y < a.top + 8, bottom = y > a.bottom - EDGE;
  if (q && left && (top || y < a.top + 60)) return 'tl';
  if (q && right && (top || y < a.top + 60)) return 'tr';
  if (q && left && bottom) return 'bl';
  if (q && right && bottom) return 'br';
  return top ? 'maximize' : left ? 'left' : right ? 'right' : null;
}
export function snapBounds(side, vp = viewportSize()) {
  const a = vp.area, gap = 8, width = Math.floor((a.width - gap) / 2), height = Math.floor((a.height - gap) / 2);
  if (side === 'left' || side === 'right') return { left: side === 'right' ? a.left + width + gap : a.left, top: a.top, width, height: a.height };
  return { left: side[1] === 'r' ? a.left + width + gap : a.left, top: side[0] === 'b' ? a.top + height + gap : a.top, width, height };
}
function showSnapPreview(x, y, vp = viewportSize()) {
  const side = snapTarget(x, y, vp);
  let el = $('#snap-preview');
  if (!side) { if (el) { el.classList.add('leaving'); setTimeout(() => el.remove(), 140); el.id = ''; } return; }
  if (!el) { el = document.createElement('div'); el.id = 'snap-preview'; el.className = 'snap-preview'; desktop.append(el); }
  if (el.dataset.side !== side) { el.dataset.side = side; setBounds(el, side === 'maximize' ? vp.area : snapBounds(side, vp)); }
}
export const SNAP_SIDES = ['left', 'right', 'tl', 'tr', 'bl', 'br', 'maximize', 'restore'];
export function snapWindow(id, side) {
  const win = windows.get(id); if (!win || !SNAP_SIDES.includes(side)) return;
  if (win.minimized) focusWindow(id);
  if (side === 'maximize') { if (!win.maximized) maximizeWindow(id); closeOverlay(); return; }
  flip(win, () => {
    if (win.maximized) { win.maximized = false; win.el.classList.remove('maximized'); const b = win.el.querySelector('[data-window="maximize"]'); b.innerHTML = `<i>${icon('maximize')}</i>`; b.setAttribute('aria-label', 'Развернуть'); }
    win.snap = side === 'restore' ? null : side;
    if (side === 'restore') { if (win.restore) setBounds(win.el, fitBounds(win.restore, viewportSize(), minimumSize(id))); win.restore = null; }
    else { win.restore ||= readBounds(win.el); setBounds(win.el, fitBounds(snapBounds(side), viewportSize(), minimumSize(id))); }
  });
  rememberWindow(id); closeOverlay();
}
// Точные границы окна (для агента): прямоугольник зажимается в рабочую область.
function clearMaximized(win) {
  if (!win.maximized) return;
  win.maximized = false;
  win.el.classList.remove('maximized');
  const button = win.el.querySelector('[data-window="maximize"]');
  if (button) {
    button.innerHTML = `<i>${icon('maximize')}</i>`;
    button.setAttribute('aria-label', 'Развернуть');
  }
}
export function setWindowBounds(id, bounds) {
  const win = windows.get(id); if (!win) return null;
  if (win.minimized) focusWindow(id);
  const current = readBounds(win.el);
  flip(win, () => { clearMaximized(win); win.snap = null; setBounds(win.el, fitBounds({ ...current, ...bounds }, viewportSize(), minimumSize(id))); });
  rememberWindow(id);
  return readBounds(win.el);
}
// Разложить окна: плиткой, колонками или каскадом.
export function arrangeWindows(mode = 'tile') {
  const ids = [...windows.entries()].filter(([, w]) => !w.minimized).sort((a, b) => Number(a[1].el.style.zIndex) - Number(b[1].el.style.zIndex)).map(([id]) => id);
  if (!ids.length) return [];
  const a = viewportSize().area, gap = 8, n = ids.length;
  const cols = mode === 'columns' ? n : Math.ceil(Math.sqrt(n)), rows = mode === 'columns' ? 1 : Math.ceil(n / cols);
  ids.forEach((id, i) => {
    const win = windows.get(id);
    let b;
    if (mode === 'cascade') b = { left: a.left + 24 + i * 32, top: a.top + 16 + i * 32, width: Math.min(900, a.width * .62), height: Math.min(640, a.height * .7) };
    else {
      const row = Math.floor(i / cols), inRow = row === rows - 1 ? n - row * cols : cols, col = i - row * cols;
      const w = (a.width - gap * (inRow - 1)) / inRow, h = (a.height - gap * (rows - 1)) / rows;
      b = { left: a.left + col * (w + gap), top: a.top + row * (h + gap), width: w, height: h };
    }
    flip(win, () => { clearMaximized(win); win.snap = null; setBounds(win.el, fitBounds(b, viewportSize(), minimumSize(id))); });
    rememberWindow(id);
  });
  if (mode === 'cascade') ids.forEach(id => focusWindow(id));
  return ids;
}
export const windowBounds = id => windows.has(id) ? readBounds(windows.get(id).el) : null;
// Номер окна для подписи в обзоре и меню Dock.
export const windowTitle = id => apps[appOf(id)].title + (windowNumber(id) > 1 ? ' ' + windowNumber(id) : '');
