// Pure pipeline orchestration, Tab completion, command registry and formatters for Терминал 2.0.
import { pathRef } from '../../core/knfs.js';
import { tokenize, parseScript, expandVars, shellCommand } from './shell.js';

export const COMMANDS_META = Object.freeze([
  // KNFS files & navigation
  { name: 'pwd', group: 'fs', usage: 'pwd', desc: 'Показать текущую папку' },
  { name: 'ls', group: 'fs', usage: 'ls [-l] [-a] [путь]', desc: 'Список файлов и папок' },
  { name: 'cd', group: 'fs', usage: 'cd [папка]', desc: 'Перейти в папку (~, .., путь)' },
  { name: 'tree', group: 'fs', usage: 'tree [путь]', desc: 'Дерево каталогов с подсчётом' },
  { name: 'find', group: 'fs', usage: 'find [путь] [шаблон]', desc: 'Рекурсивный поиск (ё=е)' },
  { name: 'stat', group: 'fs', usage: 'stat <путь>', desc: 'Метаданные файла или папки' },
  { name: 'du', group: 'fs', usage: 'du [путь]', desc: 'Размер и число элементов' },
  { name: 'cat', group: 'fs', usage: 'cat [путь]', desc: 'Вывести содержимое файла' },
  { name: 'touch', group: 'fs', usage: 'touch <путь>', desc: 'Создать пустой файл' },
  { name: 'mkdir', group: 'fs', usage: 'mkdir [-p] <путь>', desc: 'Создать папку (с -p — всю цепочку)' },
  { name: 'ln', group: 'fs', usage: 'ln -s <цель> <ссылка>', desc: 'Создать ярлык-ссылку KNFS 2' },
  { name: 'tag', group: 'fs', usage: 'tag [путь] [+тег|-тег]', desc: 'Теги KNFS 2 на файлах и папках' },
  { name: 'tags', group: 'fs', usage: 'tags', desc: 'Список всех тегов KNFS 2' },
  { name: 'chmod', group: 'fs', usage: 'chmod <ro|rw> <путь>', desc: 'Защита от записи (только чтение)' },
  { name: 'df', group: 'fs', usage: 'df', desc: 'Квота и статистика KNFS 2' },
  { name: 'knfs', group: 'fs', usage: 'knfs', desc: 'Состояние, квота и журнал KNFS 2' },
  { name: 'fsck', group: 'fs', usage: 'fsck [--repair]', desc: 'Проверка и починка дерева KNFS 2' },
  { name: 'revisions', group: 'fs', usage: 'revisions <путь>', desc: 'История версий текстового файла KNFS 2' },
  { name: 'revert', group: 'fs', usage: 'revert <путь> <индекс>', desc: 'Откатить файл к прошлой версии' },
  { name: 'write', group: 'fs', usage: 'write <путь> <текст>', desc: 'Записать текст в файл' },
  { name: 'echo', group: 'fs', usage: 'echo <текст> [>|>> путь]', desc: 'Вывести текст или записать в файл' },
  { name: 'cp', group: 'fs', usage: 'cp <откуда> <куда>', desc: 'Скопировать файл или папку' },
  { name: 'mv', group: 'fs', usage: 'mv <откуда> <куда>', desc: 'Переместить или переименовать' },
  { name: 'rm', group: 'fs', usage: 'rm <путь>', desc: 'Переместить объект в корзину' },
  { name: 'trash', group: 'fs', usage: 'trash <путь>', desc: 'Переместить объект в корзину' },
  { name: 'restore', group: 'fs', usage: 'restore <id>', desc: 'Восстановить объект из корзины' },

  // Text & pipes
  { name: 'head', group: 'text', usage: 'head [-n N] [путь]', desc: 'Первые N строк (работает в |)' },
  { name: 'tail', group: 'text', usage: 'tail [-n N] [путь]', desc: 'Последние N строк (работает в |)' },
  { name: 'grep', group: 'text', usage: 'grep [-i] [-n] [-v] <текст> [путь]', desc: 'Фильтр строк (работает в |)' },
  { name: 'wc', group: 'text', usage: 'wc [путь]', desc: 'Подсчёт строк, слов и символов' },
  { name: 'nl', group: 'text', usage: 'nl [путь]', desc: 'Нумерация строк' },
  { name: 'sort', group: 'text', usage: 'sort [-r] [-u] [путь]', desc: 'Сортировка строк' },
  { name: 'uniq', group: 'text', usage: 'uniq [-c] [путь]', desc: 'Удалить подряд идущие дубли' },
  { name: 'rev', group: 'text', usage: 'rev [путь]', desc: 'Развернуть каждую строку' },
  { name: 'tr', group: 'text', usage: 'tr <из> <в>', desc: 'Замена символов в потоке' },
  { name: 'base64', group: 'text', usage: 'base64 [-d] [текст]', desc: 'UTF-8 кодирование/декодирование' },
  { name: 'json', group: 'text', usage: 'json [путь]', desc: 'Проверка и форматирование JSON' },

  // Shell environment
  { name: 'env', group: 'shell', usage: 'env', desc: 'Переменные окружения' },
  { name: 'export', group: 'shell', usage: 'export ИМЯ=ЗНАЧЕНИЕ', desc: 'Задать переменную окружения' },
  { name: 'unset', group: 'shell', usage: 'unset <ИМЯ>', desc: 'Удалить переменную окружения' },
  { name: 'alias', group: 'shell', usage: 'alias [имя=команда]', desc: 'Список или создание псевдонима' },
  { name: 'unalias', group: 'shell', usage: 'unalias <имя>', desc: 'Удалить псевдоним' },
  { name: 'history', group: 'shell', usage: 'history [clear]', desc: 'История команд' },
  { name: 'which', group: 'shell', usage: 'which <команда>', desc: 'Тип и описание команды' },
  { name: 'clear', group: 'shell', usage: 'clear', desc: 'Очистить экран' },
  { name: 'help', group: 'shell', usage: 'help [команда]', desc: 'Справка по командам' },

  // System & host
  { name: 'open', group: 'sys', usage: 'open <приложение|путь>', desc: 'Открыть приложение или файл' },
  { name: 'run', group: 'sys', usage: 'run <файл.js|файл.py>', desc: 'Запустить скрипт в песочнице' },
  { name: 'eval', group: 'sys', usage: 'eval <js-код>', desc: 'Выполнить JS в Web Worker' },
  { name: 'calc', group: 'sys', usage: 'calc <выражение>', desc: 'Вычислить выражение' },
  { name: 'theme', group: 'sys', usage: 'theme', desc: 'Переключить светлую/тёмную тему' },
  { name: 'date', group: 'sys', usage: 'date', desc: 'Текущие дата и время' },
  { name: 'whoami', group: 'sys', usage: 'whoami', desc: 'Текущий пользователь' },
  { name: 'uptime', group: 'sys', usage: 'uptime', desc: 'Время работы системы' },
  { name: 'neofetch', group: 'sys', usage: 'neofetch', desc: 'Карточка системы KarrentaOS' },
  { name: 'sysinfo', group: 'sys', usage: 'sysinfo', desc: 'Живая телеметрия CPU/RAM/FPS' },
  { name: 'love', group: 'sys', usage: 'love', desc: 'Сердце 7.8 «How Welcome is Your Love»' },
  { name: 'frog', group: 'sys', usage: 'frog', desc: 'Позвать Лягушку-мастера' },
  { name: 'soul', group: 'sys', usage: 'soul', desc: 'Тёплая мысль дня из Rust Soul Engine' },
  { name: 'banner', group: 'sys', usage: 'banner <текст>', desc: 'Вывести текст в рамке' },
]);

function safePath(fs, cwd) {
  try { return fs.path(cwd || 'home'); } catch { return '/home/guest'; }
}

function foldRu(str) {
  return String(str ?? '').toLocaleLowerCase('ru-RU').replace(/ё/g, 'е');
}

function expandAlias(stageText, aliases, seen = new Set()) {
  const trimmed = stageText.trim();
  if (!trimmed || !aliases) return trimmed;
  const tokens = tokenize(trimmed);
  if (!tokens.length) return trimmed;
  const first = tokens[0];
  if (!Object.prototype.hasOwnProperty.call(aliases, first) || seen.has(first)) return trimmed;
  seen.add(first);
  // Locate the end of the first token in raw source so remaining quoting stays intact.
  let i = 0;
  while (i < trimmed.length && /\s/.test(trimmed[i])) i++;
  let quote = '';
  for (; i < trimmed.length; i++) {
    const c = trimmed[i];
    if (c === '\\' && quote !== "'" && i + 1 < trimmed.length) { i++; continue; }
    if (quote) { if (c === quote) quote = ''; continue; }
    if (c === '"' || c === "'") { quote = c; continue; }
    if (/\s/.test(c)) break;
  }
  const rest = trimmed.slice(i);
  const replacement = String(aliases[first] || '').trim();
  if (!replacement) return trimmed;
  return rest ? `${replacement} ${rest.trimStart()}` : replacement;
}

function isObjectResult(val) {
  return Boolean(val) && typeof val === 'object' && !(val instanceof Promise) && ('output' in val || 'exitCode' in val || 'cleared' in val || 'asyncPromise' in val);
}

export function executePipeline(fs, session, source, hostHooks = {}) {
  session.env ||= {};
  session.aliases ||= {};
  if (session.lastExit === undefined) session.lastExit = 0;

  let entries;
  try {
    entries = parseScript(source);
  } catch (err) {
    session.lastExit = 1;
    return { output: err.message, exitCode: 1, kind: 'error', cleared: false, asyncPromise: null };
  }
  if (!entries.length) {
    return { output: '', exitCode: session.lastExit, kind: '', cleared: false, asyncPromise: null };
  }

  let lastExit = session.lastExit;
  let lastKind = '';
  let cleared = false;
  let asyncPromise = null;
  const outputs = [];

  for (const entry of entries) {
    if (entry.op === 'and' && lastExit !== 0) continue;
    if (entry.op === 'or' && lastExit === 0) continue;

    const baseEnv = {
      USER: session.user || 'guest',
      HOME: '/home/guest',
      PWD: safePath(fs, session.cwd),
      SHELL: 'krsh 2.0',
      VERSION: hostHooks.__version || '6.0.0',
      ...session.env,
      '?': String(lastExit),
    };

    try {
      let stageOut = '';
      let stageKind = '';
      let stageCleared = false;
      let stageAsync = null;

      // Expand single-level aliases on the first stage (supporting aliased pipes safely with recursion guard).
      const expandedStages = [];
      for (let sIdx = 0; sIdx < entry.pipeline.stages.length; sIdx++) {
        const rawStage = entry.pipeline.stages[sIdx];
        const varExpanded = expandVars(rawStage, baseEnv);
        const aliasApplied = expandAlias(varExpanded, session.aliases, new Set());
        if (aliasApplied !== varExpanded && aliasApplied.includes('|')) {
          const parsedAlias = parseScript(aliasApplied);
          if (parsedAlias.length === 1 && parsedAlias[0].pipeline.stages.length > 0) {
            expandedStages.push(...parsedAlias[0].pipeline.stages);
            continue;
          }
        }
        expandedStages.push(aliasApplied);
      }

      for (let sIdx = 0; sIdx < expandedStages.length; sIdx++) {
        const stageText = expandedStages[sIdx];
        const stdin = sIdx === 0 ? null : stageOut;
        const tokens = tokenize(stageText);
        if (!tokens.length) continue;
        const cmd = tokens[0].toLowerCase();
        const args = tokens.slice(1);

        const hook = !cmd.startsWith('__') && Object.prototype.hasOwnProperty.call(hostHooks, cmd) ? hostHooks[cmd] : null;
        if (typeof hook === 'function') {
          const res = hook(args, { stdin, raw: stageText, env: baseEnv, session, fs, pipeline: entry.pipeline });
          if (res && typeof res.then === 'function') {
            stageAsync = res;
            stageOut = '';
            continue;
          }
          if (isObjectResult(res)) {
            if (res.cleared) stageCleared = true;
            if (res.asyncPromise) stageAsync = res.asyncPromise;
            stageOut = res.output !== undefined ? String(res.output) : '';
            stageKind = res.kind || '';
            if (res.exitCode && res.exitCode !== 0) {
              throw new Error(stageOut || `Команда завершилась с кодом ${res.exitCode}`);
            }
          } else if (cmd === 'clear') {
            stageCleared = true;
            stageOut = '';
          } else {
            stageOut = res !== undefined && res !== null ? String(res) : '';
          }
          continue;
        }

        const shellOut = shellCommand(fs, session, stageText, { stdin, env: baseEnv, aliases: session.aliases });
        if (shellOut === undefined) {
          throw new Error('Команда не найдена: ' + tokens[0] + '. Введите help.');
        }
        baseEnv.PWD = safePath(fs, session.cwd);
        stageOut = shellOut;
      }

      if (entry.pipeline.redirect && !stageAsync) {
        const target = expandVars(entry.pipeline.redirect.target, baseEnv);
        const mode = entry.pipeline.redirect.mode;
        const payload = stageOut + (stageOut && !stageOut.endsWith('\n') ? '\n' : '');
        const written = fs.write(pathRef(target), payload, { cwd: session.cwd || 'home', append: mode === '>>' });
        stageOut = 'Записано: ' + fs.path(written.id);
      }

      if (stageCleared) {
        outputs.length = 0;
        cleared = true;
      }
      if (stageAsync) asyncPromise = stageAsync;
      if (stageOut) outputs.push(stageOut);
      lastExit = 0;
      lastKind = stageKind;
    } catch (err) {
      lastExit = 1;
      lastKind = 'error';
      outputs.push(err.message || 'Ошибка выполнения');
    }
  }

  session.lastExit = lastExit;
  return {
    output: outputs.join('\n'),
    exitCode: lastExit,
    kind: lastExit !== 0 ? 'error' : lastKind,
    cleared,
    asyncPromise,
  };
}

function commonPrefix(items) {
  if (!items.length) return '';
  let prefix = items[0];
  for (let i = 1; i < items.length; i++) {
    let j = 0;
    while (j < prefix.length && j < items[i].length && prefix[j] === items[i][j]) j++;
    prefix = prefix.slice(0, j);
    if (!prefix) break;
  }
  return prefix;
}

function quoteIfNeeded(name) {
  return /\s/.test(name) ? `"${name}"` : name;
}

function listFsCandidates(fs, cwd, rawToken) {
  const token = rawToken || '';
  const slashAt = token.lastIndexOf('/');
  let dirPart = '';
  let namePart = token;
  if (slashAt >= 0) {
    dirPart = token.slice(0, slashAt + 1);
    namePart = token.slice(slashAt + 1);
  }
  let targetRef = cwd || 'home';
  if (dirPart) {
    const cleanDir = dirPart.length > 1 ? dirPart.slice(0, -1) : dirPart;
    targetRef = cleanDir.startsWith('/') || cleanDir.startsWith('~') ? cleanDir : pathRef(cleanDir);
  }
  let items;
  try {
    items = fs.list(targetRef, cwd || 'home');
  } catch {
    return [];
  }
  const needle = foldRu(namePart);
  return items
    .filter(item => !needle || foldRu(item.name).startsWith(needle))
    .map(item => dirPart + item.name + (item.type === 'folder' ? '/' : ''))
    .sort((a, b) => a.localeCompare(b, 'ru'));
}

export function completeInput(value, fs, session = {}, appNames = []) {
  const raw = String(value ?? '');
  // Locate the boundary of the active command segment (after |, ;, &&, ||).
  let segStart = 0, quote = '';
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (c === '\\' && quote !== "'" && i + 1 < raw.length) { i++; continue; }
    if (quote) { if (c === quote) quote = ''; continue; }
    if (c === '"' || c === "'") { quote = c; continue; }
    if (c === ';' || c === '|') {
      if (raw[i + 1] === '|') i++;
      segStart = i + 1;
    } else if (c === '&' && raw[i + 1] === '&') {
      i++;
      segStart = i + 1;
    }
  }

  const segPrefix = raw.slice(0, segStart);
  const seg = raw.slice(segStart);
  const leadSpace = seg.match(/^\s*/)?.[0] || '';
  const body = seg.slice(leadSpace.length);

  // Locate current token (supporting an opening quote for spaced paths).
  let tokStart = 0, tokQuote = '';
  quote = '';
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === '\\' && quote !== "'" && i + 1 < body.length) { i++; continue; }
    if (quote) {
      if (c === quote) quote = '';
      continue;
    }
    if (c === '"' || c === "'") {
      quote = c;
      tokStart = i;
      tokQuote = c;
      continue;
    }
    if (/\s/.test(c)) {
      tokStart = i + 1;
      tokQuote = '';
    }
  }

  const beforeTok = body.slice(0, tokStart);
  const rawTok = body.slice(tokStart);
  const unquoted = tokQuote && rawTok.startsWith(tokQuote) ? rawTok.slice(1) : rawTok;
  const isFirstWord = beforeTok.trim().length === 0;

  let candidates = [];
  if (isFirstWord) {
    const allCmds = new Set(COMMANDS_META.map(c => c.name));
    Object.keys(session?.aliases || {}).forEach(k => allCmds.add(k));
    const needle = foldRu(unquoted);
    candidates = [...allCmds].filter(name => !needle || foldRu(name).startsWith(needle)).sort((a, b) => a.localeCompare(b, 'ru'));
  } else {
    const firstCmd = beforeTok.trim().split(/\s+/)[0]?.toLowerCase();
    const argCount = beforeTok.trim().split(/\s+/).length - 1;
    if (firstCmd === 'open' && argCount === 0) {
      const needle = foldRu(unquoted);
      const matchedApps = (appNames || []).filter(n => !needle || foldRu(n).startsWith(needle));
      const matchedFiles = fs ? listFsCandidates(fs, session?.cwd || 'home', unquoted) : [];
      candidates = [...new Set([...matchedApps, ...matchedFiles])];
    } else if (fs) {
      candidates = listFsCandidates(fs, session?.cwd || 'home', unquoted);
    }
  }

  if (!candidates.length) {
    return { completed: raw, suggestions: [] };
  }

  const prefix = segPrefix + leadSpace + beforeTok;
  if (candidates.length === 1) {
    const only = candidates[0];
    const formatted = isFirstWord ? only : quoteIfNeeded(only);
    return { completed: prefix + formatted, suggestions: [only] };
  }

  const lcp = commonPrefix(candidates);
  const completedTok = lcp.length > unquoted.length
    ? (isFirstWord ? lcp : (/\s/.test(lcp) || tokQuote ? `"${lcp}` : lcp))
    : rawTok;
  return { completed: prefix + completedTok, suggestions: candidates };
}

export function formatNeofetch({ label = '7.8.0', codename = 'How Welcome is Your Love', filesCount = 0, cwdPath = '~', os = 'KarrentaOS Desktop', cpuCores = 0, ramText = '—' } = {}) {
  const designName = 'Мозаика 7.8';
  const rows = [
    ['OS', `KarrentaOS ${label} (${codename})`],
    ['Студия', 'Karrenta Nova Studios (Минск)'],
    ['Shell', 'krsh 2.0 (Терминал 2.0)'],
    ['Тема', designName],
    ['Среда', os],
    ['Ядра', cpuCores ? `${cpuCores}` : '—'],
    ['RAM', ramText],
    ['KNFS', `${filesCount} объектов`],
    ['Путь', cwdPath],
  ];
  const art = [
    '  ╔════════════╗',
    '  ║  ██  ███   ║',
    '  ║  ██ ██     ║',
    '  ║  ████      ║',
    '  ║  ██ ██  ●  ║',
    '  ║  ██  ███   ║',
    '  ╚════════════╝',
    '   karrenta.os  ',
  ];
  return art.map((line, i) => {
    const pair = rows[i];
    return pair ? `${line}   ${pair[0].padEnd(6)} : ${pair[1]}` : line;
  }).join('\n');
}

function miniBar(pct, width = 10) {
  const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
  const filled = Math.round((clamped / 100) * width);
  return '█'.repeat(filled) + '░'.repeat(width - filled);
}

function formatBytesShort(bytes) {
  const b = Number(bytes) || 0;
  if (b <= 0) return '—';
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} КБ`;
  if (b < 1024 ** 3) return `${(b / (1024 * 1024)).toFixed(1)} МБ`;
  return `${(b / (1024 ** 3)).toFixed(2)} ГБ`;
}

function formatUptimeShort(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}ч ${m}м ${r}с`;
  if (m > 0) return `${m}м ${r}с`;
  return `${r}с`;
}

export function formatSysinfo(telSnap) {
  if (!telSnap) {
    return 'Телеметрия недоступна';
  }
  const srv = telSnap.server || {};
  const cur = srv.current || null;
  const http = srv.http || {};
  const cli = telSnap.client || {};
  const lines = [];
  lines.push(srv.connected ? '● Rust-сервер подключён' : '○ Клиентский режим (без Rust-сервера)');
  if (cur) {
    const cpuPct = Number(cur.cpuPct) || 0;
    const memPct = Number(cur.memPct) || 0;
    lines.push(`CPU      [${miniBar(cpuPct, 14)}] ${cpuPct.toFixed(1)}%${srv.cpuCores ? ` (${srv.cpuCores} ядер)` : ''}`);
    if (cur.memTotal > 0) {
      lines.push(`RAM      [${miniBar(memPct, 14)}] ${memPct.toFixed(0)}% · ${formatBytesShort(cur.memUsed)} / ${formatBytesShort(cur.memTotal)}`);
    }
    if (cur.serverRssBytes > 0) {
      lines.push(`Rust RSS ${formatBytesShort(cur.serverRssBytes)}`);
    }
  } else {
    lines.push('CPU      — (нет данных сервера)');
    lines.push('RAM      — (нет данных сервера)');
  }
  if (srv.connected) {
    lines.push(`HTTP     ${(Number(http.rps) || 0).toFixed(1)} rps · Latency ${(Number(http.avgLatencyMs) || 0).toFixed(1)} мс · ${http.total || 0} запр.`);
    lines.push(`Uptime   ${formatUptimeShort(srv.uptimeSeconds)}`);
  }
  const heapStr = cli.heapUsed > 0 ? ` · JS Heap ${formatBytesShort(cli.heapUsed)}` : '';
  lines.push(`UI       ${cli.fps || 0} FPS${heapStr}`);

  const cores = Array.isArray(cur?.cores) ? cur.cores : [];
  if (cores.length) {
    lines.push('Ядра:');
    const rows = [];
    for (let i = 0; i < Math.min(cores.length, 16); i += 2) {
      const a = Number(cores[i]) || 0;
      const left = `  C${String(i).padStart(2, '0')} [${miniBar(a, 6)}] ${String(Math.round(a)).padStart(3)}%`;
      if (i + 1 < cores.length) {
        const b = Number(cores[i + 1]) || 0;
        const right = `   C${String(i + 1).padStart(2, '0')} [${miniBar(b, 6)}] ${String(Math.round(b)).padStart(3)}%`;
        rows.push(left + right);
      } else {
        rows.push(left);
      }
    }
    lines.push(...rows);
  }
  return lines.join('\n');
}
