import { activeFiles, api, local, markDeleted, ask, download } from '../shared.js';
import { esc, icon } from '../../ui/icons.js';
import { renderFilesView, selectionBar, statusText, visibleFiles, isInside } from './view.js';
import { imageFiles, galleryDownload } from '../gallery.js';

function fileCount(id) { return activeFiles().filter(f => f.parent === id).length; }
export function art(file, cls = '') {
  return file.type === 'image' ? `<img class="art-image ${cls}" src="${esc(file.src)}" alt="${esc(file.name)}">` : `<div class="artwork art-${esc(file.art || 'landscape')} ${cls}" role="img" aria-label="${esc(file.name)}"><span></span><i></i></div>`;
}
export function renderFiles() {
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
export function filesKey(e) {
  if (e.target.closest('input, textarea')) return;
  const s = local.files;
  if (e.key === 'Escape' && s.selected.length) { s.selected = []; api.refresh('files'); }
  else if ((e.key === 'Delete' || e.key === 'Backspace') && s.selected.length) { e.preventDefault(); deleteSelectedFiles(); }
  else if (e.key === 'Enter' && s.selected.length === 1) openFile(s.selected[0]);
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); s.selected = visibleFiles(api, s).map(file => file.id); api.refresh('files'); }
}
export function bindFiles(root, here = () => {}) {
  const dropTarget = e => {
    if (!e.dataTransfer?.types.includes('application/x-karrenta-file')) return null;
    return e.target.closest?.('[data-drop-folder]') && root.contains(e.target) ? e.target.closest('[data-drop-folder]') : null;
  };
  root.ondragstart = e => {
    here();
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
    here();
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
  div.innerHTML = `<div class="small-muted">${esc(f.name)}</div><button data-action="file-favorite" data-id="${id}">${icon('star')}${f.favorite ? 'Убрать из избранного' : 'В избранное'}</button>${f.type === 'folder' ? `<button data-action="file-window" data-id="${id}">${icon('external')}Открыть в новом окне</button>` : ''}${f.id===api.state.desktopFolder?'':'<button data-action="file-desktop-copy" data-id="'+esc(id)+'">Копировать на рабочий стол</button><button data-action="file-desktop-move" data-id="'+esc(id)+'">Переместить на рабочий стол</button>'}<button data-action="file-rename" data-id="${id}">${icon('edit')}Переименовать</button>${f.type !== 'folder' ? `<button data-action="file-download" data-id="${id}">${icon('download')}Скачать</button>` : ''}<button data-action="file-delete" data-id="${id}">${icon('trash')}В корзину</button>`;
  root.append(div);
  const dismiss = e => { if (!div.contains(e.target) && !e.target.closest('[data-action="file-menu"]')) { div.remove(); document.removeEventListener('pointerdown', dismiss); } };
  document.addEventListener('pointerdown', dismiss);
}
export function filesClick(id, e, root, action, key, file) {
  if (action === 'file-select') selectFile(key, e, root);
  if (action === 'file-sort') { local.files.sort = key; api.refresh('files'); }
  if (action === 'file-clear-search') { local.files.query = ''; api.refresh('files'); }
  if (action === 'file-clear-selection') { local.files.selected = []; api.refresh('files'); }
  if (action === 'file-delete-selected') deleteSelectedFiles();
  if (action === 'file-nav') navigateFiles(key);
  if (action === 'file-open') openFile(key);
  if (action === 'file-window') { root.querySelector('.file-context')?.remove(); api.open('files', { newWindow: true, folder: key || (['recent', 'favorites'].includes(local.files.folder) ? 'home' : local.files.folder) }); }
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
    // Папка запоминается сразу: пока открыт выбор файлов, пользователь может перейти в другое окно.
    const parent = id==='browser'?'downloads':['recent', 'favorites'].includes(local.files.folder) ? 'downloads' : local.files.folder;
    upload.onchange = async () => {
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
  if (action === 'file-desktop-copy' || action === 'file-desktop-move') {
    root.querySelector('.file-context')?.remove();
    api.fs.toDesktop([key],action === 'file-desktop-move' ? 'move' : 'copy');
    api.toast('Файл на рабочем столе');
  }
  if (action === 'file-menu') showFileMenu(key, root);
  if (action === 'file-favorite') { file.favorite = !file.favorite; api.persist(); api.refresh('files'); }
  if (action === 'file-rename') { root.querySelector('.file-context')?.remove(); ask('files', 'Переименовать', file.name, name => { try { api.fs.move(key,api.fs.path(file.parent)+'/'+name); } catch(error) { api.toast(error.message); } }, 'Сохранить'); }
  if (action === 'file-delete') { markDeleted(key, true); api.persist(); api.refresh('files'); api.refresh('trash'); api.refresh('gallery'); api.toast('Перемещено в корзину'); }
  if (action === 'file-download') { root.querySelector('.file-context')?.remove(); if (file.type === 'text') download(file.name, file.content); else { local.gallery.index = imageFiles().findIndex(f => f.id === key); galleryDownload(); } }
}
