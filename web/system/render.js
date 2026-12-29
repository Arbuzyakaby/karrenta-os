import { windows, animate, reducedMotion } from './window-manager.js';
import { state } from './state.js';
import { agentSettings } from '../agent/settings.js';
import { morph as patchContent } from './morph.js';
import { renderApp, bindApp } from '../apps/index.js';
import { withWindow } from '../apps/shared.js';
import { appOf } from './instances.js';
import { enhanceControls } from '../ui/controls.js';
import { getLang, translateTree } from '../core/i18n.js';

// Ключ элемента для точечного сохранения прокрутки и фокуса без обхода всего DOM.
const VOLATILE_CLASS = /^(selected|active|open|busy|done|running|focused|current|on|checked|dragging|drop-target|is-.*)$/;
function nodeKey(node, root) {
  const parts = [];
  for (let n = node; n && n !== root; n = n.parentElement) {
    let i = 0;
    for (let s = n.previousElementSibling; s; s = s.previousElementSibling) if (s.tagName === n.tagName) i++;
    parts.push(n.tagName + '.' + [...n.classList].filter(c => !VOLATILE_CLASS.test(c)).join('.') + (n.dataset.view ? '@' + n.dataset.view : '') + ':' + i);
  }
  return parts.reverse().join('>');
}

function captureView(el) {
  const scrolls = [], opened = [];
  // Ограничиваем обход только реально прокручиваемыми контейнерами и <details> вместо querySelectorAll('*').
  const candidates = el.querySelectorAll('details[open], [data-scroll], .as-settings-main, .as-settings-side, .as-nav, .file-scroll, .notes-sidebar, .note-body, .browser-page, .agent-log, .mos-set-main, .mos-cal-main, .mos-files-grid, .ide-code-layer');
  for (let i = 0; i < candidates.length; i++) {
    const node = candidates[i];
    if (node.tagName === 'DETAILS' && node.open) opened.push(nodeKey(node, el));
    if (node.scrollTop || node.scrollLeft) {
      scrolls.push({ key: nodeKey(node, el), top: node.scrollTop, left: node.scrollLeft, bottom: node.scrollHeight - node.clientHeight - node.scrollTop < 4 });
    }
  }
  const active = document.activeElement;
  const focus = el.contains(active) && active !== el
    ? { key: nodeKey(active, el), start: active.selectionStart, end: active.selectionEnd, field: active.matches('textarea,input') }
    : null;
  return { top: el.scrollTop, left: el.scrollLeft, scrolls, opened, focus };
}

function restoreView(el, view) {
  if (view.top) el.scrollTop = view.top;
  if (view.left) el.scrollLeft = view.left;
  if (!view.scrolls.length && !view.opened.length && !view.focus) return;
  const byKey = new Map();
  const targets = el.querySelectorAll('details, input, textarea, button, select, [data-scroll], .as-settings-main, .as-settings-side, .as-nav, .file-scroll, .notes-sidebar, .note-body, .browser-page, .agent-log, .mos-set-main, .mos-cal-main, .mos-files-grid, .ide-code-layer');
  for (let i = 0; i < targets.length; i++) byKey.set(nodeKey(targets[i], el), targets[i]);
  for (const key of view.opened) { const node = byKey.get(key); if (node?.tagName === 'DETAILS') node.open = true; }
  for (const s of view.scrolls) { const node = byKey.get(s.key); if (node) { node.scrollTop = s.bottom && s.top > 0 ? node.scrollHeight : s.top; node.scrollLeft = s.left; } }
  const f = view.focus && byKey.get(view.focus.key);
  if (f && !f.disabled && document.activeElement !== f && (view.focus.field || !document.activeElement || document.activeElement === document.body || !el.contains(document.activeElement))) {
    f.focus({ preventScroll: true });
    if (view.focus.field) try { f.setSelectionRange(view.focus.start, view.focus.end); } catch {}
  }
}

export function refresh(id) {
  if (!String(id).includes('~')) {
    const all = [...windows.keys()].filter(k => k === id || k.startsWith(id + '~'));
    if (all.length > 1 || !windows.has(id)) { all.forEach(refreshWindow); return; }
  }
  refreshWindow(id);
}

function refreshWindow(id) {
  const win = windows.get(id), el = win?.el.querySelector('.app-content');
  if (!el) return;
  if (win.minimized && !win.el.classList.contains('minimizing')) { win.dirty = true; return; }
  win.dirty = false;
  const view = captureView(el), log = el.querySelector('.agent-log');
  const logState = log ? { top: log.scrollTop, follow: agentSettings(state).autoScroll && log.scrollHeight - log.clientHeight - log.scrollTop < 80 } : null;
  const viewName = el.querySelector('[data-view]')?.dataset.view;
  withWindow(id, () => {
    const app = appOf(id), html = renderApp(app);
    try { patchContent(el, html); } catch { el.innerHTML = html; }
    bindApp(app, el, id);
  });
  enhanceControls(el);
  if (getLang() !== 'ru') translateTree(el);
  restoreView(el, view);
  const nextLog = el.querySelector('.agent-log');
  if (nextLog && logState) nextLog.scrollTop = logState.follow ? nextLog.scrollHeight : logState.top;
  const pane = el.querySelector('[data-view]');
  if (viewName && pane && viewName !== pane.dataset.view && !reducedMotion()) {
    pane.scrollTop = 0;
    animate(pane, [{ opacity: 0, transform: 'translate3d(0,6px,0)' }, { opacity: 1, transform: 'translate3d(0,0,0)' }], 140);
  }
}

export function flushDirty() {
  windows.forEach((w, id) => { if (w.dirty && !w.minimized) refresh(id); });
}
