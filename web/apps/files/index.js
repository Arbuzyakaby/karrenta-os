// Проводник KarrentaOS 5.0 — поведение. Вкладки, буфер обмена (вырезать, копировать, вставить), переименование на месте,
// отмена последнего действия, контекстные меню в духе Windows 11, свойства, выделение рамкой, клавиатура как в Windows,
// перетаскивание с Ctrl для копирования, файлы с компьютера, изменение ширины колонок таблицы.
import { activeFiles, api, local, download, currentWindow } from '../shared.js';
import { esc, icon, fileArt, fileKind } from '../../ui/icons.js';
import { localeTag } from '../../core/i18n.js';
import { renderFilesView, statusText, visibleFiles, isInside, isVirtual, VIEWS, FILE_SORTS, GROUPS, typeLabel, fileBytes, formatBytes, folderBytes, childCount, dateLabel, stamp, objectsLabel, itemsLabel, locationName, displayName, PLACES } from './view.js';
import { imageFiles, galleryDownload } from '../gallery.js';
import { choose, fileCatalog, prepareLibrary, route } from './catalog.js';
import { renderLibrary, selectionBar, preview } from './library.js';
import { ui } from '../extras-shared.js';

let clipboard = null;           // { mode: 'copy' | 'cut', ids: [] }
const undoStack = [];           // [{ label, undo }]
const pushUndo = (label, undo) => { undoStack.push({ label, undo }); if (undoStack.length > 30) undoStack.shift(); };
const START = { home: '::home', pc: '::pc', files: 'home', downloads: 'downloads' };
const settings = () => api.state.settings;
const modern = () => ['mosaic', 'material'].includes(settings().design);
const prepare = (view, catalog = fileCatalog(api.state.files)) => prepareLibrary(view, settings(), catalog, api.state.desktopFolder);
function travel(action, target) {
  const view = prepare(local.files);
  route(view, action, target);
  api.refresh(currentWindow('files'));
  const root = rootOf();
  root?.querySelector('.lib-scroll')?.scrollTo(0,0);
  root?.querySelector('.lib-tab.current')?.scrollIntoView({block:'nearest',inline:'nearest'});
}
const refreshAll = () => { api.refresh('files'); api.refresh('trash'); api.refresh('gallery'); api.desktop?.(); };

function explorerState() {
  api.state.explorer ||= {};
  const ex = api.state.explorer;
  if (!Array.isArray(ex.pinned)) ex.pinned = [api.state.desktopFolder, 'downloads', 'docs', 'pictures'].filter(id => id && api.state.files.some(f => f.id === id && !f.deleted));
  return ex;
}
// Приводит состояние окна к виду 5.0: стартовая папка, вкладки, вид из настроек.
function ensureView(view) {
  if (modern()) return prepare(view);
  const s = settings();
  if (!view.folder) view.folder = START[s.explorerStart] || (s.explorerStart === 'desktop' ? api.state.desktopFolder : '::home');
  if (!Array.isArray(view.history) || !view.history.length) { view.history = [view.folder]; view.position = 0; }
  if (!VIEWS.some(([k]) => k === view.view)) view.view = view.view === 'list' ? 'details' : s.explorerView || 'medium';
  if (view.sort === 'opened') view.sort = 'modified';
  if (!FILE_SORTS.some(([k]) => k === view.sort)) view.sort = 'name';
  view.dir = view.dir === 'desc' ? 'desc' : 'asc';
  if (!view.group) view.group = s.explorerGroup || 'none';
  if (!Array.isArray(view.expanded)) view.expanded = ['::pc', 'home'];
  if (!Array.isArray(view.tabs) || !view.tabs.length) { view.tabs = [{ folder: view.folder, history: view.history, position: view.position, query: '' }]; view.tab = 0; }
  view.tab = Math.max(0, Math.min(view.tab || 0, view.tabs.length - 1));
  const exists = id => isVirtual(id) || id === 'home' || api.state.files.some(f => f.id === id && !f.deleted && f.type === 'folder');
  if (!exists(view.folder)) { view.folder = 'home'; view.history = ['home']; view.position = 0; }
  view.selected = (view.selected || []).filter(id => api.state.files.some(f => f.id === id && !f.deleted) || isVirtual(view.folder));
  return view;
}
function context() {
  const view = local.files;
  return {
    selected: new Set(view.selected), cut: new Set(clipboard?.mode === 'cut' ? clipboard.ids : []), clipboard,
    pinned: explorerState().pinned, expanded: new Set(view.expanded), devices: ui.windows?.connected ? ui.windows.devices || [] : [], bridgeConnected: Boolean(ui.windows?.connected),
  };
}
export function art(file, cls = '') {
  return file.type === 'image' ? `<img class="art-image ${cls}" src="${esc(file.src)}" alt="${esc(file.name)}" loading="lazy" draggable="false">` : `<div class="artwork art-${esc(file.art || 'landscape')} ${cls}" role="img" aria-label="${esc(file.name)}"><span></span><i></i></div>`;
}
export function renderFiles() {
  if (modern()) {
    const catalog = fileCatalog(api.state.files);
    const view = prepare(local.files, catalog);
    return renderLibrary(api, view, catalog, context(), art);
  }
  const view = ensureView(local.files);
  return renderFilesView(api, view, { art }, context());
}
const rootOf = () => document.querySelector(`.window[data-win="${CSS.escape(currentWindow('files'))}"] .app-content`) || document.querySelector('.window-files .app-content');
const targetFolder = () => { const f = local.files.folder; return isVirtual(f) ? null : f; };

// ——— Выделение ———
let paneTimer = 0;
function updateFilesSelection(root) {
  const view = local.files, selected = new Set(view.selected);
  root.querySelectorAll('[data-file-id]').forEach(el => {
    const on = selected.has(el.dataset.fileId);
    el.classList.toggle('is-selected', on);
    el.setAttribute('aria-selected', String(on));
    const check = el.querySelector('.ex-check'); if (check) check.innerHTML = on ? icon('check') : '';
  });
  const actions = root.querySelector('.lib-actions');
  if (actions) {
    actions.innerHTML = selectionBar(view, clipboard);
    const status = root.querySelector('.lib-status span');
    if (status) status.textContent = selected.size ? 'Выбрано ' + itemsLabel(selected.size) : itemsLabel(Number(actions.dataset.count));
    const detail = root.querySelector('.lib-detail');
    if (detail) detail.innerHTML = preview({api, view, catalog:fileCatalog(api.state.files), art});
    return;
  }
  const status = root.querySelector('.file-status-text');
  if (status) status.innerHTML = statusText(api, view);
  updateCommands(root);
  // Панели сведений и просмотра зависят от выделения: перерисовка после паузы, чтобы двойной щелчок попал в тот же элемент.
  if (settings().explorerDetailsPane || settings().explorerPreviewPane) { clearTimeout(paneTimer); paneTimer = setTimeout(() => api.refresh('files'), 280); }
}
function updateCommands(root) {
  const view = local.files, n = view.selected.length, file = n === 1 && api.state.files.find(f => f.id === view.selected[0]);
  const set = (action, on) => { const b = root.querySelector(`.ex-cmdbar [data-action="${action}"]`); if (b) b.disabled = !on; };
  set('file-cut', n > 0); set('file-copy', n > 0); set('file-rename-selected', n === 1); set('file-share-selected', Boolean(file && file.type !== 'folder')); set('file-delete-selected', n > 0);
}
function selectFile(id, e = {}, root) {
  const s = local.files;
  clearTimeout(paneTimer);
  if (e.detail === 2 || (settings().explorerSingleClick && !e.shiftKey && !e.ctrlKey && !e.metaKey && e.detail === 1 && !e.target?.closest?.('.ex-check'))) { openItem(id); return; }
  const ids = itemOrder(root);
  if (modern()) {
    const direct = e.pointerType === 'touch' || e.target.closest('.board-pins');
    if (direct && !e.target.closest('.ex-check') && !e.ctrlKey && !e.metaKey && !e.shiftKey && !s.selected.length) return openItem(id);
    choose(s, ids, id, e.shiftKey, e.ctrlKey || e.metaKey || e.target.closest('.ex-check') || e.pointerType === 'touch');
    updateFilesSelection(root);
    return;
  }
  if (e.shiftKey && s.anchor && ids.includes(s.anchor)) {
    const [from, to] = [ids.indexOf(s.anchor), ids.indexOf(id)].sort((a, b) => a - b);
    s.selected = ids.slice(from, to + 1);
  } else if (e.ctrlKey || e.metaKey || e.target?.closest?.('.ex-check')) {
    s.selected = s.selected.includes(id) ? s.selected.filter(item => item !== id) : [...s.selected, id];
    s.anchor = id;
  } else { s.selected = [id]; s.anchor = id; }
  updateFilesSelection(root);
}
const itemOrder = root => [...(root?.querySelectorAll('.ex-main [data-file-id]') || [])].map(el => el.dataset.fileId);

// ——— Навигация ———
function saveTab(view) { view.tabs[view.tab] = { folder: view.folder, history: [...view.history], position: view.position, query: view.query || '' }; }
function loadTab(view, i) { const t = view.tabs[i]; view.tab = i; view.folder = t.folder; view.history = [...t.history]; view.position = t.position; view.query = t.query || ''; view.selected = []; view.renaming = null; view.editingAddress = false; }
function navigateFiles(folder, { push = true } = {}) {
  if (modern()) return travel('visit',folder);
  const s = ensureView(local.files);
  if (folder === s.folder && !s.query) return api.refresh('files');
  s.folder = folder; s.query = ''; s.selected = []; s.renaming = null; s.editingAddress = false;
  if (push) { s.history = s.history.slice(0, s.position + 1); s.history.push(folder); s.position = s.history.length - 1; }
  if (!isVirtual(folder) && folder !== 'home' && !s.expanded.includes(folder)) {
    // Дерево раскрывается до открытой папки, как в Windows.
    let p = api.state.files.find(f => f.id === folder)?.parent; const add = [];
    while (p && p !== 'home') { add.push(p); p = api.state.files.find(f => f.id === p)?.parent; }
    s.expanded = [...new Set([...s.expanded, '::pc', 'home', ...add])];
  }
  saveTab(s);
  api.refresh('files');
}
function newTab(folder) {
  if (modern()) return travel('add', folder || '::home');
  const s = ensureView(local.files); saveTab(s);
  s.tabs.push({ folder: folder || START[settings().explorerStart] || '::home', history: [folder || '::home'], position: 0, query: '' });
  loadTab(s, s.tabs.length - 1); api.refresh('files');
}
function closeTab(i) {
  if (modern()) return travel('close',i);
  const s = ensureView(local.files);
  if (s.tabs.length < 2) return;
  saveTab(s); s.tabs.splice(i, 1);
  loadTab(s, Math.min(i <= s.tab ? Math.max(0, s.tab - (i < s.tab ? 1 : 0)) : s.tab, s.tabs.length - 1)); api.refresh('files');
}
function goUp() {
  const s = local.files;
  if (modern() && s.folder === '::pc') return travel('visit','::home');
  if (s.folder === '::home' || s.folder === '::pc') return;
  if (isVirtual(s.folder)) return navigateFiles('::home');
  if (s.folder === 'home') return navigateFiles('::pc');
  navigateFiles(api.state.files.find(f => f.id === s.folder)?.parent || 'home');
}
function openFolder(id) {
  const mode = settings().explorerOpenFolders;
  if (mode === 'tab') newTab(id);
  else if (mode === 'window') api.open('files', { newWindow: true, folder: id });
  else navigateFiles(id);
}
function openItem(id) {
  if (id === 'home' || isVirtual(id)) return navigateFiles(id);
  const f = api.state.files.find(x => x.id === id && !x.deleted);
  if (!f) return;
  if (f.type === 'folder') return openFolder(id);
  openFile(id);
}
export function openFile(id) {
  let f = api.state.files.find(f => f.id === id && !f.deleted);
  if (!f) return;
  if (f.type === 'link') {
    try { f = api.fs.resolve(f.id); } catch (err) { api.toast(err.message || 'Битая ссылка KNFS 2'); return; }
  }
  if (f.type === 'folder') { navigateFiles(f.id); return; }
  if (settings().trackRecent !== false) f.lastOpened = Date.now();
  api.persist(); api.refresh('files');
  if (f.type === 'image' || f.type === 'art') { api.open('gallery', { index: imageFiles().findIndex(x => x.id === f.id) }); return; }
  const note = api.fs.ensureNote(f.id); api.persist();
  api.open('notes', { noteId: note.id });
}

// ——— Операции с файлами ———
function deleteSelectedFiles(ids = [...local.files.selected]) {
  ids = ids.filter(id => api.state.files.some(f => f.id === id && !f.deleted));
  if (!ids.length) return;
  if (settings().explorerConfirmDelete !== false && !confirm(ids.length === 1 ? `Переместить «${api.state.files.find(f => f.id === ids[0]).name}» в корзину?` : `Переместить в корзину ${itemsLabel(ids.length)}?`)) return;
  const done = [];
  for (const id of ids) { try { api.fs.trash(id); done.push(id); } catch (error) { api.toast(error.message); } }
  local.files.selected = [];
  if (done.length) pushUndo('Удаление', () => done.forEach(id => { try { api.fs.restore(id); } catch {} }));
  api.persist(); refreshAll();
  if (done.length) api.toast(done.length === 1 ? 'Перемещено в корзину' : `Перемещено в корзину: ${done.length}`);
}
const destPath = (folder, name) => (folder === 'home' ? api.fs.path('home') : api.fs.path(folder)) + '/' + name;
function copyName(folder, name, same) {
  if (!same) return api.fs.uniqueName(folder, name);
  const at = name.lastIndexOf('.'), base = at > 0 ? name.slice(0, at) : name, ext = at > 0 ? name.slice(at) : '';
  return api.fs.uniqueName(folder, `${base} — копия${ext}`);
}
function transfer(ids, folder, mode) {
  if (!folder) { api.toast('Сюда нельзя вставить'); return 0; }
  let n = 0; const made = [], moved = [];
  for (const id of ids) {
    const f = api.state.files.find(x => x.id === id && !x.deleted);
    if (!f) continue;
    if (f.type === 'folder' && (f.id === folder || isInside(api, f.id, folder))) { api.toast('Нельзя поместить папку в саму себя'); continue; }
    try {
      if (mode === 'move') { if (f.parent === folder) continue; const from = f.parent, name = f.name; api.fs.move(id, destPath(folder, api.fs.uniqueName(folder, f.name))); moved.push([id, from, name]); }
      else { const copy = api.fs.copy(id, destPath(folder, copyName(folder, f.name, f.parent === folder))); made.push(copy.id); }
      n++;
    } catch (error) { api.toast(error.message); }
  }
  if (moved.length) pushUndo('Перемещение', () => moved.forEach(([id, from, name]) => { try { api.fs.move(id, destPath(from, api.fs.uniqueName(from, name))); } catch {} }));
  if (made.length) pushUndo('Копирование', () => made.forEach(id => { try { api.fs.trash(id); } catch {} }));
  return n;
}
function paste(folder = targetFolder()) {
  if (!clipboard) return;
  const n = transfer(clipboard.ids, folder, clipboard.mode === 'cut' ? 'move' : 'copy');
  if (clipboard.mode === 'cut' && n) clipboard = null;
  api.persist(); refreshAll();
  if (n) api.toast(`Вставлено: ${itemsLabel(n)}`);
}
function setClipboard(mode, ids = [...local.files.selected]) {
  if (!ids.length) return;
  clipboard = { mode, ids };
  api.refresh('files');
  api.toast(mode === 'cut' ? `Вырезано: ${itemsLabel(ids.length)}` : `Скопировано: ${itemsLabel(ids.length)}`);
}
function startRename(id) {
  if (!id || isVirtual(id) || id === 'home' || id === api.state.desktopFolder) { if (id === api.state.desktopFolder) api.toast('Папку рабочего стола нельзя переименовать'); return; }
  const s = local.files; s.renaming = id; s.selected = [id]; api.refresh('files');
  requestAnimationFrame(() => {
    const input = rootOf()?.querySelector(`[data-rename="${CSS.escape(id)}"]`); if (!input) return;
    input.focus({ preventScroll: true });
    const dot = input.value.lastIndexOf('.'), file = api.state.files.find(f => f.id === id);
    input.setSelectionRange(0, file?.type !== 'folder' && dot > 0 ? dot : input.value.length);
    input.scrollIntoView({ block: 'nearest' });
  });
}
function commitRename(id, value, cancel = false) {
  const s = local.files; if (s.renaming !== id) return;
  s.renaming = null;
  const f = api.state.files.find(x => x.id === id && !x.deleted), name = String(value || '').trim();
  if (!cancel && f && name && name !== f.name) {
    const old = f.name;
    try { api.fs.move(id, destPath(f.parent, name)); pushUndo('Переименование', () => { try { api.fs.move(id, destPath(f.parent, old)); } catch {} }); }
    catch (error) { api.toast(error.code === 'EEXIST' ? 'Такое имя уже есть в этой папке' : error.message); }
  }
  api.persist(); api.refresh('files'); api.desktop?.();
  requestAnimationFrame(() => rootOf()?.querySelector('.ex-main')?.focus({ preventScroll: true }));
}
function createItem(kind) {
  const folder = targetFolder() || 'home';
  if (modern()) { local.files.query = ''; local.files.filter = 'all'; }
  if (isVirtual(local.files.folder)) navigateFiles('home');
  const names = { folder: 'Новая папка', text: 'Новый текстовый документ.txt', md: 'Новый документ.md', csv: 'Новая таблица.csv', html: 'Новая страница.html' };
  const content = { md: '# Заголовок\n\n', csv: 'Имя;Значение\n', html: '<!doctype html>\n<title>Страница</title>\n<h1>Привет</h1>\n' }[kind] || '';
  try {
    const f = api.fs.create(destPath(folder, api.fs.uniqueName(folder, names[kind])), { type: kind === 'folder' ? 'folder' : 'text', content });
    pushUndo('Создание', () => { try { api.fs.trash(f.id); } catch {} });
    api.persist(); startRename(f.id);
  } catch (error) { api.toast(error.message); }
}
function uploadFiles(fileList, parent) {
  const files = [...fileList];
  return (async () => {
    let n = 0;
    for (const f of files) {
      if (f.size > 2 * 1024 * 1024) { api.toast(`${f.name}: файл больше 2 МБ`); continue; }
      const image = f.type.startsWith('image/');
      if (!image && !(f.type.startsWith('text/') || /\.(txt|md|json|csv|js|mjs|ts|py|css|html|log|xml|ya?ml|ini)$/i.test(f.name))) { api.toast(`${f.name}: поддерживаются изображения и текстовые файлы`); continue; }
      const item = { name: f.name, type: image ? 'image' : 'text' };
      if (image) item.src = await new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(f); });
      else item.content = await f.text();
      try { api.fs.importFile(item, parent); n++; } catch (error) { api.toast(error.message); }
    }
    api.persist(); refreshAll(); api.refresh('browser');
    if (n) api.toast(`Добавлено: ${itemsLabel(n)}`);
  })();
}
function pickUpload(parent) {
  const upload = document.querySelector('#file-upload'); upload.value = '';
  upload.onchange = () => uploadFiles(upload.files, parent);
  upload.click();
}
function shareFile(file) {
  if (!file || file.type === 'folder') return;
  if (file.type === 'text') download(file.name, file.content || '');
  else { local.gallery.index = imageFiles().findIndex(f => f.id === file.id); galleryDownload(); }
}
async function copyPath(ids) {
  const text = ids.map(id => api.fs.path(id).replace('/home/guest', 'K:')).join('\n');
  try { await navigator.clipboard.writeText(text); api.toast('Путь скопирован'); } catch { api.toast(text); }
}
function togglePin(id) {
  const ex = explorerState();
  ex.pinned = ex.pinned.includes(id) ? ex.pinned.filter(x => x !== id) : [...ex.pinned, id];
  api.persist(); api.refresh('files');
  api.toast(ex.pinned.includes(id) ? 'Закреплено в быстром доступе' : 'Откреплено');
}
function toggleSetting(key) { api.state.settings[key] = !api.state.settings[key]; if (key === 'explorerPreviewPane' && api.state.settings[key]) api.state.settings.explorerDetailsPane = false; if (key === 'explorerDetailsPane' && api.state.settings[key]) api.state.settings.explorerPreviewPane = false; api.persist(); api.refresh('files'); api.refresh('settings'); }

// ——— Свойства ———
function showProperties(id, root) {
  const f = id === 'home' ? null : api.state.files.find(x => x.id === id);
  if (id !== 'home' && !f) return;
  closeMenu(root);
  const folder = !f || f.type === 'folder', all = folder ? activeFiles().filter(x => f ? isInside(api, f.id, x.id) && x.id !== f.id : true) : [];
  const files = all.filter(x => x.type !== 'folder').length, folders = all.filter(x => x.type === 'folder').length;
  const size = folder ? folderBytes(api, f ? f.id : 'home') : fileBytes(f);
  const info = f ? (() => { try { return api.fs.stat(f.id); } catch { return null; } })() : null;
  const revs = f && f.type === 'text' ? (() => { try { return api.fs.history(f.id); } catch { return []; } })() : [];
  const div = document.createElement('div'); div.className = 'ex-dialog-backdrop';
  div.innerHTML = `<div class="ex-dialog" role="dialog" aria-modal="true" aria-label="Свойства"><header><span>${f ? fileArt(f) : fileArt('folder')}</span><div><h3>Свойства: ${esc(f ? f.name : 'Karrenta (K:)')}</h3><small>${esc(f ? typeLabel(f) : 'Локальный диск KNFS 2')}</small></div><button class="icon-button" data-action="file-dialog-close" aria-label="Закрыть">${icon('close')}</button></header>
  <div class="ex-dialog-tabs"><span class="on">KNFS 2 · Общие</span>${revs.length ? `<span>Версий: ${revs.length}</span>` : ''}</div>
  <dl class="ex-props"><div><dt>Тип</dt><dd>${esc(f ? typeLabel(f) : 'Диск KNFS 2')}</dd></div><div><dt>Расположение</dt><dd>${esc(f ? api.fs.path(f.parent).replace('/home/guest', 'K:') : 'K:')}</dd></div><div><dt>Размер</dt><dd>${formatBytes(size)} (${size.toLocaleString(localeTag())} байт)</dd></div>${folder ? `<div><dt>Содержит</dt><dd>Файлов: ${files}; папок: ${folders}</dd></div>` : ''}${info?.targetPath ? `<div><dt>Цель ссылки</dt><dd>${esc(info.targetPath.replace('/home/guest', 'K:'))}</dd></div>` : ''}${info?.broken ? `<div><dt>Статус ссылки</dt><dd>Цель удалена (битая ссылка)</dd></div>` : ''}${info?.checksum ? `<div><dt>Контрольная сумма</dt><dd><code>${esc(info.checksum)}</code> · v${info.version}</dd></div>` : ''}<hr>${f ? `<div><dt>Создан</dt><dd>${dateLabel(f.created, true)}</dd></div><div><dt>Изменён</dt><dd>${dateLabel(stamp(f), true)}</dd></div><div><dt>Открыт</dt><dd>${f.lastOpened ? dateLabel(f.lastOpened, true) : '—'}</dd></div><hr><div><dt>Теги KNFS 2</dt><dd><input type="text" data-prop-tags="${esc(f.id)}" value="${esc((f.tags || []).join(', '))}" placeholder="работа, важное…" style="width:100%"></dd></div><div><dt>Атрибуты</dt><dd><label class="ex-attr"><input type="checkbox" data-prop-fav="${esc(f.id)}" ${f.favorite ? 'checked' : ''}> Избранное</label><label class="ex-attr"><input type="checkbox" data-prop-ro="${esc(f.id)}" ${f.readonly ? 'checked' : ''}> Только чтение</label><label class="ex-attr"><input type="checkbox" disabled ${fileKind(f) === 'code' ? 'checked' : ''}> Исполняемый код</label></dd></div>${f.type === 'text' ? `<div><dt>Строк</dt><dd>${(f.content || '').split('\n').length}; символов: ${(f.content || '').length}</dd></div>` : ''}${revs.length ? `<div><dt>История</dt><dd>${revs.slice(0, 4).map(r => `<button type="button" class="soft-button" data-prop-revert="${r.index}" style="margin:2px 4px 2px 0;font-size:12px">Откатить к ${dateLabel(r.at)}</button>`).join('')}</dd></div>` : ''}` : ''}</dl>
  <footer><button class="primary-button" data-action="file-dialog-close">ОК</button></footer></div>`;
  root.append(div);
  div.querySelector('[data-prop-fav]')?.addEventListener('change', e => { api.fs.setMeta(f.id, { favorite: e.target.checked }); });
  div.querySelector('[data-prop-ro]')?.addEventListener('change', e => { api.fs.setMeta(f.id, { readonly: e.target.checked }); api.toast(e.target.checked ? 'Включена защита от записи' : 'Защита от записи снята'); });
  div.querySelector('[data-prop-tags]')?.addEventListener('change', e => { api.fs.setMeta(f.id, { tags: e.target.value.split(/[,\s]+/).filter(Boolean) }); });
  div.querySelectorAll('[data-prop-revert]').forEach(btn => btn.addEventListener('click', () => { try { api.fs.revert(f.id, Number(btn.dataset.propRevert)); div.remove(); refreshAll(); api.toast('Версия файла восстановлена'); } catch (err) { api.toast(err.message); } }));
  div.addEventListener('pointerdown', e => { if (e.target === div) { div.remove(); api.refresh('files'); } });
  div.addEventListener('keydown', e => { if (e.key === 'Escape' || (e.key === 'Enter' && !e.target.matches('input'))) { e.stopPropagation(); div.remove(); api.refresh('files'); } });
  div.querySelector('.primary-button').focus();
}

// ——— Меню в стиле Windows 11 ———
let menuDismiss = null;
function closeMenu(root) { (root || document).querySelectorAll('.ex-menu').forEach(m => m.remove()); if (menuDismiss) { document.removeEventListener('pointerdown', menuDismiss, true); menuDismiss = null; } }
const mi = (action, glyph, label, opts = {}) => ({ action, glyph, label, ...opts });
function menuHtml(items) {
  return items.map(it => {
    if (it === '-') return '<hr>';
    if (it.row) return `<div class="ex-menu-row">${it.row.map(b => `<button data-action="${b.action}" data-id="${esc(b.id ?? '')}" ${b.disabled ? 'disabled' : ''} title="${esc(b.label)}" aria-label="${esc(b.label)}">${icon(b.glyph)}</button>`).join('')}</div>`;
    if (it.heading) return `<span class="ex-menu-label">${esc(it.heading)}</span>`;
    const mark = it.checked !== undefined ? `<span class="ex-menu-mark">${it.checked ? (it.radio ? '<i class="dot"></i>' : icon('check')) : ''}</span>` : `<span class="ex-menu-glyph">${it.glyph ? icon(it.glyph) : ''}</span>`;
    if (it.sub) return `<div class="ex-menu-sub"><button class="ex-menu-item" aria-haspopup="menu">${mark}<span>${esc(it.label)}</span>${icon('chevron')}</button><div class="ex-menu ex-submenu as-menu" role="menu">${menuHtml(it.sub)}</div></div>`;
    return `<button class="ex-menu-item ${it.danger ? 'danger' : ''}" role="menuitem" data-action="${it.action}" data-id="${esc(it.id ?? '')}" ${it.disabled ? 'disabled' : ''}>${mark}<span>${esc(it.label)}</span>${it.kbd ? `<kbd>${esc(it.kbd)}</kbd>` : ''}</button>`;
  }).join('');
}
function showMenu(root, items, at) {
  closeMenu(root);
  const host = root.querySelector('.ex, .lib') || root, box = host.getBoundingClientRect(), k = box.width / (host.offsetWidth || box.width || 1) || 1;
  const menu = document.createElement('div'); menu.className = 'ex-menu as-menu'; menu.setAttribute('role', 'menu');
  menu.innerHTML = menuHtml(items);
  host.append(menu);
  let x = (at.x - box.left) / k, y = (at.y - box.top) / k;
  const w = menu.offsetWidth, h = menu.offsetHeight, W = host.offsetWidth, H = host.offsetHeight;
  if (x + w > W - 6) x = Math.max(6, W - w - 6);
  if (y + h > H - 6) y = Math.max(6, at.below ? (at.top - box.top) / k - h - 4 : H - h - 6);
  menu.style.left = x + 'px'; menu.style.top = y + 'px';
  if (x + w * 2 > W) menu.classList.add('flip');
  menu.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
  menuDismiss = e => { if (!menu.contains(e.target)) closeMenu(root); };
  setTimeout(() => document.addEventListener('pointerdown', menuDismiss, true));
  menu.addEventListener('keydown', e => {
    const list = [...menu.querySelectorAll(':scope > button:not(:disabled), :scope > .ex-menu-row button:not(:disabled), :scope > .ex-menu-sub > button')];
    const i = list.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); list[(i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]?.focus(); }
    if (e.key === 'Escape') { e.stopPropagation(); closeMenu(root); root.querySelector('.ex-main')?.focus(); }
  });
}
const below = el => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.bottom + 4, top: r.top, below: true }; };
function newMenu() { const ok = modern() || Boolean(targetFolder()); return [mi('file-new-folder', 'folderPlus', 'Папку', { kbd: 'Ctrl+Shift+N', disabled: !ok }), '-', mi('file-new-text', 'file', 'Текстовый документ', { disabled: !ok }), mi('file-new-md', 'ext', 'Документ Markdown', { disabled: !ok }), mi('file-new-csv', 'table', 'Таблицу CSV', { disabled: !ok }), mi('file-new-html', 'code', 'Веб-страницу HTML', { disabled: !ok }), '-', mi('file-upload', 'upload', 'Загрузить с компьютера…', { disabled: !ok })]; }
function viewMenu() {
  const v = local.files, s = settings();
  return [...VIEWS.map(([key, label, glyph]) => mi('file-view', glyph, label, { id: key, checked: v.view === key, radio: true, kbd: 'Ctrl+Shift+' + (VIEWS.findIndex(([k]) => k === key) + 1) })), '-',
    { label: 'Показать', glyph: 'eye', sub: [['explorerNavPane', 'Область навигации'], ['explorerDetailsPane', 'Область сведений'], ['explorerPreviewPane', 'Область просмотра'], ['explorerStatusBar', 'Строка состояния'], ['explorerTabs', 'Вкладки'], '-', ['explorerCheckboxes', 'Флажки элементов'], ['explorerExtensions', 'Расширения имён файлов'], ['explorerCompact', 'Компактный вид']].map(x => x === '-' ? '-' : mi('file-toggle-setting', '', x[1], { id: x[0], checked: s[x[0]] !== false && Boolean(s[x[0]] ?? true) })) }];
}
function sortMenu() {
  const v = local.files;
  return [...FILE_SORTS.map(([key, label]) => mi('file-sort-set', '', label, { id: key, checked: v.sort === key, radio: true })), '-', mi('file-dir', '', 'По возрастанию', { id: 'asc', checked: v.dir === 'asc', radio: true }), mi('file-dir', '', 'По убыванию', { id: 'desc', checked: v.dir === 'desc', radio: true }), '-', { label: 'Группировать по', glyph: 'group', sub: GROUPS.map(([key, label]) => mi('file-group', '', label, { id: key, checked: v.group === key, radio: true })) }];
}
function filterMenu() { const v = local.files.filter || 'all'; return [['all', 'Все элементы'], ['folders', 'Только папки'], ['docs', 'Документы и код'], ['images', 'Изображения']].map(([key, label]) => mi('file-filter', '', label, { id: key, checked: v === key, radio: true })); }
function moreMenu() {
  const n = local.files.selected.length, folder = targetFolder();
  return [mi('file-undo', 'undo', undoStack.length ? `Отменить: ${undoStack.at(-1).label.toLowerCase()}` : 'Отменить', { kbd: 'Ctrl+Z', disabled: !undoStack.length }), '-', mi('file-select-all', 'checkbox', 'Выделить всё', { kbd: 'Ctrl+A' }), mi('file-select-none', 'close', 'Снять выделение', { disabled: !n }), mi('file-select-invert', 'refresh', 'Обратить выделение'), '-', mi('file-copy-path', 'link', 'Копировать путь', { disabled: !n && !folder }), mi('file-window', 'external', 'Открыть в новом окне', { id: '', kbd: 'Ctrl+N' }), mi('file-properties', 'properties', 'Свойства', { id: n ? local.files.selected[0] : folder || 'home', kbd: 'Alt+Enter', disabled: !n && !folder }), '-', mi('file-options', 'settings', 'Параметры Проводника')];
}
function itemMenu(id) {
  const f = api.state.files.find(x => x.id === id), many = local.files.selected.length > 1, folder = f?.type === 'folder', ex = explorerState();
  if (!f) return [];
  return [{ row: [{ action: 'file-cut', glyph: 'cut', label: 'Вырезать' }, { action: 'file-copy', glyph: 'copy', label: 'Копировать' }, { action: 'file-rename', glyph: 'rename', label: 'Переименовать', id, disabled: many }, { action: 'file-share', glyph: 'share', label: 'Поделиться', id, disabled: folder || many }, { action: 'file-delete-selected', glyph: 'trash', label: 'Удалить' }] },
    mi('file-open', folder ? 'folder' : 'external', 'Открыть', { id, kbd: 'Enter' }),
    ...(folder ? [mi('file-tab-open', 'tabs', 'Открыть в новой вкладке', { id }), mi('file-window', 'external', 'Открыть в новом окне', { id }), mi('file-pin', ex.pinned.includes(id) ? 'unpin' : 'pin', ex.pinned.includes(id) ? 'Открепить от быстрого доступа' : 'Закрепить в быстром доступе', { id })] : []),
    mi('file-favorite', f.favorite ? 'starFill' : 'star', f.favorite ? 'Убрать из избранного' : 'Добавить в избранное', { id }),
    mi('file-readonly', 'lock', f.readonly ? 'Снять «Только чтение»' : 'Только чтение (KNFS 2)', { id }),
    mi('file-symlink', 'link', 'Создать ярлык KNFS 2', { id }),
    '-', mi('file-copy-path', 'link', 'Копировать как путь', { kbd: 'Ctrl+Shift+C' }),
    ...(f.id === api.state.desktopFolder ? [] : [{ label: 'Отправить', glyph: 'arrowRight', sub: [mi('file-desktop-copy', 'desktop', 'На рабочий стол (ярлык-копия)', { id }), mi('file-desktop-move', 'desktop', 'Переместить на рабочий стол', { id }), ...(folder ? [] : [mi('file-share', 'download', 'Скачать на компьютер', { id }), mi('file-to-windows', 'windows', 'В Windows через мост', { id })])] }]),
    '-', mi('file-properties', 'properties', 'Свойства', { id, kbd: 'Alt+Enter' })];
}
function backgroundMenu() {
  const folder = targetFolder();
  return [{ label: 'Вид', glyph: 'grid', sub: viewMenu().slice(0, VIEWS.length) }, { label: 'Сортировка', glyph: 'sort', sub: sortMenu() }, { label: 'Группировка', glyph: 'group', sub: GROUPS.map(([key, label]) => mi('file-group', '', label, { id: key, checked: local.files.group === key, radio: true })) }, mi('file-refresh', 'refresh', 'Обновить', { kbd: 'F5' }), '-',
    mi('file-paste', 'paste', 'Вставить', { kbd: 'Ctrl+V', disabled: !clipboard || !folder }), mi('file-undo', 'undo', 'Отменить', { kbd: 'Ctrl+Z', disabled: !undoStack.length }), '-',
    { label: 'Создать', glyph: 'plus', sub: newMenu() }, '-', mi('file-properties', 'properties', 'Свойства', { id: folder || 'home', disabled: !folder })];
}

// ——— Клавиатура ———
function moveFocus(root, key, shift) {
  const s = local.files, els = [...root.querySelectorAll('.ex-main [data-file-id]')];
  if (!els.length) return;
  const ids = els.map(el => el.dataset.fileId);
  let i = ids.indexOf(s.selected.at(-1) ?? s.anchor);
  if (i < 0) i = -1;
  let next;
  if (key === 'Home') next = 0; else if (key === 'End') next = els.length - 1;
  else if (key === 'ArrowRight' || key === 'ArrowLeft') next = Math.max(0, Math.min(els.length - 1, i + (key === 'ArrowRight' ? 1 : -1)));
  else {
    if (i < 0) next = 0;
    else {
      const r = els[i].getBoundingClientRect(), down = key === 'ArrowDown';
      const cands = els.map((el, j) => [j, el.getBoundingClientRect()]).filter(([, b]) => down ? b.top > r.top + 4 : b.top < r.top - 4);
      if (!cands.length) next = i;
      else { const rowTop = down ? Math.min(...cands.map(([, b]) => b.top)) : Math.max(...cands.map(([, b]) => b.top)); const row = cands.filter(([, b]) => Math.abs(b.top - rowTop) < 4); next = row.reduce((best, c) => Math.abs(c[1].left - r.left) < Math.abs(best[1].left - r.left) ? c : best)[0]; }
    }
  }
  const id = ids[next];
  if (shift && s.anchor && ids.includes(s.anchor)) { const [a, b] = [ids.indexOf(s.anchor), next].sort((x, y) => x - y); s.selected = ids.slice(a, b + 1).filter(x => x !== id).concat(id); }
  else { s.selected = [id]; s.anchor = id; }
  updateFilesSelection(root);
  root.querySelector(`.ex-main [data-file-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' });
}
let typeBuffer = '', typeTimer = 0;
export function filesKey(e) {
  const root = e.currentTarget || rootOf(); if (!root) return;
  const s = local.files, k = e.key, ctrl = e.ctrlKey || e.metaKey;
  if (e.target.matches?.('[data-rename]')) { if (k === 'Enter') { e.preventDefault(); commitRename(e.target.dataset.rename, e.target.value); } if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); commitRename(e.target.dataset.rename, '', true); } return; }
  if (e.target.matches?.('[data-field="file-address"]')) { if (k === 'Enter') { e.preventDefault(); goAddress(e.target.value); } if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); s.editingAddress = false; api.refresh('files'); } return; }
  if (e.target.matches?.('[data-field="file-search"]')) { if (k === 'Escape' && s.query) { e.preventDefault(); e.stopPropagation(); e.target.value = s.query = ''; api.refresh('files'); } if (k === 'ArrowDown') { e.preventDefault(); root.querySelector('.ex-main')?.focus(); moveFocus(root, 'Home'); } return; }
  if (e.target.closest('input, textarea, .ex-menu, .ex-dialog')) return;
  if (modern() && k === 'Escape' && s.drawer) { s.drawer = false; api.refresh(currentWindow('files')); e.stopPropagation(); return; }
  if (modern() && k === 'Enter' && e.target.closest('button')) return;
  if (modern() && ctrl && k === 'Tab') {
    e.preventDefault();
    return travel('switch', (s.tab + (e.shiftKey ? -1 : 1) + s.tabs.length) % s.tabs.length);
  }
  const sel = s.selected;
  const run = fn => { e.preventDefault(); e.stopPropagation(); fn(); };
  if (e.altKey && k === 'ArrowLeft') return run(() => filesClick('files', e, root, 'file-back'));
  if (e.altKey && k === 'ArrowRight') return run(() => filesClick('files', e, root, 'file-forward'));
  if ((e.altKey && k === 'ArrowUp') || (k === 'Backspace' && !sel.length)) return run(goUp);
  if (e.altKey && k === 'Enter') return run(() => showProperties(sel[0] || targetFolder() || 'home', root));
  if (e.altKey && (k === 'p' || k === 'P' || k === 'з' || k === 'З')) return run(() => toggleSetting(e.shiftKey ? 'explorerDetailsPane' : 'explorerPreviewPane'));
  if ((ctrl && (k === 'l' || k === 'L' || k === 'д')) || (e.altKey && (k === 'd' || k === 'в')) || k === 'F4') return run(() => { s.editingAddress = true; api.refresh('files'); requestAnimationFrame(() => { const i = rootOf()?.querySelector('[data-field="file-address"]'); i?.focus(); i?.select(); }); });
  if ((ctrl && (k === 'f' || k === 'F' || k === 'а' || k === 'e')) || k === 'F3') return run(() => rootOf()?.querySelector('[data-field="file-search"]')?.focus());
  if (k === 'F5') return run(() => api.refresh('files'));
  if (k === 'F2' && sel.length === 1) return run(() => startRename(sel[0]));
  if (k === 'Delete' && sel.length) return run(() => deleteSelectedFiles());
  if (k === 'Escape') { if (clipboard?.mode === 'cut') { clipboard = null; api.refresh('files'); } if (sel.length) run(() => { s.selected = []; updateFilesSelection(root); }); return; }
  if (k === 'Enter' && sel.length) return run(() => sel.slice(0, 5).forEach(openItem));
  if (ctrl && e.shiftKey && /^Digit[1-8]$/.test(e.code)) return run(() => { s.view = VIEWS[Number(e.code.slice(5)) - 1][0]; api.refresh('files'); });
  if (ctrl && e.shiftKey && (k === 'N' || k === 'n' || k === 'Т' || k === 'т')) return run(() => createItem('folder'));
  if (ctrl && e.shiftKey && (k === 'C' || k === 'c' || k === 'С' || k === 'с')) return run(() => copyPath(sel.length ? sel : [targetFolder() || 'home']));
  if (ctrl && !e.shiftKey) {
    const key = e.code;
    if (key === 'KeyA') return run(() => { s.selected = itemOrder(root); updateFilesSelection(root); });
    if (key === 'KeyC' && sel.length) return run(() => setClipboard('copy'));
    if (key === 'KeyX' && sel.length) return run(() => setClipboard('cut'));
    if (key === 'KeyV') return run(() => paste());
    if (key === 'KeyZ') return run(() => undo());
    if (key === 'KeyT') return run(() => newTab(s.folder));
    if (key === 'KeyW' && s.tabs?.length > 1) return run(() => closeTab(s.tab));
    if (key === 'KeyN') return run(() => api.open('files', { newWindow: true, folder: s.folder }));
    if (key === 'Tab') return run(() => { saveTab(s); loadTab(s, (s.tab + (e.shiftKey ? -1 : 1) + s.tabs.length) % s.tabs.length); api.refresh('files'); });
  }
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(k)) return run(() => moveFocus(root, k, e.shiftKey));
  // Набор букв — переход к элементу с таким началом имени, как в Windows.
  if (k.length === 1 && !ctrl && !e.altKey && /\S/.test(k)) {
    clearTimeout(typeTimer); typeBuffer += k.toLowerCase(); typeTimer = setTimeout(() => { typeBuffer = ''; }, 800);
    const els = [...root.querySelectorAll('.ex-main [data-file-id]')], hit = els.find(el => (api.state.files.find(f => f.id === el.dataset.fileId)?.name || '').toLowerCase().startsWith(typeBuffer));
    if (hit) run(() => { s.selected = [hit.dataset.fileId]; s.anchor = hit.dataset.fileId; updateFilesSelection(root); hit.scrollIntoView({ block: 'nearest' }); });
  }
}
function undo() {
  const last = undoStack.pop();
  if (!last) { api.toast('Нечего отменять'); return; }
  last.undo(); api.persist(); refreshAll(); api.toast('Отменено: ' + last.label.toLowerCase());
}
function goAddress(raw) {
  const s = local.files, text = String(raw || '').trim();
  s.editingAddress = false;
  const places = { 'главная': '::home', 'этот компьютер': '::pc', 'галерея': '::gallery', 'избранное': 'favorites', 'недавние': 'recent', 'k:': 'home', 'k:\\': 'home', 'k:/': 'home' };
  if (places[text.toLowerCase()]) return navigateFiles(places[text.toLowerCase()]);
  try {
    const path = text.replace(/^k:[\\/]?/i, '/home/guest/').replace(/\\/g, '/');
    const f = api.fs.get(path.startsWith('/') ? path : '/home/guest/' + path);
    if (f.type === 'folder') navigateFiles(f.id); else { navigateFiles(f.parent); openFile(f.id); }
  } catch { api.toast('Не удаётся найти «' + text + '». Проверьте путь.'); api.refresh('files'); }
}

// ——— Привязка событий окна ———
export function bindFiles(root, here = () => {}) {
  const dropTarget = e => {
    const el = e.target.closest?.('[data-drop-folder]');
    if (!el || !root.contains(el) || !el.dataset.dropFolder) return null;
    const external = e.dataTransfer?.types.includes('Files'), internal = e.dataTransfer?.types.includes('application/x-karrenta-file');
    return internal || external ? el : null;
  };
  let over = null;
  const mark = el => { if (over === el) return; over?.classList.remove('drop-target'); over = el; over?.classList.add('drop-target'); };
  root.ondragstart = e => {
    here();
    const el = e.target.closest('[data-file-id]'); if (!el) return;
    const s = local.files, id = el.dataset.fileId;
    if (!s.selected.includes(id)) { s.selected = [id]; s.anchor = id; updateFilesSelection(root); }
    e.dataTransfer.setData('application/x-karrenta-file', JSON.stringify(s.selected));
    e.dataTransfer.effectAllowed = 'copyMove';
    document.body.classList.add('app-dragging');
  };
  root.ondragend = () => { document.body.classList.remove('app-dragging'); mark(null); };
  root.ondragover = e => { const target = dropTarget(e); mark(target); if (!target) return; e.preventDefault(); e.dataTransfer.dropEffect = e.ctrlKey || e.dataTransfer.types.includes('Files') ? 'copy' : 'move'; };
  root.ondragleave = e => { if (!root.contains(e.relatedTarget)) mark(null); };
  root.ondrop = e => {
    const target = dropTarget(e); mark(null); if (!target) return;
    here(); e.preventDefault(); document.body.classList.remove('app-dragging');
    const folder = target.dataset.dropFolder;
    if (e.dataTransfer.files?.length && !e.dataTransfer.types.includes('application/x-karrenta-file')) { uploadFiles(e.dataTransfer.files, folder); return; }
    let ids;
    try { ids = JSON.parse(e.dataTransfer.getData('application/x-karrenta-file') || '[]'); } catch { return; }
    if (!Array.isArray(ids) || !ids.length) return;
    const n = transfer(ids, folder, e.ctrlKey ? 'copy' : 'move');
    local.files.selected = []; api.persist(); refreshAll();
    if (n) api.toast(`${e.ctrlKey ? 'Скопировано' : 'Перемещено'}: ${itemsLabel(n)} → ${locationName(api, folder)}`);
  };
  root.oncontextmenu = e => {
    if (!e.target.closest('.ex, .lib') || e.target.closest('input, textarea')) return;
    here(); e.preventDefault();
    const el = e.target.closest('.ex-main [data-file-id]');
    if (el) {
      const s = local.files, id = el.dataset.fileId;
      if (!s.selected.includes(id)) { s.selected = [id]; s.anchor = id; updateFilesSelection(root); }
      if (!api.state.files.some(f => f.id === id)) return;
      showMenu(root, itemMenu(id), { x: e.clientX, y: e.clientY });
    } else if (e.target.closest('.ex-main')) {
      if (local.files.selected.length) { local.files.selected = []; updateFilesSelection(root); }
      showMenu(root, isVirtual(local.files.folder) ? [mi('file-refresh', 'refresh', 'Обновить', { kbd: 'F5' }), { label: 'Вид', glyph: 'grid', sub: viewMenu().slice(0, VIEWS.length) }] : backgroundMenu(), { x: e.clientX, y: e.clientY });
    } else if (e.target.closest('.ex-node-row[data-id]')) {
      const id = e.target.closest('.ex-node-row').dataset.id;
      if (api.state.files.some(f => f.id === id)) { local.files.selected = []; showMenu(root, itemMenu(id).filter(x => !x.row), { x: e.clientX, y: e.clientY }); }
    }
  };
  root.ondblclick = e => {
    const row = e.target.closest('.ex-node-row[data-id]');
    if (row && !e.target.closest('.ex-twisty')) { const id = row.dataset.id; local.files.expanded = local.files.expanded.includes(id) ? local.files.expanded.filter(x => x !== id) : [...local.files.expanded, id]; api.refresh('files'); }
  };
  root.onfocusout = e => { const input = e.target.closest?.('[data-rename]'); if (input && !root.contains(e.relatedTarget)) commitRename(input.dataset.rename, input.value); else if (input && e.relatedTarget && !e.relatedTarget.matches('[data-rename]')) commitRename(input.dataset.rename, input.value); };
  // Ctrl + колесо меняет размер значков, как в Windows.
  root.onwheel = e => {
    if (!(e.ctrlKey || e.metaKey) || !e.target.closest('.ex-main')) return;
    e.preventDefault();
    const order = ['details', 'list', 'small', 'medium', 'large', 'xl'], s = local.files, i = Math.max(0, order.indexOf(s.view));
    const next = order[Math.max(0, Math.min(order.length - 1, i + (e.deltaY < 0 ? 1 : -1)))];
    if (next !== s.view) { s.view = next; api.refresh('files'); }
  };
  // Выделение рамкой и изменение ширины колонок таблицы.
  root.onpointerdown = e => {
    if (e.button !== 0) return;
    const grip = e.target.closest('.ex-col-grip');
    if (grip) return resizeColumn(e, grip, root);
    const main = e.target.closest('.ex-main');
    if (!main || e.target.closest('[data-file-id], button, input, a, .ex-head, .ex-drive, .ex-quick-item') || e.pointerType === 'touch') return;
    here(); marquee(e, main, root);
  };
  const address = root.querySelector('[data-field="file-address"]');
  if (address) address.onblur = () => { if (local.files.editingAddress) { local.files.editingAddress = false; api.refresh('files'); } };
}
function marquee(e, main, root) {
  const s = local.files, start = { x: e.clientX, y: e.clientY }, base = e.ctrlKey || e.shiftKey ? new Set(s.selected) : new Set();
  const box = document.createElement('div'); box.className = 'ex-marquee'; let moved = false;
  const mainBox = () => main.getBoundingClientRect(), scale = mainBox().width / (main.offsetWidth || 1) || 1;
  const els = [...main.querySelectorAll('[data-file-id]')];
  const move = ev => {
    const dx = ev.clientX - start.x, dy = ev.clientY - start.y;
    if (!moved && Math.hypot(dx, dy) < 5) return;
    if (!moved) { moved = true; main.append(box); main.setPointerCapture?.(e.pointerId); }
    const r = mainBox(), left = Math.min(start.x, ev.clientX), top = Math.min(start.y, ev.clientY), w = Math.abs(dx), h = Math.abs(dy);
    Object.assign(box.style, { left: (left - r.left) / scale + main.scrollLeft + 'px', top: (top - r.top) / scale + main.scrollTop + 'px', width: w / scale + 'px', height: h / scale + 'px' });
    const hit = new Set(base);
    for (const el of els) { const b = el.getBoundingClientRect(); if (b.right > left && b.left < left + w && b.bottom > top && b.top < top + h) hit.add(el.dataset.fileId); }
    s.selected = [...hit];
    for (const el of els) el.classList.toggle('is-selected', hit.has(el.dataset.fileId));
  };
  const up = () => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); box.remove();
    if (!moved) { if (s.selected.length) { s.selected = []; } }
    updateFilesSelection(root); main.focus({ preventScroll: true });
  };
  addEventListener('pointermove', move); addEventListener('pointerup', up);
}
function resizeColumn(e, grip, root) {
  e.preventDefault(); e.stopPropagation();
  const head = grip.closest('.ex-head'), cells = [...head.querySelectorAll('.ex-cell')], scale = head.getBoundingClientRect().width / (head.offsetWidth || 1) || 1;
  const widths = cells.map(c => c.getBoundingClientRect().width / scale), i = cells.indexOf(grip.closest('.ex-cell')), startX = e.clientX, start = widths[i];
  const ex = root.querySelector('.ex');
  const apply = () => { local.files.cols = widths.map((w, j) => j === widths.length - 1 ? 'minmax(70px, 1fr)' : Math.round(w) + 'px').join(' '); ex.style.setProperty('--ex-cols', local.files.cols); };
  const move = ev => { widths[i] = Math.max(70, start + (ev.clientX - startX) / scale); apply(); };
  const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
  addEventListener('pointermove', move); addEventListener('pointerup', up);
}

// ——— Действия кнопок и меню ———
export function filesClick(id, e, root, action, key, file) {
  if (action === 'browser-sidebar') { local.browser.sidebar = local.browser.sidebar === false; api.refresh('browser'); return; }
  if (id !== 'files' && action !== 'file-upload') return;
  if (!action?.startsWith('file') || !local.files) return;
  const s = ensureView(local.files);
  const inMenu = e.target?.closest?.('.ex-menu');
  if (inMenu && !inMenu.querySelector('.ex-menu-sub:hover') && action) closeMenu(root);
  file ||= api.state.files.find(f => f.id === key);
  if (modern() && id === 'files') {
    const redraw = () => api.refresh(currentWindow('files'));
    switch (action) {
      case 'file-drawer':
        if (root.querySelector('.lib').clientWidth < 680) { s.drawer = !s.drawer; redraw(); }
        else { s.drawer = false; toggleSetting('explorerNavPane'); }
        return;
      case 'file-back': return travel('step',-1);
      case 'file-forward': return travel('step',1);
      case 'file-tab': return travel('switch',Number(key));
      case 'file-tab-new': return travel('add', settings().explorerStart === 'desktop' ? api.state.desktopFolder : START[settings().explorerStart] || '::home');
      case 'file-reset-query': s.query = ''; s.filter = 'all'; return redraw();
      case 'file-filter': s.selected = []; s.anchor = null; s.filter = key; return redraw();
      case 'file-view': s.explicitLayout = true; s.view = key; return redraw();
      case 'file-menu':
        if (!s.selected.includes(key)) { s.selected = [key]; s.anchor = key; updateFilesSelection(root); }
        break;
    }
  }
  switch (action) {
    case 'file-select': if (key === 'home' || isVirtual(key)) { openItem(key); return; } if (e.target.closest?.('[data-rename]')) return; selectFile(key, e, root); return;
    case 'file-open': openItem(key); return;
    case 'file-nav': navigateFiles(key); return;
    case 'file-tree': s.expanded = s.expanded.includes(key) ? s.expanded.filter(x => x !== key) : [...s.expanded, key]; api.refresh('files'); return;
    case 'file-back': if (s.position > 0) { s.position--; s.folder = s.history[s.position]; s.query = ''; s.selected = []; saveTab(s); api.refresh('files'); } return;
    case 'file-forward': if (s.position < s.history.length - 1) { s.position++; s.folder = s.history[s.position]; s.query = ''; s.selected = []; saveTab(s); api.refresh('files'); } return;
    case 'file-up': goUp(); return;
    case 'file-refresh': api.refresh('files'); return;
    case 'file-address-edit': s.editingAddress = true; api.refresh('files'); requestAnimationFrame(() => { const i = rootOf()?.querySelector('[data-field="file-address"]'); i?.focus(); i?.select(); }); return;
    case 'file-tab': saveTab(s); loadTab(s, Number(key)); api.refresh('files'); return;
    case 'file-tab-new': newTab(START[settings().explorerStart] || '::home'); return;
    case 'file-tab-open': newTab(key); return;
    case 'file-tab-close': closeTab(Number(key)); return;
    case 'file-window': api.open('files', { newWindow: true, folder: key || (isVirtual(s.folder) ? 'home' : s.folder) }); return;
    case 'file-sort': if (s.sort === key) s.dir = s.dir === 'asc' ? 'desc' : 'asc'; else { s.sort = key; s.dir = 'asc'; } api.refresh('files'); return;
    case 'file-sort-set': s.sort = key; api.refresh('files'); return;
    case 'file-dir': s.dir = key; api.refresh('files'); return;
    case 'file-group': s.group = key; api.refresh('files'); return;
    case 'file-filter': s.filter = key; api.refresh('files'); return;
    case 'file-view': s.view = key; api.refresh('files'); return;
    case 'file-pane': toggleSetting(key === 'preview' ? 'explorerPreviewPane' : 'explorerDetailsPane'); return;
    case 'file-toggle-setting': toggleSetting(key); return;
    case 'file-options': api.open('settings', { section: 'explorer' }); return;
    case 'file-new': showMenu(root, newMenu(), below(e.target.closest('button'))); return;
    case 'file-sort-menu': showMenu(root, sortMenu(), below(e.target.closest('button'))); return;
    case 'file-view-menu': showMenu(root, viewMenu(), below(e.target.closest('button'))); return;
    case 'file-filter-menu': showMenu(root, filterMenu(), below(e.target.closest('button'))); return;
    case 'file-more-menu': showMenu(root, moreMenu(), below(e.target.closest('button'))); return;
    case 'file-menu': showMenu(root, itemMenu(key), below(e.target.closest('button'))); return;
    case 'file-new-folder': createItem('folder'); return;
    case 'file-new-text': createItem('text'); return;
    case 'file-new-md': createItem('md'); return;
    case 'file-new-csv': createItem('csv'); return;
    case 'file-new-html': createItem('html'); return;
    case 'file-upload': pickUpload(id === 'browser' ? 'downloads' : targetFolder() || 'downloads'); return;
    case 'file-cut': setClipboard('cut'); return;
    case 'file-copy': setClipboard('copy'); return;
    case 'file-paste': paste(); return;
    case 'file-undo': undo(); return;
    case 'file-rename': startRename(key); return;
    case 'file-rename-selected': startRename(s.selected[0]); return;
    case 'file-share': shareFile(file); return;
    case 'file-share-selected': shareFile(api.state.files.find(f => f.id === s.selected[0])); return;
    case 'file-delete': deleteSelectedFiles([key]); return;
    case 'file-delete-selected': deleteSelectedFiles(); return;
    case 'file-clear-search': s.query = ''; saveTab(s); api.refresh('files'); return;
    case 'file-clear-selection': case 'file-select-none': s.selected = []; updateFilesSelection(root); return;
    case 'file-select-all': s.selected = itemOrder(root); updateFilesSelection(root); return;
    case 'file-select-invert': { const all = itemOrder(root); s.selected = all.filter(x => !s.selected.includes(x)); updateFilesSelection(root); return; }
    case 'file-copy-path': copyPath(s.selected.length ? s.selected : [targetFolder() || 'home']); return;
    case 'file-pin': togglePin(key); return;
    case 'file-favorite': if (file) { file.favorite = !file.favorite; api.persist(); api.refresh('files'); } return;
    case 'file-readonly': if (file) { try { api.fs.setMeta(file.id, { readonly: !file.readonly }); api.refresh('files'); api.toast(file.readonly ? 'Защита от изменений включена' : 'Защита снята'); } catch (err) { api.toast(err.message); } } return;
    case 'file-symlink': if (file) { try { const linkName = api.fs.uniqueName(file.parent, file.name + ' — ссылка'); api.fs.symlink(file.id, destPath(file.parent, linkName)); api.refresh('files'); api.toast('Ярлык KNFS 2 создан'); } catch (err) { api.toast(err.message); } } return;
    case 'file-properties': showProperties(key, root); return;
    case 'file-dialog-close': root.querySelector('.ex-dialog-backdrop')?.remove(); api.refresh('files'); return;
    case 'file-desktop-copy': case 'file-desktop-move': try { api.fs.toDesktop([key], action === 'file-desktop-move' ? 'move' : 'copy'); api.persist(); refreshAll(); api.toast(action === 'file-desktop-move' ? 'Перемещено на рабочий стол' : 'Скопировано на рабочий стол'); } catch (error) { api.toast(error.message); } return;
    case 'file-to-windows': if (file?.type === 'text') { const note = api.fs.ensureNote(file.id); api.open('windows', {}); api.persist(); api.toast('Откройте мост и отправьте «' + file.name + '» в Windows'); void note; } else api.open('windows', {}); return;
    case 'file-download': shareFile(file); return;
    default: return;
  }
}
export { typeLabel, formatBytes, fileBytes, childCount, objectsLabel, displayName, PLACES };
