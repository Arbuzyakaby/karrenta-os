import { release } from '../core/release.js';
import { esc } from '../ui/icons.js';
import { normalizeAppearance } from '../ui/customization.js';
import { formatDateLocale } from '../core/i18n.js';

export let api;
export function setApi(value) { api = value; }
// Состояние окон Блокнота и Файлов своё у каждого окна (3.7). local.notes и local.files указывают на окно,
// с которым сейчас идёт работа: его выбирают фокус, перерисовка и обработчики событий через useWindow.
const windowDefaults = {
  files: () => ({ folder: null, view: null, query: '', history: [], position: 0, selected: [], anchor: null, sort: 'name', dir: 'asc', group: null, tabs: null, tab: 0, expanded: ['::pc', 'home'], filter: 'all', cols: '' }),
  notes: () => ({ selected: 'welcome', sidebar: true, query: '' }),
};
const instances = { files: windowDefaults.files(), notes: windowDefaults.notes() };
const current = { files: 'files', notes: 'notes' };
const appOfWindow = id => String(id).split('~')[0];
// Делает окно текущим. Новое дополнительное окно начинает с того же места, что и окно, открытое последним.
export function useWindow(id, fresh = false) {
  const app = appOfWindow(id);
  if (!windowDefaults[app]) return;
  if (!instances[id] || (fresh && id !== app && !instances[id].restored)) {
    const from = instances[current[app]] || windowDefaults[app]();
    instances[id] = { ...structuredClone(from), query: '', ...(app === 'files' ? { selected: [], anchor: null, renaming: null, editingAddress: false, tabs: null, tab: 0 } : {}) };
  }
  delete instances[id].restored;
  current[app] = id;
}
// Работа с окном на время одного вызова: например, перерисовка соседнего окна не должна менять текущее.
export function withWindow(id, fn) {
  const app = appOfWindow(id);
  if (!windowDefaults[app]) return fn();
  const previous = current[app];
  useWindow(id);
  try { return fn(); } finally { if (instances[previous]) current[app] = previous; }
}
export function forgetWindow(id) {
  const app = appOfWindow(id);
  if (!windowDefaults[app] || id === app) return;
  delete instances[id];
  if (current[app] === id) current[app] = app;
}
export const currentWindow = app => current[app] || app;
// Что запомнить, чтобы окна открылись на тех же заметках и папках после перезагрузки.
export function windowSnapshot() {
  return Object.fromEntries(Object.entries(instances).map(([id, s]) => [id, appOfWindow(id) === 'files' ? { folder: s.folder, view: s.view, sort: s.sort, dir: s.dir, group: s.group, expanded: s.expanded, cols: s.cols, tabFolders: (s.tabs || []).map((t, i) => i === s.tab ? s.folder : t.folder), tab: s.tab } : { selected: s.selected, sidebar: s.sidebar, noteTabs:s.noteTabs?.slice(0,40) }]));
}
export function restoreWindowState(id, saved) {
  const app = appOfWindow(id);
  if (!windowDefaults[app] || !saved) return;
  const base = windowDefaults[app]();
  instances[id] = { ...base, ...saved, history: app === 'files' ? [saved.folder || 'home'] : undefined, position: 0, restored: true };
  if (app === 'files' && Array.isArray(saved.tabFolders) && saved.tabFolders.length > 1) { instances[id].tabs = saved.tabFolders.map(folder => ({ folder, history: [folder], position: 0, query: '' })); instances[id].tab = Math.max(0, Math.min(saved.tab || 0, saved.tabFolders.length - 1)); }
  if (app === 'notes') delete instances[id].history;
}
export const local = {
  get files() { return instances[current.files] ||= windowDefaults.files(); },
  get notes() { return instances[current.notes] ||= windowDefaults.notes(); },
  browser: { tabs: [{ url: 'karrenta://start', history: ['karrenta://start'], position: 0 }], active: 0 },
  gallery: { index: 0 },
  settings: { section: 'home' },
  calculator: { expression: '', result: '0', history: '' },
  calendar: { year: new Date().getFullYear(), month: new Date().getMonth(), day: new Date().getDate() },
  terminal: { lines: [{ text: 'Karrenta Shell ' + release.label + '\nТихое место для ваших команд. Введите help, чтобы осмотреться.', kind: 'welcome' }], history: [], cursor: 0, cwd: 'home' },
  music: { playing: false, track: 0, elapsed: 0, liked: false },
  update: {checking:false,message:'',available:false},
};
export const activeFiles = () => api.state.files.filter(f => !f.deleted);
export const formatDate = (stamp) => formatDateLocale(new Date(stamp), { day: 'numeric', month: 'long' });
export const formatTime = seconds => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
const objects = n => `${n} ${n % 100 >= 11 && n % 100 <= 14 ? 'объектов' : n % 10 === 1 ? 'объект' : n % 10 >= 2 && n % 10 <= 4 ? 'объекта' : 'объектов'}`;
export function download(name, content, type = 'text/plain;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function ask(id, title, value, submit, label = 'Создать') {
  const root = document.querySelector(`.window[data-win="${currentWindow(id)}"] .app-content`) || document.querySelector(`.window-${id} .app-content`);
  if (!root) return;
  root.querySelector('.app-dialog-backdrop')?.remove();
  const div = document.createElement('div');
  div.className = 'app-dialog-backdrop';
  div.innerHTML = `<form class="app-dialog" role="dialog" aria-modal="true" aria-label="${esc(title)}"><h3>${esc(title)}</h3><input name="name" value="${esc(value)}" aria-label="Название" required maxlength="100"><div><button type="button" class="soft-button" data-cancel>Отмена</button><button class="primary-button">${esc(label)}</button></div></form>`;
  root.append(div);
  div.querySelector('[data-cancel]').onclick = () => div.remove();
  div.querySelector('form').onsubmit = e => { e.preventDefault(); const name = div.querySelector('input').value.trim(); if (name) { div.remove(); submit(name); } };
  div.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.stopPropagation(); div.remove(); }
    if (e.key === 'Tab') { const controls = [...div.querySelectorAll('input,button')]; const index = controls.indexOf(document.activeElement); if ((!e.shiftKey && index === controls.length - 1) || (e.shiftKey && index === 0)) { e.preventDefault(); controls[e.shiftKey ? controls.length - 1 : 0].focus({preventScroll:true}); } }
  });
  div.querySelector('input').focus({preventScroll:true}); div.querySelector('input').select();
}
export function markDeleted(id, deleted) { return deleted ? api.fs.trash(id) : api.fs.restore(id); }
export function customChanged(){api.state.settings=normalizeAppearance(api.state.settings);api.persist();api.applySettings();api.refresh('settings');}
