import { api, local, formatDate, download } from './shared.js';
import { esc, icon } from '../ui/icons.js';

const liveNotes = () => api.state.notes.filter(n => !n.deleted);
export function currentNote() { return liveNotes().find(n => n.id === local.notes.selected) || liveNotes()[0]; }
const noteStats = body => { const words = (body.trim().match(/\S+/g) || []).length; return `${words} сл. · ${body.length} симв. · ${Math.max(1, Math.round(words / 200))} мин чтения`; };
const noteShort = ts => { const d = new Date(ts), now = new Date(), diff = Math.floor((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5); return diff === 0 ? d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) : diff === 1 ? 'Вчера' : d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }); };
export function renderNotes() {
  const note = currentNote(), query = (local.notes.query || '').trim().toLowerCase();
  const all = liveNotes().slice().sort((x, y) => (y.updated || 0) - (x.updated || 0));
  const list = query ? all.filter(n => (n.title + ' ' + n.body).toLowerCase().includes(query)) : all;
  const item = n => `<button class="note-item ${n.id === note?.id ? 'selected' : ''}" data-action="note-select" data-id="${n.id}" data-search="${esc((n.title + ' ' + n.body).toLowerCase())}"><b>${esc(n.title || 'Без названия')}</b><time>${noteShort(n.updated)}</time><span>${esc(n.body.replace(/\s+/g, ' ').slice(0, 64)) || 'Пустая заметка'}</span></button>`;
  const sidebar = `<aside class="notes-sidebar"><div class="notes-side-head"><h2>Заметки<small>${all.length}</small></h2><button class="icon-button" data-action="note-new" aria-label="Новая заметка" title="Новая заметка">${icon('plus')}</button></div><label class="notes-search">${icon('search')}<input data-field="note-search" type="search" placeholder="Поиск по заметкам" aria-label="Поиск по заметкам" value="${esc(local.notes.query || '')}"></label><div class="notes-list">${list.map(item).join('')}<p class="notes-none" ${list.length ? 'hidden' : ''}>Ничего не найдено</p></div></aside>`;
  const tool = (kind, ico, label) => `<button class="icon-button" data-action="note-insert" data-id="${kind}" aria-label="${label}" title="${label}">${icon(ico)}</button>`;
  const editor = note ? `<div class="note-editor"><div class="note-date">${formatDate(note.updated)}</div><input class="note-title" data-field="note-title" aria-label="Заголовок заметки" value="${esc(note.title)}" placeholder="Без названия"><textarea data-field="note-body" class="note-body" aria-label="Текст заметки" placeholder="С чего начнём?" spellcheck="false">${esc(note.body)}</textarea></div><div class="note-footer"><span>${noteStats(note.body)}</span><span>${icon('leaf')} Мысли обретают форму</span></div>` : `<div class="app-empty">${icon('note')}<h2>Чистый лист</h2><p>Создайте заметку, чтобы начать.</p><button class="primary-button" data-action="note-new">Новая заметка</button></div>`;
  return `<div class="notes-layout ${local.notes.sidebar ? 'with-sidebar' : ''}">${local.notes.sidebar ? sidebar : ''}<div class="note-pane"><div class="notes-toolbar app-toolbar"><button class="icon-button sidebar-toggle" data-action="note-sidebar" aria-label="${local.notes.sidebar ? 'Скрыть' : 'Показать'} список заметок" aria-pressed="${local.notes.sidebar}" title="Боковая панель">${icon('sidebar')}</button><div class="note-format">${tool('check', 'checklist', 'Список задач')}${tool('bullet', 'list', 'Маркер')}${tool('quote', 'edit', 'Цитата')}${tool('rule', 'minus', 'Разделитель')}</div><span class="note-autosave">${icon('check')} ${api.isSaved() ? 'Сохранено' : 'Проверьте сообщение о сохранении'}</span><div>${note ? `<button class="icon-button" data-action="note-window" aria-label="Открыть в новом окне" title="Открыть в новом окне · Ctrl+клик по заметке">${icon('external')}</button>` : ''}<button class="icon-button" data-action="note-export" aria-label="Скачать заметку">${icon('download')}</button><button class="icon-button" data-action="note-delete" aria-label="Удалить заметку">${icon('trash')}</button></div></div>${editor}</div></div>`;
}
function insertNote(kind, root) {
  const body = root.querySelector('.note-body'); if (!body) return;
  const pos = body.selectionStart, start = body.value.lastIndexOf('\n', pos - 1) + 1;
  const prefix = { check: '☐ ', bullet: '• ', quote: '❝ ' }[kind];
  if (kind === 'rule') { const at = body.value.indexOf('\n', pos); const end = at < 0 ? body.value.length : at; body.setRangeText('\n────────────\n', end, end, 'end'); }
  else if (!body.value.startsWith(prefix, start)) { body.setRangeText(prefix, start, start, 'end'); }
  body.focus({preventScroll:true}); updateNote('body', body.value, root);
}
export function bindNoteKeys(root) {
  const body = root.querySelector('.note-body'); if (!body) return;
  body.onkeydown = e => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    const pos = body.selectionStart, start = body.value.lastIndexOf('\n', pos - 1) + 1, line = body.value.slice(start, pos);
    const m = line.match(/^(☐|☑|•|❝) /); if (!m) return;
    e.preventDefault();
    if (line.length === 2) body.setRangeText('', start, pos, 'end');
    else body.setRangeText('\n' + (m[1] === '☑' ? '☐' : m[1]) + ' ', pos, pos, 'end');
    updateNote('body', body.value, root);
  };
}
function newNote(root) {
  const note=api.fs.createNote();local.notes.selected=note.id;api.refresh('notes');
  const input=root.querySelector('.note-title');input?.focus({preventScroll:true});input?.select();
}
export function updateNote(field, value, root) {
  const note = currentNote(); if (!note) return;
  try { note[field] = value; } catch(error) { api.toast(error.message); return; } note.updated = Date.now();
  const saved=api.persist();
  api.refresh('files');api.widgets?.();
  const selected=[...root.querySelectorAll('[data-action="note-select"]')].find(el=>el.dataset.id===note.id);if(selected){selected.querySelector('b').textContent=note.title;selected.querySelector('span').textContent=note.body.replace(/\s+/g,' ').slice(0,64)||'Пустая заметка';selected.dataset.search=(note.title+' '+note.body).toLowerCase();const when=selected.querySelector('time');if(when)when.textContent=noteShort(note.updated);}
  const count = root.querySelector('.note-footer > span'); if (count) count.textContent = noteStats(note.body);
  const status = root.querySelector('.note-autosave');
  if (saved) {
    status.textContent = 'Сохранение…';
    api.flushWrites().then(ok => { if (status.isConnected) status.textContent = ok ? 'Сохранено' : 'Проверьте сообщение о сохранении'; });
  } else status.textContent = 'Проверьте сообщение о сохранении';
}
export // Клик по ☐ или ☑ в начале строки переключает отметку. Текстовое поле не умеет кликабельные элементы, поэтому ловим положение курсора.
function bindNoteChecks(root) {
  const body = root.querySelector('.note-body');
  if (!body) return;
  body.onclick = () => {
    const pos = body.selectionStart, lineStart = body.value.lastIndexOf('\n', pos - 1) + 1;
    const mark = body.value[lineStart];
    if ((mark !== '☐' && mark !== '☑') || pos - lineStart > 1) return;
    body.value = body.value.slice(0, lineStart) + (mark === '☐' ? '☑' : '☐') + body.value.slice(lineStart + 1);
    body.setSelectionRange(pos, pos);
    updateNote('body', body.value, root);
  };
}
export function notesClick(id, e, root, action, key, file) {
  if (action === 'note-sidebar') { local.notes.sidebar = !local.notes.sidebar; api.refresh('notes'); }
  // Ctrl+клик по заметке открывает её в новом окне.
  if (action === 'note-select') { if (e.ctrlKey || e.metaKey) { api.open('notes', { newWindow: true, noteId: key }); return; } local.notes.selected = key; api.refresh('notes'); }
  if (action === 'note-window') api.open('notes', { newWindow: true, noteId: currentNote()?.id });
  if (action === 'note-new') newNote(root);
  if (action === 'note-insert') insertNote(key, root);
  if (action === 'note-export' && currentNote()) download((currentNote().title || 'Заметка') + '.txt', currentNote().body);
  if (action === 'note-delete' && currentNote()) {
    const note = currentNote();
    api.fs.trash(note.fileId);local.notes.selected=liveNotes()[0]?.id;
    api.persist(); api.refresh('notes'); api.refresh('trash'); api.refresh('files'); api.toast('Заметка перемещена в корзину');
  }
}
