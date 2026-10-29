import { release } from '../core/release.js';
import { esc } from '../ui/icons.js';
import { normalizeAppearance } from '../ui/customization.js';

export let api;
export function setApi(value) { api = value; }
export const local = {
  files: { folder: 'home', view: 'grid', query: '', history: ['home'], position: 0, selected: [], anchor: null, sort: 'name' },
  notes: { selected: 'welcome', sidebar: true, query: '' },
  browser: { tabs: [{ url: 'karrenta://start', history: ['karrenta://start'], position: 0 }], active: 0 },
  gallery: { index: 0 },
  settings: { section: 'appearance' },
  calculator: { expression: '', result: '0', history: '' },
  calendar: { year: new Date().getFullYear(), month: new Date().getMonth(), day: new Date().getDate() },
  terminal: { lines: [{ text: 'Karrenta Shell ' + release.version + '\nТихое место для ваших команд. Введите help, чтобы осмотреться.', kind: 'welcome' }], history: [], cursor: 0, cwd: 'home' },
  music: { playing: false, track: 0, elapsed: 0, liked: false },
  update: {checking:false,message:'',available:false},
};
export const activeFiles = () => api.state.files.filter(f => !f.deleted);
export const formatDate = (stamp) => new Date(stamp).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
export const formatTime = seconds => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
const objects = n => `${n} ${n % 100 >= 11 && n % 100 <= 14 ? 'объектов' : n % 10 === 1 ? 'объект' : n % 10 >= 2 && n % 10 <= 4 ? 'объекта' : 'объектов'}`;
export function download(name, content, type = 'text/plain;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function ask(id, title, value, submit, label = 'Создать') {
  const root = document.querySelector(`.window-${id} .app-content`);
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
