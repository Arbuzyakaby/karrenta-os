// Проводник KarrentaOS 5.0 — представление. Устроен как Проводник Windows 11: вкладки, адресная строка с путём,
// панель команд, дерево слева, восемь видов, группировка, области сведений и просмотра, строка состояния.
// Модуль только рисует: состояние окна (view) и действия — в files/index.js.
import { icon, esc, fileArt, driveArt, fileKind } from '../../ui/icons.js';
import { KNFS_QUOTA, COLOR_TAGS } from '../../core/knfs.js';
import { formatDateLocale, formatDateTimeLocale, getLang } from '../../core/i18n.js';

export const FILE_SORTS = [['name', 'Имя'], ['modified', 'Дата изменения'], ['type', 'Тип'], ['size', 'Размер']];
export const VIEWS = [['xl', 'Огромные значки', 'gridLarge'], ['large', 'Крупные значки', 'gridLarge'], ['medium', 'Обычные значки', 'grid'], ['small', 'Мелкие значки', 'gridSmall'], ['list', 'Список', 'list'], ['details', 'Таблица', 'table'], ['tiles', 'Плитка', 'tiles'], ['content', 'Содержимое', 'content']];
export const GROUPS = [['none', 'Нет'], ['type', 'Тип'], ['modified', 'Дата изменения'], ['size', 'Размер']];
export const PLACES = { '::home': ['Главная', 'home'], '::pc': ['Этот компьютер', 'pc'], '::gallery': ['Галерея', 'photo'], recent: ['Недавние', 'clock'], favorites: ['Избранное', 'star'] };
export { KNFS_QUOTA };
const MAX_RECENT = 24;

const active = api => api.state.files.filter(file => !file.deleted);
const plural = (n, one, few, many) => `${n} ${n % 100 >= 11 && n % 100 <= 14 ? many : n % 10 === 1 ? one : n % 10 >= 2 && n % 10 <= 4 ? few : many}`;
export const objectsLabel = n => plural(n, 'объект', 'объекта', 'объектов');
export const itemsLabel = n => plural(n, 'элемент', 'элемента', 'элементов');

const utf8 = new TextEncoder();
const sizes = new WeakMap();
export function fileBytes(file) {
  if (file.type === 'folder' || file.type === 'link') return 0;
  if (file.type === 'image' || file.type === 'art') return Math.round((file.src || '').length * 0.75);
  const content = file.content || '';
  const previous = sizes.get(file);
  if (previous?.content === content) return previous.bytes;
  const bytes = utf8.encode(content).byteLength;
  sizes.set(file, { content, bytes });
  return bytes;
}
export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0).replace('.', ',')} КБ`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} МБ`;
}
const TYPE_NAMES = { folder: 'Папка с файлами', link: 'Ярлык KNFS 2', text: 'Текстовый документ', markdown: 'Документ Markdown', code: 'Исходный код', data: 'Файл данных', image: 'Изображение' };
export function typeLabel(file) {
  if (file.type === 'link') return TYPE_NAMES.link;
  const kind = fileKind(file), ext = (file.name.match(/\.([^.]+)$/)?.[1] || '').toUpperCase();
  if (kind === 'folder') return TYPE_NAMES.folder;
  if (kind === 'image') return file.type === 'art' ? 'Рисунок' : ext ? `Изображение ${ext}` : 'Изображение';
  return kind === 'code' || kind === 'data' ? `${TYPE_NAMES[kind]} ${ext}`.trim() : TYPE_NAMES[kind] || 'Файл';
}
export const stamp = file => file.updated || file.created || 0;
export const dateLabel = (time, full = false) => time ? formatDateTimeLocale(new Date(time), full ? { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' } : { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
export const displayName = (file, settings) => !settings.explorerExtensions && file.type !== 'folder' && /\.[^./]+$/.test(file.name) && file.name.lastIndexOf('.') > 0 ? file.name.slice(0, file.name.lastIndexOf('.')) : file.name;
export const childCount = (api, id) => active(api).filter(item => item.parent === id).length;
export const folderBytes = (api, id) => { let sum = 0; const walk = pid => { for (const f of active(api)) if (f.parent === pid) { sum += fileBytes(f); if (f.type === 'folder') walk(f.id); } }; walk(id); return sum; };
export const storageUsed = api => active(api).reduce((sum, file) => sum + fileBytes(file), 0);

// Путь от корня до папки: [Этот компьютер, Karrenta (K:), Папка, Подпапка]. Защищает от циклов в данных.
export function folderPath(api, folderId) {
  if (PLACES[folderId]) return [{ id: folderId, name: PLACES[folderId][0] }];
  const chain = [], seen = new Set();
  let current = api.state.files.find(file => file.id === folderId && !file.deleted);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    chain.unshift({ id: current.id, name: current.name });
    current = api.state.files.find(file => file.id === current.parent && !file.deleted);
  }
  return [{ id: '::pc', name: 'Этот компьютер' }, { id: 'home', name: 'Karrenta (K:)' }, ...chain];
}
export function locationName(api, folder) {
  if (PLACES[folder]) return PLACES[folder][0];
  if (folder === 'home') return 'Karrenta (K:)';
  if (folder === api.state.desktopFolder) return 'Рабочий стол';
  return api.state.files.find(f => f.id === folder)?.name || 'Папка';
}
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
export const isVirtual = folder => Object.hasOwn(PLACES, folder);

function sortItems(items, key, dir) {
  const lang = getLang();
  const byName = (a, b) => a.name.localeCompare(b.name, lang, { numeric: true });
  const sorters = {
    name: byName,
    type: (a, b) => typeLabel(a).localeCompare(typeLabel(b), lang) || byName(a, b),
    size: (a, b) => fileBytes(a) - fileBytes(b) || byName(a, b),
    modified: (a, b) => stamp(a) - stamp(b) || byName(a, b),
    opened: (a, b) => (a.lastOpened || 0) - (b.lastOpened || 0) || byName(a, b),
  };
  const sorted = [...items].sort(sorters[key] || byName);
  return dir === 'desc' ? sorted.reverse() : sorted;
}
const descendants = (api, id) => { const out = []; const walk = pid => { for (const f of active(api)) if (f.parent === pid) { out.push(f); if (f.type === 'folder') walk(f.id); } }; walk(id); return out; };

export function visibleFiles(api, view) {
  const s = api.state.settings, query = (view.query || '').trim().toLowerCase();
  let items;
  if (query) {
    const scope = isVirtual(view.folder) ? active(api) : descendants(api, view.folder);
    const foldQ = query.replaceAll('ё', 'е');
    items = scope.filter(file => {
      const hay = `${file.name}\n${file.type === 'text' ? file.content || '' : ''}\n${(file.tags || []).map(t => '#' + t).join(' ')}\n${file.description || ''}`.toLowerCase().replaceAll('ё', 'е');
      return hay.includes(foldQ);
    });
  } else if (view.folder === 'recent' || view.folder === '::home') items = active(api).filter(file => file.type !== 'folder' && file.lastOpened).sort((a, b) => b.lastOpened - a.lastOpened).slice(0, MAX_RECENT);
  else if (view.folder === 'favorites') items = active(api).filter(file => file.favorite);
  else if (view.folder === '::gallery') items = active(api).filter(file => file.type === 'image' || file.type === 'art').sort((a, b) => stamp(b) - stamp(a));
  else if (view.folder === '::pc') items = [];
  else items = active(api).filter(file => file.parent === view.folder);
  if (view.filter && view.filter !== 'all') items = items.filter(file => (view.filter === 'folders' ? file.type === 'folder' : view.filter === 'images' ? fileKind(file) === 'image' : view.filter === 'docs' ? !['folder', 'image'].includes(fileKind(file)) : true));
  if (['recent', '::home', '::gallery'].includes(view.folder) && !query) return items;
  if (s.explorerFoldersFirst === false) return sortItems(items, view.sort, view.dir);
  return [...sortItems(items.filter(file => file.type === 'folder'), view.sort, view.dir), ...sortItems(items.filter(file => file.type !== 'folder'), view.sort, view.dir)];
}

// ——— Группировка ———
function groupOf(file, key) {
  if (key === 'type') return file.type === 'folder' ? 'Папки' : typeLabel(file);
  if (key === 'size') { const b = fileBytes(file); return file.type === 'folder' ? 'Папки' : b < 1024 ? 'Крошечные (до 1 КБ)' : b < 16384 ? 'Маленькие (1–16 КБ)' : b < 1048576 ? 'Средние (16 КБ – 1 МБ)' : 'Большие (больше 1 МБ)'; }
  if (key === 'modified') {
    const t = stamp(file), d = new Date(), today = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    if (t >= today) return 'Сегодня'; if (t >= today - 86400000) return 'Вчера'; if (t >= today - 6 * 86400000) return 'На этой неделе';
    if (t >= new Date(d.getFullYear(), d.getMonth(), 1).getTime()) return 'В этом месяце'; return t ? 'Давно' : 'Без даты';
  }
  return '';
}
function grouped(items, key) {
  if (!key || key === 'none') return [['', items]];
  const map = new Map();
  for (const f of items) { const g = groupOf(f, key); if (!map.has(g)) map.set(g, []); map.get(g).push(f); }
  return [...map];
}

// ——— Элементы ———
function thumb(file, helpers) {
  if (fileKind(file) === 'image') return `<span class="ex-thumb">${helpers.art(file)}</span>`;
  return fileArt(file);
}
function checkbox(selected) { return `<span class="ex-check" aria-hidden="true">${selected ? icon('check') : ''}</span>`; }
function nameNode(api, file, view) {
  const s = api.state.settings;
  if (view.renaming === file.id) return `<input class="ex-rename" data-rename="${esc(file.id)}" value="${esc(file.name)}" aria-label="Новое имя" spellcheck="false">`;
  return `<span class="ex-name" title="${esc(file.name)}">${esc(displayName(file, s))}</span>`;
}
function itemAttrs(file, selected, cut) {
  const folder = file.type === 'folder';
  return `class="ex-item ${file.type} ${selected ? 'is-selected' : ''} ${cut ? 'is-cut' : ''}" data-file-id="${esc(file.id)}" ${folder ? `data-drop-folder="${esc(file.id)}"` : ''} draggable="true" role="option" aria-selected="${selected}" tabindex="-1"`;
}
function metaLine(api, file) { return file.type === 'folder' ? objectsLabel(childCount(api, file.id)) : `${typeLabel(file)} · ${formatBytes(fileBytes(file))}`; }
function item(api, file, view, ctx, helpers) {
  const selected = ctx.selected.has(file.id), cut = ctx.cut.has(file.id), mode = view.view;
  const select = `data-action="file-select" data-id="${esc(file.id)}"`;
  const fav = file.favorite ? `<span class="ex-fav" title="В избранном">${icon('starFill')}</span>` : '';
  if (mode === 'details') {
    return `<div ${itemAttrs(file, selected, cut)} ${select}>${checkbox(selected)}<span class="ex-cell ex-c-name"><span class="ex-ico">${fileArt(file)}</span>${nameNode(api, file, view)}${fav}</span><span class="ex-cell ex-c-date">${dateLabel(stamp(file))}</span><span class="ex-cell ex-c-type">${esc(typeLabel(file))}</span><span class="ex-cell ex-c-size">${file.type === 'folder' ? '' : formatBytes(fileBytes(file))}</span></div>`;
  }
  if (mode === 'tiles') return `<div ${itemAttrs(file, selected, cut)} ${select}>${checkbox(selected)}<span class="ex-ico">${thumb(file, helpers)}</span><span class="ex-tile-text">${nameNode(api, file, view)}<small>${esc(typeLabel(file))}</small><small>${file.type === 'folder' ? objectsLabel(childCount(api, file.id)) : formatBytes(fileBytes(file))}</small></span>${fav}</div>`;
  if (mode === 'content') return `<div ${itemAttrs(file, selected, cut)} ${select}>${checkbox(selected)}<span class="ex-ico">${thumb(file, helpers)}</span><span class="ex-content-main">${nameNode(api, file, view)}<small>${esc(api.fs.path(file.parent).replace('/home/guest', 'K:'))}</small></span><span class="ex-content-meta"><small>Тип: ${esc(typeLabel(file))}</small><small>Изменён: ${dateLabel(stamp(file))}</small>${file.type === 'folder' ? '' : `<small>Размер: ${formatBytes(fileBytes(file))}</small>`}</span>${fav}</div>`;
  if (mode === 'list') return `<div ${itemAttrs(file, selected, cut)} ${select}>${checkbox(selected)}<span class="ex-ico">${fileArt(file)}</span>${nameNode(api, file, view)}</div>`;
  return `<div ${itemAttrs(file, selected, cut)} ${select}>${checkbox(selected)}<span class="ex-ico">${mode === 'small' ? fileArt(file) : thumb(file, helpers)}</span>${nameNode(api, file, view)}${fav}</div>`;
}
function detailsHead(view) {
  const cols = [['name', 'Имя'], ['modified', 'Дата изменения'], ['type', 'Тип'], ['size', 'Размер']];
  return `<div class="ex-head" role="row"><span class="ex-check-spacer"></span>${cols.map(([key, label]) => `<button class="ex-cell ex-c-${key === 'modified' ? 'date' : key} ${view.sort === key ? 'sorted ' + view.dir : ''}" data-action="file-sort" data-id="${key}" role="columnheader" aria-sort="${view.sort === key ? (view.dir === 'desc' ? 'descending' : 'ascending') : 'none'}"><span>${label}</span>${view.sort === key ? icon(view.dir === 'desc' ? 'chevronDown' : 'chevronUp') : ''}<i class="ex-col-grip" data-col="${key}" aria-hidden="true"></i></button>`).join('')}</div>`;
}
function itemsBlock(api, view, items, ctx, helpers) {
  const groups = grouped(items, view.group);
  const body = groups.map(([title, list]) => `${title ? `<div class="ex-group-title"><span>${esc(title)}</span><small>${list.length}</small></div>` : ''}<div class="ex-items v-${view.view}">${list.map(file => item(api, file, view, ctx, helpers)).join('')}</div>`).join('');
  return `${view.view === 'details' ? detailsHead(view) : ''}${body}`;
}

// ——— Особые места ———
function homeView(api, view, ctx, helpers) {
  const s = api.state.settings, pinned = ctx.pinned.map(id => api.state.files.find(f => f.id === id && !f.deleted)).filter(Boolean);
  const favs = active(api).filter(f => f.favorite), recent = visibleFiles(api, { ...view, folder: '::home', query: '' });
  const quick = `<section class="ex-section"><h2>${icon('pin')}Быстрый доступ</h2><div class="ex-quick">${pinned.map(f => `<div class="ex-quick-item ${ctx.selected.has(f.id) ? 'is-selected' : ''}" data-file-id="${esc(f.id)}" data-drop-folder="${esc(f.id)}" data-action="file-select" data-id="${esc(f.id)}" draggable="true">${fileArt('folder')}<span><b>${esc(f.id === api.state.desktopFolder ? 'Рабочий стол' : f.name)}</b><small>Karrenta (K:) · ${objectsLabel(childCount(api, f.id))}</small></span><i class="ex-pin">${icon('pin')}</i></div>`).join('') || '<p class="ex-hint">Закрепите папку через её меню.</p>'}</div></section>`;
  const fav = s.explorerShowFavorites !== false && favs.length ? `<section class="ex-section"><h2>${icon('star')}Избранное</h2><div class="ex-items v-tiles">${favs.map(f => item(api, f, { ...view, view: 'tiles' }, ctx, helpers)).join('')}</div></section>` : '';
  const rec = s.explorerShowRecent !== false ? `<section class="ex-section"><h2>${icon('clock')}Недавние</h2>${recent.length ? `<div class="ex-recent"><div class="ex-head"><span class="ex-check-spacer"></span><span class="ex-cell ex-c-name">Имя</span><span class="ex-cell ex-c-date">Дата открытия</span><span class="ex-cell ex-c-type">Расположение</span></div><div class="ex-items v-details">${recent.map(f => `<div ${itemAttrs(f, ctx.selected.has(f.id), ctx.cut.has(f.id))} data-action="file-select" data-id="${esc(f.id)}"><span class="ex-check-spacer"></span><span class="ex-cell ex-c-name"><span class="ex-ico">${fileArt(f)}</span><span class="ex-name">${esc(displayName(f, s))}</span></span><span class="ex-cell ex-c-date">${dateLabel(f.lastOpened)}</span><span class="ex-cell ex-c-type">${esc(locationName(api, f.parent))}</span></div>`).join('')}</div></div>` : `<p class="ex-hint">${s.trackRecent === false ? 'Запоминание недавних файлов выключено в Настройках → Конфиденциальность.' : 'Открытые файлы появятся здесь.'}</p>`}</section>` : '';
  return `<div class="ex-home">${quick}${fav}${rec}</div>`;
}
function pcView(api, view, ctx) {
  const used = storageUsed(api), pct = Math.min(100, used / KNFS_QUOTA * 100);
  const folders = [[api.state.desktopFolder, 'Рабочий стол'], ['docs', 'Документы'], ['downloads', 'Загрузки'], ['pictures', 'Изображения']].filter(([id]) => api.state.files.some(f => f.id === id && !f.deleted));
  const devices = ctx.devices || [];
  const drive = (name, sub, pctUsed, art, attrs) => `<div class="ex-drive" ${attrs}><span class="ex-drive-art">${art}</span><span class="ex-drive-text"><b>${esc(name)}</b><span class="ex-drive-bar ${pctUsed > 90 ? 'full' : ''}"><i style="width:${pctUsed.toFixed(1)}%"></i></span><small>${esc(sub)}</small></span></div>`;
  return `<div class="ex-pc">
    <section class="ex-section"><h2>${icon('folder')}Папки</h2><div class="ex-items v-tiles">${folders.map(([id, name]) => `<div class="ex-item folder" data-file-id="${esc(id)}" data-drop-folder="${esc(id)}" data-action="file-select" data-id="${esc(id)}" tabindex="-1"><span class="ex-ico">${fileArt('folder')}</span><span class="ex-tile-text"><span class="ex-name">${esc(name)}</span><small>${objectsLabel(childCount(api, id))}</small></span></div>`).join('')}</div></section>
    <section class="ex-section"><h2>${icon('drive')}Устройства и диски</h2><div class="ex-drives">
      ${drive('Karrenta (K:) · KNFS 2', `${formatBytes(Math.max(0, KNFS_QUOTA - used))} свободно из ${formatBytes(KNFS_QUOTA)}`, pct, driveArt('system'), 'data-action="file-nav" data-id="home" data-drop-folder="home" data-drive-id="K"')}
      ${devices.map(d => drive(`${d.label || (d.kind === 'removable' ? 'Флешка' : 'Локальный диск')} (${d.drive}:)`, d.total ? `${formatBytes(d.free)} свободно из ${formatBytes(d.total)}` : 'Windows', d.total ? (1 - d.free / d.total) * 100 : 0, driveArt(d.kind === 'removable' ? 'usb' : d.kind === 'network' ? 'network' : 'windows'), 'data-open="windows"')).join('')}
    </div></section>
    <section class="ex-section"><h2>${icon('globe')}Сетевые расположения</h2><div class="ex-drives">${drive('Мост Windows', ctx.bridgeConnected ? 'Подключён · общая папка Karrenta Shared' : 'Не подключён · откройте, чтобы связать с ПК', ctx.bridgeConnected ? 30 : 0, driveArt('network'), 'data-open="windows"')}</div></section>
  </div>`;
}
function galleryView(api, view, items, ctx, helpers) {
  if (!items.length) return emptyState('photo', 'В галерее пока пусто', 'Загрузите изображения или нарисуйте что-нибудь в Альбоме.');
  const months = new Map();
  for (const f of items) { const key = stamp(f) ? formatDateLocale(new Date(stamp(f)), { month: 'long', year: 'numeric' }) : 'Без даты'; if (!months.has(key)) months.set(key, []); months.get(key).push(f); }
  return `<div class="ex-gallery">${[...months].map(([month, list]) => `<section class="ex-section"><h2>${esc(month)}</h2><div class="ex-gallery-grid">${list.map(f => `<div ${itemAttrs(f, ctx.selected.has(f.id), ctx.cut.has(f.id))} data-action="file-select" data-id="${esc(f.id)}">${checkbox(ctx.selected.has(f.id))}<span class="ex-thumb">${helpers.art(f)}</span></div>`).join('')}</div></section>`).join('')}</div>`;
}
function emptyState(glyph, title, text, actions = '') { return `<div class="ex-empty">${icon(glyph)}<h2>${title}</h2><p>${text}</p>${actions}</div>`; }

// ——— Дерево области навигации ———
function treeNode(api, view, id, name, glyph, depth, ctx, opts = {}) {
  const children = opts.virtual ? [] : active(api).filter(f => f.parent === id && f.type === 'folder').sort((a, b) => a.name.localeCompare(b.name, getLang()));
  const expandable = opts.expandable ?? children.length > 0, open = expandable && ctx.expanded.has(id);
  const current = view.folder === id && !view.query;
  return `<div class="ex-node" role="treeitem" aria-expanded="${expandable ? open : ''}" aria-selected="${current}"><div class="ex-node-row ${current ? 'current' : ''}" style="--depth:${depth}" data-action="file-nav" data-id="${esc(id)}" ${opts.virtual && id !== '::pc' ? '' : `data-drop-folder="${esc(id === '::pc' ? 'home' : id)}"`}>${expandable ? `<button class="ex-twisty ${open ? 'open' : ''}" data-action="file-tree" data-id="${esc(id)}" aria-label="${open ? 'Свернуть' : 'Развернуть'}">${icon('chevron')}</button>` : '<span class="ex-twisty-space"></span>'}<span class="ex-node-icon">${glyph}</span><span class="ex-node-name">${esc(name)}</span>${opts.pin ? `<span class="ex-node-pin">${icon('pin')}</span>` : ''}</div>${open ? `<div role="group">${opts.childrenHtml ?? children.map(f => treeNode(api, view, f.id, f.id === api.state.desktopFolder ? 'Рабочий стол' : f.name, fileArt('folder'), depth + 1, ctx)).join('')}</div>` : ''}</div>`;
}
function navPane(api, view, ctx) {
  const s = api.state.settings, pinned = ctx.pinned.map(id => api.state.files.find(f => f.id === id && !f.deleted)).filter(Boolean);
  const devices = s.explorerShowDrives === false ? '' : (ctx.devices || []).map(d => `<div class="ex-node"><div class="ex-node-row" style="--depth:1" data-open="windows"><span class="ex-twisty-space"></span><span class="ex-node-icon">${driveArt(d.kind === 'removable' ? 'usb' : 'windows')}</span><span class="ex-node-name">${esc(d.label || 'Диск')} (${esc(d.drive)}:)</span></div></div>`).join('');
  const pcChildren = treeNode(api, view, 'home', 'Karrenta (K:)', driveArt('system'), 1, ctx) + devices;
  return `<nav class="ex-nav" aria-label="Область навигации" role="tree">
    ${treeNode(api, view, '::home', 'Главная', `<span class="ex-place home">${icon('home')}</span>`, 0, ctx, { virtual: true, expandable: false })}
    ${treeNode(api, view, '::gallery', 'Галерея', `<span class="ex-place gallery">${icon('photo')}</span>`, 0, ctx, { virtual: true, expandable: false })}
    ${treeNode(api, view, 'favorites', 'Избранное', `<span class="ex-place fav">${icon('starFill')}</span>`, 0, ctx, { virtual: true, expandable: false })}
    <hr>
    ${pinned.map(f => treeNode(api, view, f.id, f.id === api.state.desktopFolder ? 'Рабочий стол' : f.name, f.id === api.state.desktopFolder ? `<span class="ex-place desk">${icon('desktop')}</span>` : fileArt('folder'), 0, ctx, { pin: true, expandable: false })).join('')}
    <hr>
    ${treeNode(api, view, '::pc', 'Этот компьютер', `<span class="ex-place pc">${icon('pc')}</span>`, 0, ctx, { virtual: true, expandable: true, childrenHtml: pcChildren })}
    <div class="ex-node"><div class="ex-node-row" style="--depth:0" data-open="windows"><span class="ex-twisty-space"></span><span class="ex-node-icon"><span class="ex-place net">${icon('orb')}</span></span><span class="ex-node-name">Мост Windows</span></div></div>
    <div class="ex-node"><div class="ex-node-row" style="--depth:0" data-open="trash"><span class="ex-twisty-space"></span><span class="ex-node-icon"><span class="ex-place trash">${icon('trash')}</span></span><span class="ex-node-name">Корзина</span></div></div>
  </nav>`;
}

// ——— Области сведений и просмотра ———
function sidePane(api, view, items, ctx, helpers, mode) {
  const sel = items.filter(f => ctx.selected.has(f.id));
  const s = api.state.settings;
  if (mode === 'preview') {
    const f = sel.length === 1 ? sel[0] : null;
    if (!f) return `<aside class="ex-side ex-preview"><div class="ex-side-empty">${icon('preview')}<p>Выберите файл для предварительного просмотра.</p></div></aside>`;
    const kind = fileKind(f);
    const body = kind === 'image' ? `<div class="ex-preview-img">${helpers.art(f)}</div>` : kind === 'folder' ? `<div class="ex-side-empty">${fileArt('folder', 'big')}<p>${objectsLabel(childCount(api, f.id))}</p></div>` : `<pre class="ex-preview-text ${kind === 'code' || kind === 'data' ? 'mono' : ''}">${esc((f.content || '').slice(0, 4000)) || '<span class="ex-hint">Пустой файл</span>'}</pre>`;
    return `<aside class="ex-side ex-preview" aria-label="Область просмотра">${body}</aside>`;
  }
  if (!sel.length) {
    const name = locationName(api, view.folder);
    return `<aside class="ex-side ex-details" aria-label="Область сведений"><div class="ex-details-art">${view.folder === '::pc' ? `<span class="ex-place big pc">${icon('pc')}</span>` : view.folder === '::home' ? `<span class="ex-place big home">${icon('home')}</span>` : fileArt('folder', 'big')}</div><h3>${esc(name)}</h3><p class="ex-hint">${isVirtual(view.folder) ? 'Выберите элемент, чтобы увидеть сведения о нём.' : objectsLabel(items.length)}</p>${isVirtual(view.folder) ? '' : `<dl><div><dt>Расположение</dt><dd>${esc(api.fs.path(view.folder === 'home' ? 'home' : view.folder).replace('/home/guest', 'K:'))}</dd></div><div><dt>Размер</dt><dd>${formatBytes(folderBytes(api, view.folder))}</dd></div></dl>`}</aside>`;
  }
  if (sel.length > 1) return `<aside class="ex-side ex-details"><div class="ex-details-art ex-stack">${sel.slice(0, 3).map(f => fileArt(f)).join('')}</div><h3>Выбрано: ${itemsLabel(sel.length)}</h3><dl><div><dt>Общий размер</dt><dd>${formatBytes(sel.reduce((n, f) => n + (f.type === 'folder' ? folderBytes(api, f.id) : fileBytes(f)), 0))}</dd></div></dl></aside>`;
  const f = sel[0], folder = f.type === 'folder';
  return `<aside class="ex-side ex-details" aria-label="Область сведений"><div class="ex-details-art">${fileKind(f) === 'image' ? `<span class="ex-thumb big">${helpers.art(f)}</span>` : fileArt(f, 'big')}</div><h3>${esc(f.name)}</h3><div class="ex-details-actions"><button class="icon-button" data-action="file-share" data-id="${esc(f.id)}" title="Поделиться" aria-label="Поделиться">${icon('share')}</button><button class="icon-button ${f.favorite ? 'is-selected' : ''}" data-action="file-favorite" data-id="${esc(f.id)}" title="Избранное" aria-label="Избранное">${icon(f.favorite ? 'starFill' : 'star')}</button><button class="icon-button" data-action="file-properties" data-id="${esc(f.id)}" title="Свойства" aria-label="Свойства">${icon('properties')}</button></div>
  <dl><div><dt>Тип</dt><dd>${esc(typeLabel(f))}</dd></div><div><dt>${folder ? 'Содержит' : 'Размер'}</dt><dd>${folder ? objectsLabel(childCount(api, f.id)) : formatBytes(fileBytes(f))}</dd></div>${f.version ? `<div><dt>Версия KNFS 2</dt><dd>v${f.version}${f.checksum ? ' · #' + esc(f.checksum) : ''}</dd></div>` : ''}${f.tags?.length ? `<div><dt>Теги</dt><dd>${f.tags.map(t => '#' + esc(t)).join(' ')}</dd></div>` : ''}${f.colorTag ? `<div><dt>Метка</dt><dd>${esc(COLOR_TAGS[f.colorTag] || '')}</dd></div>` : ''}${f.readonly ? `<div><dt>Доступ</dt><dd>Только чтение</dd></div>` : ''}<div><dt>Изменён</dt><dd>${dateLabel(stamp(f), true)}</dd></div><div><dt>Создан</dt><dd>${dateLabel(f.created, true)}</dd></div>${f.lastOpened && s.trackRecent !== false ? `<div><dt>Открыт</dt><dd>${dateLabel(f.lastOpened, true)}</dd></div>` : ''}<div><dt>Путь</dt><dd>${esc(api.fs.path(f.id).replace('/home/guest', 'K:'))}</dd></div></dl></aside>`;
}

// ——— Статус ———
export function statusText(api, view) {
  const items = visibleFiles(api, view), sel = items.filter(f => view.selected.includes(f.id));
  if (view.folder === '::home' && !view.query?.trim()) {
    return view.selected.length ? 'Выбрано: ' + itemsLabel(view.selected.length) : 'Главная';
  }
  if (view.folder === '::pc') return `${itemsLabel(4 + 1)}`;
  const size = sel.length ? sel.reduce((n, f) => n + (f.type === 'folder' ? 0 : fileBytes(f)), 0) : 0;
  return `${itemsLabel(items.length)}${sel.length ? ` <span class="ex-sep">|</span> Выбрано: ${itemsLabel(sel.length)}${size ? `, ${formatBytes(size)}` : ''}` : ''}`;
}

// ——— Окно целиком ———
export function renderFilesView(api, view, helpers, ctx) {
  const s = api.state.settings, items = visibleFiles(api, view), query = (view.query || '').trim();
  const path = folderPath(api, view.folder), virtual = isVirtual(view.folder);
  const crumbs = query ? [...path, { id: view.folder, name: `Результаты поиска «${query}»`, search: true }] : path;
  const address = view.editingAddress
    ? `<input class="ex-address-input" data-field="file-address" value="${esc(virtual ? locationName(api, view.folder) : api.fs.path(view.folder).replace('/home/guest', 'K:'))}" aria-label="Адрес" spellcheck="false">`
    : `<button class="ex-address-root" data-action="file-address-edit" aria-label="Изменить адрес">${view.folder === '::home' ? icon('home') : view.folder === '::gallery' ? icon('photo') : icon('pc')}</button>${crumbs.map((c, i) => `${i ? `<span class="ex-crumb-sep">${icon('chevron')}</span>` : ''}<button class="ex-crumb" ${c.search ? '' : `data-action="file-nav" data-id="${esc(c.id)}" data-drop-folder="${esc(c.id === '::pc' ? 'home' : c.id)}"`} ${i === crumbs.length - 1 ? 'aria-current="page"' : ''}>${esc(c.name)}</button>`).join('')}<button class="ex-address-fill" data-action="file-address-edit" tabindex="-1" aria-hidden="true"></button>`;
  const tabs = s.explorerTabs !== false ? `<div class="ex-tabs" role="tablist">${view.tabs.map((t, i) => { const name = i === view.tab ? (query ? `Поиск: ${query}` : locationName(api, view.folder)) : (t.query ? `Поиск: ${t.query}` : locationName(api, t.folder)); const full = s.explorerFullPath && !isVirtual(i === view.tab ? view.folder : t.folder) ? api.fs.path(i === view.tab ? view.folder : t.folder).replace('/home/guest', 'K:') : name; return `<div class="ex-tab ${i === view.tab ? 'active' : ''}" role="tab" aria-selected="${i === view.tab}"><button class="ex-tab-main" data-action="file-tab" data-id="${i}" title="${esc(full)}"><span class="ex-tab-icon">${isVirtual(i === view.tab ? view.folder : t.folder) ? icon(PLACES[i === view.tab ? view.folder : t.folder][1]) : fileArt('folder')}</span><span>${esc(full)}</span></button>${view.tabs.length > 1 ? `<button class="ex-tab-close" data-action="file-tab-close" data-id="${i}" aria-label="Закрыть вкладку">${icon('close')}</button>` : ''}</div>`; }).join('')}<button class="ex-tab-add" data-action="file-tab-new" aria-label="Новая вкладка" title="Новая вкладка (Ctrl+T)">${icon('plus')}</button></div>` : '';
  const sel = items.filter(f => ctx.selected.has(f.id)), one = sel.length === 1, any = sel.length > 0;
  const canWrite = !virtual || view.folder === 'favorites' ? !virtual : false;
  const cmd = (action, glyph, label, enabled = true, extra = '') => `<button class="ex-cmd-btn" data-action="${action}" ${enabled ? '' : 'disabled'} title="${label}" aria-label="${label}" ${extra}>${icon(glyph)}</button>`;
  const currentView = VIEWS.find(([k]) => k === view.view) || VIEWS[2];
  const toolbar = `<div class="ex-cmdbar" role="toolbar" aria-label="Команды">
    <button class="ex-cmd-new" data-action="file-new" ${canWrite ? '' : 'disabled'}>${icon('plus')}<span>Создать</span>${icon('chevronDown')}</button>
    <span class="ex-cmd-sep"></span>
    ${cmd('file-cut', 'cut', 'Вырезать (Ctrl+X)', any && !virtual || any)}${cmd('file-copy', 'copy', 'Копировать (Ctrl+C)', any)}${cmd('file-paste', 'paste', 'Вставить (Ctrl+V)', ctx.clipboard && canWrite)}${cmd('file-rename-selected', 'rename', 'Переименовать (F2)', one)}${cmd('file-share-selected', 'share', 'Поделиться', one && sel[0].type !== 'folder')}${cmd('file-delete-selected', 'trash', 'Удалить (Delete)', any)}
    <span class="ex-cmd-sep"></span>
    <button class="ex-cmd-drop" data-action="file-sort-menu">${icon('sort')}<span>Сортировать</span>${icon('chevronDown')}</button>
    <button class="ex-cmd-drop" data-action="file-view-menu">${icon(currentView[2])}<span>Просмотреть</span>${icon('chevronDown')}</button>
    <button class="ex-cmd-drop ${view.filter && view.filter !== 'all' ? 'on' : ''}" data-action="file-filter-menu">${icon('filter')}<span>Фильтр</span>${icon('chevronDown')}</button>
    <button class="ex-cmd-btn" data-action="file-more-menu" title="Подробнее" aria-label="Подробнее">${icon('more')}</button>
    <span class="ex-cmd-grow"></span>
    <button class="ex-cmd-drop ${s.explorerPreviewPane ? 'on' : ''}" data-action="file-pane" data-id="preview" title="Область просмотра (Alt+P)">${icon('preview')}<span>Просмотр</span></button>
    <button class="ex-cmd-drop ${s.explorerDetailsPane ? 'on' : ''}" data-action="file-pane" data-id="details" title="Область сведений (Alt+Shift+P)">${icon('details')}<span>Сведения</span></button>
  </div>`;
  const ctxHelpers = { ...ctx };
  let content;
  if (view.folder === '::home' && !query) content = homeView(api, view, ctxHelpers, helpers);
  else if (view.folder === '::pc' && !query) content = pcView(api, view, ctxHelpers);
  else if (view.folder === '::gallery' && !query) content = galleryView(api, view, items, ctxHelpers, helpers);
  else if (!items.length) content = query ? emptyState('search', 'Ничего не найдено', `В «${esc(locationName(api, view.folder))}» нет элементов, похожих на «${esc(query)}».`) : emptyState('folder', 'Эта папка пуста', 'Создайте документ или папку, вставьте файлы или перетащите их сюда.', canWrite ? `<div class="as-actions"><button class="primary-button" data-action="file-new-folder">${icon('folderPlus')}Новая папка</button><button class="soft-button" data-action="file-new-text">${icon('filePlus')}Документ</button><button class="soft-button" data-action="file-upload">${icon('upload')}Загрузить</button></div>` : '');
  else content = itemsBlock(api, view, items, ctxHelpers, helpers);
  const nav = s.explorerNavPane !== false ? navPane(api, view, ctx) : '';
  const pane = s.explorerPreviewPane ? sidePane(api, view, items, ctx, helpers, 'preview') : s.explorerDetailsPane ? sidePane(api, view, items, ctx, helpers, 'details') : '';
  const status = s.explorerStatusBar !== false ? `<footer class="ex-status"><span class="file-status-text">${statusText(api, view)}</span><span class="ex-status-grow"></span>${ctx.clipboard ? `<span class="ex-clip">${icon(ctx.clipboard.mode === 'cut' ? 'cut' : 'copy')}В буфере: ${itemsLabel(ctx.clipboard.ids.length)}</span>` : ''}<button class="ex-status-view ${view.view === 'details' ? 'on' : ''}" data-action="file-view" data-id="details" title="Таблица" aria-label="Таблица">${icon('table')}</button><button class="ex-status-view ${view.view === 'large' ? 'on' : ''}" data-action="file-view" data-id="large" title="Крупные значки" aria-label="Крупные значки">${icon('gridLarge')}</button></footer>` : '';
  return `<div class="ex ${s.explorerCompact ? 'compact' : ''} ${s.explorerCheckboxes ? 'with-checks' : ''} ${nav ? '' : 'no-nav'} ${pane ? 'with-pane' : ''}" data-view="${esc(view.view)}" data-location="${esc(view.folder)}" ${view.cols ? `style="--ex-cols:${esc(view.cols)}"` : ''}>
    ${tabs}
    <div class="ex-bar">
      <div class="ex-navbtns"><button class="ex-nb sidebar-toggle ${s.explorerNavPane !== false ? 'on' : ''}" data-action="file-toggle-setting" data-id="explorerNavPane" aria-pressed="${s.explorerNavPane !== false}" aria-label="${s.explorerNavPane !== false ? 'Скрыть' : 'Показать'} область навигации" title="Область навигации">${icon('sidebar')}</button><span class="ex-nb-sep" aria-hidden="true"></span><button class="ex-nb" data-action="file-back" ${view.position <= 0 ? 'disabled' : ''} aria-label="Назад (Alt+←)" title="Назад">${icon('back')}</button><button class="ex-nb" data-action="file-forward" ${view.position >= view.history.length - 1 ? 'disabled' : ''} aria-label="Вперёд (Alt+→)" title="Вперёд">${icon('chevron')}</button><button class="ex-nb" data-action="file-up" ${view.folder === '::home' || view.folder === '::pc' ? 'disabled' : ''} aria-label="Вверх (Alt+↑)" title="Вверх">${icon('up')}</button><button class="ex-nb" data-action="file-refresh" aria-label="Обновить (F5)" title="Обновить">${icon('refresh')}</button></div>
      <div class="ex-address ${view.editingAddress ? 'editing' : ''}">${address}</div>
      <label class="ex-search file-search">${icon('search')}<input data-field="file-search" placeholder="Поиск: ${esc(locationName(api, view.folder))}" aria-label="Поиск в папке" value="${esc(view.query || '')}" autocomplete="off" spellcheck="false">${view.query ? `<button class="ex-search-clear" data-action="file-clear-search" aria-label="Очистить поиск">${icon('close')}</button>` : ''}</label>
    </div>
    ${toolbar}
    <div class="ex-body">
      ${nav}
      <div class="ex-main file-scroll" data-drop-folder="${esc(virtual ? '' : view.folder)}" tabindex="0" role="listbox" aria-multiselectable="true" aria-label="${esc(locationName(api, view.folder))}">${content}</div>
      ${pane}
    </div>
    ${status}
  </div>`;
}
