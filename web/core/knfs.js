// KNFS 2: indexed virtual filesystem shared by applications, the shell, Explorer, Terminal and the agent.
export const ROOT = '/home/guest';
export const KNFS_VERSION = 2;
export const KNFS_QUOTA = 10 * 1024 * 1024;
export const COLOR_TAGS = ['', 'Красный', 'Зелёный', 'Синий', 'Янтарный', 'Фиолетовый'];
export const pathRef = (ref) =>
  typeof ref === 'string' && !ref.startsWith('/') && !ref.startsWith('~') ? './' + ref : ref;

const TYPES = new Set(['folder', 'text', 'image', 'art', 'link']);
const MAX_REVISIONS = 8;
const MAX_REVISION_BYTES = 128 * 1024;
const MAX_JOURNAL = 50;
const encoder = new TextEncoder();

const fail = (code, message) => {
  throw Object.assign(new Error(message), { code });
};
const titleOf = (name) => name.replace(/\.(txt|md)$/i, '');
const fold = (value) => String(value ?? '').toLocaleLowerCase('ru-RU').replaceAll('ё', 'е');

export function validName(name) {
  return (
    typeof name === 'string' &&
    name.trim() === name &&
    name.length > 0 &&
    name.length <= 180 &&
    !/[\/\\\x00-\x1f]/.test(name) &&
    !['.', '..'].includes(name)
  );
}

export function normalizeTag(raw) {
  return String(raw ?? '')
    .trim()
    .replace(/^#+/, '')
    .replace(/[\s,;/\\]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .toLocaleLowerCase('ru-RU')
    .slice(0, 32);
}

export function checksumOf(value) {
  const bytes = encoder.encode(String(value ?? ''));
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

export function fileByteSize(file) {
  if (!file || file.type === 'folder' || file.type === 'link') return 0;
  if (typeof file.content === 'string') return encoder.encode(file.content).length;
  if (typeof file.src === 'string') return Math.round(file.src.length * 0.75);
  return 0;
}

function guessMime(file) {
  if (!file) return 'application/octet-stream';
  if (file.type === 'folder') return 'inode/directory';
  if (file.type === 'link') return 'inode/symlink';
  if (file.type === 'image') {
    const m = /^data:(image\/[a-z0-9.+-]+);/i.exec(file.src || '');
    return m ? m[1] : 'image/webp';
  }
  if (file.type === 'art') return 'image/svg+xml';
  const ext = (file.name?.match(/\.([^.]+)$/)?.[1] || '').toLowerCase();
  const map = {
    txt: 'text/plain',
    md: 'text/markdown',
    json: 'application/json',
    csv: 'text/csv',
    html: 'text/html',
    css: 'text/css',
    js: 'text/javascript',
    mjs: 'text/javascript',
    ts: 'text/typescript',
    py: 'text/x-python',
    rs: 'text/x-rust',
    xml: 'application/xml',
    svg: 'image/svg+xml',
  };
  return map[ext] || 'text/plain';
}

function globToRegex(pattern) {
  let out = '^';
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === '*' && pattern[i + 1] === '*') {
      out += '.*';
      i++;
      if (pattern[i + 1] === '/') i++;
    } else if (c === '*') out += '[^/]*';
    else if (c === '?') out += '[^/]';
    else out += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(out + '$', 'i');
}

function sanitizeTags(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const result = [];
  for (const raw of list) {
    const t = normalizeTag(raw);
    if (t && !seen.has(t)) {
      seen.add(t);
      result.push(t);
      if (result.length >= 12) break;
    }
  }
  return result;
}

function stampChecksum(file) {
  if (file.type === 'text') file.checksum = checksumOf(file.content || '');
  else if (file.type === 'image') file.checksum = checksumOf(file.src || '');
  else if (file.type === 'art') file.checksum = checksumOf(file.art || '');
  else if (file.type === 'link') file.checksum = checksumOf(file.target || '');
  else delete file.checksum;
  file.size = fileByteSize(file);
}

export function migrateKNFS(state, uuid = () => crypto.randomUUID()) {
  state.files ||= [];
  state.notes ||= [];
  const old = (Number(state.schemaVersion) || 1) < 3;
  const textFiles = new Map();
  for (const f of state.files) {
    if (f?.type === 'text' && !textFiles.has(f.id)) textFiles.set(f.id, f);
  }
  let parent, usedNames;
  const suffixes = new Map();
  for (const note of state.notes) {
    let file = textFiles.get(note.fileId);
    if (file && old && typeof note.body === 'string' && note.body !== (file.content || '')) {
      file = null; // Keep both versions of a formerly divergent note.
    }
    if (!file) {
      if (!usedNames) {
        parent = state.files.some(f => f.id === 'docs' && !f.deleted) ? 'docs' : 'home';
        usedNames = new Set();
        for (const f of state.files) {
          if (f.parent === parent && !f.deleted) usedNames.add(f.name.toLocaleLowerCase());
        }
      }
      let name =
        (String(note.title || 'Заметка')
          .replace(/[\/\\\x00-\x1f]/g, '_')
          .trim()
          .slice(0, 150) || 'Заметка') + '.txt';
      const base = name.slice(0, -4);
      const key = base.toLocaleLowerCase();
      let n = suffixes.get(key) || 1;
      while (usedNames.has(name.toLocaleLowerCase())) name = base + ' (' + n++ + ').txt';
      usedNames.add(name.toLocaleLowerCase());
      suffixes.set(key, n);
      file = {
        id: uuid(),
        name,
        parent,
        type: 'text',
        content: String(note.body || ''),
        created: note.updated || Date.now(),
        updated: note.updated || Date.now(),
      };
      state.files.push(file);
      textFiles.set(file.id, file);
      note.fileId = file.id;
    }
  }
  // KNFS 2 non-destructive enrichment for existing nodes.
  for (const f of state.files) {
    if (!f || typeof f !== 'object') continue;
    if (Array.isArray(f.tags)) f.tags = sanitizeTags(f.tags);
    if (f.colorTag !== undefined) {
      const c = Math.trunc(Number(f.colorTag) || 0);
      f.colorTag = c >= 0 && c < COLOR_TAGS.length ? c : 0;
    }
    if (f.type === 'text' && !f.version) f.version = 1;
    if (f.type !== 'folder' && !f.checksum) stampChecksum(f);
  }
  state.knfsVersion = KNFS_VERSION;
  return state;
}

export function createKNFS(
  state,
  { persist = () => true, changed = () => {}, uuid = () => crypto.randomUUID() } = {},
) {
  const all = () => state.files;
  const journal = [];
  const listeners = new Set();

  // Live index for O(1) id and parent lookups; auto-invalidates on mutation or external array changes.
  let idxFiles = null;
  let idxLen = -1;
  let idxDirty = true;
  let byId = new Map();
  let byParent = new Map();
  const namesByParent = new Map();

  // Build on first use. Normal paths skip the trash, even if a deleted name was reused.
  function liveNames(parent) {
    let names = namesByParent.get(parent);
    if (!names) {
      names = new Map();
      for (const file of byParent.get(parent) || []) {
        if (file.deleted) continue;
        const key = file.name.toLocaleLowerCase();
        if (!names.has(key)) names.set(key, file);
      }
      namesByParent.set(parent, names);
    }
    return names;
  }

  function invalidate() {
    idxDirty = true;
  }

  function ensureIndex() {
    const files = all();
    if (!idxDirty && idxFiles === files && idxLen === files.length) return;
    namesByParent.clear();
    byId = new Map();
    byParent = new Map();
    for (const f of files) {
      if (!f || typeof f.id !== 'string') continue;
      byId.set(f.id, f);
      let list = byParent.get(f.parent);
      if (!list) {
        list = [];
        byParent.set(f.parent, list);
      }
      list.push(f);
    }
    idxFiles = files;
    idxLen = files.length;
    idxDirty = false;
  }

  function recordOp(op, targetPath, id = '', detail = '') {
    journal.unshift({ at: Date.now(), op, path: targetPath, id, detail });
    if (journal.length > MAX_JOURNAL) journal.length = MAX_JOURNAL;
  }

  function notify(event) {
    for (const fn of listeners) {
      try {
        fn(event);
      } catch {}
    }
  }

  const get = (ref, cwd = 'home', deleted = false, opts = {}) => {
    ensureIndex();
    if (ref === 'home') return { id: 'home', name: 'guest', parent: null, type: 'folder' };
    const direct = byId.get(ref);
    if (direct) {
      if (!deleted && direct.deleted) fail('ENOENT', 'Объект находится в корзине');
      return opts.followLinks && direct.type === 'link' ? resolveNode(direct, deleted) : direct;
    }
    if (typeof ref !== 'string' || !ref.length) fail('ENOENT', 'Укажите путь');
    let input = ref.replace(/^~(?=\/|$)/, ROOT);
    let current = input.startsWith('/') ? 'home' : cwd;
    if (input === '/' || input === '/home' || input === ROOT) return get('home');
    if (input.startsWith('/')) {
      if (!input.startsWith(ROOT + '/')) fail('EACCES', 'Путь должен находиться в /home/guest');
      input = input.slice(ROOT.length + 1);
    }
    const segments = input.split('/').filter(Boolean);
    for (let i = 0; i < segments.length; i++) {
      const part = segments[i];
      if (part === '.') continue;
      if (part === '..') {
        current = current === 'home' ? 'home' : get(current, 'home', deleted).parent || 'home';
        continue;
      }
      let parent = get(current, 'home', deleted);
      if (parent.type === 'link') parent = resolveNode(parent, deleted);
      if (parent.type !== 'folder') fail('ENOTDIR', 'Это не папка');
      const lower = part.toLocaleLowerCase();
      const found = deleted
        ? byParent.get(parent.id)?.find(f => f.name.toLocaleLowerCase() === lower)
        : liveNames(parent.id).get(lower);
      if (!found) fail('ENOENT', 'Не найдено: ' + part);
      current = found.id;
    }
    const node = get(current, 'home', deleted);
    return opts.followLinks && node.type === 'link' ? resolveNode(node, deleted) : node;
  };

  function resolveNode(node, deleted = false) {
    let cur = node;
    const seen = new Set();
    while (cur && cur.type === 'link') {
      if (seen.has(cur.id)) fail('ELOOP', 'Циклическая ссылка KNFS');
      seen.add(cur.id);
      if (!cur.target) fail('ENOENT', 'Битая ссылка: цель не указана');
      const next = byId.get(cur.target);
      if (!next || (!deleted && next.deleted)) fail('ENOENT', 'Битая ссылка: цель не найдена или удалена');
      cur = next;
    }
    return cur;
  }

  function resolve(ref, cwd = 'home') {
    return get(ref, cwd, false, { followLinks: true });
  }

  function exists(ref, cwd = 'home') {
    try {
      get(ref, cwd, false);
      return true;
    } catch {
      return false;
    }
  }

  function path(ref) {
    ensureIndex();
    const parts = [];
    const seen = new Set();
    let f = get(ref, 'home', true);
    while (f.id !== 'home') {
      if (seen.has(f.id)) fail('EINVAL', 'Цикл в пути');
      seen.add(f.id);
      parts.unshift(f.name);
      f = get(f.parent, 'home', true);
    }
    return ROOT + (parts.length ? '/' + parts.join('/') : '');
  }

  function parentFor(ref, cwd) {
    const split = String(ref).lastIndexOf('/');
    const name = split < 0 ? ref : ref.slice(split + 1);
    if (!validName(name)) fail('EINVAL', 'Недопустимое имя файла');
    let parent = get(split < 0 ? cwd : ref.slice(0, split) || '/', cwd, false, { followLinks: true });
    if (parent.type !== 'folder') fail('ENOTDIR', 'Это не папка');
    return { parent: parent.id, name };
  }

  function available(parent, name, except) {
    ensureIndex();
    const lower = name.toLocaleLowerCase();
    const siblings = byParent.get(parent) || [];
    if (siblings.some((f) => !f.deleted && f.id !== except && f.name.toLocaleLowerCase() === lower)) {
      fail('EEXIST', 'Такое имя уже есть в папке');
    }
  }

  function assertWritable(f) {
    if (f?.readonly) fail('EACCES', 'Объект защищён от изменений (только чтение)');
  }

  function bindNotes() {
    ensureIndex();
    for (const n of state.notes) {
      if (!byId.has(n.fileId)) continue;
      Object.defineProperties(n, {
        body: {
          enumerable: true,
          configurable: true,
          get: () => {
            ensureIndex();
            return byId.get(n.fileId)?.content || '';
          },
          set: (value) => {
            const f = get(n.fileId, 'home', true);
            assertWritable(f);
            f.content = String(value);
            f.updated = Date.now();
            stampChecksum(f);
          },
        },
        title: {
          enumerable: true,
          configurable: true,
          get: () => {
            ensureIndex();
            return titleOf(byId.get(n.fileId)?.name || '');
          },
          set: (value) => {
            const f = get(n.fileId, 'home', true);
            assertWritable(f);
            const ext = f.name.match(/\.[^.]+$/)?.[0] || '.txt';
            const raw =
              String(value || 'Без названия')
                .replace(/[\/\\\x00-\x1f]/g, '_')
                .trim()
                .slice(0, 150) || 'Без названия';
            const name = raw.toLocaleLowerCase().endsWith(ext.toLocaleLowerCase()) ? raw : raw + ext;
            available(f.parent, name, f.id);
            f.name = name;
            invalidate();
          },
        },
        deleted: {
          enumerable: false,
          configurable: true,
          get: () => {
            ensureIndex();
            return Boolean(byId.get(n.fileId)?.deleted);
          },
        },
      });
    }
  }

  let transaction = false;
  function commit(fn, opMeta = null) {
    if (transaction) {
      const result = fn();
      invalidate();
      return result;
    }
    const snapshot = JSON.parse(JSON.stringify({ files: state.files, notes: state.notes }));
    try {
      transaction = true;
      const result = fn();
      invalidate();
      bindNotes();
      if (persist() === false)
        fail('ENOSPC', 'Не удалось сохранить. Освободите место или скачайте резервную копию.');
      if (opMeta) recordOp(opMeta.op, opMeta.path || '', opMeta.id || '', opMeta.detail || '');
      changed();
      notify(opMeta || { op: 'mutation' });
      return result;
    } catch (error) {
      state.files = snapshot.files;
      state.notes = snapshot.notes;
      invalidate();
      bindNotes();
      throw error;
    } finally {
      transaction = false;
    }
  }

  function create(ref, data = {}, cwd = 'home') {
    return commit(() => {
      const { parent, name } = parentFor(ref, cwd);
      available(parent, name);
      const type = data.type || 'text';
      if (!TYPES.has(type)) fail('EINVAL', 'Неизвестный тип');
      const now = Date.now();
      const file = {
        ...data,
        id: uuid(),
        parent,
        name,
        type,
        created: now,
        updated: now,
        deleted: false,
      };
      if (file.type === 'text') {
        file.content = String(file.content || '');
        file.version = 1;
      }
      if (Array.isArray(file.tags)) file.tags = sanitizeTags(file.tags);
      if (file.colorTag !== undefined) {
        const c = Math.trunc(Number(file.colorTag) || 0);
        file.colorTag = c >= 0 && c < COLOR_TAGS.length ? c : 0;
      }
      stampChecksum(file);
      all().push(file);
      invalidate();
      recordOp('create', path(file.id), file.id, file.type);
      return file;
    });
  }

  function mkdirp(ref, cwd = 'home') {
    return commit(() => {
      if (typeof ref !== 'string' || !ref.trim()) fail('EINVAL', 'Укажите путь папки');
      let input = ref.replace(/^~(?=\/|$)/, ROOT);
      let current = input.startsWith('/') ? 'home' : cwd;
      if (input === '/' || input === '/home' || input === ROOT) return get('home');
      if (input.startsWith('/')) {
        if (!input.startsWith(ROOT + '/')) fail('EACCES', 'Путь должен находиться в /home/guest');
        input = input.slice(ROOT.length + 1);
      }
      for (const part of input.split('/').filter(Boolean)) {
        if (part === '.') continue;
        if (part === '..') {
          current = current === 'home' ? 'home' : get(current, 'home', false).parent || 'home';
          continue;
        }
        if (!validName(part)) fail('EINVAL', 'Недопустимое имя папки: ' + part);
        ensureIndex();
        const lower = part.toLocaleLowerCase();
        const found = (byParent.get(current) || []).find(
          (f) => !f.deleted && f.name.toLocaleLowerCase() === lower,
        );
        if (found) {
          const resolved = found.type === 'link' ? resolveNode(found) : found;
          if (resolved.type !== 'folder') fail('ENOTDIR', 'Это не папка: ' + part);
          current = resolved.id;
        } else {
          const now = Date.now();
          const folder = {
            id: uuid(),
            parent: current,
            name: part,
            type: 'folder',
            created: now,
            updated: now,
            deleted: false,
          };
          all().push(folder);
          invalidate();
          current = folder.id;
        }
      }
      const res = get(current, 'home', false);
      recordOp('mkdirp', path(res.id), res.id);
      return res;
    });
  }

  function symlink(targetRef, linkRef, cwd = 'home') {
    return commit(() => {
      const target = get(targetRef, cwd, false);
      if (target.id === 'home') fail('EINVAL', 'Нельзя создать ссылку на корень');
      const { parent, name } = parentFor(linkRef, cwd);
      available(parent, name);
      const now = Date.now();
      const node = {
        id: uuid(),
        parent,
        name,
        type: 'link',
        target: target.id,
        created: now,
        updated: now,
        deleted: false,
      };
      stampChecksum(node);
      all().push(node);
      invalidate();
      recordOp('symlink', path(node.id), node.id, path(target.id));
      return node;
    });
  }

  function inside(folder, target) {
    let id = target;
    const seen = new Set();
    while (id && id !== 'home' && !seen.has(id)) {
      if (id === folder) return true;
      seen.add(id);
      id = get(id, 'home', true).parent;
    }
    return false;
  }

  function move(ref, destination, cwd = 'home') {
    return commit(() => {
      const f = get(ref, cwd);
      if (f.id === state.desktopFolder) fail('EACCES', 'Это папка рабочего стола');
      if (f.id === 'home') fail('EACCES', 'Корень нельзя переместить');
      assertWritable(f);
      let target;
      try {
        target = get(destination, cwd);
      } catch (e) {
        if (e.code !== 'ENOENT') throw e;
      }
      const dest =
        target?.type === 'folder' ? { parent: target.id, name: f.name } : parentFor(destination, cwd);
      if (target && target.type !== 'folder' && target.id !== f.id) fail('EEXIST', 'Такое имя уже есть');
      if (inside(f.id, dest.parent)) fail('EINVAL', 'Нельзя переместить папку в себя');
      available(dest.parent, dest.name, f.id);
      Object.assign(f, dest, { updated: Date.now() });
      invalidate();
      recordOp('move', path(f.id), f.id);
      return f;
    });
  }

  function subtree(id) {
    ensureIndex();
    const result = [];
    const queue = [id];
    const seen = new Set();
    for (let i = 0; i < queue.length; i++) {
      const next = queue[i];
      if (seen.has(next)) continue;
      seen.add(next);
      const f = get(next, 'home', true);
      result.push(f);
      for (const child of byParent.get(next) || []) queue.push(child.id);
    }
    return result;
  }

  function trash(ref, cwd = 'home') {
    return commit(() => {
      const f = get(ref, cwd);
      if (f.id === state.desktopFolder) fail('EACCES', 'Это папка рабочего стола');
      if (f.id === 'home') fail('EACCES', 'Корень нельзя удалить');
      assertWritable(f);
      const group = uuid();
      const targetPath = path(f.id);
      const tree = subtree(f.id);
      if (tree.some((item) => !item.deleted && item.readonly)) {
        fail('EACCES', 'Внутри есть защищённые от удаления объекты (только чтение)');
      }
      for (const item of tree) {
        if (!item.deleted) {
          item.deleted = true;
          item.trashGroup = group;
          item.deletedAt = Date.now();
        }
      }
      invalidate();
      recordOp('trash', targetPath, f.id);
      return f;
    });
  }

  function restore(ref) {
    return commit(() => {
      const f = get(ref, 'home', true);
      if (!f.deleted) return f;
      const group = f.trashGroup;
      ensureIndex();
      const parentNode = byId.get(f.parent);
      if (!parentNode || parentNode.deleted || parentNode.type !== 'folder') f.parent = 'home';
      f.name = uniqueName(f.parent, f.name);
      for (const x of subtree(f.id)) {
        if (x === f || !group || x.trashGroup === group) {
          x.deleted = false;
          delete x.trashGroup;
          delete x.deletedAt;
        }
      }
      invalidate();
      recordOp('restore', path(f.id), f.id);
      return f;
    });
  }

  function uniqueName(parent, name) {
    ensureIndex();
    let out = name;
    let n = 1;
    const at = name.lastIndexOf('.');
    const base = at > 0 ? name.slice(0, at) : name;
    const ext = at > 0 ? name.slice(at) : '';
    const names = liveNames(parent);
    while (names.has(out.toLocaleLowerCase())) {
      out = `${base} (${n++})${ext}`;
    }
    return out;
  }

  function copy(ref, destination, cwd = 'home') {
    return commit(() => {
      const f = get(ref, cwd);
      let target;
      try {
        target = get(destination, cwd);
      } catch (e) {
        if (e.code !== 'ENOENT') throw e;
      }
      const dest =
        target?.type === 'folder' ? { parent: target.id, name: f.name } : parentFor(destination, cwd);
      available(dest.parent, dest.name);
      if (inside(f.id, dest.parent)) fail('EINVAL', 'Нельзя скопировать папку в себя');
      const mapping = new Map();
      let first;
      const live = [];
      const queue = [f.id];
      const seen = new Set();
      ensureIndex();
      for (let i = 0; i < queue.length; i++) {
        const next = queue[i];
        if (seen.has(next)) continue;
        seen.add(next);
        const item = get(next, 'home', true);
        if (item.deleted) continue;
        live.push(item);
        for (const child of byParent.get(next) || []) {
          if (!child.deleted) queue.push(child.id);
        }
      }
      const now = Date.now();
      for (const item of live) {
        const id = uuid();
        mapping.set(item.id, id);
        const clone = {
          ...structuredClone(item),
          id,
          parent: item.id === f.id ? dest.parent : mapping.get(item.parent),
          name: item.id === f.id ? dest.name : item.name,
          readonly: false,
          created: now,
          updated: now,
        };
        delete clone.revisions;
        if (clone.type === 'text') clone.version = 1;
        stampChecksum(clone);
        all().push(clone);
        first ||= clone;
      }
      invalidate();
      recordOp('copy', path(first.id), first.id);
      return first;
    });
  }

  function ensureNote(ref) {
    const f = resolve(ref);
    if (f.type !== 'text') fail('EINVAL', 'Выберите текстовый файл');
    let n = state.notes.find((x) => x.fileId === f.id);
    if (!n) {
      n = { id: uuid(), fileId: f.id, updated: Date.now() };
      state.notes.push(n);
      bindNotes();
    }
    return n;
  }

  function setMeta(ref, patch = {}, cwd = 'home') {
    return commit(() => {
      const f = get(ref, cwd);
      if (f.id === 'home') fail('EACCES', 'Нельзя изменить метаданные корня');
      if ('tags' in patch) f.tags = sanitizeTags(patch.tags);
      if ('colorTag' in patch) {
        const c = Math.trunc(Number(patch.colorTag) || 0);
        if (c < 0 || c >= COLOR_TAGS.length) fail('EINVAL', 'Некорректная цветовая метка');
        f.colorTag = c;
      }
      if ('favorite' in patch) f.favorite = Boolean(patch.favorite);
      if ('readonly' in patch) f.readonly = Boolean(patch.readonly);
      if ('pinned' in patch) f.pinned = Boolean(patch.pinned);
      if ('description' in patch) f.description = String(patch.description ?? '').slice(0, 400);
      f.updated = Date.now();
      recordOp('meta', path(f.id), f.id);
      return f;
    });
  }

  function tag(ref, rawTag, cwd = 'home') {
    const clean = normalizeTag(rawTag);
    if (!clean) fail('EINVAL', 'Укажите корректный тег');
    const f = get(ref, cwd);
    const next = sanitizeTags([...(f.tags || []), clean]);
    return setMeta(f.id, { tags: next }, cwd);
  }

  function untag(ref, rawTag, cwd = 'home') {
    const clean = normalizeTag(rawTag);
    const f = get(ref, cwd);
    const next = (f.tags || []).filter((t) => t !== clean);
    return setMeta(f.id, { tags: next }, cwd);
  }

  function listTags() {
    const counts = new Map();
    for (const f of all()) {
      if (f.deleted || !Array.isArray(f.tags)) continue;
      for (const t of f.tags) counts.set(t, (counts.get(t) || 0) + 1);
    }
    return [...counts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ru'));
  }

  function byTag(rawTag) {
    const clean = normalizeTag(rawTag);
    if (!clean) return [];
    return all().filter((f) => !f.deleted && Array.isArray(f.tags) && f.tags.includes(clean));
  }

  function stat(ref, cwd = 'home', opts = {}) {
    const f = get(ref, cwd, false, { followLinks: Boolean(opts.followLinks) });
    ensureIndex();
    let targetPath = null;
    let broken = false;
    if (f.type === 'link') {
      try {
        targetPath = path(resolveNode(f).id);
      } catch {
        broken = true;
      }
    }
    const bytes = fileByteSize(f);
    const childrenCount =
      f.type === 'folder' ? (byParent.get(f.id) || []).filter((x) => !x.deleted).length : 0;
    return {
      id: f.id,
      name: f.name,
      path: path(f.id),
      type: f.type,
      mime: guessMime(f),
      size: bytes,
      bytes,
      created: f.created || null,
      updated: f.updated || f.created || null,
      lastOpened: f.lastOpened || null,
      favorite: Boolean(f.favorite),
      readonly: Boolean(f.readonly),
      pinned: Boolean(f.pinned),
      colorTag: Number(f.colorTag) || 0,
      colorLabel: COLOR_TAGS[Number(f.colorTag) || 0] || '',
      tags: Array.isArray(f.tags) ? [...f.tags] : [],
      description: f.description || '',
      version: f.version || 1,
      checksum: f.checksum || (f.type === 'text' ? checksumOf(f.content || '') : ''),
      target: f.target || null,
      targetPath,
      broken,
      revisionsCount: Array.isArray(f.revisions) ? f.revisions.length : 0,
      childrenCount,
    };
  }

  function history(ref, cwd = 'home') {
    const f = resolve(ref, cwd);
    if (f.type !== 'text') fail('EINVAL', 'История версий доступна для текстовых файлов');
    const revs = Array.isArray(f.revisions) ? f.revisions : [];
    return revs.map((r, index) => ({
      index,
      at: r.at,
      size: r.size ?? encoder.encode(r.content || '').length,
      checksum: r.checksum || checksumOf(r.content || ''),
      preview: String(r.content || '').slice(0, 140),
      content: r.content || '',
    }));
  }

  function revert(ref, revIndex, cwd = 'home') {
    return commit(() => {
      const f = resolve(ref, cwd);
      if (f.type !== 'text') fail('EINVAL', 'Откат версий доступен для текстовых файлов');
      assertWritable(f);
      const revs = Array.isArray(f.revisions) ? f.revisions : [];
      const i = Math.trunc(Number(revIndex));
      if (!Number.isFinite(i) || i < 0 || i >= revs.length) fail('ENOENT', 'Версия не найдена');
      const target = revs[i];
      const prevContent = f.content || '';
      if (encoder.encode(prevContent).length <= MAX_REVISION_BYTES) {
        revs.unshift({
          at: f.updated || Date.now(),
          size: encoder.encode(prevContent).length,
          checksum: f.checksum || checksumOf(prevContent),
          content: prevContent,
        });
        if (revs.length > MAX_REVISIONS) revs.length = MAX_REVISIONS;
      }
      f.content = String(target.content || '');
      f.version = (f.version || 1) + 1;
      f.updated = Date.now();
      stampChecksum(f);
      for (const n of state.notes) if (n.fileId === f.id) n.updated = f.updated;
      recordOp('revert', path(f.id), f.id, 'v' + f.version);
      return f;
    });
  }

  function glob(pattern, cwd = 'home') {
    const clean = String(pattern ?? '').trim();
    if (!clean) return [];
    const base = clean.startsWith('/') || clean.startsWith('~') ? 'home' : cwd;
    const basePath = path(base);
    const normalized = clean
      .replace(/^~(?=\/|$)/, ROOT)
      .replace(new RegExp('^' + ROOT.replace('/', '\\/') + '/?'), '');
    const rx = globToRegex(normalized);
    const results = [];
    const rootNode = get(base, 'home', false);
    const scope =
      rootNode.id === 'home'
        ? all().filter((f) => !f.deleted)
        : subtree(rootNode.id).filter((f) => !f.deleted && f.id !== rootNode.id);
    for (const f of scope) {
      const full = path(f.id);
      const rel =
        base === 'home'
          ? full.slice(ROOT.length + 1)
          : full.startsWith(basePath + '/')
            ? full.slice(basePath.length + 1)
            : f.name;
      if (rx.test(rel) || rx.test(f.name)) results.push(f);
    }
    return results;
  }

  function query(opts = {}) {
    const {
      query: q = '',
      type = '',
      tag: tagFilter = '',
      colorTag = null,
      favorite = null,
      readonly = null,
      folder = 'home',
      recursive = true,
      sort = 'name',
      dir = 'asc',
    } = opts;
    ensureIndex();
    let pool;
    if (folder === 'home' && recursive) {
      pool = all().filter((f) => !f.deleted);
    } else if (recursive) {
      const rootNode = get(folder, 'home', false, { followLinks: true });
      pool = subtree(rootNode.id).filter((f) => !f.deleted && f.id !== rootNode.id);
    } else {
      pool = list(folder, 'home');
    }
    const cleanTag = tagFilter ? normalizeTag(tagFilter) : '';
    const terms = fold(q).trim().split(/\s+/).filter(Boolean);
    const res = pool.filter((f) => {
      if (type && f.type !== type) return false;
      if (cleanTag && !(Array.isArray(f.tags) && f.tags.includes(cleanTag))) return false;
      if (colorTag !== null && colorTag !== undefined && (Number(f.colorTag) || 0) !== Number(colorTag))
        return false;
      if (favorite !== null && favorite !== undefined && Boolean(f.favorite) !== Boolean(favorite))
        return false;
      if (readonly !== null && readonly !== undefined && Boolean(f.readonly) !== Boolean(readonly))
        return false;
      if (terms.length) {
        const hay = fold(
          `${f.name}\n${f.content || ''}\n${f.description || ''}\n${(f.tags || []).map((t) => '#' + t).join(' ')}`,
        );
        if (!terms.every((t) => hay.includes(t))) return false;
      }
      return true;
    });
    const mult = dir === 'desc' ? -1 : 1;
    res.sort((a, b) => {
      if (sort === 'size') return mult * (fileByteSize(a) - fileByteSize(b));
      if (sort === 'updated' || sort === 'modified')
        return mult * ((a.updated || a.created || 0) - (b.updated || b.created || 0));
      if (sort === 'created') return mult * ((a.created || 0) - (b.created || 0));
      return mult * a.name.localeCompare(b.name, 'ru', { numeric: true });
    });
    return res;
  }

  function quota() {
    let used = 0;
    let trashBytes = 0;
    let fileCount = 0;
    let folderCount = 0;
    let linkCount = 0;
    let trashCount = 0;
    const byType = { text: 0, image: 0, art: 0 };
    const tagsSet = new Set();
    for (const f of all()) {
      const sz = fileByteSize(f);
      if (f.deleted) {
        trashCount++;
        trashBytes += sz;
        continue;
      }
      used += sz;
      if (f.type === 'folder') folderCount++;
      else if (f.type === 'link') linkCount++;
      else {
        fileCount++;
        if (Object.hasOwn(byType, f.type)) byType[f.type] += sz;
      }
      if (Array.isArray(f.tags)) for (const t of f.tags) tagsSet.add(t);
    }
    const free = Math.max(0, KNFS_QUOTA - used);
    return {
      version: KNFS_VERSION,
      used,
      limit: KNFS_QUOTA,
      free,
      percent: Math.min(100, Math.round((used / KNFS_QUOTA) * 1000) / 10),
      fileCount,
      folderCount,
      linkCount,
      trashBytes,
      trashCount,
      tagCount: tagsSet.size,
      byType,
    };
  }

  function verify() {
    ensureIndex();
    const issues = [];
    const siblingNames = new Map();
    for (const f of all()) {
      if (!validName(f.name)) issues.push({ kind: 'invalid-name', id: f.id, name: f.name });
      if (f.parent !== 'home') {
        const p = byId.get(f.parent);
        if (!p || p.type !== 'folder') {
          issues.push({ kind: 'orphan', id: f.id, name: f.name, parent: f.parent });
        }
      }
      // Cycle check
      const seen = new Set([f.id]);
      let cur = f.parent;
      while (cur && cur !== 'home') {
        if (seen.has(cur)) {
          issues.push({ kind: 'cycle', id: f.id, name: f.name });
          break;
        }
        seen.add(cur);
        cur = byId.get(cur)?.parent;
      }
      if (!f.deleted) {
        const key = `${f.parent}\0${f.name.toLocaleLowerCase()}`;
        if (siblingNames.has(key)) {
          issues.push({ kind: 'collision', id: f.id, otherId: siblingNames.get(key), name: f.name });
        } else {
          siblingNames.set(key, f.id);
        }
      }
      if (f.type === 'link' && !f.deleted) {
        try {
          resolveNode(f);
        } catch {
          issues.push({ kind: 'broken-link', id: f.id, name: f.name, target: f.target });
        }
      }
    }
    for (const n of state.notes || []) {
      if (n.fileId && !byId.has(n.fileId)) {
        issues.push({ kind: 'dangling-note', id: n.id, fileId: n.fileId });
      }
    }
    return { ok: issues.length === 0, version: KNFS_VERSION, checked: all().length, issues };
  }

  function repair() {
    return commit(() => {
      const report = verify();
      let fixed = 0;
      for (const issue of report.issues) {
        if (issue.kind === 'orphan' || issue.kind === 'cycle') {
          const f = byId.get(issue.id);
          if (f) {
            f.parent = 'home';
            f.name = uniqueName('home', validName(f.name) ? f.name : 'recovered-' + f.id.slice(0, 6));
            invalidate();
            fixed++;
          }
        } else if (issue.kind === 'collision') {
          const f = byId.get(issue.id);
          if (f) {
            f.name = uniqueName(f.parent, f.name);
            invalidate();
            fixed++;
          }
        } else if (issue.kind === 'dangling-note') {
          state.notes = state.notes.filter((n) => n.id !== issue.id);
          fixed++;
        }
      }
      invalidate();
      recordOp('repair', ROOT, '', `fixed=${fixed}`);
      return { fixed, after: verify() };
    });
  }

  function list(ref = 'home', cwd = 'home') {
    const f = resolve(ref, cwd);
    if (f.type !== 'folder') fail('ENOTDIR', 'Это не папка');
    ensureIndex();
    return (byParent.get(f.id) || []).filter((x) => !x.deleted);
  }

  bindNotes();

  return {
    version: KNFS_VERSION,
    invalidate,
    get,
    resolve,
    exists,
    path,
    stat,
    create,
    mkdirp,
    symlink,
    move,
    copy,
    trash,
    restore,
    uniqueName,
    ensureNote,
    bindNotes,
    setMeta,
    tag,
    untag,
    listTags,
    byTag,
    history,
    revert,
    glob,
    query,
    quota,
    verify,
    repair,
    journal,
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    toDesktop(ids, mode = 'copy') {
      const parent = state.desktopFolder;
      const selected = [...new Set(ids)];
      return commit(() =>
        selected
          .filter((id) => !selected.some((other) => other !== id && inside(other, id)))
          .map((id) => {
            const f = get(id);
            if (mode === 'move' && f.parent === parent) return f;
            const dest = path(parent) + '/' + uniqueName(parent, f.name);
            return mode === 'move' ? move(id, dest) : copy(id, dest);
          }),
      );
    },
    list,
    search(q) {
      const needle = fold(q);
      return all().filter(
        (f) =>
          !f.deleted &&
          fold(`${f.name}\n${f.content || ''}\n${(f.tags || []).map((t) => '#' + t).join(' ')}`).includes(
            needle,
          ),
      );
    },
    read(ref, cwd = 'home') {
      const f = resolve(ref, cwd);
      if (f.type !== 'text') fail('EISDIR', 'Выберите текстовый файл');
      return f.content || '';
    },
    write(ref, content, { cwd = 'home', append = false } = {}) {
      let f;
      try {
        f = resolve(ref, cwd);
      } catch (e) {
        if (e.code !== 'ENOENT') throw e;
      }
      if (!f) return create(ref, { content: String(content) }, cwd);
      return commit(() => {
        if (f.type !== 'text') fail('EINVAL', 'Это не текстовый файл');
        assertWritable(f);
        const prev = f.content || '';
        const next = (append ? prev : '') + String(content);
        if (next !== prev && encoder.encode(prev).length <= MAX_REVISION_BYTES) {
          f.revisions ||= [];
          f.revisions.unshift({
            at: f.updated || Date.now(),
            size: encoder.encode(prev).length,
            checksum: f.checksum || checksumOf(prev),
            content: prev,
          });
          if (f.revisions.length > MAX_REVISIONS) f.revisions.length = MAX_REVISIONS;
          f.version = (f.version || 1) + 1;
        }
        f.content = next;
        f.updated = Date.now();
        stampChecksum(f);
        for (const n of state.notes) if (n.fileId === f.id) n.updated = f.updated;
        recordOp('write', path(f.id), f.id, 'v' + (f.version || 1));
        return f;
      });
    },
    createNote(title = 'Новая заметка', body = '') {
      ensureIndex();
      const docs = byId.get('docs');
      const parent = docs && !docs.deleted ? 'docs' : 'home';
      const raw =
        String(title || 'Новая заметка')
          .replace(/[\/\\\x00-\x1f]/g, '_')
          .trim()
          .slice(0, 150) || 'Новая заметка';
      const name = uniqueName(parent, raw + '.txt');
      return commit(() => {
        const now = Date.now();
        const f = {
          id: uuid(),
          parent,
          name,
          type: 'text',
          content: String(body ?? ''),
          version: 1,
          created: now,
          updated: now,
        };
        stampChecksum(f);
        all().push(f);
        invalidate();
        return ensureNote(f.id);
      });
    },
    emptyTrash() {
      return commit(() => {
        state.files = all().filter((f) => !f.deleted);
        state.notes = state.notes.filter((n) => state.files.some((f) => f.id === n.fileId));
        invalidate();
        recordOp('emptyTrash', ROOT);
      });
    },
    importFile(data, parent = 'downloads') {
      return create(uniqueName(parent, data.name), data, parent);
    },
  };
}
