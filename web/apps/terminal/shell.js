// KNFS shell parser and built-in commands for KarrentaOS Терминал 2.0.
// Never delegates commands to the host OS.
import { pathRef } from '../../core/knfs.js';

export function tokenize(source) {
  const result = []; let value = '', quote = '', started = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (c === '\\' && quote !== "'" && i + 1 < source.length && /[\s"'\\]/.test(source[i + 1])) { value += source[++i]; started = true; continue; }
    if (quote) { if (c === quote) quote = ''; else value += c; started = true; continue; }
    if (c === '"' || c === "'") { quote = c; started = true; continue; }
    if (/\s/.test(c)) { if (started) { result.push(value); value = ''; started = false; } continue; }
    if (c === '>') { if (started) { result.push(value); value = ''; started = false; } result.push(source[i + 1] === '>' ? (i++, '>>') : '>'); continue; }
    value += c; started = true;
  }
  if (quote) throw new Error('Закройте кавычки');
  if (started) result.push(value);
  return result;
}

export function expandVars(source, env = {}) {
  const src = String(source ?? '');
  let out = '', quote = '';
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '\\' && quote !== "'" && i + 1 < src.length) {
      if (src[i + 1] === '$') {
        out += '$';
        i++;
        continue;
      }
      out += c + src[i + 1];
      i++;
      continue;
    }
    if (quote === "'") {
      if (c === "'") quote = '';
      out += c;
      continue;
    }
    if (c === '"' || c === "'") {
      quote = quote === c ? '' : c;
      out += c;
      continue;
    }
    if (c === '$') {
      if (src[i + 1] === '{') {
        const end = src.indexOf('}', i + 2);
        if (end > i + 2) {
          const name = src.slice(i + 2, end);
          out += env[name] !== undefined ? String(env[name]) : '';
          i = end;
          continue;
        }
      }
      if (src[i + 1] === '?') {
        out += env['?'] !== undefined ? String(env['?']) : '0';
        i++;
        continue;
      }
      const match = src.slice(i + 1).match(/^[A-Za-z_][A-Za-z0-9_]*/);
      if (match) {
        const name = match[0];
        out += env[name] !== undefined ? String(env[name]) : '';
        i += name.length;
        continue;
      }
    }
    out += c;
  }
  return out;
}

function splitOutsideQuotes(source, matcher) {
  const parts = [];
  let buf = '', quote = '';
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (c === '\\' && quote !== "'" && i + 1 < source.length) {
      buf += c + source[++i];
      continue;
    }
    if (quote) {
      if (c === quote) quote = '';
      buf += c;
      continue;
    }
    if (c === '"' || c === "'") {
      quote = c;
      buf += c;
      continue;
    }
    const hit = matcher(source, i);
    if (hit) {
      parts.push({ text: buf, delim: hit.delim });
      buf = '';
      i += hit.len - 1;
      continue;
    }
    buf += c;
  }
  if (quote) throw new Error('Закройте кавычки');
  parts.push({ text: buf, delim: null });
  return parts;
}

function extractRedirect(stageSource) {
  let quote = '', foundAt = -1, mode = '>';
  for (let i = 0; i < stageSource.length; i++) {
    const c = stageSource[i];
    if (c === '\\' && quote !== "'" && i + 1 < stageSource.length) { i++; continue; }
    if (quote) { if (c === quote) quote = ''; continue; }
    if (c === '"' || c === "'") { quote = c; continue; }
    if (c === '>') {
      foundAt = i;
      mode = stageSource[i + 1] === '>' ? '>>' : '>';
      if (mode === '>>') i++;
    }
  }
  if (quote) throw new Error('Закройте кавычки');
  if (foundAt < 0) return { stage: stageSource.trim(), redirect: null };
  const before = stageSource.slice(0, foundAt).trim();
  const after = stageSource.slice(foundAt + mode.length).trim();
  if (!after) throw new Error('Укажите файл для перенаправления');
  const tokens = tokenize(after);
  if (tokens.length !== 1) throw new Error('Использование: команда > путь');
  return { stage: before, redirect: { mode, target: tokens[0] } };
}

export function parseScript(source) {
  const src = String(source ?? '').trim();
  if (!src) return [];
  const chainParts = splitOutsideQuotes(src, (s, i) => {
    if (s[i] === '&' && s[i + 1] === '&') return { delim: 'and', len: 2 };
    if (s[i] === '|' && s[i + 1] === '|') return { delim: 'or', len: 2 };
    if (s[i] === ';') return { delim: 'seq', len: 1 };
    return null;
  });

  const entries = [];
  let nextOp = 'start';
  for (let idx = 0; idx < chainParts.length; idx++) {
    const { text, delim } = chainParts[idx];
    const segment = text.trim();
    if (!segment) {
      if (nextOp === 'and' || nextOp === 'or') {
        throw new Error(`Ожидается команда после ${nextOp === 'and' ? '&&' : '||'}`);
      }
      if (delim) nextOp = delim;
      continue;
    }
    const rawStages = splitOutsideQuotes(segment, (s, i) => {
      if (s[i] === '|' && s[i + 1] !== '|') return { delim: '|', len: 1 };
      return null;
    });
    const stages = rawStages.map(p => p.text.trim());
    if (stages.some(s => !s)) throw new Error('Пустая команда в конвейере');

    const { stage: lastStage, redirect } = extractRedirect(stages[stages.length - 1]);
    if (!lastStage) throw new Error('Укажите команду перед перенаправлением');
    stages[stages.length - 1] = lastStage;

    entries.push({ op: nextOp, pipeline: { stages, redirect } });
    nextOp = delim || 'seq';
  }
  if (nextOp === 'and' || nextOp === 'or') {
    throw new Error(`Ожидается команда после ${nextOp === 'and' ? '&&' : '||'}`);
  }
  return entries;
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8', { fatal: false });

function encodeBase64(text) {
  const bytes = textEncoder.encode(String(text));
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function decodeBase64(text) {
  const clean = String(text).replace(/\s+/g, '');
  if (!clean) return '';
  let bin;
  try { bin = atob(clean); } catch { throw new Error('Некорректный base64'); }
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return textDecoder.decode(bytes);
}

function foldRu(str) {
  return String(str ?? '').toLocaleLowerCase('ru-RU').replace(/ё/g, 'е');
}

function itemSize(file) {
  if (!file || file.type === 'folder') return 0;
  if (typeof file.size === 'number' && Number.isFinite(file.size)) return Math.max(0, file.size);
  if (typeof file.content === 'string') return textEncoder.encode(file.content).length;
  if (typeof file.src === 'string') return Math.floor(file.src.length * 0.75);
  return 0;
}

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatStamp(ts) {
  if (!ts) return '—';
  try {
    return new Date(ts).toLocaleString('ru-RU', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  } catch {
    return '—';
  }
}

function parseLineCountArgs(args, defaultCount = 10) {
  let count = defaultCount;
  let path = null;
  const rest = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '-n' && i + 1 < args.length) {
      const n = Number(args[++i]);
      if (!Number.isFinite(n) || n < 0) throw new Error('Некорректное число строк');
      count = Math.max(1, Math.floor(n));
    } else if (/^-\d+$/.test(a)) {
      count = Math.max(1, Number(a.slice(1)));
    } else if (a.startsWith('-n') && /^\d+$/.test(a.slice(2))) {
      count = Math.max(1, Number(a.slice(2)));
    } else {
      rest.push(a);
    }
  }
  if (rest.length === 1) {
    if (/^\d+$/.test(rest[0])) count = Math.max(1, Number(rest[0]));
    else path = rest[0];
  } else if (rest.length >= 2) {
    if (/^\d+$/.test(rest[0]) && !/^\d+$/.test(rest[1])) {
      count = Math.max(1, Number(rest[0]));
      path = rest[1];
    } else {
      path = rest[0];
      if (/^\d+$/.test(rest[1])) count = Math.max(1, Number(rest[1]));
    }
  }
  return { count, path };
}

function readSourceText(fs, cwd, pathArg, stdin) {
  if (pathArg) return fs.read(pathRef(pathArg), cwd);
  if (stdin !== null && stdin !== undefined) return String(stdin);
  throw new Error('Укажите путь');
}

function splitLines(text) {
  const str = String(text ?? '');
  if (!str) return [];
  const lines = str.split('\n');
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

function buildTree(fs, folderId, prefix = '', depth = 0, stats = { dirs: 0, files: 0 }, seen = new Set()) {
  if (depth > 12 || seen.has(folderId)) return [];
  seen.add(folderId);
  const items = [...fs.list(folderId, folderId)].sort((a, b) => {
    if (a.type === 'folder' && b.type !== 'folder') return -1;
    if (a.type !== 'folder' && b.type === 'folder') return 1;
    return a.name.localeCompare(b.name, 'ru');
  });
  const lines = [];
  items.forEach((item, i) => {
    const last = i === items.length - 1;
    const branch = last ? '└── ' : '├── ';
    const nextPrefix = prefix + (last ? '    ' : '│   ');
    if (item.type === 'folder') {
      stats.dirs++;
      lines.push(`${prefix}${branch}${item.name}/`);
      lines.push(...buildTree(fs, item.id, nextPrefix, depth + 1, stats, seen));
    } else {
      stats.files++;
      lines.push(`${prefix}${branch}${item.name}`);
    }
  });
  return lines;
}

function measureDir(fs, folderId, seen = new Set()) {
  if (seen.has(folderId)) return { bytes: 0, files: 0, dirs: 0 };
  seen.add(folderId);
  let bytes = 0, files = 0, dirs = 0;
  for (const item of fs.list(folderId, folderId)) {
    if (item.type === 'folder') {
      dirs++;
      const sub = measureDir(fs, item.id, seen);
      bytes += sub.bytes;
      files += sub.files;
      dirs += sub.dirs;
    } else {
      files++;
      bytes += itemSize(item);
    }
  }
  return { bytes, files, dirs };
}

function collectMatches(fs, folderId, needle, results = [], seen = new Set()) {
  if (seen.has(folderId)) return results;
  seen.add(folderId);
  for (const item of fs.list(folderId, folderId)) {
    const nameMatch = !needle || foldRu(item.name).includes(needle);
    if (nameMatch) results.push(fs.path(item.id));
    if (item.type === 'folder') collectMatches(fs, item.id, needle, results, seen);
  }
  return results;
}

export function shellCommand(fs, session, source, options = {}) {
  const tokens = tokenize(source);
  const [word, ...rawArgs] = tokens;
  const cmd = word?.toLowerCase();
  if (!cmd) return '';
  const cwd = session.cwd || 'home';
  const stdin = options.stdin !== undefined ? options.stdin : null;
  const args = [...rawArgs];

  // Keep original pathRef protection for legacy 3-arg calls and internal IDs.
  const referenceCommands = new Set(['cd', 'touch', 'mkdir', 'write', 'cp', 'mv', 'rm', 'trash', 'stat', 'du', 'tree', 'revisions', 'revert']);
  if (referenceCommands.has(cmd) && args[0] && !(cmd === 'mkdir' && args[0] === '-p')) args[0] = pathRef(args[0]);
  if (cmd === 'mkdir' && args[0] === '-p' && args[1]) args[1] = pathRef(args[1]);
  if (['cp', 'mv'].includes(cmd) && args[1]) args[1] = pathRef(args[1]);
  const arg = () => { if (!args[0]) throw new Error('Укажите путь'); return args[0]; };

  switch (cmd) {
    case 'pwd':
      return fs.path(cwd);

    case 'ls': {
      let longFmt = false, showAll = false, target = null;
      for (const a of args) {
        if (a.startsWith('-') && a.length > 1 && !a.startsWith('--')) {
          for (const ch of a.slice(1)) {
            if (ch === 'l') longFmt = true;
            else if (ch === 'a') showAll = true;
            else throw new Error(`Неизвестный флаг ls: -${ch}`);
          }
        } else if (!target) {
          target = pathRef(a);
        }
      }
      const items = fs.list(target || cwd, cwd).filter(f => showAll || !f.name.startsWith('.'));
      if (!items.length) return 'Папка пуста';
      if (!longFmt) return items.map(f => (f.type === 'folder' ? '▸ ' : '  ') + f.name).join('\n');
      return items.map(f => {
        const type = f.type === 'folder' ? 'd' : '-';
        const size = f.type === 'folder' ? '—' : formatSize(itemSize(f));
        const suffix = f.type === 'folder' ? '/' : '';
        return `${type}  ${size.padStart(8)}  ${f.name}${suffix}`;
      }).join('\n');
    }

    case 'cd': {
      const f = fs.get(args[0] || '~', cwd);
      if (f.type !== 'folder') throw new Error('Это не папка');
      session.cwd = f.id;
      return '';
    }

    case 'cat': {
      if (!args[0]) {
        if (stdin !== null) return String(stdin);
        throw new Error('Укажите путь');
      }
      return fs.read(pathRef(args[0]), cwd);
    }

    case 'touch': {
      try { fs.get(arg(), cwd); return 'Уже существует: ' + args[0]; }
      catch (e) { if (e.code !== 'ENOENT') throw e; }
      return 'Создано: ' + fs.path(fs.create(args[0], {}, cwd).id);
    }

    case 'mkdir':
      if (args[0] === '-p') {
        if (!args[1]) throw new Error('Использование: mkdir -p путь');
        return 'Создано: ' + fs.path(fs.mkdirp(args[1], cwd).id);
      }
      return 'Создано: ' + fs.path(fs.create(arg(), { type: 'folder' }, cwd).id);

    case 'ln': {
      const rest = args[0] === '-s' ? args.slice(1) : args;
      if (rest.length !== 2) throw new Error('Использование: ln -s <цель> <ссылка>');
      const node = fs.symlink(pathRef(rest[0]), pathRef(rest[1]), cwd);
      return `Ссылка KNFS 2: ${fs.path(node.id)} → ${fs.path(node.target)}`;
    }

    case 'tag': {
      if (!args.length) {
        const allTags = fs.listTags();
        return allTags.length ? allTags.map(t => `#${t.name} (${t.count})`).join('\n') : 'Тегов пока нет';
      }
      const target = pathRef(args[0]);
      if (args.length === 1) {
        const st = fs.stat(target, cwd);
        return st.tags.length ? st.tags.map(t => '#' + t).join(' ') : 'Теги не назначены';
      }
      for (const spec of args.slice(1)) {
        if (spec.startsWith('-')) fs.untag(target, spec.slice(1), cwd);
        else fs.tag(target, spec.replace(/^\+/, ''), cwd);
      }
      const st = fs.stat(target, cwd);
      return `${st.path}: ${st.tags.length ? st.tags.map(t => '#' + t).join(' ') : '(без тегов)'}`;
    }

    case 'tags': {
      const allTags = fs.listTags();
      return allTags.length ? allTags.map(t => `#${t.name} (${t.count})`).join('\n') : 'Тегов пока нет';
    }

    case 'chmod': {
      if (args.length !== 2) throw new Error('Использование: chmod <ro|rw> <путь>');
      const mode = args[0].toLowerCase();
      const target = pathRef(args[1]);
      if (['ro', '-w', '+r', '444'].includes(mode)) {
        fs.setMeta(target, { readonly: true }, cwd);
        return `Только чтение: ${fs.path(fs.get(target, cwd).id)}`;
      }
      if (['rw', '+w', '-r', '644'].includes(mode)) {
        fs.setMeta(target, { readonly: false }, cwd);
        return `Чтение и запись: ${fs.path(fs.get(target, cwd).id)}`;
      }
      throw new Error('Укажите режим ro (только чтение) или rw (запись)');
    }

    case 'df':
    case 'knfs': {
      const q = fs.quota();
      const rep = fs.verify();
      const lines = [
        `KNFS ${q.version} · /home/guest`,
        `Занято:    ${formatSize(q.used)} / ${formatSize(q.limit)} (${q.percent}%)`,
        `Свободно:  ${formatSize(q.free)}`,
        `Объекты:   ${q.fileCount} файлов, ${q.folderCount} папок, ${q.linkCount} ссылок`,
        `Корзина:   ${q.trashCount} объектов (${formatSize(q.trashBytes)})`,
        `Тегов:     ${q.tagCount}`,
        `Целостность: ${rep.ok ? 'OK (' + rep.checked + ' проверено)' : 'найдено проблем: ' + rep.issues.length}`,
      ];
      if (fs.journal?.length) {
        lines.push('Последние операции:');
        for (const j of fs.journal.slice(0, 5)) lines.push(`  [${j.op}] ${j.path}${j.detail ? ' · ' + j.detail : ''}`);
      }
      return lines.join('\n');
    }

    case 'fsck': {
      if (args.includes('--repair') || args.includes('-r')) {
        const res = fs.repair();
        return `KNFS 2 проверка и починка: исправлено ${res.fixed}, осталось проблем: ${res.after.issues.length}`;
      }
      const rep = fs.verify();
      if (rep.ok) return `KNFS 2 OK · проверено объектов: ${rep.checked}, ошибок нет`;
      return `Найдено проблем: ${rep.issues.length}\n` + rep.issues.map(i => `  - ${i.kind}: ${i.name || i.id}`).join('\n');
    }

    case 'revisions': {
      const revs = fs.history(arg(), cwd);
      if (!revs.length) return 'Сохранённых прошлых версий нет';
      return revs.map(r => `[${r.index}] ${formatStamp(r.at)} · ${formatSize(r.size)} · #${r.checksum}`).join('\n');
    }

    case 'revert': {
      if (args.length < 2) throw new Error('Использование: revert <путь> <индекс>');
      const f = fs.revert(args[0], Number(args[1]), cwd);
      return `Восстановлено: ${fs.path(f.id)} (v${f.version})`;
    }

    case 'write':
      return 'Записано: ' + fs.path(fs.write(arg(), args.slice(1).join(' ').replace(/\\n/g, '\n'), { cwd }).id);

    case 'echo': {
      const at = args.findIndex(a => a === '>' || a === '>>');
      if (at < 0) return args.join(' ').replace(/\\n/g, '\n');
      if (at !== args.length - 2) throw new Error('Использование: echo текст > путь');
      return 'Записано: ' + fs.path(fs.write(pathRef(args[at + 1]), args.slice(0, at).join(' ').replace(/\\n/g, '\n') + '\n', { cwd, append: args[at] === '>>' }).id);
    }

    case 'cp':
    case 'mv':
      if (args.length !== 2) throw new Error('Укажите исходный и новый путь');
      return fs.path(fs[cmd === 'cp' ? 'copy' : 'move'](args[0], args[1], cwd).id);

    case 'rm':
    case 'trash': {
      const f = fs.trash(arg(), cwd);
      return 'В корзине: ' + f.name + ' · id: ' + f.id;
    }

    case 'restore':
      return fs.path(fs.restore(arg()).id);

    case 'head': {
      const { count, path } = parseLineCountArgs(args, 10);
      const text = readSourceText(fs, cwd, path, stdin);
      return splitLines(text).slice(0, count).join('\n');
    }

    case 'tail': {
      const { count, path } = parseLineCountArgs(args, 10);
      const text = readSourceText(fs, cwd, path, stdin);
      const lines = splitLines(text);
      return lines.slice(Math.max(0, lines.length - count)).join('\n');
    }

    case 'grep': {
      let ignoreCase = false, showNums = false, invert = false;
      const rest = [];
      for (const a of args) {
        if (a.startsWith('-') && a.length > 1 && !a.startsWith('--') && !rest.length) {
          for (const ch of a.slice(1)) {
            if (ch === 'i') ignoreCase = true;
            else if (ch === 'n') showNums = true;
            else if (ch === 'v') invert = true;
            else throw new Error(`Неизвестный флаг grep: -${ch}`);
          }
        } else {
          rest.push(a);
        }
      }
      const pattern = rest[0];
      const path = rest[1];
      if (!pattern) throw new Error('Использование: grep [-i] [-n] [-v] текст [путь]');
      if (!path && stdin === null) throw new Error('Использование: grep текст путь');
      const text = path ? fs.read(pathRef(path), cwd) : String(stdin);
      const hasAnyFlag = ignoreCase || showNums || invert;
      const numberLines = showNums || (Boolean(path) && !hasAnyFlag);
      const needle = ignoreCase ? pattern.toLocaleLowerCase('ru-RU') : pattern;
      const lines = splitLines(text);
      const out = [];
      lines.forEach((line, i) => {
        const hay = ignoreCase ? line.toLocaleLowerCase('ru-RU') : line;
        const matched = hay.includes(needle);
        if (invert ? !matched : matched) {
          out.push(numberLines ? `${i + 1}: ${line}` : line);
        }
      });
      return out.join('\n') || 'Совпадений нет';
    }

    case 'wc': {
      const text = readSourceText(fs, cwd, args[0] || null, stdin);
      const lines = text ? splitLines(text).length : 0;
      const words = text.split(/\s+/).filter(Boolean).length;
      return `${lines} строк, ${words} слов, ${text.length} симв.`;
    }

    case 'nl': {
      const text = readSourceText(fs, cwd, args[0] || null, stdin);
      const lines = splitLines(text);
      return lines.map((line, i) => `${String(i + 1).padStart(4)}  ${line}`).join('\n');
    }

    case 'sort': {
      let reverse = false, unique = false, path = null;
      for (const a of args) {
        if (a.startsWith('-') && a.length > 1) {
          for (const ch of a.slice(1)) {
            if (ch === 'r') reverse = true;
            else if (ch === 'u') unique = true;
            else throw new Error(`Неизвестный флаг sort: -${ch}`);
          }
        } else if (!path) {
          path = a;
        }
      }
      const text = readSourceText(fs, cwd, path, stdin);
      let lines = splitLines(text).sort((a, b) => a.localeCompare(b, 'ru'));
      if (unique) lines = [...new Set(lines)];
      if (reverse) lines.reverse();
      return lines.join('\n');
    }

    case 'uniq': {
      let showCount = false, path = null;
      for (const a of args) {
        if (a === '-c') showCount = true;
        else if (a.startsWith('-') && a.length > 1) throw new Error(`Неизвестный флаг uniq: ${a}`);
        else if (!path) path = a;
      }
      const text = readSourceText(fs, cwd, path, stdin);
      const lines = splitLines(text);
      if (!lines.length) return '';
      const groups = [];
      for (const line of lines) {
        const last = groups[groups.length - 1];
        if (last && last.line === line) last.count++;
        else groups.push({ line, count: 1 });
      }
      return groups.map(g => showCount ? `${String(g.count).padStart(4)} ${g.line}` : g.line).join('\n');
    }

    case 'rev': {
      const text = readSourceText(fs, cwd, args[0] || null, stdin);
      return splitLines(text).map(line => [...line].reverse().join('')).join('\n');
    }

    case 'tr': {
      if (args.length < 2) throw new Error('Использование: tr <из> <в>');
      if (stdin === null) throw new Error('tr принимает данные из конвейера (|)');
      const from = [...args[0]];
      const to = [...args[1]];
      const map = new Map();
      from.forEach((ch, idx) => {
        if (to.length === 0) map.set(ch, '');
        else map.set(ch, idx < to.length ? to[idx] : to[to.length - 1]);
      });
      return [...String(stdin)].map(ch => map.has(ch) ? map.get(ch) : ch).join('');
    }

    case 'base64': {
      let decode = false;
      const rest = [];
      for (const a of args) {
        if (a === '-d' && !rest.length) decode = true;
        else rest.push(a);
      }
      const input = rest.length ? rest.join(' ') : (stdin !== null ? String(stdin) : null);
      if (input === null) throw new Error('Использование: base64 [-d] [текст]');
      return decode ? decodeBase64(input) : encodeBase64(input);
    }

    case 'json': {
      const text = readSourceText(fs, cwd, args[0] || null, stdin);
      let parsed;
      try { parsed = JSON.parse(text); } catch (e) { throw new Error('Ошибка JSON: ' + e.message); }
      return JSON.stringify(parsed, null, 2);
    }

    case 'tree': {
      const target = args[0] ? fs.get(args[0], cwd) : fs.get(cwd, cwd);
      if (target.type !== 'folder') throw new Error('Это не папка');
      const stats = { dirs: 0, files: 0 };
      const lines = [fs.path(target.id), ...buildTree(fs, target.id, '', 0, stats)];
      lines.push('', `${stats.dirs} папок, ${stats.files} файлов`);
      return lines.join('\n');
    }

    case 'find': {
      let startId = cwd, pattern = '';
      if (args.length === 1) {
        try {
          const maybeFolder = fs.get(pathRef(args[0]), cwd);
          if (maybeFolder.type === 'folder') startId = maybeFolder.id;
          else pattern = args[0];
        } catch {
          pattern = args[0];
        }
      } else if (args.length >= 2) {
        const folder = fs.get(pathRef(args[0]), cwd);
        if (folder.type !== 'folder') throw new Error('Это не папка');
        startId = folder.id;
        pattern = args.slice(1).join(' ');
      }
      const matches = collectMatches(fs, startId, foldRu(pattern));
      return matches.join('\n') || 'Ничего не найдено';
    }

    case 'stat': {
      const st = fs.stat(arg(), cwd, { followLinks: false });
      const typeLabel = st.type === 'folder' ? 'папка' : st.type === 'link' ? 'ссылка KNFS 2' : st.type === 'image' ? 'изображение' : st.type === 'art' ? 'рисунок' : 'текст';
      const lines = [
        `Имя:      ${st.name}`,
        `Тип:      ${typeLabel} (${st.mime})`,
        `Путь:     ${st.path}`,
        `Размер:   ${st.type === 'folder' || st.type === 'link' ? '—' : `${st.size} B (${formatSize(st.size)})`}`,
        `ID:       ${st.id}`,
        `Изменён:  ${formatStamp(st.updated || st.created)}`,
      ];
      if (st.type === 'text') lines.push(`Версия:   v${st.version} (в истории: ${st.revisionsCount})`);
      if (st.checksum) lines.push(`Хэш:      #${st.checksum}`);
      if (st.targetPath) lines.push(`Цель:     ${st.targetPath}`);
      if (st.broken) lines.push(`Ссылка:   битая (цель удалена)`);
      if (st.readonly) lines.push(`Доступ:   только чтение`);
      if (st.tags.length) lines.push(`Теги:     ${st.tags.map(t => '#' + t).join(' ')}`);
      if (st.colorLabel) lines.push(`Метка:    ${st.colorLabel}`);
      return lines.join('\n');
    }

    case 'du': {
      const target = args[0] ? fs.get(args[0], cwd) : fs.get(cwd, cwd);
      if (target.type !== 'folder') {
        const size = itemSize(target);
        return `${formatSize(size)} (${size} B)  ${fs.path(target.id)}`;
      }
      const { bytes, files, dirs } = measureDir(fs, target.id);
      return `${formatSize(bytes)} (${bytes} B) · ${files} файлов, ${dirs} папок  ${fs.path(target.id)}`;
    }

    case 'env': {
      const merged = options.env || session.env || {};
      return Object.keys(merged)
        .filter(k => k !== '?')
        .sort()
        .map(k => `${k}=${merged[k]}`)
        .join('\n') || '(переменные не заданы)';
    }

    case 'export': {
      if (!args.length) {
        const merged = options.env || session.env || {};
        return Object.keys(merged).filter(k => k !== '?').sort().map(k => `${k}=${merged[k]}`).join('\n');
      }
      session.env ||= {};
      const added = [];
      for (const pair of args) {
        const eq = pair.indexOf('=');
        if (eq <= 0) throw new Error('Использование: export ИМЯ=ЗНАЧЕНИЕ');
        const key = pair.slice(0, eq).trim();
        const val = pair.slice(eq + 1);
        if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) throw new Error('Недопустимое имя переменной: ' + key);
        session.env[key] = val;
        added.push(`${key}=${val}`);
      }
      return added.join('\n');
    }

    case 'unset': {
      if (!args[0]) throw new Error('Использование: unset ИМЯ');
      session.env ||= {};
      for (const key of args) delete session.env[key];
      return '';
    }

    case 'alias': {
      session.aliases ||= {};
      if (!args.length) {
        const keys = Object.keys(session.aliases).sort();
        return keys.map(k => `alias ${k}='${session.aliases[k]}'`).join('\n') || '(псевдонимы не заданы)';
      }
      const joined = rawArgs.join(' ');
      const eq = joined.indexOf('=');
      if (eq < 0) {
        const name = rawArgs[0];
        if (!Object.prototype.hasOwnProperty.call(session.aliases, name)) throw new Error('Псевдоним не найден: ' + name);
        return `alias ${name}='${session.aliases[name]}'`;
      }
      const name = joined.slice(0, eq).trim();
      let cmdVal = joined.slice(eq + 1).trim();
      if ((cmdVal.startsWith('"') && cmdVal.endsWith('"')) || (cmdVal.startsWith("'") && cmdVal.endsWith("'"))) {
        cmdVal = cmdVal.slice(1, -1);
      }
      if (!/^[A-Za-zА-Яа-яЁё_][A-Za-zА-Яа-яЁё0-9_-]*$/.test(name)) throw new Error('Недопустимое имя псевдонима: ' + name);
      if (!cmdVal) throw new Error('Укажите команду для псевдонима');
      session.aliases[name] = cmdVal;
      return `alias ${name}='${cmdVal}'`;
    }

    case 'unalias': {
      if (!args[0]) throw new Error('Использование: unalias имя');
      session.aliases ||= {};
      if (!Object.prototype.hasOwnProperty.call(session.aliases, args[0])) throw new Error('Псевдоним не найден: ' + args[0]);
      delete session.aliases[args[0]];
      return '';
    }

    default:
      return undefined;
  }
}
