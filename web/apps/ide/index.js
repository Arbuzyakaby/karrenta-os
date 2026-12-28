// KarrentaOS 6.0 — Контроллер приложения «Студия кода» (IDE).
// Подключается к Rust-бэкенду /ide/*, обеспечивает офлайн-фолбэк, живую подсветку
// без полной перерисовки окна и экспорт помощников для ИИ-агента.
import { api, ask, local } from '../shared.js';
import {
  autoIndentNewline,
  countLines,
  cursorLineCol,
  detectLang,
  extractSymbols,
  formatSimple,
  highlightCode,
  indentSelection,
} from './engine.js';
import { renderIdeAstra, renderIdeModern } from './modern.js';

const STARTER_FILES = {
  'hello-js/index.js': `// Привет из Студии кода KarrentaOS 6.0
function greet(name) {
  return \`Привет, \${name}! Готовы к разработке?\`;
}

const targets = ['KarrentaOS', 'Rust IDE', 'JavaScript'];
for (const item of targets) {
  console.log(greet(item));
}
`,
  'hello-rust/main.rs': `// Демонстрационный модуль на Rust
struct Greeting {
    target: String,
}

impl Greeting {
    fn render(&self) -> String {
        format!("Привет, {} из Rust!", self.target)
    }
}

fn main() {
    let g = Greeting { target: String::from("KarrentaOS") };
    println!("{}", g.render());
}
`,
  'hello-py/main.py': `# Пример скрипта на Python
class Counter:
    def __init__(self, start=0):
        self.value = start

    def inc(self):
        self.value += 1
        return self.value

def main():
    c = Counter(1)
    print(f"KarrentaOS Python готов: {c.inc()}")

if __name__ == "__main__":
    main()
`,
  'hello-web/index.html': `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <title>Демо KarrentaOS</title>
  <style>
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      font-family: system-ui, sans-serif;
      background: linear-gradient(135deg, #0f172a, #1d4ed8);
      color: #f8fafc;
    }
    .card {
      padding: 28px 36px;
      border-radius: 16px;
      background: rgba(255, 255, 255, 0.12);
      border: 1px solid rgba(255, 255, 255, 0.2);
      text-align: center;
    }
    button {
      margin-top: 14px;
      padding: 8px 18px;
      border: 0;
      border-radius: 999px;
      background: #10b981;
      color: #fff;
      font-weight: 600;
      cursor: pointer;
    }
  </style>
</head>
<body>
  <div class="card">
    <h1>Студия кода</h1>
    <p id="msg">Живое HTML-превью в песочнице</p>
    <button onclick="document.getElementById('msg').textContent = 'Работает! ' + new Date().toLocaleTimeString('ru-RU')">Проверить JS</button>
  </div>
</body>
</html>
`,
  'README.md': `# Студия кода KarrentaOS 6.0

Встроенная среда разработки с поддержкой JavaScript, TypeScript, Rust, Python, HTML, CSS, JSON и Markdown.

## Горячие клавиши
- **Ctrl+S / Cmd+S** — сохранить файл
- **Ctrl+Enter / F5** — запустить текущий файл
- **Shift+Alt+F** — форматировать код
- **Tab / Shift+Tab** — отступ / уменьшение отступа
`,
};

const STARTER_TREE = [
  {
    name: 'hello-js',
    path: 'hello-js',
    kind: 'dir',
    children: [{ name: 'index.js', path: 'hello-js/index.js', kind: 'file', lang: 'js' }],
  },
  {
    name: 'hello-rust',
    path: 'hello-rust',
    kind: 'dir',
    children: [{ name: 'main.rs', path: 'hello-rust/main.rs', kind: 'file', lang: 'rust' }],
  },
  {
    name: 'hello-py',
    path: 'hello-py',
    kind: 'dir',
    children: [{ name: 'main.py', path: 'hello-py/main.py', kind: 'file', lang: 'python' }],
  },
  {
    name: 'hello-web',
    path: 'hello-web',
    kind: 'dir',
    children: [{ name: 'index.html', path: 'hello-web/index.html', kind: 'file', lang: 'html' }],
  },
  { name: 'README.md', path: 'README.md', kind: 'file', lang: 'markdown' },
];

let activeRoot = null;
let loadPromise = null;
let pendingJumpLine = 0;

function ensureLocal() {
  local.ide ||= {
    backend: { checked: false, available: false, root: '', toolchains: {} },
    tree: [],
    expanded: { 'hello-js': true, 'hello-rust': true, 'hello-py': true, 'hello-web': true },
    tabs: [],
    active: 0,
    sideTab: 'explorer',
    panelOpen: true,
    panelTab: 'output',
    output: {
      runner: '',
      exitCode: null,
      stdout: '',
      stderr: '',
      durationMs: null,
      running: false,
      timedOut: false,
      path: '',
    },
    previewHtml: '',
    diagnostics: [],
    searchQuery: '',
    searchResults: [],
    searchBusy: false,
    cursor: { line: 1, col: 1 },
    statusMsg: 'Готово',
  };
  return local.ide;
}

function baseName(path) {
  const clean = String(path || '').replace(/\\/g, '/');
  return clean.split('/').pop() || clean;
}

function isDirEntry(entry) {
  return entry?.kind === 'dir' || entry?.type === 'dir' || entry?.type === 'folder' || Array.isArray(entry?.children);
}

function countTreeFiles(entries) {
  if (!Array.isArray(entries)) return 0;
  let total = 0;
  for (const e of entries) {
    if (isDirEntry(e)) total += countTreeFiles(e.children || []);
    else total++;
  }
  return total;
}

function expandStarterDirs(state, entries) {
  state.expanded ||= {};
  if (Array.isArray(entries)) {
    for (const e of entries) {
      if (isDirEntry(e) && e.path) {
        if (e.path.startsWith('hello-') || !(e.path in state.expanded)) {
          state.expanded[e.path] = true;
        }
      }
    }
  }
}

function getActiveTab(state = ensureLocal()) {
  if (!state.tabs.length) return null;
  if (state.active < 0 || state.active >= state.tabs.length) state.active = 0;
  return state.tabs[state.active] || null;
}

async function ideRequest(url, options = {}) {
  let res;
  try {
    res = await fetch(url, {
      cache: 'no-store',
      ...options,
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {}),
      },
    });
  } catch {
    throw new Error('Сервер /ide недоступен. Проверьте, что запущен Rust-сервер KarrentaOS.');
  }
  const text = await res.text();
  let data = null;
  if (text) {
    try { data = JSON.parse(text); } catch { data = { raw: text }; }
  }
  if (!res.ok) {
    const msg = data?.error || data?.message || `Ошибка сервера IDE (${res.status})`;
    throw new Error(msg);
  }
  return data ?? {};
}

// =====================================================================
// Публичные async-помощники для ИИ-агента и UI
// =====================================================================
export async function ideApiList() {
  return ideRequest('/ide/tree');
}

export async function ideApiRead(path) {
  if (!path) throw new Error('Не указан путь к файлу');
  return ideRequest(`/ide/file?path=${encodeURIComponent(path)}`);
}

export async function ideApiWrite(path, content) {
  if (!path) throw new Error('Не указан путь к файлу');
  return ideRequest('/ide/file', {
    method: 'POST',
    body: JSON.stringify({ path, content: String(content ?? '') }),
  });
}

export async function ideApiSearch(query) {
  const q = String(query ?? '').trim();
  if (!q) return { results: [] };
  return ideRequest(`/ide/search?q=${encodeURIComponent(q)}`);
}

export async function ideApiDiagnostics(path) {
  if (!path) throw new Error('Не указан путь к файлу');
  return ideRequest('/ide/diagnostics', {
    method: 'POST',
    body: JSON.stringify({ path }),
  });
}

export async function ideApiRun(path) {
  if (!path) throw new Error('Не указан путь к файлу');
  return ideRequest('/ide/run', {
    method: 'POST',
    body: JSON.stringify({ path }),
  });
}

async function ideApiMkdir(path) {
  return ideRequest('/ide/mkdir', {
    method: 'POST',
    body: JSON.stringify({ path }),
  });
}

async function ideApiDelete(path) {
  return ideRequest(`/ide/file?path=${encodeURIComponent(path)}`, {
    method: 'DELETE',
  });
}

// =====================================================================
// Жизненный цикл и рендер
// =====================================================================
export function initIde() {
  ensureLocal();
}

export function ideSummary() {
  const state = ensureLocal();
  const filesCount = countTreeFiles(state.tree);
  return 'Rust IDE · ' + (filesCount ? `${filesCount} файлов` : 'код');
}

export function renderIde() {
  const state = ensureLocal();
  const design = api?.state?.settings?.design;
  if (design === 'mosaic' || design === 'material') {
    return renderIdeModern(design, state);
  }
  return renderIdeAstra(state);
}

export function launchIde(params = {}) {
  const state = ensureLocal();
  if(typeof params.snippet==='string'){
    const name='snippet-'+Date.now()+'.js';
    state.tabs.push({path:name,name,lang:detectLang(name),content:params.snippet,savedContent:'',dirty:true});
    state.active=state.tabs.length-1;
  }
  if (params.path) {
    openFilePath(params.path, params.line || 0).catch(err => {
      api?.toast?.(err.message || 'Не удалось открыть файл');
    });
  }
}

export function cleanupIde() {
  activeRoot = null;
}

function findFilePathInTree(entries, wanted) {
  if (!Array.isArray(entries)) return '';
  for (const e of entries) {
    if (isDirEntry(e)) {
      const hit = findFilePathInTree(e.children || [], wanted);
      if (hit) return hit;
    } else if (e.path === wanted || e.name === wanted) {
      return e.path;
    }
  }
  return '';
}

function firstFileInTree(entries) {
  if (!Array.isArray(entries)) return '';
  for (const e of entries) {
    if (isDirEntry(e)) {
      const hit = firstFileInTree(e.children || []);
      if (hit) return hit;
    } else if (e.path) {
      return e.path;
    }
  }
  return '';
}

async function loadWorkspace(force = false) {
  const state = ensureLocal();
  if (loadPromise && !force) return loadPromise;

  loadPromise = (async () => {
    try {
      const [status, treeData] = await Promise.all([
        ideRequest('/ide/status'),
        ideApiList(),
      ]);
      const entries = Array.isArray(treeData) ? treeData : (treeData.entries || treeData.tree || []);
      state.backend = {
        checked: true,
        available: status.available !== false,
        root: status.root || '',
        toolchains: status.toolchains || {},
      };
      state.tree = entries;
      expandStarterDirs(state, entries);
      state.statusMsg = state.backend.root ? `Проект: ${state.backend.root}` : 'Подключено к /ide';
    } catch {
      state.backend = { checked: true, available: false, root: '', toolchains: {} };
      if (!state.tree.length) {
        state.tree = structuredClone(STARTER_TREE);
        expandStarterDirs(state, state.tree);
      }
      state.statusMsg = 'Офлайн-режим: сервер /ide недоступен';
    }

    if (!state.tabs.length) {
      const starter = findFilePathInTree(state.tree, 'hello-js/index.js') || firstFileInTree(state.tree);
      if (starter) {
        await openFilePath(starter, 0, true);
        return;
      }
    }
    api?.refresh?.('ide');
  })();

  try {
    await loadPromise;
  } finally {
    loadPromise = null;
  }
}

async function openFilePath(path, line = 0, skipRefreshOnErr = false) {
  const state = ensureLocal();
  const normalized = String(path || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized) return;

  const existingIdx = state.tabs.findIndex(t => t.path === normalized);
  if (existingIdx !== -1) {
    state.active = existingIdx;
    const tab = state.tabs[existingIdx];
    if (tab.lang === 'html') state.previewHtml = tab.content;
    if (line > 0) pendingJumpLine = line;
    api?.refresh?.('ide');
    if (pendingJumpLine && activeRoot) jumpToLineInEditor(activeRoot, pendingJumpLine);
    return;
  }

  let content = '';
  if (state.backend.available) {
    try {
      const data = await ideApiRead(normalized);
      content = typeof data.content === 'string' ? data.content : '';
    } catch (err) {
      if (STARTER_FILES[normalized] !== undefined) {
        content = STARTER_FILES[normalized];
      } else {
        if (!skipRefreshOnErr) api?.toast?.(err.message || 'Не удалось прочитать файл');
        state.statusMsg = err.message || 'Ошибка чтения файла';
        api?.refresh?.('ide');
        return;
      }
    }
  } else {
    content = STARTER_FILES[normalized] ?? '';
  }

  const lang = detectLang(normalized);
  state.tabs.push({
    path: normalized,
    name: baseName(normalized),
    lang,
    content,
    savedContent: content,
    dirty: false,
  });
  state.active = state.tabs.length - 1;
  state.cursor = { line: line > 0 ? line : 1, col: 1 };
  if (lang === 'html') state.previewHtml = content;
  if (line > 0) pendingJumpLine = line;
  state.statusMsg = `Открыт ${baseName(normalized)}`;
  api?.refresh?.('ide');
  if (pendingJumpLine && activeRoot) jumpToLineInEditor(activeRoot, pendingJumpLine);
}

// =====================================================================
// Живое обновление редактора без перерисовки окна
// =====================================================================
function setStatusText(root, msg) {
  const state = ensureLocal();
  state.statusMsg = msg;
  const el = root?.querySelector('[data-ide-status]');
  if (el) el.textContent = msg;
}

function updateGutterActiveLine(gutter, lineNo) {
  if (!gutter) return;
  const prev = gutter.querySelector('.ide-ln.is-cur');
  if (prev) prev.classList.remove('is-cur');
  const next = gutter.children[lineNo - 1];
  if (next) next.classList.add('is-cur');
}

function syncEditorLive(root, ta) {
  const state = ensureLocal();
  const tab = getActiveTab(state);
  if (!tab || !ta) return;

  const val = ta.value;
  tab.content = val;
  tab.dirty = tab.content !== tab.savedContent;
  if (tab.lang === 'html') state.previewHtml = val;

  const pre = root?.querySelector('[data-ide-highlight] code') || root?.querySelector('[data-ide-highlight]');
  if (pre) {
    pre.innerHTML = highlightCode(val, tab.lang) + (val.endsWith('\n') ? ' ' : '');
  }

  const gutter = root?.querySelector('[data-ide-gutter]');
  const lines = countLines(val);
  const cur = cursorLineCol(val, ta.selectionStart);
  state.cursor = cur;

  if (gutter) {
    if (gutter.children.length !== lines) {
      let html = '';
      for (let i = 1; i <= lines; i++) {
        html += `<div class="ide-ln${i === cur.line ? ' is-cur' : ''}">${i}</div>`;
      }
      gutter.innerHTML = html;
    } else {
      updateGutterActiveLine(gutter, cur.line);
    }
  }

  const curEl = root?.querySelector('[data-ide-cursor]');
  if (curEl) curEl.textContent = `Ln ${cur.line}, Col ${cur.col}`;

  const dirtyEl = root?.querySelector('[data-ide-dirty]');
  if (dirtyEl) dirtyEl.textContent = tab.dirty ? 'Изменён' : 'Сохранён';

  const tabEls = root?.querySelectorAll('.ide-tab');
  const activeTabEl = tabEls?.[state.active];
  if (activeTabEl) {
    activeTabEl.classList.toggle('is-dirty', tab.dirty);
    const mainBtn = activeTabEl.querySelector('.ide-tab-main');
    let dot = activeTabEl.querySelector('.ide-dirty-dot');
    if (tab.dirty && !dot && mainBtn) {
      dot = document.createElement('span');
      dot.className = 'ide-dirty-dot';
      dot.title = 'Не сохранено';
      mainBtn.appendChild(dot);
    } else if (!tab.dirty && dot) {
      dot.remove();
    }
  }

  syncScroll(root, ta);

  if (state.sideTab === 'outline') {
    const sideBody = root?.querySelector('[data-ide-side-body]');
    if (sideBody) {
      const syms = extractSymbols(val, tab.lang);
      sideBody.innerHTML = syms.length
        ? `<div class="ide-outline-list">${syms.map(s => `<button type="button" class="ide-outline-row" data-action="ide-jump" data-id="${s.line}" title="Перейти к строке ${s.line}"><span class="ide-sym-kind is-${s.kind}">${s.kind}</span><span class="ide-sym-name"></span><span class="ide-sym-line">${s.line}</span></button>`).join('')}</div>`
        : '<div class="ide-empty-side">Символы не найдены</div>';
      sideBody.querySelectorAll('.ide-sym-name').forEach((el, idx) => { el.textContent = syms[idx].name; });
    }
  }
}

function syncScroll(root, ta) {
  if (!root || !ta) return;
  const highlight = root.querySelector('[data-ide-highlight]');
  const gutter = root.querySelector('[data-ide-gutter]');
  if (highlight) {
    highlight.scrollTop = ta.scrollTop;
    highlight.scrollLeft = ta.scrollLeft;
  }
  if (gutter) {
    gutter.scrollTop = ta.scrollTop;
  }
}

function syncCursorOnly(root, ta) {
  const state = ensureLocal();
  const cur = cursorLineCol(ta.value, ta.selectionStart);
  state.cursor = cur;
  const curEl = root?.querySelector('[data-ide-cursor]');
  if (curEl) curEl.textContent = `Ln ${cur.line}, Col ${cur.col}`;
  updateGutterActiveLine(root?.querySelector('[data-ide-gutter]'), cur.line);
}

function jumpToLineInEditor(root, lineNo) {
  const ta = root?.querySelector('[data-field="ide-editor"]');
  if (!ta) return;
  pendingJumpLine = 0;
  const targetLine = Math.max(1, Number(lineNo) || 1);
  const lines = ta.value.split('\n');
  const clamped = Math.min(targetLine, lines.length);
  let pos = 0;
  for (let i = 0; i < clamped - 1; i++) pos += lines[i].length + 1;
  ta.focus({ preventScroll: true });
  ta.setSelectionRange(pos, pos);
  const lineHeight = 21.6;
  ta.scrollTop = Math.max(0, (clamped - 4) * lineHeight);
  syncCursorOnly(root, ta);
  syncScroll(root, ta);
}

export function bindIde(root) {
  activeRoot = root;
  const state = ensureLocal();

  if (!state.backend.checked && !loadPromise) {
    loadWorkspace(false);
  }

  const ta = root?.querySelector('[data-field="ide-editor"]');
  if (ta) {
    ta.onscroll = () => syncScroll(root, ta);
    ta.onclick = () => syncCursorOnly(root, ta);
    ta.onkeyup = e => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'].includes(e.key)) {
        syncCursorOnly(root, ta);
      }
    };
    if (pendingJumpLine > 0) {
      requestAnimationFrame(() => jumpToLineInEditor(root, pendingJumpLine));
    }
  }
}

// =====================================================================
// Действия над файлами
// =====================================================================
async function saveCurrentFile(root) {
  const state = ensureLocal();
  const tab = getActiveTab(state);
  if (!tab) return false;

  if (!state.backend.available) {
    tab.savedContent = tab.content;
    tab.dirty = false;
    STARTER_FILES[tab.path] = tab.content;
    setStatusText(root, `Сохранено локально (офлайн): ${tab.name}`);
    api?.refresh?.('ide');
    return true;
  }

  try {
    await ideApiWrite(tab.path, tab.content);
    tab.savedContent = tab.content;
    tab.dirty = false;
    setStatusText(root, `Сохранено: ${tab.name}`);
    api?.toast?.(`Файл ${tab.name} сохранён`);
    api?.refresh?.('ide');
    return true;
  } catch (err) {
    setStatusText(root, err.message || 'Ошибка сохранения');
    api?.toast?.(err.message || 'Не удалось сохранить файл');
    return false;
  }
}

async function runCurrentFile(root) {
  const state = ensureLocal();
  const tab = getActiveTab(state);
  if (!tab) return false;

  state.panelOpen = true;

  if (tab.lang === 'html') {
    state.previewHtml = tab.content;
    state.panelTab = 'preview';
    state.statusMsg = `Превью: ${tab.name}`;
    api?.refresh?.('ide');
    return true;
  }

  state.panelTab = 'output';
  if (!state.backend.available) {
    state.output = {
      runner: 'offline',
      exitCode: 1,
      stdout: '',
      stderr: 'Сервер /ide недоступен. Запуск кода доступен при запущенном Rust-сервере KarrentaOS.\nДля HTML-файлов превью работает прямо в офлайн-режиме.',
      durationMs: 0,
      running: false,
      timedOut: false,
      path: tab.path,
    };
    api?.refresh?.('ide');
    return true;
  }

  if (tab.dirty) {
    await saveCurrentFile(root);
  }

  state.output = {
    runner: tab.lang,
    exitCode: null,
    stdout: '',
    stderr: '',
    durationMs: null,
    running: true,
    timedOut: false,
    path: tab.path,
  };
  api?.refresh?.('ide');

  try {
    const res = await ideApiRun(tab.path);
    state.output = {
      runner: res.runner || tab.lang,
      exitCode: res.exitCode ?? res.exit_code ?? 0,
      stdout: String(res.stdout ?? ''),
      stderr: String(res.stderr ?? ''),
      durationMs: typeof res.durationMs === 'number'
        ? res.durationMs
        : typeof res.duration_ms === 'number'
          ? res.duration_ms
          : null,
      running: false,
      timedOut: Boolean(res.timedOut ?? res.timed_out),
      path: tab.path,
    };
    state.statusMsg = state.output.exitCode === 0 ? `Выполнено: ${tab.name}` : `Ошибка выполнения (код ${state.output.exitCode})`;
  } catch (err) {
    state.output = {
      runner: tab.lang,
      exitCode: 1,
      stdout: '',
      stderr: err.message || 'Не удалось запустить файл',
      durationMs: null,
      running: false,
      timedOut: false,
      path: tab.path,
    };
    state.statusMsg = 'Ошибка запуска';
  }
  api?.refresh?.('ide');
  return true;
}

async function checkCurrentFile(root) {
  const state = ensureLocal();
  const tab = getActiveTab(state);
  if (!tab) return false;

  state.panelOpen = true;
  state.panelTab = 'problems';

  if (!state.backend.available) {
    const diags = [];
    if (tab.lang === 'json') {
      try {
        JSON.parse(tab.content);
      } catch (err) {
        diags.push({ line: 1, col: 1, severity: 'error', message: err.message, source: 'json' });
      }
    } else {
      diags.push({ line: 1, col: 1, severity: 'info', message: 'Офлайн-режим: полная диагностика доступна через Rust-сервер /ide.', source: 'ide' });
    }
    state.diagnostics = diags;
    api?.refresh?.('ide');
    return true;
  }

  if (tab.dirty) await saveCurrentFile(root);
  try {
    const res = await ideApiDiagnostics(tab.path);
    const list = Array.isArray(res) ? res : (res.diagnostics || res.problems || []);
    state.diagnostics = list;
    state.statusMsg = list.length ? `Найдено проблем: ${list.length}` : `Проблем нет: ${tab.name}`;
  } catch (err) {
    state.diagnostics = [{ line: 1, col: 1, severity: 'error', message: err.message || 'Ошибка диагностики', source: 'ide' }];
  }
  api?.refresh?.('ide');
  return true;
}

function formatCurrentFile(root) {
  const state = ensureLocal();
  const tab = getActiveTab(state);
  if (!tab) return false;

  try {
    const formatted = formatSimple(tab.content, tab.lang);
    if (formatted !== tab.content) {
      tab.content = formatted;
      tab.dirty = tab.content !== tab.savedContent;
      if (tab.lang === 'html') state.previewHtml = formatted;
      const ta = root?.querySelector('[data-field="ide-editor"]');
      if (ta) {
        ta.value = formatted;
        syncEditorLive(root, ta);
      } else {
        api?.refresh?.('ide');
      }
      setStatusText(root, `Отформатировано: ${tab.name}`);
    } else {
      setStatusText(root, `Форматирование не требуется: ${tab.name}`);
    }
  } catch (err) {
    setStatusText(root, `Ошибка форматирования: ${err.message}`);
    api?.toast?.(`Ошибка форматирования: ${err.message}`);
  }
  return true;
}

async function runProjectSearch(root) {
  const state = ensureLocal();
  const q = String(state.searchQuery || '').trim();
  if (!q) {
    state.searchResults = [];
    api?.refresh?.('ide');
    return;
  }
  state.searchBusy = true;
  api?.refresh?.('ide');

  if (!state.backend.available) {
    const lower = q.toLowerCase();
    const hits = [];
    for (const [path, text] of Object.entries(STARTER_FILES)) {
      const lines = text.split('\n');
      lines.forEach((line, idx) => {
        if (line.toLowerCase().includes(lower)) {
          hits.push({ path, line: idx + 1, text: line.trim() });
        }
      });
    }
    state.searchResults = hits;
    state.searchBusy = false;
    api?.refresh?.('ide');
    return;
  }

  try {
    const res = await ideApiSearch(q);
    state.searchResults = Array.isArray(res) ? res : (res.results || res.matches || []);
  } catch (err) {
    state.searchResults = [];
    api?.toast?.(err.message || 'Ошибка поиска');
  } finally {
    state.searchBusy = false;
    api?.refresh?.('ide');
  }
}

function addLocalTreeFile(tree, path) {
  const parts = path.split('/').filter(Boolean);
  let level = tree;
  for (let i = 0; i < parts.length; i++) {
    const name = parts[i];
    const curPath = parts.slice(0, i + 1).join('/');
    if (i === parts.length - 1) {
      if (!level.some(e => e.path === curPath)) {
        level.push({ name, path: curPath, kind: 'file', lang: detectLang(curPath) });
      }
    } else {
      let dir = level.find(e => isDirEntry(e) && e.name === name);
      if (!dir) {
        dir = { name, path: curPath, kind: 'dir', children: [] };
        level.push(dir);
      }
      dir.children ||= [];
      level = dir.children;
    }
  }
}

function addLocalTreeFolder(tree, path) {
  const parts = path.split('/').filter(Boolean);
  let level = tree;
  for (let i = 0; i < parts.length; i++) {
    const name = parts[i];
    const curPath = parts.slice(0, i + 1).join('/');
    let dir = level.find(e => isDirEntry(e) && e.name === name);
    if (!dir) {
      dir = { name, path: curPath, kind: 'dir', children: [] };
      level.push(dir);
    }
    dir.children ||= [];
    level = dir.children;
  }
}

function removeLocalTreeEntry(tree, path) {
  for (let i = tree.length - 1; i >= 0; i--) {
    const e = tree[i];
    if (e.path === path) {
      tree.splice(i, 1);
      return true;
    }
    if (isDirEntry(e) && removeLocalTreeEntry(e.children || [], path)) return true;
  }
  return false;
}

// =====================================================================
// Обработчики событий KarrentaOS
// =====================================================================
export function ideClick(id, e, root, action, key) {
  if (!action || !action.startsWith('ide-')) return false;
  const state = ensureLocal();
  const targetRoot = root || activeRoot;

  if (action === 'ide-open-file') {
    openFilePath(key).catch(err => api?.toast?.(err.message));
    return true;
  }
  if (action === 'ide-tab') {
    const idx = Number(key);
    if (!Number.isNaN(idx) && idx >= 0 && idx < state.tabs.length) {
      state.active = idx;
      const tab = state.tabs[idx];
      if (tab.lang === 'html') state.previewHtml = tab.content;
      api?.refresh?.('ide');
    }
    return true;
  }
  if (action === 'ide-tab-close') {
    e?.stopPropagation?.();
    const idx = Number(key);
    if (!Number.isNaN(idx) && idx >= 0 && idx < state.tabs.length) {
      const tab = state.tabs[idx];
      if (tab.dirty && typeof confirm === 'function' && !confirm(`Закрыть «${tab.name}» без сохранения?`)) {
        return true;
      }
      state.tabs.splice(idx, 1);
      if (state.active >= state.tabs.length) state.active = Math.max(0, state.tabs.length - 1);
      api?.refresh?.('ide');
    }
    return true;
  }
  if (action === 'ide-toggle-dir') {
    state.expanded ||= {};
    state.expanded[key] = !state.expanded[key];
    api?.refresh?.('ide');
    return true;
  }
  if (action === 'ide-side-tab') {
    if (['explorer', 'search', 'outline'].includes(key)) {
      state.sideTab = key;
      api?.refresh?.('ide');
    }
    return true;
  }
  if (action === 'ide-panel-tab') {
    if (['output', 'problems', 'preview'].includes(key)) {
      state.panelTab = key;
      state.panelOpen = true;
      const tab = getActiveTab(state);
      if (key === 'preview' && tab?.lang === 'html') state.previewHtml = tab.content;
      api?.refresh?.('ide');
    }
    return true;
  }
  if (action === 'ide-panel-toggle') {
    state.panelOpen = !state.panelOpen;
    api?.refresh?.('ide');
    return true;
  }
  if (action === 'ide-save') {
    saveCurrentFile(targetRoot);
    return true;
  }
  if (action === 'ide-run') {
    runCurrentFile(targetRoot);
    return true;
  }
  if (action === 'ide-check') {
    checkCurrentFile(targetRoot);
    return true;
  }
  if (action === 'ide-format') {
    formatCurrentFile(targetRoot);
    return true;
  }
  if (action === 'ide-refresh') {
    loadWorkspace(true);
    return true;
  }
  if (action === 'ide-search-go') {
    runProjectSearch(targetRoot);
    return true;
  }
  if (action === 'ide-jump') {
    const raw = String(key || '');
    if (/^\d+$/.test(raw)) {
      jumpToLineInEditor(targetRoot, Number(raw));
    } else {
      const sep = raw.lastIndexOf(':');
      if (sep > 0) {
        const path = raw.slice(0, sep);
        const line = Number(raw.slice(sep + 1)) || 1;
        openFilePath(path, line).catch(err => api?.toast?.(err.message));
      }
    }
    return true;
  }
  if (action === 'ide-new-file') {
    const fallbackPath = 'hello-js/new-file.js';
    ask('ide', 'Новый файл', fallbackPath, async rawPath => {
      const clean = rawPath.replace(/\\/g, '/').replace(/^\/+/, '').trim();
      if (!clean) return;
      if (state.backend.available) {
        try {
          await ideApiWrite(clean, '');
          await loadWorkspace(true);
        } catch (err) {
          api?.toast?.(err.message || 'Не удалось создать файл');
          return;
        }
      } else {
        STARTER_FILES[clean] = '';
        addLocalTreeFile(state.tree, clean);
        const dir = clean.includes('/') ? clean.slice(0, clean.lastIndexOf('/')) : '';
        if (dir) state.expanded[dir] = true;
      }
      await openFilePath(clean);
    }, 'Создать');
    return true;
  }
  if (action === 'ide-new-folder') {
    ask('ide', 'Новая папка', 'new-project', async rawPath => {
      const clean = rawPath.replace(/\\/g, '/').replace(/^\/+/, '').trim();
      if (!clean) return;
      if (state.backend.available) {
        try {
          await ideApiMkdir(clean);
          await loadWorkspace(true);
        } catch (err) {
          api?.toast?.(err.message || 'Не удалось создать папку');
        }
      } else {
        addLocalTreeFolder(state.tree, clean);
        state.expanded[clean] = true;
        api?.refresh?.('ide');
      }
    }, 'Создать');
    return true;
  }
  if (action === 'ide-delete-file') {
    const tab = getActiveTab(state);
    const targetPath = key || tab?.path;
    if (!targetPath) return true;
    if (typeof confirm === 'function' && !confirm(`Удалить файл «${targetPath}»?`)) return true;

    (async () => {
      if (state.backend.available) {
        try {
          await ideApiDelete(targetPath);
          await loadWorkspace(true);
        } catch (err) {
          api?.toast?.(err.message || 'Не удалось удалить файл');
          return;
        }
      } else {
        delete STARTER_FILES[targetPath];
        removeLocalTreeEntry(state.tree, targetPath);
      }
      const idx = state.tabs.findIndex(t => t.path === targetPath);
      if (idx !== -1) {
        state.tabs.splice(idx, 1);
        if (state.active >= state.tabs.length) state.active = Math.max(0, state.tabs.length - 1);
      }
      setStatusText(targetRoot, `Удалён: ${baseName(targetPath)}`);
      api?.refresh?.('ide');
    })();
    return true;
  }
  return false;
}

export function ideInput(field, target, root) {
  if (field === 'ide-editor') {
    syncEditorLive(root || activeRoot, target);
    return true;
  }
  if (field === 'ide-search') {
    ensureLocal().searchQuery = target?.value ?? '';
    return true;
  }
  return false;
}

export function ideKeydown(e, root) {
  if (!e) return false;
  const targetRoot = root || activeRoot;
  const mod = e.ctrlKey || e.metaKey;
  const k = e.key;
  const target = e.target;

  if (target?.dataset?.field === 'ide-search' && k === 'Enter') {
    e.preventDefault();
    runProjectSearch(targetRoot);
    return true;
  }

  if (mod && (k === 's' || k === 'S' || k === 'ы' || k === 'Ы')) {
    e.preventDefault();
    saveCurrentFile(targetRoot);
    return true;
  }
  if ((mod && k === 'Enter') || k === 'F5') {
    e.preventDefault();
    runCurrentFile(targetRoot);
    return true;
  }
  if (e.shiftKey && e.altKey && (k === 'f' || k === 'F' || k === 'а' || k === 'А')) {
    e.preventDefault();
    formatCurrentFile(targetRoot);
    return true;
  }

  if (target?.dataset?.field === 'ide-editor') {
    if (k === 'Tab') {
      e.preventDefault();
      const res = indentSelection(target.value, target.selectionStart, target.selectionEnd, e.shiftKey);
      target.value = res.value;
      target.setSelectionRange(res.start, res.end);
      syncEditorLive(targetRoot, target);
      return true;
    }
    if (k === 'Enter' && !mod && !e.altKey && !e.shiftKey) {
      e.preventDefault();
      const val = target.value;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const base = start !== end ? val.slice(0, start) + val.slice(end) : val;
      const res = autoIndentNewline(base, start);
      target.value = res.value;
      target.setSelectionRange(res.pos, res.pos);
      syncEditorLive(targetRoot, target);
      return true;
    }
  }
  return false;
}
