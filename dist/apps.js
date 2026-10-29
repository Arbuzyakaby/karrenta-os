import {pathRef} from './knfs.js';
import { agentSettings, renderAgentSettings } from './agent-settings.js';
import { renderBrowserView } from './browser.js';
import { shellCommand, tokenize } from './shell.js';
import { icon, appIcon, esc, apps } from './icons.js';
import { resolveAddress, siteLabel, closeBrowserTab } from './browser-routing.js';
import { mergeBackup } from './backup.js';
import { themePicker, appearanceDefaults, stylePresets, normalizeAppearance, appearanceControls, customizationPage, styleSnapshot, importStyle } from './customization.js';
import { release } from './release.js';
import { compareVersions, updateAvailable } from './versioning.js';
import { initExtras, launchExtra, renderExtra, extraClick, extraSubmit, extraInput, bindExtra } from './extras.js';
import { renderCalendarView, calendarFormSubmit, calendarAction } from './calendar.js';
import { renderFilesView, visibleFiles, isInside, selectionBar, statusText } from './files.js';

let api;
const local = {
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
const tracks = [
  { title: 'Тихое утро', artist: 'Karrenta Soundscapes', duration: 240, notes: [130.81, 164.81, 196], color: 'sage' },
  { title: 'Между строк', artist: 'Karrenta Soundscapes', duration: 216, notes: [146.83, 174.61, 220], color: 'sand' },
  { title: 'После дождя', artist: 'Karrenta Soundscapes', duration: 288, notes: [110, 138.59, 164.81], color: 'dusk' },
];
let audioContext, audioNodes = [], musicInterval;
export function initApps(value) {
  api = value;
  api.openFile = openFile;
  api.selectNote = id => { local.notes.selected = id; };
  api.state.events ||= [];
  api.terminal = { run: command => terminalRun(command) };
  api.music = {
    async control(action) {
      if (action === 'play' && !local.music.playing) await playMusic();
      if (action === 'pause' && local.music.playing) stopMusic();
      if (action === 'next' || action === 'prev') changeTrack(action === 'next' ? 1 : -1);
      api.refresh('music');
      const t = tracks[local.music.track];
      return { playing: local.music.playing, track: t.title, artist: t.artist };
    },
  };
  api.calculator = {
    type(expression) { local.calculator.expression = String(expression).replace(/[^0-9.()+\-*/%×÷]/g, ''); },
    evaluate() { const c = local.calculator; const source = c.expression || c.result; c.history = source + ' ='; c.result = calculate(source); c.expression = ''; },
    state() { const c = local.calculator; return { expression: c.expression, result: c.result }; },
  };
  initExtras(api);
  api.state.browser ||= {bookmarks:[],history:[],engine:'google'};
  if(api.state.browser.tabs?.length) {local.browser.tabs=api.state.browser.tabs;local.browser.active=Math.min(api.state.browser.active||0,local.browser.tabs.length-1);}
}
export function launchApp(id, params) {
  launchExtra(id,params);
  if (id === 'notes' && params.noteId) local.notes.selected = params.noteId;
  if (id === 'files' && params.folder) local.files.folder = params.folder;
  if (id === 'settings' && params.section) { local.settings.section = params.section; local.settings.listOpen = false; }
  if (id === 'gallery' && params.index !== undefined) local.gallery.index = params.index;
  if (id === 'browser' && params.url) navigateBrowser(params.url);
}
const activeFiles = () => api.state.files.filter(f => !f.deleted);
const formatDate = (stamp) => new Date(stamp).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
const formatTime = seconds => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
const objects = n => `${n} ${n % 100 >= 11 && n % 100 <= 14 ? 'объектов' : n % 10 === 1 ? 'объект' : n % 10 >= 2 && n % 10 <= 4 ? 'объекта' : 'объектов'}`;
function download(name, content, type = 'text/plain;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function fileCount(id) { return activeFiles().filter(f => f.parent === id).length; }
function art(file, cls = '') {
  return file.type === 'image' ? `<img class="art-image ${cls}" src="${esc(file.src)}" alt="${esc(file.name)}">` : `<div class="artwork art-${file.art || 'landscape'} ${cls}" role="img" aria-label="${esc(file.name)}"><span></span><i></i></div>`;
}
function ask(id, title, value, submit, label = 'Создать') {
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

function renderFiles() {
  return renderFilesView(api, local.files, { art });
}
// Выбор обновляет классы и панель на месте, без перерисовки окна: иначе второй клик двойного клика попадает уже в новый элемент и браузер не считает его двойным.
function updateFilesSelection(root) {
  const view = local.files, selected = new Set(view.selected);
  root.querySelectorAll('[data-file-id]').forEach(el => {
    const on = selected.has(el.dataset.fileId);
    el.classList.toggle('is-selected', on);
    el.querySelector('[aria-pressed]')?.setAttribute('aria-pressed', String(on));
  });
  const slot = root.querySelector('.file-selection-slot');
  if (slot) slot.innerHTML = selectionBar(api, view);
  const status = root.querySelector('.file-status-text');
  if (status) status.textContent = statusText(api, view);
}
function selectFile(id, e = {}, root) {
  // Два клика подряд открывают файл: второй клик приходит с detail = 2.
  if (e.detail === 2) { openFile(id); return; }
  const s = local.files, ids = visibleFiles(api, s).map(file => file.id);
  if (e.shiftKey && s.anchor && ids.includes(s.anchor)) {
    const [from, to] = [ids.indexOf(s.anchor), ids.indexOf(id)].sort((a, b) => a - b);
    s.selected = ids.slice(from, to + 1);
  } else if (e.ctrlKey || e.metaKey) {
    s.selected = s.selected.includes(id) ? s.selected.filter(item => item !== id) : [...s.selected, id];
    s.anchor = id;
  } else {
    s.selected = [id];
    s.anchor = id;
  }
  updateFilesSelection(root);
}
function deleteSelectedFiles() {
  const s = local.files, ids = [...s.selected];
  if (!ids.length) return;
  if (ids.length > 1 && !confirm(`Переместить в корзину ${ids.length} объектов?`)) return;
  ids.forEach(id => markDeleted(id, true));
  s.selected = [];
  api.persist(); api.refresh('files'); api.refresh('trash'); api.refresh('gallery'); api.desktop?.();
  api.toast(ids.length === 1 ? 'Перемещено в корзину' : `Перемещено в корзину: ${ids.length}`);
}
function moveFiles(ids, folderId) {
  const exists = folderId === 'home' || api.state.files.some(file => file.id === folderId && file.type === 'folder' && !file.deleted);
  if (!exists) return;
  let moved = 0;
  for (const id of ids) {
    const file = api.state.files.find(item => item.id === id && !item.deleted);
    if (!file || file.id === folderId || file.parent === folderId) continue;
    if (file.type === 'folder' && isInside(api, file.id, folderId)) continue;
    try { api.fs.move(id,folderId); } catch(error) { api.toast(error.message); continue; }
    moved++;
  }
  if (!moved) return;
  local.files.selected = [];
  api.persist(); api.refresh('files'); api.toast(`Перемещено: ${moved}`);
}
function filesKey(e) {
  if (e.target.closest('input, textarea')) return;
  const s = local.files;
  if (e.key === 'Escape' && s.selected.length) { s.selected = []; api.refresh('files'); }
  else if ((e.key === 'Delete' || e.key === 'Backspace') && s.selected.length) { e.preventDefault(); deleteSelectedFiles(); }
  else if (e.key === 'Enter' && s.selected.length === 1) openFile(s.selected[0]);
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); s.selected = visibleFiles(api, s).map(file => file.id); api.refresh('files'); }
}
function bindFiles(root) {
  const dropTarget = e => {
    if (!e.dataTransfer?.types.includes('application/x-karrenta-file')) return null;
    return e.target.closest?.('[data-drop-folder]') && root.contains(e.target) ? e.target.closest('[data-drop-folder]') : null;
  };
  root.ondragstart = e => {
    const item = e.target.closest('[data-file-id]'); if (!item) return;
    const s = local.files, id = item.dataset.fileId;
    if (!s.selected.includes(id)) { s.selected = [id]; s.anchor = id; }
    e.dataTransfer.setData('application/x-karrenta-file', JSON.stringify(s.selected));
    e.dataTransfer.effectAllowed = 'copyMove';
    document.body.classList.add('app-dragging');
  };
  root.ondragend = () => document.body.classList.remove('app-dragging');
  root.ondragover = e => { const target = dropTarget(e); if (!target) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; };
  root.ondrop = e => {
    const target = dropTarget(e); if (!target) return;
    e.preventDefault(); document.body.classList.remove('app-dragging');
    moveFiles(JSON.parse(e.dataTransfer.getData('application/x-karrenta-file') || '[]'), target.dataset.dropFolder);
  };
}
function navigateFiles(folder) {
  const s = local.files; s.folder = folder; s.query = ''; s.selected = []; s.history = s.history.slice(0, s.position + 1); s.history.push(folder); s.position++;
  api.refresh('files');
}
export function openFile(id) {
  const f = api.state.files.find(f => f.id === id && !f.deleted);
  if (!f) return;
  if (f.type === 'folder') { navigateFiles(id); return; }
  f.lastOpened = Date.now(); api.persist(); api.refresh('files');
  if (f.type === 'image' || f.type === 'art') { api.open('gallery', { index: imageFiles().findIndex(x => x.id === id) }); return; }
  const note = api.fs.ensureNote(id);api.persist();
  api.open('notes', { noteId: note.id });
}
function showFileMenu(id, root) {
  const f = api.state.files.find(f => f.id === id);
  root.querySelector('.file-context')?.remove();
  const div = document.createElement('div'); div.className = 'file-context glass';
  div.innerHTML = `<div class="small-muted">${esc(f.name)}</div><button data-action="file-favorite" data-id="${id}">${icon('star')}${f.favorite ? 'Убрать из избранного' : 'В избранное'}</button><button data-action="file-rename" data-id="${id}">${icon('edit')}Переименовать</button>${f.type !== 'folder' ? `<button data-action="file-download" data-id="${id}">${icon('download')}Скачать</button>` : ''}<button data-action="file-delete" data-id="${id}">${icon('trash')}В корзину</button>`;
  root.append(div);
  const dismiss = e => { if (!div.contains(e.target) && !e.target.closest('[data-action="file-menu"]')) { div.remove(); document.removeEventListener('pointerdown', dismiss); } };
  document.addEventListener('pointerdown', dismiss);
}
const liveNotes = () => api.state.notes.filter(n => !n.deleted);
function currentNote() { return liveNotes().find(n => n.id === local.notes.selected) || liveNotes()[0]; }
const noteStats = body => { const words = (body.trim().match(/\S+/g) || []).length; return `${words} сл. · ${body.length} симв. · ${Math.max(1, Math.round(words / 200))} мин чтения`; };
const noteShort = ts => { const d = new Date(ts), now = new Date(), diff = Math.floor((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5); return diff === 0 ? d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) : diff === 1 ? 'Вчера' : d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }); };
function renderNotes() {
  const note = currentNote(), query = (local.notes.query || '').trim().toLowerCase();
  const all = liveNotes().slice().sort((x, y) => (y.updated || 0) - (x.updated || 0));
  const list = query ? all.filter(n => (n.title + ' ' + n.body).toLowerCase().includes(query)) : all;
  const item = n => `<button class="note-item ${n.id === note?.id ? 'selected' : ''}" data-action="note-select" data-id="${n.id}" data-search="${esc((n.title + ' ' + n.body).toLowerCase())}"><b>${esc(n.title || 'Без названия')}</b><time>${noteShort(n.updated)}</time><span>${esc(n.body.replace(/\s+/g, ' ').slice(0, 64)) || 'Пустая заметка'}</span></button>`;
  const sidebar = `<aside class="notes-sidebar"><div class="notes-side-head"><h2>Заметки<small>${all.length}</small></h2><button class="icon-button" data-action="note-new" aria-label="Новая заметка">${icon('plus')}</button></div><label class="notes-search">${icon('search')}<input data-field="note-search" type="search" placeholder="Поиск по заметкам" aria-label="Поиск по заметкам" value="${esc(local.notes.query || '')}"></label><div class="notes-list">${list.map(item).join('')}<p class="notes-none" ${list.length ? 'hidden' : ''}>Ничего не найдено</p></div></aside>`;
  const tool = (kind, ico, label) => `<button class="icon-button" data-action="note-insert" data-id="${kind}" aria-label="${label}" title="${label}">${icon(ico)}</button>`;
  const editor = note ? `<div class="note-editor"><div class="note-date">${formatDate(note.updated)}</div><input class="note-title" data-field="note-title" aria-label="Заголовок заметки" value="${esc(note.title)}" placeholder="Без названия"><textarea data-field="note-body" class="note-body" aria-label="Текст заметки" placeholder="С чего начнём?" spellcheck="false">${esc(note.body)}</textarea></div><div class="note-footer"><span>${noteStats(note.body)}</span><span>${icon('leaf')} Мысли обретают форму</span></div>` : `<div class="app-empty">${icon('note')}<h2>Чистый лист</h2><p>Создайте заметку, чтобы начать.</p><button class="primary-button" data-action="note-new">Новая заметка</button></div>`;
  return `<div class="notes-layout ${local.notes.sidebar ? 'with-sidebar' : ''}">${local.notes.sidebar ? sidebar : ''}<div class="note-pane"><div class="notes-toolbar app-toolbar"><button class="icon-button sidebar-toggle" data-action="note-sidebar" aria-label="${local.notes.sidebar ? 'Скрыть' : 'Показать'} список заметок" aria-pressed="${local.notes.sidebar}" title="Боковая панель">${icon('sidebar')}</button><div class="note-format">${tool('check', 'checklist', 'Список задач')}${tool('bullet', 'list', 'Маркер')}${tool('quote', 'edit', 'Цитата')}${tool('rule', 'minus', 'Разделитель')}</div><span class="note-autosave">${icon('check')} ${api.isSaved() ? 'Сохранено' : 'Не сохранено — хранилище заполнено'}</span><div><button class="icon-button" data-action="note-export" aria-label="Скачать заметку">${icon('download')}</button><button class="icon-button" data-action="note-delete" aria-label="Удалить заметку">${icon('trash')}</button></div></div>${editor}</div></div>`;
}
function insertNote(kind, root) {
  const body = root.querySelector('.note-body'); if (!body) return;
  const pos = body.selectionStart, start = body.value.lastIndexOf('\n', pos - 1) + 1;
  const prefix = { check: '☐ ', bullet: '• ', quote: '❝ ' }[kind];
  if (kind === 'rule') { const at = body.value.indexOf('\n', pos); const end = at < 0 ? body.value.length : at; body.setRangeText('\n────────────\n', end, end, 'end'); }
  else if (!body.value.startsWith(prefix, start)) { body.setRangeText(prefix, start, start, 'end'); }
  body.focus({preventScroll:true}); updateNote('body', body.value, root);
}
function bindNoteKeys(root) {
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
function newNote() {
  const note=api.fs.createNote();local.notes.selected=note.id;api.refresh('notes');
  const input=document.querySelector('.note-title');input?.focus({preventScroll:true});input?.select();
}

function updateNote(field, value, root) {
  const note = currentNote(); if (!note) return;
  try { note[field] = value; } catch(error) { api.toast(error.message); return; } note.updated = Date.now();
  const saved=api.persist();
  api.refresh('files');api.widgets?.();
  const selected=[...root.querySelectorAll('[data-action="note-select"]')].find(el=>el.dataset.id===note.id);if(selected){selected.querySelector('b').textContent=note.title;selected.querySelector('span').textContent=note.body.replace(/\s+/g,' ').slice(0,64)||'Пустая заметка';selected.dataset.search=(note.title+' '+note.body).toLowerCase();const when=selected.querySelector('time');if(when)when.textContent=noteShort(note.updated);}
  const count = root.querySelector('.note-footer > span'); if (count) count.textContent = noteStats(note.body);
  root.querySelector('.note-autosave').innerHTML = saved ? `${icon('check')} Сохранено` : 'Не сохранено — хранилище заполнено';
}

function currentTab() { return local.browser.tabs[local.browser.active]; }
function navigateBrowser(value) {
  const url = resolveAddress(value,api.state.browser.engine);
  if (!url) {api.toast('Введите адрес сайта или поисковый запрос');return;}
  const tab = currentTab(); tab.url = url; tab.history = tab.history.slice(0, tab.position + 1); tab.history.push(url); tab.position++;
  tab.embedded=false;
  if(!url.startsWith('karrenta://')) {
    api.state.browser.history=[{url,at:Date.now()},...api.state.browser.history.filter(x=>x.url!==url)].slice(0,60);
    const link=document.createElement('a');link.href=url;link.target='_blank';link.rel='noopener noreferrer';link.click();
  }
  saveBrowser();
}
function saveBrowser(){api.state.browser.tabs=local.browser.tabs;api.state.browser.active=local.browser.active;api.persist();}
function renderBrowser() { return renderBrowserView(api,local.browser); }

function imageFiles() { return activeFiles().filter(f => ['image', 'art'].includes(f.type)); }
function renderGallery() {
  const images = imageFiles(); local.gallery.index = Math.min(local.gallery.index, Math.max(0, images.length - 1));
  const file = images[local.gallery.index];
  if (!file) return `<div class="app-empty">${icon('photo')}<h2>Ваша галерея</h2><p>Загрузите изображение в файловом менеджере.</p><button data-open="files" class="soft-button">Открыть файлы</button></div>`;
  return `<div class="gallery-layout"><div class="gallery-toolbar app-toolbar"><span>${esc(file.name)}</span><div><button class="icon-button ${file.favorite ? 'favorite-active' : ''}" data-action="gallery-favorite" aria-label="В избранное">${icon('heart')}</button><button class="icon-button" data-action="gallery-wallpaper" aria-label="Установить обои">${icon('desktop')}</button><button class="icon-button" data-action="gallery-download" aria-label="Скачать изображение">${icon('download')}</button></div></div><div class="gallery-stage"><button class="gallery-arrow left" data-action="gallery-prev" aria-label="Предыдущее изображение">${icon('back')}</button>${art(file)}<button class="gallery-arrow right" data-action="gallery-next" aria-label="Следующее изображение">${icon('chevron')}</button></div><div class="gallery-filmstrip">${images.map((f, i) => `<button class="${i === local.gallery.index ? 'selected' : ''}" data-action="gallery-select" data-id="${i}" aria-label="${esc(f.name)}">${art(f)}</button>`).join('')}<span>${local.gallery.index + 1} / ${images.length}</span></div></div>`;
}

function renderSettings() {
  const s = api.state.settings; const section = local.settings.section;
  const groups = [['Внешний вид', [['appearance', 'photo', 'Оформление'],['material','layout','Прозрачность'],['desktop','desktop','Рабочий стол'],['topbar','list','Верхняя панель'],['dock','grid','Dock'],['accessibility','sun','Удобство']]], ['Система', [['agent','spark','Агент'], ['system', 'settings', 'Система'], ['personal', 'home', 'Личное пространство']]], ['Прочее', [['updates','refresh','Обновления'], ['about', 'info', 'О системе']]]];
  let content;
  if (section === 'appearance') content = `<h1>Оформление</h1><p class="settings-description">Ваше пространство начинается с настроения.</p><h2>Обои рабочего стола</h2><div class="wallpaper-grid">${[['sage', 'Шалфей'], ['sand', 'Песчаник'], ['dusk', 'Сумерки'], ['lavender', 'Лаванда']].map(([key, name]) => `<button data-action="settings-wallpaper" data-id="${key}" class="wallpaper-choice ${s.wallpaper === key ? 'chosen' : ''}"><span class="wallpaper-thumb ${key}"></span><span>${name}${s.wallpaper === key ? icon('check') : ''}</span></button>`).join('')}</div><h2>Тема</h2>${themePicker(s)}<h2>Поверхность</h2><div class="settings-row"><span>Фактура стекла<small>Лёгкая зернистость на поверхности окон</small></span><button role="switch" aria-checked="${s.grain}" aria-label="Фактура стекла" class="toggle ${s.grain ? 'on' : ''}" data-action="settings-toggle" data-id="grain"><i></i></button></div><div class="material-caption">${icon('leaf')} Sand Blasted Glass — мягкий свет, ощутимая фактура.</div>`;
  else if (section === 'system') content = `<h1>Система</h1><p class="settings-description">Небольшие настройки для комфортной работы.</p><div class="settings-row"><span>Wi-Fi<small>Виртуальное подключение Karrenta Network</small></span><button role="switch" aria-label="Wi-Fi" aria-checked="${s.wifi}" class="toggle ${s.wifi ? 'on' : ''}" data-action="settings-toggle" data-id="wifi"><i></i></button></div><div class="settings-row"><span>Не беспокоить<small>Время для сосредоточенной работы</small></span><button role="switch" aria-label="Не беспокоить" aria-checked="${s.dnd}" class="toggle ${s.dnd ? 'on' : ''}" data-action="settings-toggle" data-id="dnd"><i></i></button></div><label class="settings-range"><span>${icon('sun')}Яркость</span><input type="range" data-field="brightness" min="45" max="100" value="${s.brightness}" aria-label="Яркость"></label><label class="settings-range"><span>${icon('volume')}Громкость музыки</span><input type="range" data-field="volume" min="0" max="100" value="${s.volume}" aria-label="Громкость музыки"></label><p class="settings-help">Эти переключатели управляют KarrentaOS внутри браузера.</p>`;
  else if (section === 'personal') content = `<h1>Личное пространство</h1><p class="settings-description">Здесь всё ваше.</p><label class="profile-field">Как к вам обращаться?<input data-field="profile-name" value="${esc(s.name)}" maxlength="30" placeholder="Ваше имя"></label><div class="settings-row"><span>Заметки<small>Сохраняются автоматически</small></span><strong>${api.state.notes.length}</strong></div><div class="settings-row"><span>Файлы<small>В локальном хранилище браузера</small></span><strong>${activeFiles().length}</strong></div><button class="soft-button export-space" data-action="settings-export">${icon('download')}Скачать резервную копию</button><p class="settings-help">Скачайте копию, чтобы сохранить заметки, файлы и настройки вне браузера.</p>`;
  else content = `<div class="settings-about"><span class="about-mark">k.</span><h1>KarrentaOS</h1><span class="version-badge">Версия ${release.version} · SB Glass</span><p>Ваше тихое цифровое пространство.<br>Создано для маленьких идей и больших замыслов.</p><div class="system-spec"><span>Оформление<b>Sand Blasted Glass</b></span><span>Среда<b>Веб-браузер</b></span><span>Хранение<b>Локально на устройстве</b></span></div><small>© 2026 Karrenta. Выдуманная система, настоящее настроение.</small></div>`;
  if(section==='appearance')content+=appearanceControls(s,api.state.styleProfiles||[]);
  content=customizationPage(section,s)??content;
  if(section==='agent'){if(!api.agentModels)api.loadAgentConfig?.();content=renderAgentSettings(api);}
  if(section==='about')content+=`<div class="release-details"><span>Сборка <b>${esc(release.build)}</b></span><span>Канал <b>${esc(release.channel)}</b></span><span>Выпуск <b>${release.releasedAt}</b></span></div>`;
  if(section==='updates')content=`<h1>Обновления</h1><p class="settings-description">KarrentaOS ${release.version} · ${release.channel}</p><div class="release-check"><button class="soft-button" data-action="release-check" ${local.update.checking?'disabled':''}>${icon('refresh')}${local.update.checking?'Проверка…':'Проверить обновления'}</button>${local.update.message?'<p role="status">'+esc(local.update.message)+'</p>':''}${local.update.available?'<button class="primary-button" data-action="release-reload">Обновить KarrentaOS</button>':''}</div><div class="release-history">${release.history.map(r=>`<article><header><h2>${r.version}</h2><time>${r.date}</time></header><ul>${r.changes.map(change=>'<li>'+esc(change)+'</li>').join('')}</ul></article>`).join('')}</div>`;
  if(section==='system')content+=`<button class="soft-button" data-open="windows">${icon('windows')}Связь с Windows</button>`;
  if(section==='personal')content+=`<button class="soft-button" data-action="settings-import">${icon('upload')}Объединить с резервной копией</button><p class="settings-help">Заметки, файлы и задачи из копии будут добавлены к вашим данным.</p><input type="file" accept="application/json,.json" data-backup-input hidden>`;
  // Каждому разделу — свой цвет значка и слова для поиска: поиск находит раздел и по его содержимому.
  const tones = { appearance: 'violet', material: 'sky', desktop: 'teal', topbar: 'indigo', dock: 'slate', accessibility: 'amber', agent: 'accent', system: 'grey', personal: 'rose', updates: 'green', about: 'ink' };
  const words = { appearance: 'обои тема тёмная светлая акцент цвет шрифт стиль настроение зернистость', material: 'прозрачность размытие стекло окна затемнение', desktop: 'часы виджеты значки ярлыки дата', topbar: 'верхняя панель меню часы секунды рабочие столы острова строка уведомления поиск', dock: 'панель приложений док dock размер скрытие сторона край закрепить подписи корзина полоса', accessibility: 'контраст текст размер движение анимация сенсор', agent: 'модель ключ инструменты доступ чат история openrouter', system: 'wifi яркость громкость не беспокоить windows', personal: 'имя профиль резервная копия данные импорт', updates: 'версия выпуск история', about: 'сборка версия karrentaos' };
  const query = (local.settings.query || '').trim().toLowerCase();
  const matches = (key, text) => !query || `${text} ${words[key] || ''}`.toLowerCase().includes(query);
  const current = groups.flatMap(([, items]) => items).find(([key]) => key === section) || ['about', 'info', 'О системе'];
  const found = groups.some(([, items]) => items.some(([key, , text]) => matches(key, text)));
  return `<div class="settings-layout settings-v33 ${local.settings.listOpen === false ? 'show-page' : 'show-list'}"><aside class="settings-sidebar"><button class="settings-profile ${section === 'personal' ? 'selected' : ''}" data-action="settings-section" data-id="personal"><span class="avatar">${esc(s.name[0] || 'Г')}</span><span class="settings-profile-text"><b>${esc(s.name)}</b><small>Личное пространство</small></span>${icon('chevron')}</button><label class="settings-search">${icon('search')}<input type="search" data-field="settings-search" placeholder="Поиск настроек" aria-label="Поиск настроек" value="${esc(local.settings.query || '')}" autocomplete="off"></label>${groups.map(([title, items]) => { const shown = items.filter(([key, , text]) => matches(key, text)); return shown.length ? `<div class="settings-nav-group"><span class="settings-nav-label">${title}</span>${shown.map(([key, ico, text]) => `<button class="sidebar-link ${key === section ? 'selected' : ''}" data-action="settings-section" data-id="${key}"><span class="nav-tile tone-${tones[key] || 'grey'}">${icon(ico)}</span>${text}</button>`).join('')}</div>` : ''; }).join('')}${found ? '' : '<p class="settings-nav-empty">Ничего не найдено</p>'}<div class="settings-sidebar-foot"><span class="brand-symbol">k.</span>KarrentaOS ${esc(release.version)}</div></aside><div class="settings-content" data-view="${section}"><div class="settings-page"><button class="settings-back" data-action="settings-list" aria-label="Все настройки">${icon('back')}Настройки</button><span class="settings-hero-icon tone-${tones[section] || 'grey'}" aria-hidden="true">${icon(current[1])}</span>${content}</div></div></div>`;
}

export function calculate(source) {
  const tokens = source.replace(/×/g, '*').replace(/÷/g, '/').match(/\d*\.?\d+|[()+\-*/%]/g) || [];
  let index = 0;
  function atom() {
    const token = tokens[index++];
    if (token === '-') return -atom();
    if (token === '+') return atom();
    if (token === '(') { const n = expression(); if (tokens[index++] !== ')') throw new Error('Скобки'); return n; }
    if (!token || !/^(\d*\.)?\d+$/.test(token)) throw new Error('Выражение');
    let n = Number(token);
    while (tokens[index] === '%') { index++; n /= 100; }
    return n;
  }
  function term() { let n = atom(); while (['*', '/'].includes(tokens[index])) { const op = tokens[index++]; const rhs = atom(); n = op === '*' ? n * rhs : n / rhs; } return n; }
  function expression() { let n = term(); while (['+', '-'].includes(tokens[index])) { const op = tokens[index++]; const rhs = term(); n = op === '+' ? n + rhs : n - rhs; } return n; }
  const result = expression();
  if (index !== tokens.length || !Number.isFinite(result)) throw new Error('Ошибка');
  return Number(result.toPrecision(12)).toString();
}
function renderCalculator() {
  const c = local.calculator;
  const keys = ['AC', '±', '%', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '⌫', '0', '.', '='];
  const tape = (c.tape || []).map((t, i) => `<button class="calc-tape-item" data-action="calc-recall" data-id="${i}"><small>${esc(t.source)} =</small><b>${esc(t.result)}</b></button>`).join('');
  return `<div class="calculator-layout calc-v33"><aside class="calc-tape" aria-label="История вычислений"><h3>История</h3>${tape || '<p class="small-muted">Здесь появятся результаты.</p>'}</aside><div class="calc-main"><div class="calc-display"><span>${esc(c.history || 'Немного ясности в цифрах')}</span><input aria-label="Выражение калькулятора" data-field="calc-expression" inputmode="decimal" value="${esc(c.expression || c.result)}" autocomplete="off"></div><div class="calc-keys">${keys.map(k => `<button data-action="calc-key" data-id="${k}" class="${['÷','×','−','+'].includes(k) ? 'operator' : k === '=' ? 'equals' : ['AC', '±', '%', '⌫'].includes(k) ? 'utility' : ''}">${k}</button>`).join('')}</div></div></div>`;
}
function calcKey(key) {
  const c = local.calculator;
  if (key === 'AC') { c.expression = ''; c.result = '0'; c.history = ''; }
  else if (key === '⌫') { c.expression = c.expression.slice(0, -1); c.result = '0'; }
  else if (key === '±') { c.expression = c.expression.startsWith('-') ? c.expression.slice(1) : '-' + (c.expression || c.result); }
  else if (key === '=') { try { const source = c.expression || c.result; c.history = source + ' ='; c.result = calculate(source); c.expression = ''; c.tape = [{ source, result: c.result }, ...(c.tape || [])].slice(0, 12); } catch { c.result = 'Ошибка'; c.expression = ''; } }
  else { if (['+', '−', '×', '÷', '%'].includes(key) && !c.expression) c.expression = c.result === 'Ошибка' ? '0' : c.result; c.expression += key.replace('−', '-'); }
  api.refresh('calculator');
}

function renderCalendar() {
  return renderCalendarView(local.calendar, api);
}
function terminalCwd(){try{api.fs.get(local.terminal.cwd);}catch{local.terminal.cwd='home';}return local.terminal.cwd;}
function renderTerminal() {
  return `<div class="terminal-layout"><div class="terminal-output" aria-live="polite">${local.terminal.lines.map(line => `<div class="terminal-line ${line.kind || ''}">${esc(line.text)}</div>`).join('')}</div><form class="terminal-prompt" data-form="terminal"><span>guest@karrenta</span><span class="terminal-path">${esc(api.fs.path(terminalCwd()).replace('/home/guest','~'))}</span><span>❯</span><input name="command" aria-label="Команда терминала" autocomplete="off" spellcheck="false"></form></div>`;
}
// Песочница для JavaScript: код выполняется в отдельном Web Worker. У него нет DOM, localStorage и файлов KarrentaOS,
// а сеть и часть API заменены на undefined. Это не граница безопасности браузера, а защита от случайных сбоев.
function sandboxWorker() {
  const text = value => typeof value === 'string' ? value : (() => { try { return JSON.stringify(value); } catch { return String(value); } })();
  const write = (kind, args) => postMessage({ kind, text: args.map(text).join(' ') });
  self.console = { log: (...args) => write('out', args), info: (...args) => write('out', args), warn: (...args) => write('out', args), error: (...args) => write('err', args) };
  for (const name of ['fetch', 'XMLHttpRequest', 'WebSocket', 'importScripts', 'indexedDB', 'caches']) {
    try { Object.defineProperty(self, name, { value: undefined, configurable: true }); } catch { /* В этом браузере свойство не переопределяется. */ }
  }
  onmessage = event => {
    try { (0, eval)(event.data); postMessage({ kind: 'done', error: false }); }
    catch (error) { postMessage({ kind: 'err', text: String(error && error.message || error) }); postMessage({ kind: 'done', error: true }); }
  };
}
// Python работает в Pyodide внутри того же Web Worker-песочницы. Сам Pyodide загружается с jsdelivr один раз за сеанс вкладки.
// После загрузки сеть и файловые API скрываются от пользовательского кода, как и в песочнице JavaScript.
function pythonWorker() {
  const send = (kind, text) => postMessage({ kind, text: String(text) });
  onmessage = async event => {
    try {
      const { loadPyodide } = await import('https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.mjs');
      const python = await loadPyodide({ stdout: line => send('out', line), stderr: line => send('err', line) });
      for (const name of ['fetch', 'XMLHttpRequest', 'WebSocket', 'importScripts', 'indexedDB', 'caches']) {
        try { Object.defineProperty(self, name, { value: undefined, configurable: true }); } catch { /* В этом браузере свойство не переопределяется. */ }
      }
      await python.runPythonAsync(event.data);
      postMessage({ kind: 'done', error: false });
    } catch (error) {
      send('err', error.message || error);
      postMessage({ kind: 'done', error: true });
    }
  };
}
function runInSandbox(code, source = sandboxWorker, limit = 3000) {
  return new Promise(resolve => {
    const url = URL.createObjectURL(new Blob([`(${source})()`], { type: 'text/javascript' }));
    const worker = new Worker(url);
    const lines = []; let finished = false;
    const finish = (error, note) => {
      if (finished) return; finished = true;
      clearTimeout(timer); worker.terminate(); URL.revokeObjectURL(url);
      if (note) lines.push(note);
      resolve({ output: lines.join('\n').slice(0, 4000), error });
    };
    const timer = setTimeout(() => finish(true, 'Остановлено: программа работала дольше ' + limit / 1000 + ' секунд.'), limit);
    worker.onmessage = ({ data }) => {
      if (data.kind === 'done') return finish(data.error);
      if (lines.length < 200) lines.push(data.kind === 'err' ? 'Ошибка: ' + data.text : data.text);
    };
    worker.onerror = event => finish(true, 'Ошибка: ' + (event.message || 'не удалось запустить'));
    worker.postMessage(code);
  });
}
async function runTerminalFile(name) {
  const s = local.terminal;
  let target;try { target=api.fs.get(pathRef(name),s.cwd); } catch { /* Report below. */ }
  let output, error = false;
  if (!target || target.type !== 'text') { output = 'Файл не найден: ' + name; error = true; }
  else if (!/\.(js|py)$/i.test(target.name)) { output = 'В песочнице запускаются только .js и .py файлы'; error = true; }
  else { ({ output, error } = /\.py$/i.test(target.name) ? await runInSandbox(target.content, pythonWorker, 30000) : await runInSandbox(target.content)); output ||= '(нет вывода)'; }
  s.lines.push({ text: output, kind: error ? 'error' : '' });
  s.lines = s.lines.slice(-120);
  api.refresh('terminal');
  return output;
}
export function terminalRun(command) {
  const s=local.terminal,raw=command.trim();if(!raw)return '';terminalCwd();
  s.history.push(raw);s.cursor=s.history.length;s.lines.push({text:api.fs.path(s.cwd)+' ❯ '+raw,kind:'command'});
  let output='',error=false;
  try {
    const [word,...args]=tokenize(raw),cmd=word.toLowerCase();
    if(cmd==='run')return runTerminalFile(args[0]);
    const result=shellCommand(api.fs,s,raw);
    if(result!==undefined)output=result;
    else if(cmd==='help')output='KNFS · '+api.fs.path(s.cwd)+'\n\nls [путь] · cd [папка] · pwd · cat путь\ntouch путь · mkdir путь · write путь текст\necho текст > путь · echo текст >> путь\ncp откуда куда · mv откуда куда · rm путь · restore id\nhead путь [число] · grep текст путь · wc путь\nopen приложение|путь · run файл.js|файл.py\ncalc выражение · theme · date · whoami · neofetch · clear\n\nПути: /home/guest, ~, .., вложенные папки. Имена с пробелами заключайте в кавычки.';
    else if(cmd==='open'){const name=args.join(' ');if(apps[name])api.open(name);else openFile(api.fs.get(name,s.cwd).id);output='Открыто: '+name;}
    else if(cmd==='calc')output=String(calculate(args.join(' ')));
    else if(cmd==='clear')s.lines=[];
    else if(cmd==='theme'){api.state.settings.theme=api.state.settings.dark?'light':'dark';api.persist();api.applySettings();output='Оформление изменено';}
    else if(cmd==='date')output=new Date().toLocaleString('ru-RU',{timeZone:api.state.settings.clockZone||'Europe/Minsk'});
    else if(cmd==='whoami')output=api.state.settings.name+' (guest)';
    else if(cmd==='neofetch')output='k.  KarrentaOS '+release.version+'\nKNFS · Sand Blasted Glass\nФайлов: '+activeFiles().length+'\n'+api.fs.path(s.cwd);
    else throw new Error('Команда не найдена: '+word+'. Введите help.');
  } catch(e) {output=e.message;error=true;}
  if(output)s.lines.push({text:output,kind:error?'error':''});s.lines=s.lines.slice(-120);api.refresh('terminal');
  if(error)throw new Error(output);return output;
}

function renderMusic() {
  const s = local.music, t = tracks[s.track];
  const eq='<span class="music-eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span>';
  return `<div class="music-layout music-v33 tone-${t.color} ${s.playing ? 'is-playing' : ''}"><div class="music-player"><span class="music-now">${s.playing ? eq + 'Сейчас играет' : 'Пауза'}</span><div class="album-art ${t.color}"><span class="album-orbit"></span><span class="album-caption">Karrenta<br>Soundscapes</span><span class="album-number">0${s.track + 1}</span></div><div class="track-title"><div><h1>${t.title}</h1><p>${t.artist}</p></div><button class="icon-button ${s.liked ? 'favorite-active' : ''}" data-action="music-like" aria-label="Добавить в любимые">${icon('heart')}</button></div><input class="music-progress" type="range" min="0" max="${t.duration}" value="${s.elapsed}" data-field="music-seek" aria-label="Позиция воспроизведения"><div class="track-time"><span data-elapsed>${formatTime(s.elapsed)}</span><span>${formatTime(t.duration)}</span></div><div class="playback-controls"><button class="icon-button" data-action="music-prev" aria-label="Предыдущая композиция">${icon('prev')}</button><button class="play-button" data-action="music-play" aria-label="${s.playing ? 'Пауза' : 'Воспроизвести'}">${icon(s.playing ? 'pause' : 'play')}</button><button class="icon-button" data-action="music-next" aria-label="Следующая композиция">${icon('next')}</button></div></div><aside class="music-playlist"><span class="small-muted">Для вашего пространства</span><h2>Тише, пожалуйста.</h2><p>Три звуковых пейзажа,<br>чтобы услышать свои мысли.</p>${tracks.map((track, i) => `<button class="playlist-track ${i === s.track ? 'selected' : ''}" data-action="music-track" data-id="${i}"><span class="track-index">${i === s.track && s.playing ? eq : '0' + (i + 1)}</span><span><b>${track.title}</b><small>${formatTime(track.duration)}</small></span>${i === s.track ? '<span class="status-dot"></span>' : ''}</button>`).join('')}<div class="music-footnote">${icon('leaf')} Синтезированные эмбиент-композиции</div></aside></div>`;
}
async function playMusic() {
  if (local.music.playing) { stopMusic(); api.refresh('music'); return; }
  try {
    audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
    await audioContext.resume();
    audioNodes.forEach(n => { try { n.stop(); } catch {} }); audioNodes = [];
    const master = audioContext.createGain(); master.gain.value = .0001; master.gain.exponentialRampToValueAtTime(Math.max(.0001, api.state.settings.volume / 100 * .12), audioContext.currentTime + 1.8); master.connect(audioContext.destination);
    tracks[local.music.track].notes.forEach((frequency, i) => {
      const oscillator = audioContext.createOscillator(); oscillator.type = 'sine'; oscillator.frequency.value = frequency; oscillator.detune.value = i * 3 - 3;
      const gain = audioContext.createGain(); gain.gain.value = 1 / (i + 1);
      oscillator.connect(gain); gain.connect(master); oscillator.start(); audioNodes.push(oscillator);
    });
    local.music.playing = true;
    clearInterval(musicInterval);
    musicInterval = setInterval(() => {
      if (!local.music.playing) return;
      local.music.elapsed++;
      if (local.music.elapsed >= tracks[local.music.track].duration) { changeTrack(1); return; }
      master.gain.setTargetAtTime(Math.max(.0001, api.state.settings.volume / 100 * .12), audioContext.currentTime, .3);
      const slider = document.querySelector('.music-progress'); if (slider) slider.value = local.music.elapsed;
      const elapsed = document.querySelector('[data-elapsed]'); if (elapsed) elapsed.textContent = formatTime(local.music.elapsed);
    }, 1000);
    api.refresh('music');
  } catch { api.toast('Звук недоступен в этом браузере'); }
}
function stopMusic() { audioNodes.forEach(n => { try { n.stop(); } catch {} }); audioNodes = []; local.music.playing = false; clearInterval(musicInterval); }
function changeTrack(direction, absolute = false) { const wasPlaying = local.music.playing; stopMusic(); local.music.track = absolute ? direction : (local.music.track + direction + tracks.length) % tracks.length; local.music.elapsed = 0; if (wasPlaying) playMusic(); else api.refresh('music'); }

function renderTrash() {
  const deleted = api.state.files.filter(f => f.deleted && !api.state.files.find(p => p.id === f.parent)?.deleted);
  return `<div class="trash-layout"><div class="trash-heading"><div><h1>Корзина</h1><p>${deleted.length ? 'Передумать — тоже можно.' : 'Ничего лишнего.'}</p></div>${deleted.length ? '<button class="soft-button" data-action="trash-empty">Очистить корзину</button>' : ''}</div>${deleted.length ? `<div class="trash-list">${deleted.map(f => `<div>${icon(f.type === 'folder' ? 'folder' : 'file')}<span>${esc(f.name)}</span><button class="soft-button" data-action="trash-restore" data-id="${f.id}">${icon('restore')}Восстановить</button></div>`).join('')}</div>` : `<div class="app-empty">${icon('trash')}<h2>Корзина пуста</h2><p>Удалённые файлы появятся здесь.<br>Их можно будет вернуть на место.</p></div>`}</div>`;
}
function renderAbout() { return `<div class="about-layout"><span class="about-mark">k.</span><h1>KarrentaOS</h1><span class="version-badge">${release.version} · Sand Blasted Glass</span><p>Немного тишины.<br>Больше возможностей.</p><small>Выдуманная операционная система в вашем браузере.<br>Заметки, файлы и настройки сохраняются на этом устройстве.</small><button class="soft-button" data-open="settings">Освоиться в пространстве ${icon('chevron')}</button><span class="about-copyright">© 2026 Karrenta</span></div>`; }

export function renderApp(id) {
  return renderExtra(id) ?? ({ files: renderFiles, notes: renderNotes, browser: renderBrowser, gallery: renderGallery, settings: renderSettings, calculator: renderCalculator, calendar: renderCalendar, terminal: renderTerminal, music: renderMusic, trash: renderTrash, about: renderAbout })[id]?.() ?? '';
}
function markDeleted(id, deleted) { return deleted ? api.fs.trash(id) : api.fs.restore(id); }

function galleryDownload() {
  const file = imageFiles()[local.gallery.index];
  if (file.type === 'image') { const a = document.createElement('a'); a.href = file.src; a.download = file.name.endsWith('.png') ? file.name : file.name + '.png'; a.click(); }
  else api.toast('Это встроенная иллюстрация. Скачайте обои «Тихая форма».');
}

async function handleClick(id, e, root) {
  const customToggle=e.target.closest('[data-custom-toggle]');
  if(customToggle){const key=customToggle.dataset.customToggle;api.state.settings[key]=!api.state.settings[key];customChanged();return;}
  const customTheme=e.target.closest('[data-custom-theme]');
  if(customTheme){api.state.settings.theme=customTheme.dataset.customTheme;customChanged();return;}
  const customAccent=e.target.closest('[data-custom-accent]');
  if(customAccent){api.state.settings.accent=customAccent.dataset.customAccent;customChanged();return;}
  const customPreset=e.target.closest('[data-custom-preset]');
  if(customPreset){const preset=stylePresets.find(p=>p.id===customPreset.dataset.customPreset);if(preset){Object.assign(api.state.settings,{wallpaper:preset.wallpaper,accent:preset.accent,dark:preset.dark,theme:preset.dark?'dark':'light',customWallpaper:undefined});customChanged();api.toast('Стиль «'+preset.name+'» применён');}return;}
  const customApp=e.target.closest('[data-custom-app]');
  if(customApp){const key=customApp.dataset.customList,id=customApp.dataset.customApp;const items=api.state.settings[key];api.state.settings[key]=items.includes(id)?items.filter(x=>x!==id):[...items,id];customChanged();return;}
  const savedStyle=e.target.closest('[data-custom-saved]');
  if(savedStyle){const profile=api.state.styleProfiles?.find(p=>p.id===savedStyle.dataset.customSaved);if(profile){Object.assign(api.state.settings,profile.settings);customChanged();api.toast('Стиль «'+profile.name+'» применён');}return;}
  const extra=e.target.closest('[data-extra]');
  if(extra){await extraClick(extra.dataset.extra,extra.dataset.id,root);return;}
  if(e.target.closest('[data-agent-settings-link]')){api.open('settings',{section:'agent'});return;}
  const target = e.target.closest('[data-action]'); if (!target) return;
  const action = target.dataset.action, key = target.dataset.id;
  if(calendarAction(api,local.calendar,action,key))return;
  if(action==='agent-settings-reset'){api.state.agentSettings={};api.persist();api.refresh('settings');api.refresh('agent');return;}
  if(action==='agent-history-clear'){if(confirm('Удалить все чаты агента? Файлы и заметки сохранятся.')){api.stopAgent?.();api.clearAgentHistory();api.refresh('settings');api.refresh('agent');}return;}
  const file = api.state.files.find(f => f.id === key);
  if(action==='release-check'){local.update.checking=true;api.refresh('settings');try{const response=await fetch('./release.json',{cache:'no-store'});if(!response.ok)throw new Error();const latest=await response.json();if(typeof latest.build!=='string')throw new Error();local.update.available=updateAvailable(release,latest);local.update.message=local.update.available?'Доступна версия '+latest.version+'. Ваши данные сохранятся.':compareVersions(latest.version,release.version)<0?'Установленная версия новее доступной на сервере.':'Установлена актуальная версия '+release.version+'.';}catch{local.update.message='Не удалось проверить обновления. Попробуйте позже.';}finally{local.update.checking=false;api.refresh('settings');}}
  if(action==='release-reload'){api.persist();location.reload();}
  if(action==='custom-save')ask('settings','Название вашего стиля','Мой стиль',name=>{api.state.styleProfiles||=[];api.state.styleProfiles.unshift({id:crypto.randomUUID(),name:name.slice(0,50),settings:styleSnapshot(api.state.settings)});api.persist();api.refresh('settings');api.toast('Стиль сохранён');},'Сохранить');
  if(action==='custom-export'){download('karrenta-style.json',JSON.stringify({kind:'karrenta-style',version:1,settings:styleSnapshot(api.state.settings)},null,2),'application/json');api.toast('Оформление экспортировано');}
  if(action==='custom-import'){
    const input=root.querySelector('[data-style-input]');input.value='';input.onchange=async()=>{try{const file=input.files[0];if(!file)return;if(file.size>3*1024*1024)throw new Error('Файл больше 3 МБ');api.state.settings=importStyle(JSON.parse(await file.text()),api.state.settings);customChanged();api.toast('Оформление импортировано');}catch(error){api.toast(error instanceof SyntaxError?'Не удалось прочитать JSON':error.message);}};input.click();
  }
  if(action==='custom-reset'){const preserve={name:api.state.settings.name,volume:api.state.settings.volume,brightness:api.state.settings.brightness};Object.assign(api.state.settings,structuredClone(appearanceDefaults),{wallpaper:'sage',dark:false,grain:true,motion:true,widgets:true,customWallpaper:undefined},preserve);customChanged();api.toast('Оформление сброшено');}
  if(action==='custom-wallpaper-reset'){api.state.settings.customWallpaper=undefined;customChanged();}
  if(action==='custom-wallpaper'){
    const input=root.querySelector('[data-wallpaper-input]');input.value='';input.onchange=async()=>{const file=input.files[0];if(!file)return;if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>2*1024*1024){api.toast('Выберите PNG, JPEG или WebP до 2 МБ');return;}try{const src=await new Promise((yes,no)=>{const reader=new FileReader();reader.onload=()=>yes(reader.result);reader.onerror=no;reader.readAsDataURL(file);});api.state.settings.customWallpaper=src;customChanged();api.toast('Ваши обои установлены');}catch{api.toast('Не удалось открыть изображение');}};input.click();
  }
  if (action === 'file-select') selectFile(key, e, root);
  if (action === 'file-sort') { local.files.sort = key; api.refresh('files'); }
  if (action === 'file-clear-search') { local.files.query = ''; api.refresh('files'); }
  if (action === 'file-clear-selection') { local.files.selected = []; api.refresh('files'); }
  if (action === 'file-delete-selected') deleteSelectedFiles();
  if (action === 'file-nav') navigateFiles(key);
  if (action === 'file-open') openFile(key);
  if (action === 'files-sidebar') { local.files.sidebar = local.files.sidebar === false; api.refresh('files'); }
  if (action === 'browser-sidebar') { local.browser.sidebar = local.browser.sidebar === false; api.refresh('browser'); }
  if (action === 'file-back' && local.files.position > 0) { local.files.folder = local.files.history[--local.files.position]; local.files.query = ''; api.refresh('files'); }
  if (action === 'file-forward' && local.files.position < local.files.history.length - 1) { local.files.folder = local.files.history[++local.files.position]; local.files.query = ''; api.refresh('files'); }
  if (action === 'file-view') { local.files.view = key; api.refresh('files'); }
  if (action === 'file-new') {
    root.querySelector('.file-context')?.remove();
    const div = document.createElement('div'); div.className = 'file-context glass';
    div.innerHTML = `<button data-action="file-new-folder">${icon('folder')}Новая папка</button><button data-action="file-new-text">${icon('note')}Текстовый документ</button><button data-action="file-upload">${icon('upload')}Загрузить файлы</button>`; root.append(div);
  }
  if (action === 'file-new-folder' || action === 'file-new-text') {
    root.querySelector('.file-context')?.remove(); const folder = action === 'file-new-folder';
    ask('files', folder ? 'Новая папка' : 'Новый документ', folder ? 'Новая папка' : 'Без названия.txt', name => {
      const parent = ['recent', 'favorites'].includes(local.files.folder) ? 'home' : local.files.folder;
      if (activeFiles().some(f => f.parent === parent && f.name === name)) { api.toast('Такое название уже есть в папке'); return; }
      try { const f=api.fs.create(name,{type:folder?'folder':'text',content:''},parent);if(!folder)openFile(f.id); } catch(error) { api.toast(error.message); }
    });
  }
  if (action === 'file-upload') {
    root.querySelector('.file-context')?.remove();
    const upload = document.querySelector('#file-upload'); upload.value = '';
    upload.onchange = async () => {
      const parent = id==='browser'?'downloads':['recent', 'favorites'].includes(local.files.folder) ? 'downloads' : local.files.folder;
      for (const f of upload.files) {
        if (f.size > 2 * 1024 * 1024) { api.toast(`${f.name}: файл больше 2 МБ`); continue; }
        const image = f.type.startsWith('image/');
        if (!image && !(f.type.startsWith('text/') || /\.(txt|md|json|csv|js|css|html|log)$/i.test(f.name))) { api.toast('Поддерживаются изображения и текстовые файлы'); continue; }
        const item = { id: crypto.randomUUID(), name: f.name, parent, type: image ? 'image' : 'text' };
        if (image) item.src = await new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(f); });
        else item.content = await f.text();
        try { api.fs.importFile(item,parent); } catch(error) { api.toast(error.message); }
      }
      api.persist(); api.refresh('files'); api.refresh('gallery'); api.refresh('browser');api.toast('Файлы добавлены');
    }; upload.click();
  }
  if (action === 'file-menu') showFileMenu(key, root);
  if (action === 'file-favorite') { file.favorite = !file.favorite; api.persist(); api.refresh('files'); }
  if (action === 'file-rename') { root.querySelector('.file-context')?.remove(); ask('files', 'Переименовать', file.name, name => { try { api.fs.move(key,api.fs.path(file.parent)+'/'+name); } catch(error) { api.toast(error.message); } }, 'Сохранить'); }
  if (action === 'file-delete') { markDeleted(key, true); api.persist(); api.refresh('files'); api.refresh('trash'); api.refresh('gallery'); api.toast('Перемещено в корзину'); }
  if (action === 'file-download') { root.querySelector('.file-context')?.remove(); if (file.type === 'text') download(file.name, file.content); else { local.gallery.index = imageFiles().findIndex(f => f.id === key); galleryDownload(); } }
  if (action === 'note-sidebar') { local.notes.sidebar = !local.notes.sidebar; api.refresh('notes'); }
  if (action === 'note-select') { local.notes.selected = key; api.refresh('notes'); }
  if (action === 'note-new') newNote();
  if (action === 'note-insert') insertNote(key, root);
  if (action === 'note-export' && currentNote()) download((currentNote().title || 'Заметка') + '.txt', currentNote().body);
  if (action === 'note-delete' && currentNote()) {
    const note = currentNote();
    api.fs.trash(note.fileId);local.notes.selected=liveNotes()[0]?.id;
    api.persist(); api.refresh('notes'); api.refresh('trash'); api.refresh('files'); api.toast('Заметка перемещена в корзину');
  }
  if (action === 'browser-nav') { navigateBrowser(key); api.refresh('browser'); }
  if (action === 'browser-new') { local.browser.tabs.push({ url: 'karrenta://start', history: ['karrenta://start'], position: 0 }); local.browser.active = local.browser.tabs.length - 1; api.refresh('browser'); }
  if (action === 'browser-tab') { local.browser.active = Number(key); api.refresh('browser'); }
  if (action === 'browser-close') { closeBrowserTab(local.browser,Number(key));api.refresh('browser'); }
  if (action === 'browser-back' && currentTab().position > 0) { const t = currentTab(); t.url = t.history[--t.position]; api.refresh('browser'); }
  if (action === 'browser-forward' && currentTab().position < currentTab().history.length - 1) { const t = currentTab(); t.url = t.history[++t.position]; api.refresh('browser'); }
  if (action === 'browser-refresh') api.refresh('browser');
  if (action === 'browser-embed'){currentTab().embedded=true;api.refresh('browser');}
  if (action === 'browser-bookmark') {const url=currentTab().url;const b=api.state.browser.bookmarks;api.state.browser.bookmarks=b.includes(url)?b.filter(x=>x!==url):[url,...b];saveBrowser();api.refresh('browser');}
  if(action.startsWith('browser-'))saveBrowser();
  if (action === 'gallery-next' || action === 'gallery-prev') { const count = imageFiles().length; local.gallery.index = (local.gallery.index + (action.endsWith('next') ? 1 : -1) + count) % count; api.refresh('gallery'); }
  if (action === 'gallery-select') { local.gallery.index = Number(key); api.refresh('gallery'); }
  if (action === 'gallery-favorite') { const f = imageFiles()[local.gallery.index]; f.favorite = !f.favorite; api.persist(); api.refresh('gallery'); api.refresh('files'); }
  if (action === 'gallery-download') galleryDownload();
  if (action === 'gallery-wallpaper') { const f = imageFiles()[local.gallery.index]; if (f.type === 'image') { api.state.settings.customWallpaper = f.src; document.querySelector('#desktop').style.setProperty('--wallpaper-image', `url("${f.src.replace(/["\n\r\\]/g, '')}")`); api.persist(); api.toast('Обои изменены'); } else api.toast('Выберите изображение, чтобы установить обои'); }
  if (action === 'settings-section') { local.settings.section = key; local.settings.listOpen = false; api.refresh('settings'); }
  if (action === 'settings-list') { local.settings.listOpen = true; api.refresh('settings'); }
  if (action === 'settings-wallpaper') { api.state.settings.wallpaper = key; delete api.state.settings.customWallpaper; document.querySelector('#desktop').style.removeProperty('--wallpaper-image'); api.persist(); api.applySettings(); api.refresh('settings'); }
  if (action === 'settings-toggle') { api.state.settings[key] = !api.state.settings[key]; if (key === 'dark') api.state.settings.theme = api.state.settings.dark ? 'dark' : 'light'; api.persist(); api.applySettings(); api.refresh('settings'); }
  if (action === 'settings-export') { download('karrenta-backup.json', JSON.stringify(api.state, null, 2), 'application/json'); api.toast('Резервная копия скачана'); }
  if(action==='settings-import') {
    const input=root.querySelector('[data-backup-input]');input.value='';
    input.onchange=async()=>{
      try {
        const file=input.files[0];if(!file)return;if(file.size>8*1024*1024)throw new Error('Копия больше 8 МБ');
        const before=JSON.parse(JSON.stringify(api.state));try{mergeBackup(api.state,JSON.parse(await file.text()));api.fs.bindNotes();if(api.persist()===false)throw new Error('Не удалось сохранить импорт');}catch(error){Object.assign(api.state,before);api.fs.bindNotes();throw error;}
        api.persist();for(const id of ['settings','notes','files','tasks'])api.refresh(id);api.widgets?.();api.toast('Данные из копии добавлены');
      }catch(error){api.toast(error instanceof SyntaxError?'Не удалось прочитать JSON':error.message);}
    };input.click();
  }
  if (action === 'calc-key') calcKey(key);
  if (action === 'calc-recall') { const t = local.calculator.tape?.[Number(key)]; if (t) { local.calculator.expression = t.result; api.refresh('calculator'); } }
  if (action === 'calendar-note') { const c=local.calendar;const note=api.fs.createNote('Планы на '+new Date(c.year,c.month,c.day).toLocaleDateString('ru-RU'));api.open('notes',{noteId:note.id}); }
  if (action === 'music-play') playMusic();
  if (action === 'music-next') changeTrack(1);
  if (action === 'music-prev') changeTrack(-1);
  if (action === 'music-track') changeTrack(Number(key), true);
  if (action === 'music-like') { local.music.liked = !local.music.liked; api.refresh('music'); }
  if (action === 'trash-restore') { markDeleted(key, false); api.persist(); api.refresh('trash'); api.refresh('files'); api.refresh('gallery'); api.toast('Файл восстановлен'); }
  if (action === 'trash-empty') { if(confirm('Удалить всё из корзины навсегда?')) api.fs.emptyTrash(); }
}

// Клик по ☐ или ☑ в начале строки переключает отметку. Текстовое поле не умеет кликабельные элементы, поэтому ловим положение курсора.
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
export function bindApp(id, root) {
  bindExtra(id,root);
  if(id==='browser') {
    root.querySelectorAll('.browser-tab > button:first-child > span').forEach((span,i)=>span.textContent=siteLabel(local.browser.tabs[i].url));
  }
  if(id==='notes') { bindNoteChecks(root); bindNoteKeys(root); }
  // Переключатели, ползунки и списки, идущие подряд, собираются в одну карточку, как группы в настройках iOS.
  const settingsItem = n => n?.matches?.('.settings-row, .settings-range, .custom-range, .custom-select');
  if(id==='settings') root.querySelectorAll('.settings-page > :is(.settings-row, .settings-range, .custom-range, .custom-select)').forEach(row => { if (row.parentElement.classList.contains('settings-card')) return; const card = document.createElement('div'); card.className = 'settings-card'; row.before(card); let n = row; while (settingsItem(n)) { const next = n.nextElementSibling; card.append(n); n = next; } });
  if(id==='notes' && currentNote())root.querySelector('.notes-toolbar > div').insertAdjacentHTML('afterbegin',`<button class="icon-button" data-open="windows" data-note-windows="${esc(currentNote().id)}" aria-label="Отправить заметку в Windows">${icon('windows')}</button>`);
  root.querySelectorAll('.sidebar-link').forEach(link => {
    if (!link.hasAttribute('aria-label')) link.setAttribute('aria-label', link.textContent.trim());
  });
  // Assign handlers instead of accumulating listeners when a window is refreshed.
  root.onclick = e => { handleClick(id, e, root).catch(error => api.toast(error.message||'Не удалось выполнить действие')); };
  if (id === 'files') bindFiles(root);
  root.oninput = e => {
    if(e.target.dataset.agentSetting){const key=e.target.dataset.agentSetting;api.state.agentSettings={...agentSettings(api.state),[key]:e.target.type==='checkbox'?e.target.checked:e.target.type==='range'?Number(e.target.value):e.target.value};api.state.agentSettings=agentSettings(api.state);api.persist();const output=root.querySelector('[data-agent-output="'+key+'"]');if(output)output.textContent=api.state.agentSettings[key];if(key==='access')api.refresh('settings');api.refresh('agent');return;}
    if(e.target.dataset.custom){const key=e.target.dataset.custom;api.state.settings[key]=e.target.type==='range'?Number(e.target.value):e.target.value;api.state.settings=normalizeAppearance(api.state.settings);api.persist();api.applySettings();const output=root.querySelector(`[data-output="${key}"]`);if(output)output.textContent=api.state.settings[key]+(e.target.dataset.unit||'');return;}
    if(e.target.dataset.extraField)extraInput(e.target.dataset.extraField,e.target.value);
    const field = e.target.dataset.field;
    if(field==='search-engine'){api.state.browser.engine=e.target.value;saveBrowser();}
    if (field === 'settings-search') { local.settings.query = e.target.value; api.refresh('settings'); return; }
    if (field === 'note-search') { local.notes.query = e.target.value; const q = e.target.value.trim().toLowerCase(); let shown = 0; root.querySelectorAll('.note-item').forEach(el => { const hit = !q || el.dataset.search.includes(q); el.hidden = !hit; if (hit) shown++; }); const none = root.querySelector('.notes-none'); if (none) none.hidden = shown > 0; }
    if (field === 'note-title') updateNote('title', e.target.value, root);
    if (field === 'note-body') updateNote('body', e.target.value, root);
    if (field === 'file-search') {
      const input = e.target, pos = input.selectionStart; local.files.query = input.value;
      api.refresh('files'); const next = document.querySelector('[data-field="file-search"]'); next?.focus({preventScroll:true}); next?.setSelectionRange(pos, pos);
    }
    if (field === 'brightness' || field === 'volume') { api.state.settings[field] = Number(e.target.value); api.persist(); api.applySettings(); }
    if (field === 'profile-name') { api.state.settings.name = e.target.value || 'Гость'; api.persist(); }
    if (field === 'calc-expression') local.calculator.expression = e.target.value.replace(/[^0-9.()+\-*/%×÷]/g, '');
    if (field === 'music-seek') { local.music.elapsed = Number(e.target.value); const label = root.querySelector('[data-elapsed]'); if (label) label.textContent = formatTime(local.music.elapsed); }
  };
  root.onsubmit = e => {
    if(e.target.dataset.extraForm){e.preventDefault();extraSubmit(e.target.dataset.extraForm,e.target).catch(error=>api.toast(error.message));return;}
    const form = e.target.dataset.form; if (!form) return; e.preventDefault();
    if (form.startsWith('browser-')) { navigateBrowser(new FormData(e.target).get('url')); api.refresh('browser'); }
    if (form === 'terminal') Promise.resolve().then(()=>terminalRun(new FormData(e.target).get('command'))).catch(()=>{});
    if (form === 'calendar-event') calendarFormSubmit(api, new FormData(e.target), local.calendar);
  };
  root.onkeydown = e => {
    if (id === 'files') filesKey(e);
    if (id === 'calculator' && e.key === 'Enter') { e.preventDefault(); calcKey('='); }
    if (id === 'terminal' && e.target.name === 'command' && ['ArrowUp', 'ArrowDown'].includes(e.key)) { e.preventDefault(); const s = local.terminal; s.cursor = Math.max(0, Math.min(s.history.length, s.cursor + (e.key === 'ArrowUp' ? -1 : 1))); e.target.value = s.history[s.cursor] || ''; }
  };
  if (id === 'terminal') { const out = root.querySelector('.terminal-output'); out.scrollTop = out.scrollHeight; }
}
export function cleanupApp(id) { if (id === 'music') stopMusic(); }
function customChanged(){api.state.settings=normalizeAppearance(api.state.settings);api.persist();api.applySettings();api.refresh('settings');}
