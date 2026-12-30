// Проводник KarrentaOS 7.3 — полностью переписан с нуля под нативный движок Rust (/system/files/*)
// с бесшовной поддержкой виртуального пространства KNFS 2, вкладок, инспектора и быстрого поиска.
import { activeFiles, api, local, download, currentWindow } from '../shared.js';
import { esc, icon, fileArt, driveArt, fileKind } from '../../ui/icons.js';
import { formatBytes, fileBytes, typeLabel, dateLabel, itemsLabel } from './view.js';
import { morphChildren } from '../../system/morph.js';
import { getLang, translateTree } from '../../core/i18n.js';
import { readImport } from './import.js';
import { imageFiles } from '../gallery.js';

// ————— Состояние нативного Rust-движка Проводника —————
export const rustFiles = {
  online: false,
  checked: false,
  inflight: false,
  workspaceRoot: '',
  quick: [],
  drives: [],
  dirCache: new Map(),      // path -> { path, parent, crumbs, entries, totalSize, error }
  statCache: new Map(),     // path -> { entry, childCount, preview }
  loadingPath: '',
};

let clipboard = null; // { mode: 'copy' | 'cut', source: 'rust' | 'knfs', items: [] }

const canFetch = () =>
  typeof fetch === 'function'
  && typeof location === 'object'
  && /^https?:$/.test(location.protocol || '');

async function rustApi(url, options = {}) {
  if (!canFetch()) return null;
  try {
    const res = await fetch(url, {
      cache: 'no-store',
      headers: { 'content-type': 'application/json', ...(options.headers || {}) },
      ...options,
    });
    const data = await res.json().catch(() => null);
    if (!data) return { ok: false, error: `HTTP ${res.status}` };
    if (data.engine === 'rust') {
      rustFiles.online = true;
      rustFiles.checked = true;
    }
    return data;
  } catch {
    rustFiles.checked = true;
    rustFiles.online = false;
    return null;
  }
}

function ensureRustInfo() {
  if (!canFetch() || rustFiles.checked || rustFiles.inflight) return;
  rustFiles.inflight = true;
  rustApi('/system/files/info')
    .then(data => {
      if (data?.ok) {
        rustFiles.workspaceRoot = data.workspaceRoot || '';
        rustFiles.quick = Array.isArray(data.quick) ? data.quick : [];
        rustFiles.drives = Array.isArray(data.drives) ? data.drives : [];
        const v = ensureView(local.files);
        if (v.mode === 'rust' && !v.rustPath && rustFiles.workspaceRoot) {
          v.rustPath = rustFiles.workspaceRoot;
          loadRustDir(v.rustPath, v);
        }
        api.refresh?.('files');
      }
    })
    .finally(() => { rustFiles.inflight = false; });
}

function loadRustDir(path, view, force = false) {
  if (!canFetch() || !path) return;
  const key = `${path}|${view.sort}|${view.dir}|${view.query || ''}`;
  if (!force && rustFiles.dirCache.has(key)) return;
  rustFiles.loadingPath = path;
  const qs = new URLSearchParams({
    path,
    sort: view.sort || 'name',
    dir: view.dir || 'asc',
    q: view.query || '',
  });
  rustApi(`/system/files/list?${qs.toString()}`).then(data => {
    if (rustFiles.loadingPath === path) rustFiles.loadingPath = '';
    if (data) {
      rustFiles.dirCache.set(key, data);
      if (rustFiles.dirCache.size > 40) {
        const first = rustFiles.dirCache.keys().next().value;
        rustFiles.dirCache.delete(first);
      }
      api.refresh?.('files');
    }
  });
}

function loadRustStat(path) {
  if (!canFetch() || !path || rustFiles.statCache.has(path)) return;
  rustFiles.statCache.set(path, { loading: true });
  rustApi(`/system/files/stat?path=${encodeURIComponent(path)}`).then(data => {
    if (!data?.ok) {
      rustFiles.statCache.delete(path);
      return;
    }
    rustFiles.statCache.set(path, data);
    if (rustFiles.statCache.size > 80) rustFiles.statCache.delete(rustFiles.statCache.keys().next().value);
    for (const root of document.querySelectorAll('.fx-app[data-fx-mode="rust"]')) {
      const view = mountedViews.get(root);
      if (view?.inspector && view.selected.length === 1 && view.selected[0] === path) {
        const panel = root.querySelector('.fx-inspector');
        const items = visibleItems.get(view);
        if (panel && items) patchPanel(panel, renderSelection(view, items).inspectorHtml);
      }
    }
  });
}

const refreshAll = () => {
  api.refresh?.('files');
  api.refresh?.('trash');
  api.refresh?.('gallery');
  api.desktop?.();
};

const rootOf = () =>
  document.querySelector(`.window[data-win="${CSS.escape(currentWindow('files'))}"] .app-content`)
  || document.querySelector('.window-files .app-content');

const rustPreviewUrl = path => `/system/files/preview?path=${encodeURIComponent(path)}`;
const isRustPreviewableImage = it => it?.isRust && it.kind === 'image' && (it.size || 0) > 0 && (it.size || 0) <= 8 * 1024 * 1024;

export function art(file, cls = '') {
  return file.type === 'image'
    ? `<img class="art-image ${cls}" src="${esc(file.src)}" alt="${esc(file.name)}" loading="lazy" draggable="false">`
    : `<div class="artwork art-${esc(file.art || 'landscape')} ${cls}" role="img" aria-label="${esc(file.name)}"><span></span><i></i></div>`;
}

// ————— Состояние окна и вкладок Проводника 7.3 —————
function ensureView(view) {
  if (!view.mode) view.mode = 'knfs'; // 'knfs' | 'rust'
  if (!view.folder) view.folder = 'home';
  if (!view.rustPath) view.rustPath = rustFiles.workspaceRoot || '';
  if (!view.view || !['grid', 'list', 'details'].includes(view.view)) view.view = 'grid';
  if (!view.sort || !['name', 'size', 'modified', 'type'].includes(view.sort)) view.sort = 'name';
  view.dir = view.dir === 'desc' ? 'desc' : 'asc';
  if (typeof view.query !== 'string') view.query = '';
  if (!Array.isArray(view.selected)) view.selected = [];
  if (typeof view.inspector !== 'boolean') view.inspector = true;
  if (!Array.isArray(view.history) || !view.history.length || typeof view.history[0] === 'string') {
    view.history = [{ mode: view.mode, folder: view.folder, rustPath: view.rustPath }];
    view.pos = 0;
  }
  if (!Array.isArray(view.tabs) || !view.tabs.length) {
    view.tabs = [{ mode: view.mode, folder: view.folder, rustPath: view.rustPath, query: view.query }];
    view.tab = 0;
  }
  view.tab = Math.max(0, Math.min(view.tab || 0, view.tabs.length - 1));
  return view;
}

function syncTab(view) {
  view.tabs[view.tab] = {
    history: view.history, pos: view.pos,
    mode: view.mode,
    folder: view.folder,
    rustPath: view.rustPath,
    query: view.query || '',
  };
}

function activateTab(view, index) {
  view.tab = index;
  const tab = view.tabs[index];
  const { mode = 'knfs', folder = 'home', rustPath = '', query = '', pos = 0 } = tab;
  Object.assign(view, { mode, folder, rustPath, query, pos,
    history: tab.history || [{ mode, folder, rustPath }],
    selected: [], renaming: null, editingPath: false });
  if (mode === 'rust') loadRustDir(rustPath, view);
  api.refresh('files');
}

function pushLocation(view, next) {
  view.mode = next.mode;
  if (next.folder !== undefined) view.folder = next.folder;
  if (next.rustPath !== undefined) view.rustPath = next.rustPath;
  view.query = '';
  view.selected = [];
  view.renaming = null;
  view.editingPath = false;
  view.history = view.history.slice(0, (view.pos || 0) + 1);
  view.history.push({ mode: view.mode, folder: view.folder, rustPath: view.rustPath });
  view.pos = view.history.length - 1;
  syncTab(view);
  if (view.mode === 'rust' && view.rustPath) loadRustDir(view.rustPath, view);
  api.refresh?.(currentWindow('files'));
}

// ————— KNFS 2 провайдер (виртуальное пространство KarrentaOS) —————
const KNFS_PLACES = [
  { id: 'home', label: 'Мои файлы', ico: 'home' },
  { id: 'docs', label: 'Документы', ico: 'note' },
  { id: 'pictures', label: 'Изображения', ico: 'photo' },
  { id: 'downloads', label: 'Загрузки', ico: 'download' },
  { id: '::favorites', label: 'Избранное', ico: 'star' },
  { id: '::recent', label: 'Недавние', ico: 'clock' },
];

const nameOrder = new Intl.Collator('ru', { sensitivity: 'base' });

function knfsEntries(view) {
  let list;
  const q = (view.query || '').trim().toLowerCase();
  if (q) {
    list = activeFiles().filter(f => (f.name || '').toLowerCase().includes(q));
  } else if (view.folder === '::favorites') {
    list = activeFiles().filter(f => f.favorite);
  } else if (view.folder === '::recent') {
    list = activeFiles().filter(f => f.lastOpened).sort((a, b) => (b.lastOpened || 0) - (a.lastOpened || 0));
  } else {
    try { list = api.fs.list(view.folder); }
    catch { list = activeFiles().filter(f => f.parent === view.folder); }
  }

  const sortKey = view.sort || 'name';
  const mult = view.dir === 'desc' ? -1 : 1;
  return list.sort((a, b) => {
    const fd = (b.type === 'folder' ? 1 : 0) - (a.type === 'folder' ? 1 : 0);
    if (fd !== 0) return fd;
    let cmp = 0;
    if (sortKey === 'size') cmp = fileBytes(a) - fileBytes(b);
    else if (sortKey === 'modified') cmp = (a.updated || a.created || 0) - (b.updated || b.created || 0);
    else if (sortKey === 'type') cmp = fileKind(a).localeCompare(fileKind(b));
    else cmp = nameOrder.compare(a.name || '', b.name || '');
    return cmp * mult;
  });
}

function knfsCrumbs(folder) {
  const place = KNFS_PLACES.find(p => p.id === folder);
  if (folder === '::favorites' || folder === '::recent') {
    return [{ name: place.label, id: folder }];
  }
  const chain = [];
  let cur = folder;
  let guard = 0;
  while (cur && cur !== 'home' && guard++ < 20) {
    const f = api.state.files.find(x => x.id === cur && !x.deleted);
    if (!f) break;
    chain.unshift({ name: f.name, id: f.id });
    cur = f.parent;
  }
  chain.unshift({ name: 'Мои файлы', id: 'home' });
  return chain;
}

function tabTitle(tab) {
  if (tab.mode === 'rust') {
    const p = (tab.rustPath || '').replace(/[\\/]+$/, '');
    if (!p) return 'Диск (Rust)';
    const parts = p.split(/[\\/]/).filter(Boolean);
    return parts[parts.length - 1] || p;
  }
  const place = KNFS_PLACES.find(p => p.id === tab.folder);
  if (place) return place.label;
  const f = api.state.files.find(x => x.id === tab.folder && !x.deleted);
  return f?.name || 'Мои файлы';
}

const visibleItems = new WeakMap();
const mountedViews = new WeakMap();

function renderSelection(view, items) {
  const isRust = view.mode === 'rust';
  const selSet = new Set(view.selected);
  const selectedItems = items.filter(it => selSet.has(it.id));
  const focusedItem = selectedItems.length === 1 ? selectedItems[0] : null;
  if (view.inspector && focusedItem?.isRust) loadRustStat(focusedItem.id);

  // Лента действий
  const canCreate = isRust ? Boolean(view.rustPath) : !view.folder.startsWith('::');
  const hasSel = selectedItems.length > 0;
  const canPaste = Boolean(clipboard && clipboard.source === view.mode && canCreate);

  const ribbonHtml = `<div class="fx-ribbon" role="toolbar" aria-label="Операции с файлами">
    <button type="button" class="fx-act is-primary" data-fx="mkdir" ${canCreate ? '' : 'disabled'}>${icon('folderPlus')}<span>Папка</span></button>
    <button type="button" class="fx-act" data-fx="touch" ${canCreate ? '' : 'disabled'}>${icon('filePlus')}<span>Файл</span></button>
    ${!isRust ? `<button type="button" class="fx-act" data-fx="upload" ${canCreate ? '' : 'disabled'}>${icon('upload')}<span>Загрузить</span></button>` : ''}
    <span class="fx-sep" aria-hidden="true"></span>
    <button type="button" class="fx-act" data-fx="copy" ${hasSel ? '' : 'disabled'} title="Копировать (Ctrl+C)">${icon('copy')}<span>Копировать</span></button>
    <button type="button" class="fx-act" data-fx="cut" ${hasSel ? '' : 'disabled'} title="Вырезать (Ctrl+X)">${icon('cut')}<span>Вырезать</span></button>
    <button type="button" class="fx-act" data-fx="paste" ${canPaste ? '' : 'disabled'} title="Вставить (Ctrl+V)">${icon('paste')}<span>Вставить</span></button>
    <button type="button" class="fx-act" data-fx="rename" ${selectedItems.length === 1 ? '' : 'disabled'} title="Переименовать (F2)">${icon('rename')}<span>Переименовать</span></button>
    <button type="button" class="fx-act is-danger" data-fx="delete" ${hasSel ? '' : 'disabled'} title="Удалить (Delete)">${icon('trash')}<span>Удалить</span></button>
    <div class="fx-sort-box">
      <button type="button" class="fx-act" data-fx="cycle-sort" title="Сортировка">
        ${icon('sort')}
        <span>${({ name: 'Имя', size: 'Размер', modified: 'Дата', type: 'Тип' })[view.sort]} ${view.dir === 'asc' ? '↑' : '↓'}</span>
      </button>
    </div>
  </div>`;

  // Правый инспектор / предпросмотр
  let inspectorHtml = '';
  if (view.inspector) {
    if (focusedItem) {
      const stat = focusedItem.isRust ? rustFiles.statCache.get(focusedItem.id) : null;
      let previewBlock = '';
      if (!focusedItem.isRust && (focusedItem.type === 'image' || focusedItem.type === 'art')) {
        previewBlock = `<div class="fx-insp-media">${art(focusedItem.raw)}</div>`;
      } else if (isRustPreviewableImage(focusedItem)) {
        previewBlock = `<div class="fx-insp-media"><img class="art-image" src="${esc(rustPreviewUrl(focusedItem.id))}" alt="${esc(focusedItem.name)}" loading="lazy" draggable="false"></div>`;
      } else if (focusedItem.isRust && stat?.preview) {
        previewBlock = `<pre class="fx-insp-code">${esc(stat.preview.slice(0, 1200))}</pre>`;
      } else if (!focusedItem.isRust && focusedItem.raw.content) {
        previewBlock = `<pre class="fx-insp-code">${esc(String(focusedItem.raw.content).slice(0, 1200))}</pre>`;
      } else {
        previewBlock = `<div class="fx-insp-hero">${fileArt(focusedItem.kind, 'fx-insp-art')}</div>`;
      }
      inspectorHtml = `<aside class="fx-inspector" aria-label="Сведения о файле">
        <div class="fx-insp-head"><span>Сведения</span><button type="button" class="fx-ico-btn" data-fx="toggle-inspector" aria-label="Скрыть">${icon('close')}</button></div>
        ${previewBlock}
        <h3 class="fx-insp-title">${esc(focusedItem.name)}</h3>
        <dl class="fx-insp-dl">
          <div><dt>Тип</dt><dd>${esc(focusedItem.type === 'folder' ? 'Папка' : (focusedItem.ext ? `.${focusedItem.ext.toUpperCase()}` : 'Файл'))}</dd></div>
          <div><dt>Размер</dt><dd class="fx-mono">${focusedItem.type === 'folder' ? (stat?.childCount != null ? `${stat.childCount} эл.` : 'Каталог') : formatBytes(focusedItem.size)}</dd></div>
          ${focusedItem.modified ? `<div><dt>Изменён</dt><dd class="fx-mono">${dateLabel(focusedItem.modified)}</dd></div>` : ''}
          <div><dt>Движок</dt><dd class="fx-mono">${focusedItem.isRust ? 'Rust Native FS' : 'KNFS 2'}</dd></div>
        </dl>
        <div class="fx-insp-actions">
          <button type="button" class="fx-act is-primary" data-fx="open-selected">${icon('external')}<span>Открыть</span></button>
          <button type="button" class="fx-act" data-fx="rename">${icon('rename')}<span>Переименовать</span></button>
          ${!focusedItem.isRust && focusedItem.type !== 'folder' ? `<button type="button" class="fx-act" data-fx="download-selected">${icon('download')}<span>Скачать</span></button>` : ''}
        </div>
      </aside>`;
    } else if (selectedItems.length > 1) {
      const totalSel = selectedItems.reduce((acc, x) => acc + (x.size || 0), 0);
      inspectorHtml = `<aside class="fx-inspector" aria-label="Выделено несколько объектов">
        <div class="fx-insp-head"><span>Выделение</span></div>
        <div class="fx-insp-hero">${icon('layers')}</div>
        <h3 class="fx-insp-title">Выбрано: ${selectedItems.length}</h3>
        <dl class="fx-insp-dl">
          <div><dt>Общий размер</dt><dd class="fx-mono">${formatBytes(totalSel)}</dd></div>
        </dl>
      </aside>`;
    } else {
      const totalBytes = items.reduce((acc, x) => acc + (x.size || 0), 0);
      inspectorHtml = `<aside class="fx-inspector" aria-label="Сведения о папке">
        <div class="fx-insp-head"><span>Обзор</span></div>
        <div class="fx-insp-hero">${isRust ? driveArt('system') : fileArt('folder')}</div>
        <h3 class="fx-insp-title">${esc(tabTitle(view.tabs[view.tab]))}</h3>
        <dl class="fx-insp-dl">
          <div><dt>Объектов</dt><dd class="fx-mono">${items.length}</dd></div>
          <div><dt>Размер файлов</dt><dd class="fx-mono">${formatBytes(totalBytes)}</dd></div>
          <div><dt>Хранилище</dt><dd class="fx-mono">${isRust ? 'Rust Native FS' : 'KNFS 2'}</dd></div>
        </dl>
      </aside>`;
    }
  }

  // Строка состояния
  const statusHtml = `<footer class="fx-status">
    <span>${selectedItems.length ? `Выбрано: ${itemsLabel(selectedItems.length)}` : itemsLabel(items.length)}</span>
    <span class="fx-mono">${isRust ? esc(view.rustPath || '') : 'KNFS 2'}</span>
  </footer>`;

  return { selSet, ribbonHtml, inspectorHtml, statusHtml };
}

function patchPanel(element, html) {
  const template = document.createElement('template');
  template.innerHTML = html;
  const next = template.content.firstElementChild;
  if (getLang() !== 'ru') translateTree(next);
  if (element.isEqualNode(next)) return;
  if (element.classList.contains('fx-inspector')) element.replaceWith(next);
  else morphChildren(element, next);
}

// Selection changes leave the directory, scroll position and item nodes intact.
function updateSelection(view) {
  const root = rootOf();
  const items = visibleItems.get(view);
  if (!items || !root || view.renaming) return api.refresh(currentWindow('files'));
  const { selSet, ribbonHtml, inspectorHtml, statusHtml } = renderSelection(view, items);
  for (const row of root.querySelectorAll('[data-fx-item]')) {
    const active = selSet.has(row.dataset.fxItem);
    if (row.classList.contains('is-selected') === active) continue;
    row.classList.toggle('is-selected', active);
    row.setAttribute('aria-selected', String(active));
  }
  for (const [selector, html] of [['.fx-ribbon', ribbonHtml], ['.fx-inspector', inspectorHtml], ['.fx-status', statusHtml]]) {
    if (!html) continue;
    const element = root.querySelector(selector);
    if (!element) return api.refresh(currentWindow('files'));
    patchPanel(element, html);
  }
}

// ————— Рендер Проводника 7.3 —————
export function renderFiles() {
  ensureRustInfo();
  const view = ensureView(local.files);
  const isRust = view.mode === 'rust';
  const cacheKey = `${view.rustPath}|${view.sort}|${view.dir}|${view.query || ''}`;
  const rustData = isRust ? rustFiles.dirCache.get(cacheKey) : null;
  if (isRust && view.rustPath && !rustData && rustFiles.loadingPath !== view.rustPath) {
    loadRustDir(view.rustPath, view);
  }

  const items = isRust
    ? (rustData?.entries || []).map(e => ({
        id: e.path,
        name: e.name,
        type: e.isDir ? 'folder' : (e.kind === 'image' ? 'image' : 'file'),
        kind: e.kind,
        size: e.size,
        modified: e.modified,
        ext: e.ext,
        isRust: true,
        raw: e,
      }))
    : knfsEntries(view).map(f => ({
        id: f.id,
        name: f.name,
        type: f.type,
        kind: fileKind(f),
        size: fileBytes(f),
        modified: f.updated || f.created || 0,
        ext: (f.name.match(/\.([^.]+)$/)?.[1] || '').toLowerCase(),
        favorite: Boolean(f.favorite),
        isRust: false,
        raw: f,
      }));

  visibleItems.set(view, items);
  const { selSet, ribbonHtml, inspectorHtml, statusHtml } = renderSelection(view, items);

  // 1. Вкладки
  const tabsHtml = `<div class="fx-tabs" role="tablist" aria-label="Вкладки Проводника">
    <div class="fx-tabs-strip">
      ${view.tabs.map((t, i) => `
        <div class="fx-tab ${i === view.tab ? 'is-active' : ''}" role="tab" aria-selected="${i === view.tab}">
          <button type="button" class="fx-tab-btn" data-fx="tab:${i}">
            ${icon(t.mode === 'rust' ? 'drive' : 'folder')}
            <span>${esc(tabTitle(t))}</span>
          </button>
          ${view.tabs.length > 1 ? `<button type="button" class="fx-tab-close" data-fx="tab-close:${i}" aria-label="Закрыть вкладку">${icon('close')}</button>` : ''}
        </div>
      `).join('')}
      <button type="button" class="fx-tab-add" data-fx="tab-add" aria-label="Новая вкладка" title="Новая вкладка (Ctrl+T)">${icon('plus')}</button>
    </div>
    <span class="fx-engine-pill ${rustFiles.online ? 'is-rust' : ''}" title="${rustFiles.online ? 'Нативный файловый движок Rust активен' : 'Автономный режим KNFS 2'}">
      <i></i>${rustFiles.online ? 'RUST FS' : 'KNFS 2'}
    </span>
  </div>`;

  // 2. Панель навигации и адреса
  const canBack = (view.pos || 0) > 0;
  const canFwd = (view.pos || 0) < (view.history?.length || 1) - 1;
  const canUp = isRust ? Boolean(rustData?.parent) : (view.folder !== 'home');

  const crumbsHtml = isRust
    ? (rustData?.crumbs || []).map((c, idx, arr) =>
        `<button type="button" class="fx-crumb ${idx === arr.length - 1 ? 'is-current' : ''}" data-fx="rust-open:${esc(c.path)}">${esc(c.name)}</button>${idx < arr.length - 1 ? '<span class="fx-crumb-sep">/</span>' : ''}`
      ).join('')
    : knfsCrumbs(view.folder).map((c, idx, arr) =>
        `<button type="button" class="fx-crumb ${idx === arr.length - 1 ? 'is-current' : ''}" data-fx="knfs-open:${esc(c.id)}">${esc(c.name)}</button>${idx < arr.length - 1 ? '<span class="fx-crumb-sep">/</span>' : ''}`
      ).join('');

  const addressHtml = view.editingPath && isRust
    ? `<form class="fx-path-form" data-fx-path-form><input type="text" class="fx-path-input" value="${esc(view.rustPath)}" aria-label="Путь к папке"></form>`
    : `<div class="fx-crumbs" ${isRust ? 'data-fx="edit-path"' : ''} title="${isRust ? 'Нажмите, чтобы ввести путь' : ''}">${crumbsHtml || esc(view.rustPath || 'Проводник')}</div>`;

  const barHtml = `<header class="fx-bar">
    <div class="fx-nav-btns">
      <button type="button" class="fx-ico-btn" data-fx="back" ${canBack ? '' : 'disabled'} aria-label="Назад" title="Назад (Alt+←)">${icon('back')}</button>
      <button type="button" class="fx-ico-btn" data-fx="forward" ${canFwd ? '' : 'disabled'} aria-label="Вперёд" title="Вперёд">${icon('chevron')}</button>
      <button type="button" class="fx-ico-btn" data-fx="up" ${canUp ? '' : 'disabled'} aria-label="Вверх" title="На уровень выше (Backspace)">${icon('up')}</button>
      <button type="button" class="fx-ico-btn" data-fx="refresh" aria-label="Обновить" title="Обновить">${icon('refresh')}</button>
    </div>
    <div class="fx-address">${addressHtml}</div>
    <label class="fx-search">
      ${icon('search')}
      <input type="search" data-fx-search value="${esc(view.query || '')}" placeholder="Поиск в папке…" aria-label="Поиск файлов">
      ${view.query ? `<button type="button" class="fx-search-clear" data-fx="clear-search" aria-label="Очистить поиск">${icon('close')}</button>` : ''}
    </label>
    <div class="fx-views" role="group" aria-label="Вид списка">
      <button type="button" class="fx-ico-btn ${view.view === 'grid' ? 'is-on' : ''}" data-fx="view:grid" aria-label="Плитка" title="Плитка">${icon('grid')}</button>
      <button type="button" class="fx-ico-btn ${view.view === 'list' ? 'is-on' : ''}" data-fx="view:list" aria-label="Список" title="Список">${icon('list')}</button>
      <button type="button" class="fx-ico-btn ${view.view === 'details' ? 'is-on' : ''}" data-fx="view:details" aria-label="Таблица" title="Таблица">${icon('table')}</button>
    </div>
    <button type="button" class="fx-ico-btn ${view.inspector ? 'is-on' : ''}" data-fx="toggle-inspector" aria-label="Инспектор" title="Панель сведений">${icon('details')}</button>
  </header>`;

  // 4. Левый сайдбар
  const knfsRail = KNFS_PLACES.map(p => `
    <button type="button" class="fx-rail-item ${!isRust && view.folder === p.id ? 'is-current' : ''}" data-fx="knfs-open:${p.id}">
      ${icon(p.ico)}<span>${esc(p.label)}</span>
    </button>
  `).join('');

  const rustQuickRail = rustFiles.quick.map(p => `
    <button type="button" class="fx-rail-item ${isRust && view.rustPath === p.path ? 'is-current' : ''}" data-fx="rust-open:${esc(p.path)}">
      ${icon(p.kind === 'workspace' ? 'brand' : p.kind === 'windows' ? 'desktop' : 'folder')}
      <span>${esc(p.label)}</span>
    </button>
  `).join('');

  const rustDrivesRail = rustFiles.drives.map(d => `
    <button type="button" class="fx-rail-item ${isRust && view.rustPath === d.path ? 'is-current' : ''}" data-fx="rust-open:${esc(d.path)}">
      ${icon(d.kind === 'system' ? 'sysdrive' : 'drive')}
      <span>${esc(d.label)}</span>
    </button>
  `).join('');

  const railHtml = `<aside class="fx-rail" aria-label="Разделы Проводника">
    <div class="fx-rail-group">
      <span class="fx-rail-head">Пространство KNFS 2</span>
      ${knfsRail}
    </div>
    ${rustFiles.online ? `
      <div class="fx-rail-group">
        <span class="fx-rail-head">Диск ПК · Rust</span>
        ${rustQuickRail}
      </div>
      ${rustDrivesRail ? `<div class="fx-rail-group"><span class="fx-rail-head">Тома Windows</span>${rustDrivesRail}</div>` : ''}
    ` : ''}
  </aside>`;

  // 5. Основная область файлов
  const isCut = id => clipboard?.mode === 'cut' && clipboard.source === view.mode && clipboard.items.includes(id);

  const renderItemName = it => view.renaming === it.id
    ? `<input class="fx-rename-input" data-fx-rename="${esc(it.id)}" value="${esc(it.name)}" aria-label="Новое имя">`
    : `<span class="fx-name">${esc(it.name)}</span>`;

  let listHtml = '';
  if (isRust && rustFiles.loadingPath === view.rustPath && !rustData) {
    listHtml = `<div class="fx-empty">${icon('refresh')}<b>Загрузка каталога через Rust…</b><p>${esc(view.rustPath)}</p></div>`;
  } else if (isRust && rustData && !rustData.ok) {
    listHtml = `<div class="fx-empty">${icon('shield')}<b>Нет доступа к каталогу</b><p>${esc(rustData.error || 'Не удалось прочитать папку')}</p></div>`;
  } else if (!items.length) {
    listHtml = `<div class="fx-empty">${icon('folder')}<b>${view.query ? 'Ничего не найдено' : 'Папка пуста'}</b><p>${view.query ? 'Попробуйте изменить поисковый запрос.' : 'Создайте папку или файл с помощью панели выше.'}</p></div>`;
  } else if (view.view === 'details') {
    listHtml = `<div class="fx-table" role="grid">
      <div class="fx-thead">
        <button type="button" data-fx="sort:name">Имя ${view.sort === 'name' ? (view.dir === 'asc' ? '↑' : '↓') : ''}</button>
        <button type="button" data-fx="sort:type">Тип ${view.sort === 'type' ? (view.dir === 'asc' ? '↑' : '↓') : ''}</button>
        <button type="button" data-fx="sort:size">Размер ${view.sort === 'size' ? (view.dir === 'asc' ? '↑' : '↓') : ''}</button>
        <button type="button" data-fx="sort:modified">Изменён ${view.sort === 'modified' ? (view.dir === 'asc' ? '↑' : '↓') : ''}</button>
      </div>
      <div class="fx-tbody">
        ${items.map(it => `
          <div class="fx-row ${selSet.has(it.id) ? 'is-selected' : ''} ${isCut(it.id) ? 'is-cut' : ''} ${it.type === 'folder' ? 'is-folder' : ''}" data-fx-item="${esc(it.id)}" role="row" aria-selected="${selSet.has(it.id)}">
            <div class="fx-cell-name">${fileArt(it.kind, 'fx-mini-art')}${renderItemName(it)}</div>
            <div class="fx-cell-meta">${esc(it.type === 'folder' ? 'Папка' : (it.ext ? it.ext.toUpperCase() : typeLabel(it.raw)))}</div>
            <div class="fx-cell-meta fx-mono">${it.type === 'folder' ? '—' : formatBytes(it.size)}</div>
            <div class="fx-cell-meta fx-mono">${it.modified ? dateLabel(it.modified) : '—'}</div>
          </div>
        `).join('')}
      </div>
    </div>`;
  } else if (view.view === 'list') {
    listHtml = `<div class="fx-list" role="listbox">
      ${items.map(it => `
        <div class="fx-list-item ${selSet.has(it.id) ? 'is-selected' : ''} ${isCut(it.id) ? 'is-cut' : ''} ${it.type === 'folder' ? 'is-folder' : ''}" data-fx-item="${esc(it.id)}" role="option" aria-selected="${selSet.has(it.id)}">
          ${fileArt(it.kind, 'fx-mini-art')}
          ${renderItemName(it)}
          <small class="fx-mono">${it.type === 'folder' ? 'Папка' : formatBytes(it.size)}</small>
        </div>
      `).join('')}
    </div>`;
  } else {
    listHtml = `<div class="fx-grid" role="listbox">
      ${items.map(it => `
        <div class="fx-card ${selSet.has(it.id) ? 'is-selected' : ''} ${isCut(it.id) ? 'is-cut' : ''} ${it.type === 'folder' ? 'is-folder' : ''}" data-fx-item="${esc(it.id)}" role="option" aria-selected="${selSet.has(it.id)}">
          <div class="fx-card-thumb">
            ${!it.isRust && (it.type === 'image' || it.type === 'art')
              ? art(it.raw, 'fx-thumb-img')
              : isRustPreviewableImage(it)
                ? `<img class="art-image fx-thumb-img" src="${esc(rustPreviewUrl(it.id))}" alt="${esc(it.name)}" loading="lazy" draggable="false">`
                : fileArt(it.kind, 'fx-card-art')}
          </div>
          <div class="fx-card-foot">
            ${renderItemName(it)}
            <small class="fx-mono">${it.type === 'folder' ? 'Папка' : formatBytes(it.size)}</small>
          </div>
        </div>
      `).join('')}
    </div>`;
  }

  return `<section class="fx-app" data-fx-mode="${view.mode}">
    ${tabsHtml}
    ${barHtml}
    ${ribbonHtml}
    <div class="fx-body">
      ${railHtml}
      <div class="fx-canvas" tabindex="0" data-fx-canvas>${listHtml}</div>
      ${inspectorHtml}
    </div>
    ${statusHtml}
  </section>`;
}

// ————— Открытие файлов и папок —————
export function openFile(id) {
  let f = api.state.files.find(x => x.id === id && !x.deleted);
  if (!f) return;
  if (f.type === 'link') {
    try { f = api.fs.resolve(f.id); } catch (err) { api.toast(err.message || 'Битая ссылка KNFS 2'); return; }
  }
  if (f.type === 'folder') {
    pushLocation(ensureView(local.files), { mode: 'knfs', folder: f.id });
    return;
  }
  if (api.state.settings.trackRecent !== false) f.lastOpened = Date.now();
  api.persist();
  api.refresh('files');
  if (f.type === 'image' || f.type === 'art') {
    api.open('gallery', { index: imageFiles().findIndex(x => x.id === f.id) });
    return;
  }
  const note = api.fs.ensureNote(f.id);
  api.persist();
  api.open('notes', { noteId: note.id });
}

async function openRustItem(path) {
  const view = ensureView(local.files);
  const cacheKey = `${view.rustPath}|${view.sort}|${view.dir}|${view.query || ''}`;
  const entry = rustFiles.dirCache.get(cacheKey)?.entries?.find(e => e.path === path);
  if (entry?.isDir) {
    pushLocation(view, { mode: 'rust', rustPath: path });
    return;
  }
  const cached = rustFiles.statCache.get(path);
  const stat = cached?.ok ? cached : await rustApi(`/system/files/stat?path=${encodeURIComponent(path)}`);
  if (stat?.ok && stat.entry?.isDir) {
    pushLocation(view, { mode: 'rust', rustPath: path });
    return;
  }
  if (stat?.ok && stat.preview != null) {
    const note = {
      id: 'rust-' + Date.now(),
      title: stat.entry.name,
      body: stat.preview,
      updated: Date.now(),
    };
    api.state.notes.unshift(note);
    api.persist();
    api.open('notes', { noteId: note.id });
    api.toast(`Открыто в Блокноте: ${stat.entry.name}`);
  } else {
    api.toast(`Выбран файл: ${entry?.name || path}`);
  }
}

// ————— Операции CRUD (Rust + KNFS 2) —————
function pickFiles(folder) {
  const input = document.querySelector('#file-upload');
  input.value = '';
  input.onchange = async () => {
    for (const file of [...input.files]) {
      try {
        api.fs.importFile(await readImport(file), folder);
        api.persist();
      } catch (error) { api.toast(error.message); }
    }
    refreshAll();
  };
  input.click();
}

async function doMkdir(view) {
  const name = prompt('Имя новой папки:', 'Новая папка');
  if (!name || !name.trim()) return;
  if (view.mode === 'rust') {
    const res = await rustApi('/system/files/mkdir', {
      method: 'POST',
      body: JSON.stringify({ parent: view.rustPath, name: name.trim() }),
    });
    if (!res?.ok) { api.toast(res?.error || 'Не удалось создать папку'); return; }
    loadRustDir(view.rustPath, view, true);
    api.toast(`Папка «${name.trim()}» создана`);
  } else {
    try {
      api.fs.create(name.trim(), { type: 'folder' }, view.folder);
      api.persist();
      refreshAll();
      api.toast(`Папка «${name.trim()}» создана`);
    } catch (err) { api.toast(err.message || 'Ошибка создания папки'); }
  }
}

async function doTouch(view) {
  const name = prompt('Имя нового файла:', 'document.txt');
  if (!name || !name.trim()) return;
  if (view.mode === 'rust') {
    const res = await rustApi('/system/files/touch', {
      method: 'POST',
      body: JSON.stringify({ parent: view.rustPath, name: name.trim(), content: '' }),
    });
    if (!res?.ok) { api.toast(res?.error || 'Не удалось создать файл'); return; }
    loadRustDir(view.rustPath, view, true);
    api.toast(`Файл «${name.trim()}» создан`);
  } else {
    try {
      api.fs.create(name.trim(), { type: 'text' }, view.folder);
      api.persist();
      refreshAll();
      api.toast(`Файл «${name.trim()}» создан`);
    } catch (err) { api.toast(err.message || 'Ошибка создания файла'); }
  }
}

async function commitRename(view, id, newName) {
  view.renaming = null;
  const trimmed = (newName || '').trim();
  if (!trimmed) { api.refresh('files'); return; }
  if (view.mode === 'rust') {
    const res = await rustApi('/system/files/rename', {
      method: 'POST',
      body: JSON.stringify({ path: id, newName: trimmed }),
    });
    if (!res?.ok) { api.toast(res?.error || 'Не удалось переименовать'); api.refresh('files'); return; }
    rustFiles.statCache.delete(id);
    view.selected = res.entry?.path ? [res.entry.path] : [];
    loadRustDir(view.rustPath, view, true);
    api.toast(`Переименовано в «${trimmed}»`);
  } else {
    const f = api.state.files.find(x => x.id === id && !x.deleted);
    if (!f || f.name === trimmed) { api.refresh('files'); return; }
    try {
      api.fs.move(id, api.fs.path(f.parent) + '/' + trimmed);
      api.persist();
      refreshAll();
      api.toast(`Переименовано в «${trimmed}»`);
    } catch (err) { api.toast(err.message || 'Не удалось переименовать'); api.refresh('files'); }
  }
}

async function doPaste(view) {
  if (!clipboard || clipboard.source !== view.mode || !clipboard.items.length) return;
  if (view.mode === 'rust') {
    const endpoint = clipboard.mode === 'cut' ? '/system/files/move' : '/system/files/copy';
    let okCount = 0;
    for (const from of clipboard.items) {
      const res = await rustApi(endpoint, {
        method: 'POST',
        body: JSON.stringify({ from, toDir: view.rustPath }),
      });
      if (res?.ok) okCount++;
      else if (res?.error) api.toast(res.error);
    }
    if (clipboard.mode === 'cut' && okCount) clipboard = null;
    loadRustDir(view.rustPath, view, true);
    if (okCount) api.toast(`Вставлено: ${itemsLabel(okCount)}`);
  } else {
    let okCount = 0;
    for (const id of clipboard.items) {
      const f = api.state.files.find(x => x.id === id && !x.deleted);
      if (!f) continue;
      try {
        const dest = api.fs.path(view.folder) + '/' + api.fs.uniqueName(view.folder, f.name);
        if (clipboard.mode === 'cut') api.fs.move(id, dest);
        else api.fs.copy(id, dest);
        okCount++;
      } catch (err) { api.toast(err.message); }
    }
    if (clipboard.mode === 'cut' && okCount) clipboard = null;
    api.persist();
    refreshAll();
    if (okCount) api.toast(`Вставлено: ${itemsLabel(okCount)}`);
  }
}

async function doDelete(view) {
  if (!view.selected.length) return;
  const count = view.selected.length;
  if (api.state.settings.explorerConfirmDelete !== false) {
    if (!confirm(count === 1 ? 'Удалить выбранный объект?' : `Удалить выбранные объекты (${count})?`)) return;
  }
  if (view.mode === 'rust') {
    let okCount = 0;
    for (const p of [...view.selected]) {
      const res = await rustApi('/system/files/delete', {
        method: 'POST',
        body: JSON.stringify({ path: p }),
      });
      if (res?.ok) { okCount++; rustFiles.statCache.delete(p); }
      else if (res?.error) api.toast(res.error);
    }
    view.selected = [];
    loadRustDir(view.rustPath, view, true);
    if (okCount) api.toast(`Удалено: ${itemsLabel(okCount)}`);
  } else {
    let okCount = 0;
    for (const id of [...view.selected]) {
      try { api.fs.trash(id); okCount++; } catch (err) { api.toast(err.message); }
    }
    view.selected = [];
    api.persist();
    refreshAll();
    if (okCount) api.toast(`Перемещено в корзину: ${okCount}`);
  }
}

function startRename(view) {
  if (view.selected.length !== 1) return;
  view.renaming = view.selected[0];
  api.refresh('files');
  requestAnimationFrame(() => {
    const input = rootOf()?.querySelector('[data-fx-rename]');
    if (!input) return;
    input.focus({ preventScroll: true });
    const dot = input.value.lastIndexOf('.');
    input.setSelectionRange(0, dot > 0 ? dot : input.value.length);
  });
}

// ————— Обработчики кликов, привязки и клавиатуры —————
function goUp(view) {
  if (view.mode === 'rust') {
    const key = [view.rustPath, view.sort, view.dir, view.query].join('|');
    const parent = rustFiles.dirCache.get(key)?.parent;
    if (parent) pushLocation(view, { mode: 'rust', rustPath: parent });
  } else if (view.folder !== 'home') {
    const cur = api.state.files.find(f => f.id === view.folder);
    pushLocation(view, { mode: 'knfs', folder: cur?.parent || 'home' });
  }
}

export async function filesClick(event) {
  const target = event.target;
  const view = ensureView(local.files);
  const fxBtn = target?.closest?.('[data-fx]');
  if (fxBtn) {
    const raw = fxBtn.dataset.fx;
    const colon = raw.indexOf(':');
    const cmd = colon >= 0 ? raw.slice(0, colon) : raw;
    const arg = colon >= 0 ? raw.slice(colon + 1) : '';
    switch (cmd) {
      case 'knfs-open': pushLocation(view, { mode: 'knfs', folder: arg || 'home' }); return true;
      case 'rust-open': pushLocation(view, { mode: 'rust', rustPath: arg || rustFiles.workspaceRoot }); return true;
      case 'back':
        if (view.pos > 0) {
          view.pos--;
          const h = view.history[view.pos];
          Object.assign(view, { mode: h.mode, folder: h.folder, rustPath: h.rustPath, selected: [], query: '' });
          syncTab(view);
          if (view.mode === 'rust') loadRustDir(view.rustPath, view);
          api.refresh('files');
        }
        return true;
      case 'forward':
        if (view.pos < view.history.length - 1) {
          view.pos++;
          const h = view.history[view.pos];
          Object.assign(view, { mode: h.mode, folder: h.folder, rustPath: h.rustPath, selected: [], query: '' });
          syncTab(view);
          if (view.mode === 'rust') loadRustDir(view.rustPath, view);
          api.refresh('files');
        }
        return true;
      case 'up': goUp(view); return true;
      case 'refresh':
        if (view.mode === 'rust') {
          rustFiles.dirCache.clear();
          rustFiles.statCache.clear();
          loadRustDir(view.rustPath, view, true);
        }
        api.refresh('files');
        return true;
      case 'edit-path':
        view.editingPath = true;
        api.refresh('files');
        requestAnimationFrame(() => rootOf()?.querySelector('.fx-path-input')?.select());
        return true;
      case 'clear-search':
        view.query = '';
        if (view.mode === 'rust') loadRustDir(view.rustPath, view, true);
        api.refresh('files');
        return true;
      case 'view':
        view.view = arg;
        api.refresh('files');
        return true;
      case 'toggle-inspector':
        view.inspector = !view.inspector;
        api.refresh('files');
        return true;
      case 'sort':
        if (view.sort === arg) view.dir = view.dir === 'asc' ? 'desc' : 'asc';
        else { view.sort = arg; view.dir = 'asc'; }
        if (view.mode === 'rust') loadRustDir(view.rustPath, view, true);
        api.refresh(currentWindow('files'));
        return true;
      case 'cycle-sort': {
        const order = ['name', 'modified', 'size', 'type'];
        const next = order[(order.indexOf(view.sort) + 1) % order.length];
        view.sort = next;
        if (view.mode === 'rust') loadRustDir(view.rustPath, view, true);
        api.refresh(currentWindow('files'));
        return true;
      }
      case 'tab': {
        const idx = Number(arg);
        if (view.tabs[idx]) {
          syncTab(view);
          activateTab(view, idx);
        }
        return true;
      }
      case 'tab-add':
        syncTab(view);
        view.tabs.push({ mode: view.mode, folder: 'home', rustPath: rustFiles.workspaceRoot || view.rustPath, query: '' });
        activateTab(view, view.tabs.length - 1);
        return true;
      case 'tab-close': {
        const idx = Number(arg);
        if (view.tabs.length > 1) {
          syncTab(view);
          view.tabs.splice(idx, 1);
          activateTab(view, Math.min(view.tab - Number(idx < view.tab), view.tabs.length - 1));
        }
        return true;
      }
      case 'mkdir': await doMkdir(view); return true;
      case 'touch': await doTouch(view); return true;
      case 'upload': pickFiles(view.folder); return true;
      case 'copy':
        if (view.selected.length) {
          clipboard = { mode: 'copy', source: view.mode, items: [...view.selected] };
          api.toast(`Скопировано: ${itemsLabel(view.selected.length)}`);
          api.refresh('files');
        }
        return true;
      case 'cut':
        if (view.selected.length) {
          clipboard = { mode: 'cut', source: view.mode, items: [...view.selected] };
          api.toast(`Вырезано: ${itemsLabel(view.selected.length)}`);
          api.refresh('files');
        }
        return true;
      case 'paste': await doPaste(view); return true;
      case 'rename': startRename(view); return true;
      case 'delete': await doDelete(view); return true;
      case 'open-selected':
        if (view.selected.length === 1) {
          if (view.mode === 'rust') await openRustItem(view.selected[0]);
          else openFile(view.selected[0]);
        }
        return true;
      case 'download-selected': {
        const f = api.state.files.find(x => x.id === view.selected[0]);
        if (f && f.type !== 'folder') download(f.name, f.content || '');
        return true;
      }
    }
  }

  const itemEl = target?.closest?.('[data-fx-item]');
  if (itemEl && !target.closest('[data-fx-rename]')) {
    const id = itemEl.dataset.fxItem;
    if (event?.detail === 2) {
      if (view.mode === 'rust') await openRustItem(id);
      else openFile(id);
      return true;
    }
    if (event?.ctrlKey || event?.metaKey) {
      view.selected = view.selected.includes(id)
        ? view.selected.filter(x => x !== id)
        : [...view.selected, id];
    } else if (event?.shiftKey && view.selected.length) {
      const allIds = [...(rootOf()?.querySelectorAll('[data-fx-item]') || [])].map(el => el.dataset.fxItem);
      const a = allIds.indexOf(view.selected[view.selected.length - 1]);
      const b = allIds.indexOf(id);
      if (a >= 0 && b >= 0) {
        const [from, to] = a < b ? [a, b] : [b, a];
        view.selected = allIds.slice(from, to + 1);
      } else view.selected = [id];
    } else {
      view.selected = [id];
    }
    updateSelection(view);
    return true;
  }

  if (target?.matches?.('[data-fx-canvas]')) {
    if (view.selected.length) { view.selected = []; updateSelection(view); }
    return true;
  }
  return false;
}

export function bindFiles(root) {
  const view = ensureView(local.files);
  const app = root.querySelector('.fx-app');
  if (app) mountedViews.set(app, view);
  const search = root.querySelector('[data-fx-search]');
  if (search && !search.dataset.fxBound) {
    search.dataset.fxBound = '1';
    search.addEventListener('input', e => {
      view.query = e.target.value;
      if (view.mode === 'rust') loadRustDir(view.rustPath, view, true);
      api.refresh('files');
    });
  }
  const pathForm = root.querySelector('[data-fx-path-form]');
  if (pathForm && !pathForm.dataset.fxBound) {
    pathForm.dataset.fxBound = '1';
    pathForm.addEventListener('submit', e => {
      e.preventDefault();
      const val = pathForm.querySelector('.fx-path-input')?.value?.trim();
      view.editingPath = false;
      if (val) pushLocation(view, { mode: 'rust', rustPath: val });
      else api.refresh('files');
    });
    pathForm.querySelector('.fx-path-input')?.addEventListener('blur', () => {
      view.editingPath = false;
      api.refresh('files');
    });
  }
  const renameInput = root.querySelector('[data-fx-rename]');
  if (renameInput && !renameInput.dataset.fxBound) {
    renameInput.dataset.fxBound = '1';
    renameInput.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); commitRename(view, renameInput.dataset.fxRename, renameInput.value); }
      if (e.key === 'Escape') { e.preventDefault(); view.renaming = null; api.refresh('files'); }
    });
    renameInput.addEventListener('blur', () => {
      if (view.renaming) commitRename(view, renameInput.dataset.fxRename, renameInput.value);
    });
  }
}

export function filesKey(event) {
  if (event.target?.matches?.('input, textarea')) return false;
  const view = ensureView(local.files);
  const ctrl = event.ctrlKey || event.metaKey;
  if (ctrl && event.key.toLowerCase() === 'f') {
    event.preventDefault();
    rootOf()?.querySelector('[data-fx-search]')?.focus();
    return true;
  }
  if (ctrl && event.key.toLowerCase() === 'c' && view.selected.length) {
    event.preventDefault();
    clipboard = { mode: 'copy', source: view.mode, items: [...view.selected] };
    api.toast(`Скопировано: ${itemsLabel(view.selected.length)}`);
    return true;
  }
  if (ctrl && event.key.toLowerCase() === 'x' && view.selected.length) {
    event.preventDefault();
    clipboard = { mode: 'cut', source: view.mode, items: [...view.selected] };
    api.toast(`Вырезано: ${itemsLabel(view.selected.length)}`);
    api.refresh('files');
    return true;
  }
  if (ctrl && event.key.toLowerCase() === 'v' && clipboard) {
    event.preventDefault();
    doPaste(view);
    return true;
  }
  if (ctrl && event.key.toLowerCase() === 'a') {
    event.preventDefault();
    view.selected = [...(rootOf()?.querySelectorAll('[data-fx-item]') || [])].map(el => el.dataset.fxItem);
    updateSelection(view);
    return true;
  }
  if (event.key === 'F2' && view.selected.length === 1) {
    event.preventDefault();
    startRename(view);
    return true;
  }
  if (event.key === 'Delete' && view.selected.length) {
    event.preventDefault();
    doDelete(view);
    return true;
  }
  if (event.key === 'Enter' && view.selected.length === 1) {
    event.preventDefault();
    if (view.mode === 'rust') openRustItem(view.selected[0]);
    else openFile(view.selected[0]);
    return true;
  }
  if (event.key === 'Backspace') {
    event.preventDefault();
    goUp(view);
    return true;
  }
  return false;
}
