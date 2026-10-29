import { icon, appIcon, esc, apps } from './icons.js';
import { resolveAddress, siteLabel, closeBrowserTab } from './browser-routing.js';
import { mergeBackup } from './backup.js';
import { appearanceDefaults, stylePresets, normalizeAppearance, appearanceControls, customizationPage, styleSnapshot, importStyle } from './customization.js';
import { release } from './release.js';
import { compareVersions, updateAvailable } from './versioning.js';
import { initExtras, launchExtra, renderExtra, extraClick, extraSubmit, extraInput, bindExtra } from './extras.js';
import { renderCalendarView, calendarFormSubmit, deleteEvent } from './calendar.js';
import { renderFilesView, visibleFiles, isInside, selectionBar, statusText } from './files.js';

let api;
const local = {
  files: { folder: 'home', view: 'grid', query: '', history: ['home'], position: 0, selected: [], anchor: null, sort: 'name' },
  notes: { selected: 'welcome', sidebar: false },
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
  api.selectNote = id => { local.notes.selected = id; };
  api.state.events ||= [];
  api.terminal = { run: command => terminalRun(command) };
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
  if (id === 'settings' && params.section) local.settings.section = params.section;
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
    if (e.key === 'Tab') { const controls = [...div.querySelectorAll('input,button')]; const index = controls.indexOf(document.activeElement); if ((!e.shiftKey && index === controls.length - 1) || (e.shiftKey && index === 0)) { e.preventDefault(); controls[e.shiftKey ? controls.length - 1 : 0].focus(); } }
  });
  div.querySelector('input').focus(); div.querySelector('input').select();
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
    file.parent = folderId;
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
  let note = api.state.notes.find(n => n.fileId === id);
  if (!note) { note = { id: crypto.randomUUID(), title: f.name.replace(/\.txt$/, ''), body: f.content || '', fileId: id, updated: Date.now() }; api.state.notes.push(note); api.persist(); }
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
function currentNote() { return api.state.notes.find(n => n.id === local.notes.selected) || api.state.notes[0]; }
function renderNotes() {
  const note = currentNote();
  return `<div class="notes-layout ${local.notes.sidebar ? 'with-sidebar' : ''}">${local.notes.sidebar ? `<aside class="notes-sidebar"><h2>Все заметки</h2>${api.state.notes.map(n => `<button class="${n.id === note?.id ? 'selected' : ''}" data-action="note-select" data-id="${n.id}"><b>${esc(n.title || 'Без названия')}</b><span>${esc(n.body.slice(0, 48)) || 'Новая заметка'}</span></button>`).join('')}</aside>` : ''}<div class="note-pane"><div class="notes-toolbar"><button class="icon-button" data-action="note-sidebar" aria-label="Список заметок">${icon('list')}</button><span class="note-autosave">${icon('check')} Сохранено</span><div><button class="icon-button" data-action="note-new" aria-label="Новая заметка">${icon('plus')}</button><button class="icon-button" data-action="note-export" aria-label="Скачать заметку">${icon('download')}</button><button class="icon-button" data-action="note-delete" aria-label="Удалить заметку">${icon('trash')}</button></div></div>${note ? `<div class="note-editor"><div class="note-date">${formatDate(note.updated)}</div><input class="note-title" data-field="note-title" aria-label="Заголовок заметки" value="${esc(note.title)}" placeholder="Без названия"><textarea data-field="note-body" class="note-body" aria-label="Текст заметки" placeholder="С чего начнём?" spellcheck="false">${esc(note.body)}</textarea></div><div class="note-footer"><span>${note.body.length} символов</span><span>${icon('leaf')} Мысли обретают форму</span></div>` : `<div class="app-empty">${icon('note')}<h2>Чистый лист</h2><p>Создайте заметку, чтобы начать.</p><button class="primary-button" data-action="note-new">Новая заметка</button></div>`}</div></div>`;
}
function newNote() {
  const id = crypto.randomUUID(); api.state.notes.unshift({ id, title: 'Новая заметка', body: '', updated: Date.now() });
  local.notes.selected = id; api.persist(); api.refresh('notes');
  const input = document.querySelector('.note-title'); input?.focus(); input?.select();
}
function updateNote(field, value, root) {
  const note = currentNote(); if (!note) return;
  note[field] = value; note.updated = Date.now();
  if (note.fileId) { const file = api.state.files.find(f => f.id === note.fileId); if (file) { file.content = note.body; file.name = (note.title || 'Без названия') + '.txt'; } }
  api.persist();
  const count = root.querySelector('.note-footer > span'); if (count) count.textContent = `${note.body.length} символов`;
  root.querySelector('.note-autosave').innerHTML = `${icon('check')} Сохранено`;
}

const shortcuts = [ ['Karrenta', 'karrenta://discover', 'leaf', 'sage'], ['Википедия', 'https://ru.wikipedia.org', 'globe', 'stone'], ['GitHub', 'https://github.com', 'terminal', 'dark'], ['Руководство', 'karrenta://guide', 'note', 'sand'] ];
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
function renderBrowser() {
  const tab = currentTab();
  const internal = tab.url.startsWith('karrenta://');
  let content;
  if (tab.url === 'karrenta://start') content = `<div class="browser-start"><div class="browser-orb">${icon('globe')}</div><span class="browser-label">Karrenta Browser</span><h1>Куда отправимся?</h1><p>Мир большой. Начните с любопытства.</p><form class="browser-search" data-form="browser-search">${icon('search')}<input name="url" placeholder="Найдите что-нибудь интересное" aria-label="Поисковый запрос"><button aria-label="Искать">${icon('chevron')}</button></form><div class="browser-shortcuts">${shortcuts.map(([name, url, ico, color]) => `<button data-action="browser-nav" data-id="${url}"><span class="shortcut-icon ${color}">${icon(ico)}</span><span>${name}</span></button>`).join('')}</div><div class="browser-start-footer">${icon('lock')} Ваше окно в мир. В вашем ритме.</div></div>`;
  else if(tab.url==='karrenta://history'||tab.url==='karrenta://bookmarks') {
    const history=tab.url.endsWith('history');const items=history?api.state.browser.history:api.state.browser.bookmarks.map(url=>({url}));
    content=`<article class="internal-page browser-library"><h1>${history?'История':'Закладки'}</h1><p>${history?'Недавние маршруты.':'Сохранённые места, куда хочется вернуться.'}</p><div>${items.length?items.map(item=>`<button data-action="browser-nav" data-id="${esc(item.url)}">${icon(history?'clock':'star')}<span><b>${esc(siteLabel(item.url))}</b><small>${esc(item.url)}</small></span>${icon('external')}</button>`).join(''):'<div class="app-empty">'+icon('star')+'<h2>Здесь появятся ваши страницы</h2><p>Добавьте сайт кнопкой со звездой рядом с адресом.</p></div>'}</div></article>`;
  }
  else if (internal) content = `<article class="internal-page"><span class="internal-symbol">k.</span><p class="small-muted">Знакомство с системой ${release.version}</p><h1>Больше места для важного.</h1><p>Матовое стекло, спокойные цвета и инструменты, которые всегда рядом.</p><div class="guide-items">${[['folder','Ваши файлы','Создавайте папки, загружайте документы и собирайте любимое.'],['layout','Ваш порядок','Три рабочих стола, привязка окон к краям и обзор открытых приложений.'],['timer','Ваш ритм','Запишите задачи, запустите таймер фокуса или откройте альбом для эскизов.'],['windows','Рядом с Windows','В локальной версии доступны приложения Windows, общая папка и буфер обмена.']].map(([ico,title,text])=>`<div>${icon(ico)}<span><h2>${title}</h2><p>${text}</p></span></div>`).join('')}</div><p class="small-muted">Ctrl + Space — общий поиск. Alt + 1 / 2 / 3 — рабочие столы. Alt + Shift + ← / → — расположить окно.</p><button class="soft-button" data-action="browser-nav" data-id="karrenta://start">На главную ${icon('chevron')}</button></article>`;
  else if(tab.embedded) content = `<div class="external-browser"><div class="external-notice"><span>Если страница не появилась, откройте её во вкладке.</span><a href="${esc(tab.url)}" target="_blank" rel="noopener noreferrer">Открыть ${icon('external')}</a></div><iframe title="Веб-страница ${esc(tab.url)}" src="${esc(tab.url)}" sandbox="allow-scripts allow-forms allow-same-origin allow-popups" referrerpolicy="no-referrer"></iframe></div>`;
  else {const google=/(^|\.)google\.[a-z.]+$/.test(new URL(tab.url).hostname);content=`<div class="browser-handoff"><span class="handoff-symbol">${google?'<b class="google-g">G</b>':icon('globe')}</span><span class="bridge-badge">Внешняя страница</span><h1>${google?'Google готов к поиску':esc(siteLabel(tab.url))}</h1><p>Страница открывается в отдельной вкладке вашего браузера — с полноценным поиском и входом в аккаунт.</p><a class="primary-button" href="${esc(tab.url)}" target="_blank" rel="noopener noreferrer">${icon('external')}${google?'Открыть Google':'Открыть страницу'}</a><small>Если вкладка не появилась автоматически, нажмите кнопку выше.</small>${google?'':'<button class="text-button" data-action="browser-embed">Попробовать просмотр внутри окна</button>'}</div>`;}
  return `<div class="browser-layout"><div class="browser-tabs">${local.browser.tabs.map((t, i) => `<div class="browser-tab ${i === local.browser.active ? 'active-tab' : ''}"><button data-action="browser-tab" data-id="${i}">${icon('globe')}<span>${t.url === 'karrenta://start' ? 'Новая вкладка' : esc(t.url.replace(/^https?:\/\//, '').replace('karrenta://', ''))}</span></button><button class="tab-close" data-action="browser-close" data-id="${i}" aria-label="Закрыть вкладку">${icon('close')}</button></div>`).join('')}<button class="icon-button" data-action="browser-new" aria-label="Новая вкладка">${icon('plus')}</button></div><div class="browser-toolbar"><button class="icon-button" data-action="browser-back" ${tab.position <= 0 ? 'disabled' : ''} aria-label="Назад">${icon('back')}</button><button class="icon-button" data-action="browser-forward" ${tab.position >= tab.history.length - 1 ? 'disabled' : ''} aria-label="Вперёд">${icon('chevron')}</button><button class="icon-button" data-action="browser-refresh" aria-label="Обновить">${icon('refresh')}</button><form class="address-bar" data-form="browser-address">${icon(internal ? 'leaf' : 'lock')}<input name="url" value="${esc(tab.url)}" aria-label="Адрес страницы"><button aria-label="Перейти">${icon('chevron')}</button></form><button class="icon-button" data-action="browser-nav" data-id="karrenta://start" aria-label="Домой">${icon('home')}</button></div><div class="browser-page">${content}</div></div>`;
}

function imageFiles() { return activeFiles().filter(f => ['image', 'art'].includes(f.type)); }
function renderGallery() {
  const images = imageFiles(); local.gallery.index = Math.min(local.gallery.index, Math.max(0, images.length - 1));
  const file = images[local.gallery.index];
  if (!file) return `<div class="app-empty">${icon('photo')}<h2>Ваша галерея</h2><p>Загрузите изображение в файловом менеджере.</p><button data-open="files" class="soft-button">Открыть файлы</button></div>`;
  return `<div class="gallery-layout"><div class="gallery-toolbar"><span>${esc(file.name)}</span><div><button class="icon-button ${file.favorite ? 'favorite-active' : ''}" data-action="gallery-favorite" aria-label="В избранное">${icon('heart')}</button><button class="icon-button" data-action="gallery-wallpaper" aria-label="Установить обои">${icon('desktop')}</button><button class="icon-button" data-action="gallery-download" aria-label="Скачать изображение">${icon('download')}</button></div></div><div class="gallery-stage"><button class="gallery-arrow left" data-action="gallery-prev" aria-label="Предыдущее изображение">${icon('back')}</button>${art(file)}<button class="gallery-arrow right" data-action="gallery-next" aria-label="Следующее изображение">${icon('chevron')}</button></div><div class="gallery-filmstrip">${images.map((f, i) => `<button class="${i === local.gallery.index ? 'selected' : ''}" data-action="gallery-select" data-id="${i}" aria-label="${esc(f.name)}">${art(f)}</button>`).join('')}<span>${local.gallery.index + 1} / ${images.length}</span></div></div>`;
}

function renderSettings() {
  const s = api.state.settings; const section = local.settings.section;
  const navs = [['appearance', 'photo', 'Оформление'],['desktop','desktop','Рабочий стол'],['dock','grid','Панель приложений'],['accessibility','sun','Удобство'], ['system', 'settings', 'Система'], ['personal', 'home', 'Личное пространство'],['updates','refresh','Обновления'], ['about', 'info', 'О системе']];
  let content;
  if (section === 'appearance') content = `<h1>Оформление</h1><p class="settings-description">Ваше пространство начинается с настроения.</p><h2>Обои рабочего стола</h2><div class="wallpaper-grid">${[['sage', 'Шалфей'], ['sand', 'Песчаник'], ['dusk', 'Сумерки'], ['lavender', 'Лаванда']].map(([key, name]) => `<button data-action="settings-wallpaper" data-id="${key}" class="wallpaper-choice ${s.wallpaper === key ? 'chosen' : ''}"><span class="wallpaper-thumb ${key}"></span><span>${name}${s.wallpaper === key ? icon('check') : ''}</span></button>`).join('')}</div><h2>Материал и цвет</h2><div class="settings-row"><span>Тёмное оформление<small>Приглушённый свет для вечерних идей</small></span><button role="switch" aria-checked="${s.dark}" aria-label="Тёмное оформление" class="toggle ${s.dark ? 'on' : ''}" data-action="settings-toggle" data-id="dark"><i></i></button></div><div class="settings-row"><span>Фактура стекла<small>Лёгкая зернистость на поверхности окон</small></span><button role="switch" aria-checked="${s.grain}" aria-label="Фактура стекла" class="toggle ${s.grain ? 'on' : ''}" data-action="settings-toggle" data-id="grain"><i></i></button></div><div class="material-caption">${icon('leaf')} Sand Blasted Glass — мягкий свет, ощутимая фактура.</div>`;
  else if (section === 'system') content = `<h1>Система</h1><p class="settings-description">Небольшие настройки для комфортной работы.</p><div class="settings-row"><span>Wi-Fi<small>Виртуальное подключение Karrenta Network</small></span><button role="switch" aria-label="Wi-Fi" aria-checked="${s.wifi}" class="toggle ${s.wifi ? 'on' : ''}" data-action="settings-toggle" data-id="wifi"><i></i></button></div><div class="settings-row"><span>Не беспокоить<small>Время для сосредоточенной работы</small></span><button role="switch" aria-label="Не беспокоить" aria-checked="${s.dnd}" class="toggle ${s.dnd ? 'on' : ''}" data-action="settings-toggle" data-id="dnd"><i></i></button></div><label class="settings-range"><span>${icon('sun')}Яркость</span><input type="range" data-field="brightness" min="45" max="100" value="${s.brightness}" aria-label="Яркость"></label><label class="settings-range"><span>${icon('volume')}Громкость музыки</span><input type="range" data-field="volume" min="0" max="100" value="${s.volume}" aria-label="Громкость музыки"></label><p class="settings-help">Эти переключатели управляют KarrentaOS внутри браузера.</p>`;
  else if (section === 'personal') content = `<h1>Личное пространство</h1><p class="settings-description">Здесь всё ваше.</p><label class="profile-field">Как к вам обращаться?<input data-field="profile-name" value="${esc(s.name)}" maxlength="30" placeholder="Ваше имя"></label><div class="settings-row"><span>Заметки<small>Сохраняются автоматически</small></span><strong>${api.state.notes.length}</strong></div><div class="settings-row"><span>Файлы<small>В локальном хранилище браузера</small></span><strong>${activeFiles().length}</strong></div><button class="soft-button export-space" data-action="settings-export">${icon('download')}Скачать резервную копию</button><p class="settings-help">Скачайте копию, чтобы сохранить заметки, файлы и настройки вне браузера.</p>`;
  else content = `<div class="settings-about"><span class="about-mark">k.</span><h1>KarrentaOS</h1><span class="version-badge">Версия ${release.version} · SB Glass</span><p>Ваше тихое цифровое пространство.<br>Создано для маленьких идей и больших замыслов.</p><div class="system-spec"><span>Оформление<b>Sand Blasted Glass</b></span><span>Среда<b>Веб-браузер</b></span><span>Хранение<b>Локально на устройстве</b></span></div><small>© 2026 Karrenta. Выдуманная система, настоящее настроение.</small></div>`;
  if(section==='appearance')content+=appearanceControls(s,api.state.styleProfiles||[]);
  content=customizationPage(section,s)??content;
  if(section==='about')content+=`<div class="release-details"><span>Сборка <b>${esc(release.build)}</b></span><span>Канал <b>${esc(release.channel)}</b></span><span>Выпуск <b>${release.releasedAt}</b></span></div>`;
  if(section==='updates')content=`<h1>Обновления</h1><p class="settings-description">KarrentaOS ${release.version} · ${release.channel}</p><div class="release-check"><button class="soft-button" data-action="release-check" ${local.update.checking?'disabled':''}>${icon('refresh')}${local.update.checking?'Проверка…':'Проверить обновления'}</button>${local.update.message?'<p role="status">'+esc(local.update.message)+'</p>':''}${local.update.available?'<button class="primary-button" data-action="release-reload">Обновить KarrentaOS</button>':''}</div><div class="release-history">${release.history.map(r=>`<article><header><h2>${r.version}</h2><time>${r.date}</time></header><ul>${r.changes.map(change=>'<li>'+esc(change)+'</li>').join('')}</ul></article>`).join('')}</div>`;
  if(section==='system')content+=`<button class="soft-button" data-open="windows">${icon('windows')}Связь с Windows</button>`;
  if(section==='personal')content+=`<button class="soft-button" data-action="settings-import">${icon('upload')}Объединить с резервной копией</button><p class="settings-help">Заметки, файлы и задачи из копии будут добавлены к вашим данным.</p><input type="file" accept="application/json,.json" data-backup-input hidden>`;
  return `<div class="settings-layout"><aside class="settings-sidebar"><div class="settings-profile"><span class="avatar">${esc(s.name[0] || 'Г')}</span><b>${esc(s.name)}</b><small>Личное пространство</small></div>${navs.map(([key, ico, text]) => `<button class="sidebar-link ${key === section ? 'selected' : ''}" data-action="settings-section" data-id="${key}">${icon(ico)}${text}</button>`).join('')}</aside><div class="settings-content">${content}</div></div>`;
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
  return `<div class="calculator-layout"><div class="calc-display"><span>${esc(c.history || 'Немного ясности в цифрах')}</span><input aria-label="Выражение калькулятора" data-field="calc-expression" inputmode="decimal" value="${esc(c.expression || c.result)}" autocomplete="off"></div><div class="calc-keys">${keys.map(k => `<button data-action="calc-key" data-id="${k}" class="${['÷','×','−','+'].includes(k) ? 'operator' : k === '=' ? 'equals' : ['AC', '±', '%', '⌫'].includes(k) ? 'utility' : ''}">${k}</button>`).join('')}</div></div>`;
}
function calcKey(key) {
  const c = local.calculator;
  if (key === 'AC') { c.expression = ''; c.result = '0'; c.history = ''; }
  else if (key === '⌫') { c.expression = c.expression.slice(0, -1); c.result = '0'; }
  else if (key === '±') { c.expression = c.expression.startsWith('-') ? c.expression.slice(1) : '-' + (c.expression || c.result); }
  else if (key === '=') { try { c.history = (c.expression || c.result) + ' ='; c.result = calculate(c.expression || c.result); c.expression = ''; } catch { c.result = 'Ошибка'; c.expression = ''; } }
  else { if (['+', '−', '×', '÷', '%'].includes(key) && !c.expression) c.expression = c.result === 'Ошибка' ? '0' : c.result; c.expression += key.replace('−', '-'); }
  api.refresh('calculator');
}

function renderCalendar() {
  return renderCalendarView(local.calendar, api);
}
function renderTerminal() {
  return `<div class="terminal-layout"><div class="terminal-output" aria-live="polite">${local.terminal.lines.map(line => `<div class="terminal-line ${line.kind || ''}">${esc(line.text)}</div>`).join('')}</div><form class="terminal-prompt" data-form="terminal"><span>guest@karrenta</span><span class="terminal-path">${esc(local.terminal.cwd === 'home' ? '~' : local.terminal.cwd)}</span><span>❯</span><input name="command" aria-label="Команда терминала" autocomplete="off" spellcheck="false"></form></div>`;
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
  const target = activeFiles().find(f => f.parent === s.cwd && f.name.toLowerCase() === String(name).toLowerCase());
  let output, error = false;
  if (!target || target.type !== 'text') { output = 'Файл не найден: ' + name; error = true; }
  else if (!/\.(js|py)$/i.test(target.name)) { output = 'В песочнице запускаются только .js и .py файлы'; error = true; }
  else { ({ output, error } = /\.py$/i.test(target.name) ? await runInSandbox(target.content, pythonWorker, 30000) : await runInSandbox(target.content)); output ||= '(нет вывода)'; }
  s.lines.push({ text: output, kind: error ? 'error' : '' });
  s.lines = s.lines.slice(-120);
  api.refresh('terminal');
  return output;
}
function terminalRun(command) {
  const s = local.terminal, raw = command.trim(); if (!raw) return '';
  s.history.push(raw); s.cursor = s.history.length;
  s.lines.push({ text: 'guest@karrenta ~ ❯ ' + raw, kind: 'command' });
  const [cmd, ...args] = raw.split(' '); const argument = args.join(' ');
  let output = '', error = false;
  const file = activeFiles().find(f => f.parent === s.cwd && f.name.toLowerCase() === argument.toLowerCase());
  const findHere = name => activeFiles().find(f => f.parent === s.cwd && f.name.toLowerCase() === String(name || '').toLowerCase());
  if (cmd.toLowerCase() === 'run') return runTerminalFile(argument);
  switch (cmd.toLowerCase()) {
    case 'help': output = 'help            список команд\nls              файлы в текущей папке\ncd <папка>      перейти в папку; cd .. — домой\npwd             текущий путь\ncat <файл>      прочитать текст\ntouch <имя>     создать текстовый файл\nmkdir <имя>     создать папку\necho <текст>    вывести текст\nwrite <имя> <текст>  записать текст в файл; \\n — перенос строки\nhead <файл> [n] первые строки файла\ngrep <текст> <файл>   найти строки с текстом\nwc <файл>       строки, слова и символы\ncp <файл> <имя> скопировать файл\nmv <файл> <имя> переименовать файл\nrun <файл>      запустить .js (3 секунды) или .py (30 секунд) в песочнице\nopen <app>      files, browser, notes, settings…\ncalc <пример>   посчитать выражение\ntheme           переключить оформление\nwhoami          текущий пользователь\ndate            дата и время\nneofetch        информация о системе\nclear           очистить терминал'; break;
    case 'ls': output = activeFiles().filter(f => f.parent === s.cwd).map(f => (f.type === 'folder' ? '▸ ' : '  ') + f.name).join('\n') || 'Папка пуста'; break;
    case 'pwd': output = '/home/guest' + (s.cwd === 'home' ? '' : '/' + (api.state.files.find(f => f.id === s.cwd)?.name || s.cwd)); break;
    case 'cd': if (!argument || argument === '~' || argument === '..' || argument === '/') s.cwd = 'home'; else if (file?.type === 'folder') s.cwd = file.id; else { output = 'Папка не найдена: ' + argument; error = true; } break;
    case 'cat': if (file?.type === 'text') output = file.content; else { output = 'Текстовый файл не найден: ' + argument; error = true; } break;
    case 'touch': case 'mkdir': if (!argument) { output = 'Укажите название'; error = true; } else if (file) { output = 'Объект с таким именем уже существует'; error = true; } else { api.state.files.push({ id: crypto.randomUUID(), name: argument, parent: s.cwd, type: cmd.toLowerCase() === 'mkdir' ? 'folder' : 'text', content: '' }); api.persist(); api.refresh('files'); output = 'Создано: ' + argument; } break;
    case 'echo': output = argument; break;
    case 'write': {
      const match = argument.match(/^(\S+)\s?([\s\S]*)$/);
      if (!match) { output = 'Укажите имя файла: write имя.js текст. Перенос строки — \\n'; error = true; break; }
      const [, name, text] = match;
      const existing = activeFiles().find(f => f.parent === s.cwd && f.name.toLowerCase() === name.toLowerCase());
      if (existing && existing.type !== 'text') { output = 'Это не текстовый файл: ' + name; error = true; break; }
      const content = text.replace(/\\n/g, '\n');
      if (existing) existing.content = content;
      else api.state.files.push({ id: crypto.randomUUID(), name, parent: s.cwd, type: 'text', content });
      api.persist(); api.refresh('files');
      output = 'Записано: ' + name + ' (' + content.length + ' симв.)';
      break;
    }
    case 'whoami': output = api.state.settings.name + ' (guest)'; break;
    case 'date': output = new Date().toLocaleString('ru-RU', { timeZone: 'Europe/Minsk' }) + ' · Минск'; break;
    case 'clear': s.lines = []; break;
    case 'neofetch': output = '       k.\n\n  KarrentaOS ' + release.version + '\n  ─────────────────────────\n  Оформление  Sand Blasted Glass\n  Оболочка    Karrenta Shell\n  Среда       Веб-браузер\n  Заметки     ' + api.state.notes.length + '\n  Файлы       ' + activeFiles().length + '\n  Настроение  Спокойное'; break;
    case 'open': if (apps[argument]) { api.open(argument); output = 'Открыто: ' + apps[argument].title; } else { output = 'Приложение не найдено. Пример: open notes'; error = true; } break;
    case 'calc': try { output = calculate(argument); } catch { output = 'Не удалось вычислить выражение'; error = true; } break;
    case 'theme': api.state.settings.dark = !api.state.settings.dark; api.persist(); api.applySettings(); output = 'Оформление: ' + (api.state.settings.dark ? 'тёмное' : 'светлое'); break;
    case 'grep': {
      const [pattern, name] = args; const target = findHere(name);
      if (!pattern || !target || target.type !== 'text') { output = 'Использование: grep <текст> <файл>'; error = true; break; }
      output = target.content.split('\n').map((line, i) => [i + 1, line]).filter(([, line]) => line.includes(pattern)).map(([n, line]) => n + ': ' + line).join('\n') || 'Совпадений нет';
      break;
    }
    case 'head': {
      const [name, count] = args; const target = findHere(name);
      if (!target || target.type !== 'text') { output = 'Текстовый файл не найден: ' + (name || ''); error = true; break; }
      output = target.content.split('\n').slice(0, Number(count) || 10).join('\n');
      break;
    }
    case 'wc': {
      const target = findHere(argument);
      if (!target || target.type !== 'text') { output = 'Текстовый файл не найден: ' + argument; error = true; break; }
      const text = target.content;
      output = `${text ? text.split('\n').length : 0} строк, ${text.split(/\s+/).filter(Boolean).length} слов, ${text.length} симв.`;
      break;
    }
    case 'cp': case 'mv': {
      const [from, to] = args; const source = findHere(from);
      if (!source || source.type !== 'text') { output = 'Текстовый файл не найден: ' + (from || ''); error = true; break; }
      if (!to || findHere(to)) { output = 'Укажите новое имя, которого ещё нет в папке'; error = true; break; }
      if (cmd.toLowerCase() === 'cp') api.state.files.push({ id: crypto.randomUUID(), name: to, parent: s.cwd, type: 'text', content: source.content });
      else source.name = to;
      api.persist(); api.refresh('files');
      output = (cmd.toLowerCase() === 'cp' ? 'Скопировано: ' : 'Переименовано: ') + from + ' → ' + to;
      break;
    }
    default: output = 'Команда не найдена: ' + cmd + '. Введите help.'; error = true;
  }
  if (output) s.lines.push({ text: output, kind: error ? 'error' : '' });
  s.lines = s.lines.slice(-120);
  api.refresh('terminal'); document.querySelector('.terminal-prompt input')?.focus();
  return output;
}

function renderMusic() {
  const s = local.music, t = tracks[s.track];
  return `<div class="music-layout"><div class="music-player"><div class="album-art ${t.color}"><span class="album-orbit"></span><span class="album-caption">Karrenta<br>Soundscapes</span><span class="album-number">0${s.track + 1}</span></div><div class="track-title"><div><h1>${t.title}</h1><p>${t.artist}</p></div><button class="icon-button ${s.liked ? 'favorite-active' : ''}" data-action="music-like" aria-label="Добавить в любимые">${icon('heart')}</button></div><input class="music-progress" type="range" min="0" max="${t.duration}" value="${s.elapsed}" data-field="music-seek" aria-label="Позиция воспроизведения"><div class="track-time"><span data-elapsed>${formatTime(s.elapsed)}</span><span>${formatTime(t.duration)}</span></div><div class="playback-controls"><button class="icon-button" data-action="music-prev" aria-label="Предыдущая композиция">${icon('prev')}</button><button class="play-button" data-action="music-play" aria-label="${s.playing ? 'Пауза' : 'Воспроизвести'}">${icon(s.playing ? 'pause' : 'play')}</button><button class="icon-button" data-action="music-next" aria-label="Следующая композиция">${icon('next')}</button></div></div><aside class="music-playlist"><span class="small-muted">Для вашего пространства</span><h2>Тише, пожалуйста.</h2><p>Три звуковых пейзажа,<br>чтобы услышать свои мысли.</p>${tracks.map((track, i) => `<button class="playlist-track ${i === s.track ? 'selected' : ''}" data-action="music-track" data-id="${i}"><span class="track-index">${i === s.track && s.playing ? icon('volume') : '0' + (i + 1)}</span><span><b>${track.title}</b><small>${formatTime(track.duration)}</small></span>${i === s.track ? '<span class="status-dot"></span>' : ''}</button>`).join('')}<div class="music-footnote">${icon('leaf')} Синтезированные эмбиент-композиции</div></aside></div>`;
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
function markDeleted(id, deleted) {
  const file = api.state.files.find(f => f.id === id); if (!file) return;
  file.deleted = deleted;
  api.desktop?.();
  api.state.files.filter(f => f.parent === id).forEach(f => markDeleted(f.id, deleted));
}
function galleryDownload() {
  const file = imageFiles()[local.gallery.index];
  if (file.type === 'image') { const a = document.createElement('a'); a.href = file.src; a.download = file.name.endsWith('.png') ? file.name : file.name + '.png'; a.click(); }
  else api.toast('Это встроенная иллюстрация. Скачайте обои «Тихая форма».');
}

async function handleClick(id, e, root) {
  const customToggle=e.target.closest('[data-custom-toggle]');
  if(customToggle){const key=customToggle.dataset.customToggle;api.state.settings[key]=!api.state.settings[key];customChanged();return;}
  const customAccent=e.target.closest('[data-custom-accent]');
  if(customAccent){api.state.settings.accent=customAccent.dataset.customAccent;customChanged();return;}
  const customPreset=e.target.closest('[data-custom-preset]');
  if(customPreset){const preset=stylePresets.find(p=>p.id===customPreset.dataset.customPreset);if(preset){Object.assign(api.state.settings,{wallpaper:preset.wallpaper,accent:preset.accent,dark:preset.dark,customWallpaper:undefined});customChanged();api.toast('Стиль «'+preset.name+'» применён');}return;}
  const customApp=e.target.closest('[data-custom-app]');
  if(customApp){const key=customApp.dataset.customList,id=customApp.dataset.customApp;const items=api.state.settings[key];api.state.settings[key]=items.includes(id)?items.filter(x=>x!==id):[...items,id];customChanged();return;}
  const savedStyle=e.target.closest('[data-custom-saved]');
  if(savedStyle){const profile=api.state.styleProfiles?.find(p=>p.id===savedStyle.dataset.customSaved);if(profile){Object.assign(api.state.settings,profile.settings);customChanged();api.toast('Стиль «'+profile.name+'» применён');}return;}
  const extra=e.target.closest('[data-extra]');
  if(extra){await extraClick(extra.dataset.extra,extra.dataset.id,root);return;}
  const target = e.target.closest('[data-action]'); if (!target) return;
  const action = target.dataset.action, key = target.dataset.id;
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
      const newId = crypto.randomUUID(); api.state.files.push({ id: newId, name, parent, type: folder ? 'folder' : 'text', content: '' }); api.persist(); api.refresh('files'); if (!folder) openFile(newId);
    });
  }
  if (action === 'file-upload') {
    root.querySelector('.file-context')?.remove();
    const upload = document.querySelector('#file-upload'); upload.value = '';
    upload.onchange = async () => {
      const parent = ['recent', 'favorites'].includes(local.files.folder) ? 'downloads' : local.files.folder;
      for (const f of upload.files) {
        if (f.size > 2 * 1024 * 1024) { api.toast(`${f.name}: файл больше 2 МБ`); continue; }
        const image = f.type.startsWith('image/');
        if (!image && !(f.type.startsWith('text/') || /\.(txt|md|json|csv|js|css|html|log)$/i.test(f.name))) { api.toast('Поддерживаются изображения и текстовые файлы'); continue; }
        const item = { id: crypto.randomUUID(), name: f.name, parent, type: image ? 'image' : 'text' };
        if (image) item.src = await new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(f); });
        else item.content = await f.text();
        api.state.files.push(item);
      }
      api.persist(); api.refresh('files'); api.refresh('gallery'); api.toast('Файлы добавлены');
    }; upload.click();
  }
  if (action === 'file-menu') showFileMenu(key, root);
  if (action === 'file-favorite') { file.favorite = !file.favorite; api.persist(); api.refresh('files'); }
  if (action === 'file-rename') { root.querySelector('.file-context')?.remove(); ask('files', 'Переименовать', file.name, name => { file.name = name; const note = api.state.notes.find(n => n.fileId === key); if (note) note.title = name.replace(/\.txt$/, ''); api.persist(); api.refresh('files'); api.refresh('notes'); }, 'Сохранить'); }
  if (action === 'file-delete') { markDeleted(key, true); api.persist(); api.refresh('files'); api.refresh('trash'); api.refresh('gallery'); api.toast('Перемещено в корзину'); }
  if (action === 'file-download') { root.querySelector('.file-context')?.remove(); if (file.type === 'text') download(file.name, file.content); else { local.gallery.index = imageFiles().findIndex(f => f.id === key); galleryDownload(); } }
  if (action === 'note-sidebar') { local.notes.sidebar = !local.notes.sidebar; api.refresh('notes'); }
  if (action === 'note-select') { local.notes.selected = key; api.refresh('notes'); }
  if (action === 'note-new') newNote();
  if (action === 'note-export' && currentNote()) download((currentNote().title || 'Заметка') + '.txt', currentNote().body);
  if (action === 'note-delete' && currentNote()) {
    const note = currentNote();
    // Notes are recoverable as text documents in the recycle bin.
    if (note.fileId) markDeleted(note.fileId, true);
    else api.state.files.push({ id: crypto.randomUUID(), name: (note.title || 'Заметка') + '.txt', content: note.body, parent: 'docs', type: 'text', deleted: true });
    api.state.notes = api.state.notes.filter(n => n.id !== note.id); local.notes.selected = api.state.notes[0]?.id;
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
  if (action === 'settings-section') { local.settings.section = key; api.refresh('settings'); }
  if (action === 'settings-wallpaper') { api.state.settings.wallpaper = key; delete api.state.settings.customWallpaper; document.querySelector('#desktop').style.removeProperty('--wallpaper-image'); api.persist(); api.applySettings(); api.refresh('settings'); }
  if (action === 'settings-toggle') { api.state.settings[key] = !api.state.settings[key]; api.persist(); api.applySettings(); api.refresh('settings'); }
  if (action === 'settings-export') { download('karrenta-backup.json', JSON.stringify(api.state, null, 2), 'application/json'); api.toast('Резервная копия скачана'); }
  if(action==='settings-import') {
    const input=root.querySelector('[data-backup-input]');input.value='';
    input.onchange=async()=>{
      try {
        const file=input.files[0];if(!file)return;if(file.size>8*1024*1024)throw new Error('Копия больше 8 МБ');
        mergeBackup(api.state,JSON.parse(await file.text()));
        api.persist();for(const id of ['settings','notes','files','tasks'])api.refresh(id);api.widgets?.();api.toast('Данные из копии добавлены');
      }catch(error){api.toast(error instanceof SyntaxError?'Не удалось прочитать JSON':error.message);}
    };input.click();
  }
  if (action === 'calc-key') calcKey(key);
  if (action === 'calendar-prev' || action === 'calendar-next') { const c = local.calendar; const date = new Date(c.year, c.month + (action.endsWith('next') ? 1 : -1), 1); c.year = date.getFullYear(); c.month = date.getMonth(); c.day = 1; api.refresh('calendar'); }
  if (action === 'calendar-today') { const d = new Date(); Object.assign(local.calendar, { year: d.getFullYear(), month: d.getMonth(), day: d.getDate() }); api.refresh('calendar'); }
  if (action === 'calendar-day') { local.calendar.day = Number(key); api.refresh('calendar'); }
  if (action === 'calendar-event-delete' && confirm('Удалить событие?')) deleteEvent(api, key);
  if (action === 'calendar-note') { const c = local.calendar; const id = crypto.randomUUID(); api.state.notes.unshift({ id, title: 'Планы на ' + new Date(c.year, c.month, c.day).toLocaleDateString('ru-RU'), body: '', updated: Date.now() }); api.persist(); api.open('notes', { noteId: id }); }
  if (action === 'music-play') playMusic();
  if (action === 'music-next') changeTrack(1);
  if (action === 'music-prev') changeTrack(-1);
  if (action === 'music-track') changeTrack(Number(key), true);
  if (action === 'music-like') { local.music.liked = !local.music.liked; api.refresh('music'); }
  if (action === 'trash-restore') { markDeleted(key, false); api.persist(); api.refresh('trash'); api.refresh('files'); api.refresh('gallery'); api.toast('Файл восстановлен'); }
  if (action === 'trash-empty') ask('trash', 'Введите «Удалить» для очистки корзины', '', name => { if (name.toLowerCase() === 'удалить') { api.state.files = api.state.files.filter(f => !f.deleted); api.persist(); api.refresh('trash'); api.toast('Корзина очищена'); } else api.toast('Очистка отменена'); }, 'Удалить навсегда');
}

// Клик по ☐ или ☑ в начале строки переключает отметку. Текстовое поле не умеет кликабельные элементы, поэтому ловим положение курсора.
function bindNoteChecks(root) {
  const body = root.querySelector('.note-body');
  if (!body) return;
  body.addEventListener('click', () => {
    const pos = body.selectionStart, lineStart = body.value.lastIndexOf('\n', pos - 1) + 1;
    const mark = body.value[lineStart];
    if ((mark !== '☐' && mark !== '☑') || pos - lineStart > 1) return;
    body.value = body.value.slice(0, lineStart) + (mark === '☐' ? '☑' : '☐') + body.value.slice(lineStart + 1);
    body.setSelectionRange(pos, pos);
    updateNote('body', body.value, root);
  });
}
export function bindApp(id, root) {
  bindExtra(id,root);
  if(id==='browser') {
    root.querySelector('.browser-toolbar').insertAdjacentHTML('afterend',`<nav class="browser-tools" aria-label="Инструменты браузера"><button data-action="browser-nav" data-id="karrenta://bookmarks">${icon('star')}Закладки</button><button data-action="browser-nav" data-id="karrenta://history">${icon('clock')}История</button><label>Поиск <select data-field="search-engine" aria-label="Поисковая система"><option value="google" ${api.state.browser.engine==='google'?'selected':''}>Google</option><option value="duckduckgo" ${api.state.browser.engine==='duckduckgo'?'selected':''}>DuckDuckGo</option></select></label><button class="bookmark-toggle ${api.state.browser.bookmarks.includes(currentTab().url)?'starred':''}" data-action="browser-bookmark" aria-label="${api.state.browser.bookmarks.includes(currentTab().url)?'Убрать закладку':'Добавить закладку'}">${icon('star')}</button></nav>`);
    root.querySelectorAll('.browser-tab > button:first-child > span').forEach((span,i)=>span.textContent=siteLabel(local.browser.tabs[i].url));
  }
  if(id==='notes') bindNoteChecks(root);
  if(id==='notes' && currentNote())root.querySelector('.notes-toolbar > div').insertAdjacentHTML('afterbegin',`<button class="icon-button" data-open="windows" data-note-windows="${esc(currentNote().id)}" aria-label="Отправить заметку в Windows">${icon('windows')}</button>`);
  root.querySelectorAll('.sidebar-link').forEach(link => {
    if (!link.hasAttribute('aria-label')) link.setAttribute('aria-label', link.textContent.trim());
  });
  // Assign handlers instead of accumulating listeners when a window is refreshed.
  root.onclick = e => { handleClick(id, e, root).catch(() => api.toast('Не удалось выполнить действие. Попробуйте ещё раз.')); };
  if (id === 'files') bindFiles(root);
  root.oninput = e => {
    if(e.target.dataset.custom){const key=e.target.dataset.custom;api.state.settings[key]=e.target.type==='range'?Number(e.target.value):e.target.value;api.state.settings=normalizeAppearance(api.state.settings);api.persist();api.applySettings();const output=root.querySelector(`[data-output="${key}"]`);if(output)output.textContent=api.state.settings[key]+(e.target.dataset.unit||'');return;}
    if(e.target.dataset.extraField)extraInput(e.target.dataset.extraField,e.target.value);
    const field = e.target.dataset.field;
    if(field==='search-engine'){api.state.browser.engine=e.target.value;saveBrowser();}
    if (field === 'note-title') updateNote('title', e.target.value, root);
    if (field === 'note-body') updateNote('body', e.target.value, root);
    if (field === 'file-search') {
      const input = e.target, pos = input.selectionStart; local.files.query = input.value;
      api.refresh('files'); const next = document.querySelector('[data-field="file-search"]'); next?.focus(); next?.setSelectionRange(pos, pos);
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
    if (form === 'terminal') terminalRun(new FormData(e.target).get('command'));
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
