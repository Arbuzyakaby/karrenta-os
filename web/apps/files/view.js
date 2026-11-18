import { icon, esc } from '../../ui/icons.js';

export const FILE_SORTS = [['name', 'Имя'], ['type', 'Тип'], ['size', 'Размер'], ['opened', 'Открыт']];
const FOLDER_TITLES = { home: 'Мои файлы', recent: 'Недавние', favorites: 'Избранное' };
const MAX_RECENT = 30;

const active = api => api.state.files.filter(file => !file.deleted);
const plural = (n, one, few, many) => `${n} ${n % 100 >= 11 && n % 100 <= 14 ? many : n % 10 === 1 ? one : n % 10 >= 2 && n % 10 <= 4 ? few : many}`;
export const objectsLabel = n => plural(n, 'объект', 'объекта', 'объектов');

export function fileBytes(file) {
  if (file.type === 'folder') return 0;
  if (file.type === 'image' || file.type === 'art') return Math.round((file.src || '').length * 0.75);
  return new Blob([file.content || '']).size;
}

export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} КБ`;
  return `${(bytes / 1024 / 1024).toFixed(1)} МБ`;
}

export function typeLabel(file) {
  if (file.type === 'folder') return 'Папка';
  if (file.type === 'image' || file.type === 'art') return 'Изображение';
  return /\.(js|mjs|css|html|json)$/i.test(file.name) ? 'Код' : 'Текст';
}

// Путь от корня до папки: [Мои файлы, Папка, Подпапка]. Защищает от циклов в данных.
export function folderPath(api, folderId) {
  const chain = [];
  const seen = new Set();
  let current = api.state.files.find(file => file.id === folderId && !file.deleted);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    chain.unshift({ id: current.id, name: current.name });
    current = api.state.files.find(file => file.id === current.parent && !file.deleted);
  }
  return [{ id: 'home', name: FOLDER_TITLES.home }, ...chain];
}

// True, если target лежит внутри folder (или совпадает с ним). Нужно, чтобы не переносить папку в саму себя.
export function isInside(api, folderId, targetId) {
  const seen = new Set();
  let current = api.state.files.find(file => file.id === targetId);
  while (current && !seen.has(current.id)) {
    if (current.id === folderId) return true;
    seen.add(current.id);
    current = api.state.files.find(file => file.id === current.parent);
  }
  return false;
}

function sortItems(items, key) {
  const byName = (a, b) => a.name.localeCompare(b.name, 'ru');
  const sorters = {
    name: byName,
    type: (a, b) => typeLabel(a).localeCompare(typeLabel(b), 'ru') || byName(a, b),
    size: (a, b) => fileBytes(b) - fileBytes(a) || byName(a, b),
    opened: (a, b) => (b.lastOpened || 0) - (a.lastOpened || 0) || byName(a, b),
  };
  return [...items].sort(sorters[key] || byName);
}

export function visibleFiles(api, view) {
  const query = view.query.trim().toLowerCase();
  let items;
  if (query) items = active(api).filter(file => file.name.toLowerCase().includes(query));
  else if (view.folder === 'recent') items = active(api).filter(file => file.type !== 'folder').sort((a, b) => (b.lastOpened || 0) - (a.lastOpened || 0)).slice(0, MAX_RECENT);
  else if (view.folder === 'favorites') items = active(api).filter(file => file.favorite);
  else items = active(api).filter(file => (view.folder === 'home' ? file.parent === 'home' : file.parent === view.folder));
  if (view.folder === 'recent' && !query) return items;
  const folders = sortItems(items.filter(file => file.type === 'folder'), view.sort);
  const documents = sortItems(items.filter(file => file.type !== 'folder'), view.sort);
  return [...folders, ...documents];
}

function storageUsed(api) {
  return active(api).reduce((sum, file) => sum + fileBytes(file), 0);
}

function fileIcon(file) {
  if (file.type === 'folder') return icon('folder');
  if (file.type === 'image' || file.type === 'art') return icon('photo');
  return icon('file');
}

function sidebar(view, key, name, glyph, api) {
  const count = key === 'favorites' ? active(api).filter(file => file.favorite).length : null;
  return `<button aria-label="${name}" class="sidebar-link ${view.folder === key ? 'selected' : ''}" data-action="file-nav" data-id="${key}" data-drop-folder="${key === 'recent' || key === 'favorites' ? 'home' : key}">${icon(glyph)}<span>${name}</span>${count ? `<span class="sidebar-count">${count}</span>` : ''}</button>`;
}

function tile(api, file, selected, helpers) {
  const folder = file.type === 'folder';
  const preview = folder ? '<span class="folder-illustration"><i></i></span>' : file.type === 'image' || file.type === 'art' ? helpers.art(file) : `<span class="document-preview"><span>${esc((file.content || '').slice(0, 100))}</span>${icon('file')}</span>`;
  const meta = folder ? objectsLabel(active(api).filter(item => item.parent === file.id).length) : typeLabel(file);
  return `<article class="file-tile ${file.type} ${selected ? 'is-selected' : ''}" data-file-id="${esc(file.id)}" ${folder ? `data-drop-folder="${esc(file.id)}"` : ''} draggable="true"><button class="file-main" data-action="file-select" data-id="${esc(file.id)}" aria-pressed="${selected}" aria-label="${esc(file.name)}">${preview}<span class="file-name">${esc(file.name)}</span><span class="file-meta">${meta}</span></button><button class="file-more" data-action="file-menu" data-id="${esc(file.id)}" aria-label="Действия с ${esc(file.name)}">${icon('more')}</button></article>`;
}

function row(api, file, selected) {
  const folder = file.type === 'folder';
  const opened = file.lastOpened ? new Date(file.lastOpened).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }) : '—';
  return `<div class="file-row ${selected ? 'is-selected' : ''}" data-file-id="${esc(file.id)}" ${folder ? `data-drop-folder="${esc(file.id)}"` : ''} draggable="true"><button class="file-row-main" data-action="file-select" data-id="${esc(file.id)}" aria-pressed="${selected}"><span class="file-row-icon">${fileIcon(file)}</span><span class="file-row-name">${esc(file.name)}${file.favorite ? `<span class="file-row-star">${icon('star')}</span>` : ''}</span></button><span class="file-row-type">${typeLabel(file)}</span><span class="file-row-size">${folder ? objectsLabel(active(api).filter(item => item.parent === file.id).length) : formatBytes(fileBytes(file))}</span><span class="file-row-date">${opened}</span><button class="file-more" data-action="file-menu" data-id="${esc(file.id)}" aria-label="Действия с ${esc(file.name)}">${icon('more')}</button></div>`;
}

// Панель выбранного и строка состояния обновляются на месте: тайлы не перерисовываются, поэтому двойной клик доходит до того же элемента.
export function selectionBar(api, view) {
  const selected = new Set(view.selected);
  const selectedItems = visibleFiles(api, view).filter(file => selected.has(file.id));
  if (!selectedItems.length) return '';
  const single = selectedItems.length === 1 ? `<button class="soft-button" data-action="file-open" data-id="${esc(selectedItems[0].id)}">Открыть</button><button class="soft-button" data-action="file-rename" data-id="${esc(selectedItems[0].id)}">Переименовать</button>` : '';
  return `<div class="file-selection" role="status"><span>Выбрано: ${selectedItems.length}</span><div>${single}<button class="soft-button danger" data-action="file-delete-selected">В корзину</button><button class="soft-button" data-action="file-clear-selection">Снять выделение</button></div></div>`;
}

export function statusText(api, view) {
  const items = visibleFiles(api, view);
  const count = view.selected.filter(id => items.some(file => file.id === id)).length;
  return `${objectsLabel(items.length)}${count ? ` · выбрано ${count}` : ''}`;
}

export function renderFilesView(api, view, helpers) {
  const items = visibleFiles(api, view);
  const path = folderPath(api, view.folder);
  const title = view.query.trim() ? 'Поиск' : view.folder in FOLDER_TITLES ? FOLDER_TITLES[view.folder] : path.at(-1)?.name || FOLDER_TITLES.home;
  const selected = new Set(view.selected);
  const crumbs = view.folder in FOLDER_TITLES && !view.query.trim() ? '' : path.map((item, index) => `<button class="file-crumb" data-action="file-nav" data-id="${esc(item.id)}" data-drop-folder="${esc(item.id)}" ${index === path.length - 1 ? 'aria-current="page"' : ''}>${esc(item.name)}</button>`).join('<span class="file-crumb-sep">/</span>');
  const sidebarHtml = `<aside class="file-sidebar app-sidebar"><div class="sidebar-group-label">Пространство</div>${sidebar(view, 'home', 'Мои файлы', 'home', api)}${sidebar(view, 'recent', 'Недавние', 'clock', api)}${sidebar(view, 'favorites', 'Избранное', 'star', api)}<div class="sidebar-group-label second">Библиотека</div>${sidebar(view, api.state.desktopFolder, 'Рабочий стол', 'desktop', api)}${sidebar(view, 'docs', 'Документы', 'note', api)}${sidebar(view, 'pictures', 'Изображения', 'photo', api)}${sidebar(view, 'downloads', 'Загрузки', 'download', api)}<button class="sidebar-link trash-sidebar" data-open="trash">${icon('trash')}<span>Корзина</span></button><div class="storage-info">${icon('cloud')}<span>Локальное хранилище</span><small>${formatBytes(storageUsed(api))} занято · сохранено в этом браузере</small></div></aside>`;
  const sortButtons = FILE_SORTS.map(([key, label]) => `<button class="file-sort-button ${view.sort === key ? 'is-selected' : ''}" data-action="file-sort" data-id="${key}" aria-pressed="${view.sort === key}">${label}</button>`).join('');
  const body = items.length === 0
    ? `<div class="file-empty">${icon(view.query.trim() ? 'search' : 'folder')}<h2>${view.query.trim() ? 'Ничего не найдено' : 'Здесь пока пусто'}</h2><p>${view.query.trim() ? 'Попробуйте другое слово.' : 'Создайте документ или загрузите файлы. Их можно перетащить сюда из другой папки.'}</p>${view.query.trim() ? '' : '<div><button class="new-button" data-action="file-new-text">Новый документ</button><button class="soft-button" data-action="file-upload">Загрузить</button></div>'}</div>`
    : view.view === 'list'
      ? `<div class="file-table"><div class="file-table-head"><span>Имя</span><span>Тип</span><span>Размер</span><span>Открыт</span><span></span></div>${items.map(file => row(api, file, selected.has(file.id))).join('')}</div>`
      : `<div class="file-results">${items.map(file => tile(api, file, selected.has(file.id), helpers)).join('')}</div>`;
  const side = view.sidebar !== false;
  return `<div class="files-layout ${side ? '' : 'no-sidebar'}">${side ? sidebarHtml : ''}<div class="file-main-pane" data-view="${esc(String(view.folder))}"><div class="file-toolbar app-toolbar"><button class="icon-button sidebar-toggle" data-action="files-sidebar" aria-label="${side ? 'Скрыть' : 'Показать'} боковую панель" aria-pressed="${side}" title="Боковая панель">${icon('sidebar')}</button><div class="file-nav-buttons"><button class="icon-button" data-action="file-back" ${view.position <= 0 ? 'disabled' : ''} aria-label="Назад">${icon('back')}</button><button class="icon-button" data-action="file-forward" ${view.position >= view.history.length - 1 ? 'disabled' : ''} aria-label="Вперёд">${icon('chevron')}</button></div><nav class="file-path" aria-label="Путь">${crumbs || `<span class="file-crumb" aria-current="page">${esc(title)}</span>`}</nav><div class="file-toolbar-actions"><button class="icon-button ${view.view === 'grid' ? 'is-selected' : ''}" data-action="file-view" data-id="grid" aria-label="Значки" aria-pressed="${view.view === 'grid'}">${icon('grid')}</button><button class="icon-button ${view.view === 'list' ? 'is-selected' : ''}" data-action="file-view" data-id="list" aria-label="Список" aria-pressed="${view.view === 'list'}">${icon('list')}</button><button class="icon-button" data-action="file-window" data-id="" aria-label="Новое окно Файлов" title="Новое окно с этой папкой">${icon('external')}</button><button class="icon-button" data-action="file-upload" aria-label="Загрузить файлы">${icon('upload')}</button><button class="new-button" data-action="file-new">${icon('plus')}Создать</button></div></div><div class="file-subbar"><div class="file-search">${icon('search')}<input data-field="file-search" placeholder="Поиск по названию" aria-label="Поиск в файлах" value="${esc(view.query)}" autocomplete="off">${view.query ? '<button class="file-search-clear" data-action="file-clear-search" aria-label="Очистить поиск">×</button>' : ''}</div><div class="file-sort" role="group" aria-label="Сортировка">${sortButtons}</div></div><div class="file-selection-slot">${selectionBar(api, view)}</div><div class="file-scroll"><h1 class="file-title">${esc(title)}</h1>${body}</div><div class="file-status"><span class="file-status-text">${statusText(api, view)}</span><span>${formatBytes(storageUsed(api))}</span></div></div></div>`;
}
