import { api, local, activeFiles } from '../shared.js';
import { esc, apps, icon } from '../../ui/icons.js';
import { pathRef } from '../../core/knfs.js';
import { runInSandbox, pythonWorker } from './sandbox.js';
import { COMMANDS_META, executePipeline, completeInput, formatNeofetch, formatSysinfo } from './engine.js';
import { openFile } from '../files/index.js';
import { calculate } from '../calculator.js';
import { release } from '../../core/release.js';
import { telemetrySnapshot } from '../../system/telemetry.js';
import { getSoulPhrase, fetchSoulQuote, petFrogMaster } from '../../core/soul.js';
import { renderTerminalModern, SCHEME_ORDER, SCHEME_LABELS } from './modern.js';

const MAX_LINES = 160;
const MIN_FONT = 11;
const MAX_FONT = 18;
const DEFAULT_FONT = 13;
const VALID_LANGS = new Set(['ru', 'en', 'be', 'be-latn', 'uk', 'es', 'tt', 'pl', 'la', 'ru-old']);
const bootedAt = Date.now();

function nowStamp() {
  try {
    return new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return '';
  }
}

function makeTab(cwd = 'home', initialLines = null) {
  return {
    lines: initialLines || [{ text: 'Karrenta Shell 2.0 · ' + release.label + '\nВведите help для списка команд или нажмите Tab для автодополнения.', kind: 'welcome', ts: nowStamp() }],
    history: [],
    cursor: 0,
    cwd,
    env: {},
    aliases: {},
    lastExit: 0,
  };
}

function ensureTerminalState() {
  const s = local.terminal;
  if (!s._v2) {
    const seed = makeTab(s.cwd || 'home', Array.isArray(s.lines) && s.lines.length ? s.lines : null);
    if (Array.isArray(s.history)) seed.history = s.history;
    if (typeof s.cursor === 'number') seed.cursor = s.cursor;
    if (s.env && typeof s.env === 'object') seed.env = s.env;
    if (s.aliases && typeof s.aliases === 'object') seed.aliases = s.aliases;
    if (typeof s.lastExit === 'number') seed.lastExit = s.lastExit;

    s.tabs = [seed];
    s.active = 0;
    s.fontSize = Number.isFinite(s.fontSize) ? Math.min(MAX_FONT, Math.max(MIN_FONT, s.fontSize)) : DEFAULT_FONT;
    s.scheme = SCHEME_ORDER.includes(s.scheme) ? s.scheme : 'night';
    s.searchOpen = Boolean(s.searchOpen);
    s.searchQuery = String(s.searchQuery || '');
    s.suggestions = Array.isArray(s.suggestions) ? s.suggestions : [];

    // Proxy active tab fields onto local.terminal so legacy code/tests stay 100% compatible.
    const tabProp = key => ({
      enumerable: true,
      configurable: true,
      get() { return s.tabs[s.active][key]; },
      set(val) { s.tabs[s.active][key] = val; },
    });
    for (const key of ['lines', 'cwd', 'history', 'cursor', 'env', 'aliases', 'lastExit']) {
      Object.defineProperty(s, key, tabProp(key));
    }
    Object.defineProperty(s, '_v2', { value: true, enumerable: false });
  }
  if (!Array.isArray(s.tabs) || !s.tabs.length) {
    s.tabs = [makeTab('home')];
    s.active = 0;
  }
  if (s.active < 0 || s.active >= s.tabs.length) s.active = 0;
  return s;
}

function shortCwd(id) {
  let target = id || 'home';
  try { api.fs.get(target); } catch { target = 'home'; }
  try { return api.fs.path(target).replace('/home/guest', '~') || '~'; } catch { return '~'; }
}

function tabTitle(tab) {
  const full = shortCwd(tab.cwd);
  if (full === '~') return '~';
  const parts = full.split('/').filter(Boolean);
  return parts[parts.length - 1] || '~';
}

function terminalCwd() {
  const s = ensureTerminalState();
  try { api.fs.get(s.cwd); } catch { s.cwd = 'home'; }
  return s.cwd;
}

function getTelemetrySnap() {
  try {
    if (typeof api?.telemetry?.snapshot === 'function') return api.telemetry.snapshot();
    return telemetrySnapshot(api);
  } catch {
    return null;
  }
}

function formatDuration(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const parts = [];
  if (d) parts.push(`${d}д`);
  if (h) parts.push(`${h}ч`);
  if (m) parts.push(`${m}м`);
  parts.push(`${r}с`);
  return parts.join(' ');
}

function formatHelp(cmdName) {
  if (cmdName) {
    const target = cmdName.toLowerCase();
    const meta = COMMANDS_META.find(c => c.name === target);
    if (!meta) return `Справка не найдена для: ${cmdName}`;
    return `${meta.name} — ${meta.desc}\nИспользование: ${meta.usage}`;
  }
  const groups = [
    ['fs', 'Файлы KNFS'],
    ['text', 'Текст и конвейеры (|)'],
    ['shell', 'Оболочка (;, &&, ||, >, >>)'],
    ['sys', 'Система'],
  ];
  const lines = [`Karrenta Shell 2.0 · ${api.fs.path(terminalCwd())}`, ''];
  for (const [id, title] of groups) {
    const items = COMMANDS_META.filter(c => c.group === id);
    lines.push(`[${title}]`);
    for (const c of items) lines.push(`  ${c.usage.padEnd(34)} ${c.desc}`);
    lines.push('');
  }
  lines.push('Советы: Tab — автодополнение · ↑/↓ — история · Ctrl+L — очистить · Ctrl+F — поиск · $VAR и "$VAR" расширяются.');
  return lines.join('\n');
}

function formatBanner(text) {
  const content = String(text || 'KarrentaOS').slice(0, 60);
  const pad = ' '.repeat(2);
  const line = '═'.repeat(content.length + 4);
  return `╔${line}╗\n║${pad}${content}${pad}║\n╚${line}╝`;
}

function renderAstroTerminal(s, cwdPath) {
  const q = (s.searchQuery || '').trim().toLocaleLowerCase('ru-RU');
  let matches = 0;
  const linesHtml = s.lines.map(line => {
    const text = String(line.text ?? '');
    const hit = Boolean(q) && text.toLocaleLowerCase('ru-RU').includes(q);
    if (hit) matches++;
    const exitChip = line.kind === 'command' && typeof line.exitCode === 'number'
      ? `<span class="term-exit ${line.exitCode === 0 ? 'ok' : 'err'}">${line.exitCode}</span>`
      : '';
    return `<div class="terminal-line ${esc(line.kind || '')}${hit ? ' is-match' : ''}">${exitChip}${esc(text)}</div>`;
  }).join('');

  const tabsHtml = s.tabs.map((t, i) => `<div class="term-tab${i === s.active ? ' is-active' : ''}"><button type="button" data-action="terminal-tab-switch" data-id="${i}">${esc(tabTitle(t))}</button>${s.tabs.length > 1 ? `<button type="button" data-action="terminal-tab-close" data-id="${i}" aria-label="Закрыть вкладку">×</button>` : ''}</div>`).join('');
  const suggestHtml = s.suggestions?.length
    ? `<div class="term-suggest">${s.suggestions.slice(0, 12).map(sg => `<button type="button" data-action="terminal-complete" data-id="${esc(sg)}">${esc(sg)}</button>`).join('')}</div>`
    : '';
  const searchBar = s.searchOpen
    ? `<div class="term-search"><input data-field="terminal-search" value="${esc(s.searchQuery || '')}" placeholder="Поиск по выводу…"><span data-term-search-count>${q ? `${matches} совп.` : ''}</span><button type="button" data-action="terminal-search-toggle" aria-label="Закрыть поиск">×</button></div>`
    : '';

  return `<div class="terminal-layout" data-term-scheme="${esc(s.scheme)}" style="--term-size:${s.fontSize}px">
    <div class="term-tabs">${tabsHtml}<button type="button" data-action="terminal-tab-new" aria-label="Новая вкладка">${icon('plus')}</button></div>
    ${searchBar}
    <div class="terminal-output" aria-live="polite">${linesHtml}</div>
    ${suggestHtml}
    <form class="terminal-prompt" data-form="terminal"><span>guest@karrenta</span><span class="terminal-path">${esc(cwdPath)}</span><span class="${s.lastExit ? 'is-err' : 'is-ok'}">❯</span><input name="command" aria-label="Команда терминала" autocomplete="off" spellcheck="false"></form>
  </div>`;
}

export function renderTerminal() {
  const s = ensureTerminalState();
  const cwdPath = shortCwd(terminalCwd());
  return renderTerminalModern('mosaic', {
    lines: s.lines,
    cwdPath,
    tabs: s.tabs.map((t, i) => ({ index: i, title: tabTitle(t), cwd: shortCwd(t.cwd), active: i === s.active })),
    active: s.active,
    fontSize: s.fontSize,
    scheme: s.scheme,
    schemeLabel: SCHEME_LABELS[s.scheme] || 'Ночь',
    searchOpen: s.searchOpen,
    searchQuery: s.searchQuery,
    suggestions: s.suggestions,
    lastExit: s.lastExit,
  });
}

async function runSandboxTask(code, workerSource, timeoutMs) {
  const s = ensureTerminalState();
  const { output, error } = await runInSandbox(code, workerSource, timeoutMs);
  const text = output || '(нет вывода)';
  s.lastExit = error ? 1 : 0;
  s.lines.push({ text, kind: error ? 'error' : '', ts: nowStamp(), exitCode: s.lastExit });
  s.lines = s.lines.slice(-MAX_LINES);
  api.refresh('terminal');
  return text;
}

async function runTerminalFile(name) {
  const s = ensureTerminalState();
  if (!name) {
    const msg = 'Использование: run файл.js|файл.py';
    s.lastExit = 1;
    s.lines.push({ text: msg, kind: 'error', ts: nowStamp(), exitCode: 1 });
    s.lines = s.lines.slice(-MAX_LINES);
    api.refresh('terminal');
    return msg;
  }
  let target;
  try { target = api.fs.get(pathRef(name), s.cwd); } catch { /* Report below. */ }
  if (!target || target.type !== 'text') {
    const msg = 'Файл не найден: ' + name;
    s.lastExit = 1;
    s.lines.push({ text: msg, kind: 'error', ts: nowStamp(), exitCode: 1 });
    s.lines = s.lines.slice(-MAX_LINES);
    api.refresh('terminal');
    return msg;
  }
  if (!/\.(js|py)$/i.test(target.name)) {
    const msg = 'В песочнице запускаются только .js и .py файлы';
    s.lastExit = 1;
    s.lines.push({ text: msg, kind: 'error', ts: nowStamp(), exitCode: 1 });
    s.lines = s.lines.slice(-MAX_LINES);
    api.refresh('terminal');
    return msg;
  }
  return /\.py$/i.test(target.name)
    ? runSandboxTask(target.content, pythonWorker, 30000)
    : runSandboxTask(target.content, undefined, 3000);
}

function buildHostHooks(s) {
  return {
    __version: release.label,
    help: args => formatHelp(args[0]),
    open: args => {
      const name = args.join(' ');
      if (!name) throw new Error('Укажите приложение или путь');
      if (apps[name]) api.open(name);
      else openFile(api.fs.get(pathRef(name), s.cwd).id);
      return 'Открыто: ' + name;
    },
    calc: args => {
      if (!args.length) throw new Error('Использование: calc <выражение>');
      return String(calculate(args.join(' ')));
    },
    clear: () => ({ output: '', exitCode: 0, cleared: true }),
    theme: () => {
      api.state.settings.theme = api.state.settings.dark ? 'light' : 'dark';
      api.persist();
      api.applySettings();
      return 'Оформление изменено: ' + api.state.settings.theme;
    },
    date: () => new Date().toLocaleString('ru-RU', { timeZone: api.state.settings.clockZone || 'Europe/Minsk' }),
    whoami: () => `${api.state.settings.name || 'Гость'} (guest)`,
    uptime: () => {
      const snap = getTelemetrySnap();
      const srvSec = snap?.server?.connected ? snap.server.uptimeSeconds : 0;
      const uiSec = (Date.now() - bootedAt) / 1000;
      return srvSec
        ? `Rust-сервер: ${formatDuration(srvSec)} · Интерфейс: ${formatDuration(uiSec)}`
        : `Сеанс: ${formatDuration(uiSec)} (локальный режим)`;
    },
    neofetch: () => {
      const snap = getTelemetrySnap();
      const cur = snap?.server?.current;
      const ramText = cur && cur.memTotal > 0
        ? `${(cur.memUsed / (1024 ** 3)).toFixed(1)} / ${(cur.memTotal / (1024 ** 3)).toFixed(1)} ГБ (${Math.round(cur.memPct)}%)`
        : '—';
      return formatNeofetch({
        label: release.label,
        codename: release.codename,
        design: 'mosaic',
        filesCount: activeFiles().length,
        cwdPath: shortCwd(s.cwd),
        os: snap?.server?.os || 'KarrentaOS Web',
        cpuCores: snap?.server?.cpuCores || (typeof navigator === 'object' ? navigator.hardwareConcurrency || 0 : 0),
        ramText,
      });
    },
    sysinfo: () => formatSysinfo(getTelemetrySnap()),
    love: () => [
      '  ███   ███',
      ' █████ █████   KARRENTA / 7.8',
      '  █████████    HOW WELCOME IS YOUR LOVE.',
      '    █████      Karrenta Nova Studios · Минск',
      '      █        Сделано с душой и честным Rust.',
    ].join('\n'),
    frog: async () => {
      const res = await petFrogMaster();
      return [
        '      ╭──🌱──╮',
        '    ╔═╧══════╧═╗   Лягушка-мастер',
        '    ║ ◉      ◉ ║   Поглаживаний: ' + res.pets + ' · ' + res.rank,
        '    ║   ────   ║   «' + res.quote + '»',
        '    ╚══════════╝   🔧 Гаечный ключ всегда наготове.',
      ].join('\n');
    },
    soul: async () => {
      const res = await fetchSoulQuote('terminal');
      return '♥ ' + (res?.phrase || getSoulPhrase('terminal'));
    },
    history: args => {
      if (args[0] === 'clear') {
        s.history = [];
        s.cursor = 0;
        return 'История очищена';
      }
      return s.history.map((item, i) => `${String(i + 1).padStart(3)}  ${item}`).join('\n') || '(история пуста)';
    },
    run: args => runTerminalFile(args[0]),
    eval: args => {
      const code = args.join(' ');
      if (!code) throw new Error('Использование: eval <js-код>');
      const wrapped = code.includes('console.') || code.includes(';') ? code : `console.log(${code})`;
      return runSandboxTask(wrapped, undefined, 3000);
    },
    banner: args => formatBanner(args.join(' ')),
    which: args => {
      const target = args[0]?.toLowerCase();
      if (!target) throw new Error('Использование: which <команда>');
      if (Object.prototype.hasOwnProperty.call(s.aliases || {}, args[0])) {
        return `${args[0]}: псевдоним → '${s.aliases[args[0]]}'`;
      }
      const meta = COMMANDS_META.find(c => c.name === target);
      if (meta) {
        const kind = meta.group === 'sys' ? 'системная команда' : 'встроенная команда KNFS';
        return `${meta.name}: ${kind} (${meta.usage})`;
      }
      throw new Error(`which: ${args[0]} не найдена`);
    },
  };
}

export function terminalRun(command) {
  const s = ensureTerminalState();
  const raw = String(command ?? '').trim();
  if (!raw) return '';
  terminalCwd();

  s.suggestions = [];
  s.history.push(raw);
  s.cursor = s.history.length;
  const cmdLine = { text: api.fs.path(s.cwd) + ' ❯ ' + raw, kind: 'command', ts: nowStamp(), exitCode: 0 };
  s.lines.push(cmdLine);

  const result = raw === 'kos --history'
    ? { output: release.history.map(r => `${r.date}  ${r.version}  ${r.changes[0].slice(0, 100)}`).join('\n'), exitCode: 0 }
    : executePipeline(api.fs, s, raw, buildHostHooks(s));
  cmdLine.exitCode = result.exitCode;

  if (result.asyncPromise) {
    s.lines = s.lines.slice(-MAX_LINES);
    api.refresh('terminal');
    return result.asyncPromise;
  }

  if (result.cleared) {
    s.lines = [];
  }
  if (result.output) {
    s.lines.push({
      text: result.output,
      kind: result.exitCode !== 0 ? 'error' : result.kind || '',
      ts: nowStamp(),
      exitCode: result.exitCode,
    });
  }
  s.lines = s.lines.slice(-MAX_LINES);
  api.refresh('terminal');
  if (result.exitCode !== 0) throw new Error(result.output || 'Ошибка выполнения');
  return result.output;
}

function updateSearchDom(root, query) {
  if (!root) return;
  const q = String(query || '').trim().toLocaleLowerCase('ru-RU');
  let matches = 0;
  root.querySelectorAll('.terminal-output .terminal-line').forEach(el => {
    const hit = Boolean(q) && el.textContent.toLocaleLowerCase('ru-RU').includes(q);
    el.classList.toggle('is-match', hit);
    if (hit) matches++;
  });
  const count = root.querySelector('[data-term-search-count]');
  if (count) count.textContent = q ? `${matches} совп.` : '';
}

function applySuggestion(root, suggestion) {
  const s = ensureTerminalState();
  const input = root?.querySelector('input[name="command"]');
  if (input) {
    const val = input.value;
    let tokStart = 0, quote = '';
    for (let i = 0; i < val.length; i++) {
      const c = val[i];
      if (c === '\\' && quote !== "'" && i + 1 < val.length) { i++; continue; }
      if (quote) { if (c === quote) quote = ''; continue; }
      if (c === '"' || c === "'") { quote = c; tokStart = i; continue; }
      if (/\s/.test(c) || c === '|' || c === ';') tokStart = i + 1;
    }
    const formatted = /\s/.test(suggestion) ? `"${suggestion}"` : suggestion;
    input.value = val.slice(0, tokStart) + formatted;
    input.focus({ preventScroll: true });
    input.setSelectionRange(input.value.length, input.value.length);
  }
  s.suggestions = [];
  api.refresh('terminal');
}

export function terminalClick(action, key, root) {
  const s = ensureTerminalState();
  switch (action) {
    case 'terminal-quick':
      terminalRun(key);
      return true;
    case 'terminal-tab-new':
      s.tabs.push(makeTab(terminalCwd()));
      s.active = s.tabs.length - 1;
      s.suggestions = [];
      api.refresh('terminal');
      root?.querySelector('input[name="command"]')?.focus({ preventScroll: true });
      return true;
    case 'terminal-tab-switch': {
      const idx = Number(key);
      if (Number.isInteger(idx) && idx >= 0 && idx < s.tabs.length) {
        s.active = idx;
        s.suggestions = [];
        api.refresh('terminal');
        root?.querySelector('input[name="command"]')?.focus({ preventScroll: true });
      }
      return true;
    }
    case 'terminal-tab-close': {
      if (s.tabs.length <= 1) return true;
      const idx = Number(key);
      if (Number.isInteger(idx) && idx >= 0 && idx < s.tabs.length) {
        s.tabs.splice(idx, 1);
        if (s.active >= s.tabs.length) s.active = s.tabs.length - 1;
        else if (s.active > idx) s.active--;
        s.suggestions = [];
        api.refresh('terminal');
      }
      return true;
    }
    case 'terminal-search-toggle':
      s.searchOpen = !s.searchOpen;
      if (!s.searchOpen) s.searchQuery = '';
      api.refresh('terminal');
      if (s.searchOpen) root?.querySelector('[data-field="terminal-search"]')?.focus({ preventScroll: true });
      else root?.querySelector('input[name="command"]')?.focus({ preventScroll: true });
      return true;
    case 'terminal-font': {
      const delta = Number(key);
      s.fontSize = delta === 0 ? DEFAULT_FONT : Math.min(MAX_FONT, Math.max(MIN_FONT, s.fontSize + delta));
      api.refresh('terminal');
      return true;
    }
    case 'terminal-scheme': {
      const idx = SCHEME_ORDER.indexOf(s.scheme);
      s.scheme = SCHEME_ORDER[(idx + 1) % SCHEME_ORDER.length];
      api.refresh('terminal');
      return true;
    }
    case 'terminal-copy': {
      const text = s.lines.map(l => l.text).join('\n');
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(text).then(
          () => api.toast?.('Вывод скопирован'),
          () => api.toast?.('Не удалось скопировать')
        );
      } else {
        api.toast?.('Буфер обмена недоступен');
      }
      return true;
    }
    case 'terminal-clear':
      s.lines = [];
      s.suggestions = [];
      api.refresh('terminal');
      root?.querySelector('input[name="command"]')?.focus({ preventScroll: true });
      return true;
    case 'terminal-complete':
      applySuggestion(root, String(key ?? ''));
      return true;
    default:
      return false;
  }
}

export function terminalInput(field, value, root) {
  const s = ensureTerminalState();
  if (field === 'terminal-search') {
    s.searchQuery = String(value ?? '');
    updateSearchDom(root, s.searchQuery);
    return true;
  }
  return false;
}

export function terminalKeydown(e, root) {
  const s = ensureTerminalState();
  const key = e.key;
  const mod = e.ctrlKey || e.metaKey;

  if (mod && key.toLowerCase() === 'l') {
    e.preventDefault();
    terminalClick('terminal-clear', '', root);
    return true;
  }
  if (mod && key.toLowerCase() === 'f') {
    e.preventDefault();
    terminalClick('terminal-search-toggle', '', root);
    return true;
  }
  if (key === 'Escape') {
    if (s.searchOpen) {
      e.preventDefault();
      terminalClick('terminal-search-toggle', '', root);
      return true;
    }
    if (s.suggestions?.length) {
      e.preventDefault();
      s.suggestions = [];
      api.refresh('terminal');
      return true;
    }
    return false;
  }

  if (e.target?.name !== 'command') return false;

  if (key === 'ArrowUp' || key === 'ArrowDown') {
    e.preventDefault();
    s.cursor = Math.max(0, Math.min(s.history.length, s.cursor + (key === 'ArrowUp' ? -1 : 1)));
    e.target.value = s.history[s.cursor] || '';
    return true;
  }
  if (key === 'Tab') {
    e.preventDefault();
    const res = completeInput(e.target.value, api.fs, s, Object.keys(apps));
    e.target.value = res.completed;
    e.target.setSelectionRange(res.completed.length, res.completed.length);
    const nextSuggestions = res.suggestions.length > 1 ? res.suggestions : [];
    const changed = JSON.stringify(s.suggestions) !== JSON.stringify(nextSuggestions);
    s.suggestions = nextSuggestions;
    if (changed) {
      const saved = e.target.value;
      api.refresh('terminal');
      const nextInput = root?.querySelector('input[name="command"]');
      if (nextInput) {
        nextInput.value = saved;
        nextInput.focus({ preventScroll: true });
        nextInput.setSelectionRange(saved.length, saved.length);
      }
    }
    return true;
  }
  return false;
}
