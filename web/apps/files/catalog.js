// One index per refresh. Folder counts, breadcrumbs, search and both layouts see the same snapshot.
import { fileKind } from '../../ui/icons.js';
import { localeTag, formatDateLocale } from '../../core/i18n.js';
import { fileBytes, stamp, typeLabel, isVirtual, PLACES, VIEWS } from './view.js';

let cachedLocale = '';
let cachedCollator = null;
function getCollator() {
  const loc = localeTag();
  if (!cachedCollator || cachedLocale !== loc) {
    cachedLocale = loc;
    cachedCollator = new Intl.Collator(loc, { numeric: true, sensitivity: 'base' });
  }
  return cachedCollator;
}
const fold = value => String(value || '').toLowerCase().replaceAll('ё', 'е');
const filters = {
  folders: f => f.type === 'folder',
  images: f => fileKind(f) === 'image',
  docs: f => f.type === 'text'
};

export function fileCatalog(files) {
  const byId = new Map(), children = new Map(), sizes = new Map();
  for (const f of files) {
    if (f.deleted) continue;
    byId.set(f.id, f);
    if (!children.has(f.parent)) children.set(f.parent, []);
    children.get(f.parent).push(f);
  }
  const inFolder = id => children.get(id) || [];
  function descend(folder) {
    const queue = [folder], seen = new Set(queue), result = [];
    for (const parent of queue) {
      for (const f of inFolder(parent)) {
        if (seen.has(f.id)) continue;
        seen.add(f.id);
        result.push(f);
        if (f.type === 'folder') queue.push(f.id);
      }
    }
    return result;
  }
  function size(f) {
    if (!sizes.has(f.id)) sizes.set(f.id, fileBytes(f));
    return sizes.get(f.id);
  }
  function path(folder) {
    if (isVirtual(folder)) return [{ id: folder, name: PLACES[folder][0] }];
    const result = [], seen = new Set();
    while (byId.has(folder) && !seen.has(folder)) {
      seen.add(folder);
      const f = byId.get(folder);
      result.unshift({ id: f.id, name: f.name });
      folder = f.parent;
    }
    return [{ id: 'home', name: 'Мои файлы' }, ...result];
  }
  return { byId, inFolder, descend, size, path };
}

function groupName(f, key, catalog) {
  if (key === 'type') return typeLabel(f);
  if (key === 'date' || key === 'modified') return stamp(f)
    ? formatDateLocale(new Date(stamp(f)), { month:'long', year:'numeric' }) : 'Без даты';
  if (key === 'size') return f.type === 'folder' ? 'Папки' : catalog.size(f) < 1024 ? 'До 1 КБ' : catalog.size(f) < 1048576 ? 'До 1 МБ' : 'От 1 МБ';
  return '';
}

export function collections(catalog, view, settings, pinned) {
  const { folder, sort, dir } = view;
  const query = fold(view.query).trim().split(/\s+/).filter(Boolean);
  const all = [...catalog.byId.values()];
  const recent = () => all.filter(f => f.lastOpened && f.type !== 'folder').sort((a,b) => b.lastOpened - a.lastOpened).slice(0,24);
  const favorites = () => all.filter(f => f.favorite);
  const collator = getCollator();
  const compare = (a,b) => {
    if (settings.explorerFoldersFirst !== false && (a.type === 'folder') !== (b.type === 'folder')) return a.type === 'folder' ? -1 : 1;
    const diff = sort === 'size' ? catalog.size(a) - catalog.size(b) :
      sort === 'modified' ? stamp(a) - stamp(b) : sort === 'type' ? collator.compare(typeLabel(a), typeLabel(b)) : 0;
    return (dir === 'desc' ? -1 : 1) * (diff || collator.compare(a.name, b.name));
  };
  const sections = [], used = new Set();
  function add(name, files, kind = '') {
    const items = [];
    for (const f of files) {
      if (!f || used.has(f.id)) continue;
      if (Object.hasOwn(filters, view.filter) && !filters[view.filter](f)) continue;
      used.add(f.id);
      items.push(f);
    }
    if (items.length) sections.push({ name, items, kind });
  }
  if (folder === '::home' && !query.length && view.filter === 'all') {
    add('Закреплённые папки', pinned.map(id => catalog.byId.get(id)), 'pins');
    if (settings.explorerShowRecent !== false) add('Недавно открытые', recent(), 'recent');
    if (settings.explorerShowFavorites !== false) add('Избранное', favorites().sort(compare), 'stars');
    return sections;
  }
  let source;
  if (query.length || (folder === '::home' && view.filter !== 'all')) {
    source = isVirtual(folder) ? all : catalog.descend(folder);
    source = source.filter(f => {
      const haystack = fold(f.name + ' ' + (f.type === 'text' ? f.content || '' : '') + ' ' + (f.tags || []).map(t => '#' + t).join(' ') + ' ' + (f.description || ''));
      return query.every(word => haystack.includes(word));
    });
  } else if (folder === 'recent') source = recent();
  else if (folder === 'favorites') source = favorites();
  else if (folder === '::gallery') source = all.filter(filters.images);
  else source = [...catalog.inFolder(folder === '::pc' ? 'home' : folder)];
  if (folder !== 'recent' || query.length) source.sort(compare);
  const groups = new Map();
  for (const f of source) {
    const title = groupName(f, view.group, catalog);
    if (!groups.has(title)) groups.set(title, []);
    groups.get(title).push(f);
  }
  for (const [title, items] of groups) add(title, items);
  return sections;
}

export function prepareLibrary(view, settings, catalog, desktopFolder) {
  const start = { files:'home', pc:'::pc', downloads:'downloads', desktop:desktopFolder }[settings.explorerStart] || '::home';
  const valid = id => isVirtual(id) || id === 'home' || catalog.byId.get(id)?.type === 'folder';
  view.folder ||= start;
  if (!valid(view.folder)) view.folder = 'home';
  if (view.history?.[view.position] !== view.folder) {
    view.history = [view.folder]; view.position = 0; view.selected = []; view.query = '';
  }
  view.tabs ||= [];
  view.tab = Math.max(0, Math.min(view.tab || 0, view.tabs.length - 1));
  view.selected ||= [];
  view.filter ||= 'all';
  view.group ||= settings.explorerGroup || 'none';
  view.expanded ||= [];
  if (!VIEWS.some(([id]) => id === view.view)) view.view = settings.explorerView || 'medium';
  view.sort ||= 'name';
  view.dir = view.dir === 'desc' ? 'desc' : 'asc';
  rememberTab(view);
  return view;
}

function rememberTab(v) {
  const {folder, history, position, query, filter, sort, dir, group, view} = v;
  v.tabs[v.tab] = { folder, history:[...history], position, query, filter, sort, dir, group, view };
}

// Per-window tabs. Back/forward never append history, switching tabs restores search and sorting.
export function route(v, action, id) {
  rememberTab(v);
  if (action === 'visit') {
    if (id !== v.folder) {
      v.history = [...v.history.slice(0, v.position + 1), id];
      v.position = v.history.length - 1;
    }
    v.folder = id;
  } else if (action === 'step') {
    if (!v.history[v.position + id]) return;
    v.position += id;
    v.folder = v.history[v.position];
  } else {
    if (action === 'add') {
      v.tabs.push({ ...v.tabs[v.tab], folder:id, history:[id], position:0, query:'', filter:'all' });
      id = v.tabs.length - 1;
    }
    if (!v.tabs[id]) return;
    if (action === 'close') {
      if (v.tabs.length === 1) return;
      v.tabs.splice(id, 1);
      if (id !== v.tab) { if (id < v.tab) v.tab--; return; }
      id = Math.min(id, v.tabs.length - 1);
    }
    v.tab = id;
    const tab = v.tabs[id];
    Object.assign(v, {filter:'all',query:''}, tab, {history:[...tab.history]});
  }
  if (action === 'visit' || action === 'step') { v.query = ''; v.filter = 'all'; }
  Object.assign(v, {selected:[], anchor:null, renaming:null, editingAddress:false, drawer:false});
  rememberTab(v);
}

export function choose(view, ids, id, range, toggle) {
  if (!ids.includes(id)) return;
  if (range && ids.includes(view.anchor)) {
    const from = ids.indexOf(view.anchor), to = ids.indexOf(id);
    const span = ids.slice(Math.min(from,to), Math.max(from,to)+1);
    view.selected = toggle ? [...new Set([...view.selected,...span])] : span;
  } else {
    view.anchor = id;
    view.selected = !toggle ? [id] : view.selected.includes(id) ? view.selected.filter(i => i !== id) : [...view.selected,id];
  }
}
