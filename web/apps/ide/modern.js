// KarrentaOS 6.0 — Интерфейсы приложения «Студия кода» (IDE) для всех трёх оболочек:
// Мозаика (mos-ide), Контур (knt-ide) и AstraSky (air-ide).
import { esc, icon } from '../../ui/icons.js';
import {
  countLines,
  detectLang,
  extractSymbols,
  highlightCode,
  langBadge,
} from './engine.js';

function isDirEntry(entry) {
  return entry?.kind === 'dir' || entry?.type === 'dir' || entry?.type === 'folder' || Array.isArray(entry?.children);
}

function isExpanded(expanded, path) {
  if (!expanded) return false;
  if (expanded instanceof Set) return expanded.has(path);
  return Boolean(expanded[path]);
}

function renderTree(entries, state, activePath, depth = 0) {
  if (!Array.isArray(entries) || !entries.length) {
    return depth === 0 ? '<div class="ide-empty-side">Файлов пока нет</div>' : '';
  }
  return entries.map(entry => {
    const path = String(entry.path || entry.name || '');
    const name = String(entry.name || path.split('/').pop() || path);
    const pad = 10 + depth * 14;
    if (isDirEntry(entry)) {
      const open = isExpanded(state.expanded, path);
      return `<div class="ide-tree-node">
        <button type="button" class="ide-tree-row ide-tree-dir${open ? ' is-open' : ''}" data-action="ide-toggle-dir" data-id="${esc(path)}" style="padding-left:${pad}px" title="${esc(path)}">
          <span class="ide-tree-caret">${icon(open ? 'chevronDown' : 'chevron')}</span>
          <span class="ide-tree-ico">${icon('folder')}</span>
          <span class="ide-tree-name">${esc(name)}</span>
        </button>
        ${open ? `<div class="ide-tree-children">${renderTree(entry.children || [], state, activePath, depth + 1)}</div>` : ''}
      </div>`;
    }
    const lang = entry.lang || detectLang(path);
    const badge = langBadge(lang);
    const isActive = path === activePath;
    return `<button type="button" class="ide-tree-row ide-tree-file${isActive ? ' is-active' : ''}" data-action="ide-open-file" data-id="${esc(path)}" style="padding-left:${pad + 14}px" title="${esc(path)}">
      <span class="ide-lang-badge" style="--badge-color:${esc(badge.color)}">${esc(badge.label)}</span>
      <span class="ide-tree-name">${esc(name)}</span>
    </button>`;
  }).join('');
}

function renderSearchPane(state) {
  const results = Array.isArray(state.searchResults) ? state.searchResults : [];
  const query = state.searchQuery || '';
  const body = state.searchBusy
    ? '<div class="ide-empty-side">Поиск по проекту…</div>'
    : results.length
      ? results.map(hit => {
        const path = String(hit.path || '');
        const line = Number(hit.line || 1);
        const text = String(hit.text || hit.preview || hit.snippet || '').trim();
        return `<button type="button" class="ide-search-hit" data-action="ide-jump" data-id="${esc(`${path}:${line}`)}" title="${esc(path)}:${line}">
          <span class="ide-search-loc">${esc(path.split('/').pop() || path)}<em>:${line}</em></span>
          <span class="ide-search-line">${esc(text)}</span>
        </button>`;
      }).join('')
      : `<div class="ide-empty-side">${query ? 'Совпадений не найдено' : 'Введите строку для поиска'}</div>`;

  return `<div class="ide-search-pane">
    <div class="ide-search-bar">
      <input type="text" class="ide-search-input" data-field="ide-search" value="${esc(query)}" placeholder="Поиск в файлах…" aria-label="Поиск по проекту">
      <button type="button" class="ide-icon-btn" data-action="ide-search-go" title="Найти" aria-label="Найти">${icon('search')}</button>
    </div>
    <div class="ide-search-list">${body}</div>
  </div>`;
}

function renderOutlinePane(activeTab) {
  if (!activeTab) {
    return '<div class="ide-empty-side">Откройте файл, чтобы увидеть структуру</div>';
  }
  const symbols = extractSymbols(activeTab.content || '', activeTab.lang || detectLang(activeTab.path));
  if (!symbols.length) {
    return '<div class="ide-empty-side">Символы не найдены</div>';
  }
  return `<div class="ide-outline-list">${symbols.map(sym => `
    <button type="button" class="ide-outline-row" data-action="ide-jump" data-id="${esc(`${activeTab.path}:${sym.line}`)}" title="Перейти к строке ${sym.line}">
      <span class="ide-sym-kind is-${esc(sym.kind)}">${esc(sym.kind)}</span>
      <span class="ide-sym-name">${esc(sym.name)}</span>
      <span class="ide-sym-line">${sym.line}</span>
    </button>
  `).join('')}</div>`;
}

function renderGutter(lineCount, activeLine) {
  const nums = [];
  for (let i = 1; i <= lineCount; i++) {
    nums.push(`<div class="ide-ln${i === activeLine ? ' is-cur' : ''}">${i}</div>`);
  }
  return nums.join('');
}

function renderTabs(tabs, activeIdx) {
  if (!tabs.length) {
    return '<div class="ide-tabs-empty">Нет открытых вкладок</div>';
  }
  return tabs.map((tab, idx) => {
    const lang = tab.lang || detectLang(tab.path);
    const badge = langBadge(lang);
    const isActive = idx === activeIdx;
    return `<div class="ide-tab${isActive ? ' is-active' : ''}${tab.dirty ? ' is-dirty' : ''}" role="tab" aria-selected="${isActive ? 'true' : 'false'}">
      <button type="button" class="ide-tab-main" data-action="ide-tab" data-id="${idx}" title="${esc(tab.path)}">
        <span class="ide-lang-badge ide-lang-dot" style="--badge-color:${esc(badge.color)}">${esc(badge.label)}</span>
        <span class="ide-tab-name">${esc(tab.name)}</span>
        ${tab.dirty ? '<span class="ide-dirty-dot" title="Не сохранено"></span>' : ''}
      </button>
      <button type="button" class="ide-tab-close" data-action="ide-tab-close" data-id="${idx}" title="Закрыть вкладку" aria-label="Закрыть ${esc(tab.name)}">${icon('close')}</button>
    </div>`;
  }).join('');
}

function renderPanelBody(state) {
  const panelTab = state.panelTab || 'output';
  if (panelTab === 'problems') {
    const diags = Array.isArray(state.diagnostics) ? state.diagnostics : [];
    if (!diags.length) {
      return '<div class="ide-panel-empty">Проблем не обнаружено. Нажмите «Проверить» для диагностики.</div>';
    }
    const activePath = state.tabs?.[state.active]?.path || '';
    return `<div class="ide-problems-list">${diags.map(d => {
      const sev = String(d.severity || 'error').toLowerCase();
      const line = Number(d.line || 1);
      const col = Number(d.col || 1);
      const target = d.path || activePath;
      return `<button type="button" class="ide-problem-row is-${esc(sev)}" data-action="ide-jump" data-id="${esc(`${target}:${line}`)}">
        <span class="ide-problem-sev">${sev === 'warning' || sev === 'warn' ? 'WARN' : sev === 'info' ? 'INFO' : 'ERR'}</span>
        <span class="ide-problem-msg">${esc(d.message || '')}</span>
        <span class="ide-problem-loc">${d.source ? esc(d.source) + ' · ' : ''}${line}:${col}</span>
      </button>`;
    }).join('')}</div>`;
  }
  if (panelTab === 'preview') {
    const html = state.previewHtml || '<!doctype html><html lang="ru"><body style="font-family:sans-serif;padding:24px;color:#334155"><h3>Превью готово</h3><p>Откройте HTML-файл и нажмите «Запустить».</p></body></html>';
    return `<iframe class="ide-preview-frame" title="Предпросмотр HTML" sandbox="allow-scripts" referrerpolicy="no-referrer" srcdoc="${esc(html)}"></iframe>`;
  }
  const out = state.output || {};
  if (out.running) {
    return '<div class="ide-output-body"><span class="ide-out-meta">Выполняется…</span></div>';
  }
  const hasOutput = out.stdout || out.stderr || out.exitCode !== null && out.exitCode !== undefined || out.timedOut;
  if (!hasOutput) {
    return '<div class="ide-panel-empty">Нажмите «Запустить» (Ctrl+Enter / F5), чтобы выполнить текущий файл.</div>';
  }
  const metaParts = [];
  if (out.runner) metaParts.push(out.runner);
  if (out.path) metaParts.push(out.path);
  if (typeof out.durationMs === 'number') metaParts.push(`${out.durationMs} мс`);
  if (out.timedOut) metaParts.push('превышен таймаут');
  if (out.exitCode !== null && out.exitCode !== undefined) metaParts.push(`код ${out.exitCode}`);
  const ok = !out.timedOut && out.exitCode === 0;
  return `<div class="ide-output-body">
    <div class="ide-out-meta ${ok ? 'is-ok' : 'is-err'}">${esc(metaParts.join(' · '))}</div>
    ${out.stdout ? `<pre class="ide-out-pre ide-out-stdout">${esc(out.stdout)}</pre>` : ''}
    ${out.stderr ? `<pre class="ide-out-pre ide-out-stderr">${esc(out.stderr)}</pre>` : ''}
  </div>`;
}

function renderIdeShell(shellClass, state) {
  const tabs = Array.isArray(state.tabs) ? state.tabs : [];
  const activeIdx = typeof state.active === 'number' && state.active >= 0 && state.active < tabs.length ? state.active : 0;
  const activeTab = tabs[activeIdx] || null;
  const sideTab = state.sideTab || 'explorer';
  const panelOpen = state.panelOpen !== false;
  const panelTab = state.panelTab || 'output';
  const cursor = state.cursor || { line: 1, col: 1 };
  const lang = activeTab ? (activeTab.lang || detectLang(activeTab.path)) : 'text';
  const badge = langBadge(lang);
  const code = activeTab ? String(activeTab.content ?? '') : '';
  const lines = countLines(code);
  const highlighted = activeTab ? highlightCode(code, lang) + (code.endsWith('\n') ? ' ' : '') : '';
  const diagsCount = Array.isArray(state.diagnostics) ? state.diagnostics.length : 0;
  const offline = state.backend && state.backend.checked && !state.backend.available;
  const toolchains = state.backend?.toolchains && typeof state.backend.toolchains === 'object'
    ? Object.entries(state.backend.toolchains).filter(([, v]) => Boolean(v)).map(([k]) => k).join(', ')
    : '';

  const sideBody = sideTab === 'search'
    ? renderSearchPane(state)
    : sideTab === 'outline'
      ? renderOutlinePane(activeTab)
      : `<div class="ide-tree-scroll">${renderTree(state.tree || [], state, activeTab?.path || '')}</div>`;

  const editorArea = activeTab
    ? `<div class="ide-editor-wrap">
        <div class="ide-gutter" data-ide-gutter aria-hidden="true">${renderGutter(lines, cursor.line)}</div>
        <div class="ide-code-stack">
          <pre class="ide-highlight" data-ide-highlight aria-hidden="true"><code>${highlighted}</code></pre>
          <textarea class="ide-textarea" data-field="ide-editor" spellcheck="false" autocomplete="off" autocapitalize="off" autocorrect="off" wrap="off" aria-label="Редактор кода ${esc(activeTab.name)}">${esc(code)}</textarea>
        </div>
      </div>`
    : `<div class="ide-editor-empty">
        <div class="ide-empty-card">
          ${icon('code')}
          <h3>Студия кода</h3>
          <p>Выберите файл слева или создайте новый, чтобы начать разработку.</p>
          <button type="button" class="ide-btn ide-btn-run" data-action="ide-new-file">${icon('filePlus')}<span>Новый файл</span></button>
        </div>
      </div>`;

  return `<div class="${shellClass}" data-ide-root data-ide-lang="${esc(lang)}">
    <header class="ide-topbar">
      <div class="ide-brand">
        <span class="ide-brand-mark">${icon('code')}</span>
        <span class="ide-brand-title">Студия кода</span>
        ${offline ? '<span class="ide-env-pill is-offline">Офлайн</span>' : '<span class="ide-env-pill">Rust IDE</span>'}
      </div>
      <div class="ide-toolbar">
        <button type="button" class="ide-btn ide-btn-run" data-action="ide-run" title="Запустить (Ctrl+Enter / F5)"${activeTab ? '' : ' disabled'}>${icon('play')}<span>Запустить</span></button>
        <button type="button" class="ide-btn" data-action="ide-save" title="Сохранить (Ctrl+S)"${activeTab ? '' : ' disabled'}>${icon('save')}<span>Сохранить</span></button>
        <button type="button" class="ide-btn" data-action="ide-check" title="Проверить код"${activeTab ? '' : ' disabled'}>${icon('check')}<span>Проверить</span></button>
        <button type="button" class="ide-btn" data-action="ide-format" title="Форматировать (Shift+Alt+F)"${activeTab ? '' : ' disabled'}>${icon('sliders')}<span>Формат</span></button>
        <button type="button" class="ide-icon-btn" data-action="ide-panel-toggle" title="Показать или скрыть нижнюю панель" aria-label="Панель вывода">${icon('pane')}</button>
      </div>
    </header>

    <div class="ide-workspace">
      <aside class="ide-sidebar">
        <div class="ide-side-tabs" role="tablist" aria-label="Боковая панель">
          <button type="button" class="ide-side-tab${sideTab === 'explorer' ? ' is-active' : ''}" data-action="ide-side-tab" data-id="explorer" title="Файлы">${icon('folder')}<span>Файлы</span></button>
          <button type="button" class="ide-side-tab${sideTab === 'search' ? ' is-active' : ''}" data-action="ide-side-tab" data-id="search" title="Поиск">${icon('search')}<span>Поиск</span></button>
          <button type="button" class="ide-side-tab${sideTab === 'outline' ? ' is-active' : ''}" data-action="ide-side-tab" data-id="outline" title="Структура">${icon('list')}<span>Обзор</span></button>
        </div>
        <div class="ide-side-actions">
          <span class="ide-side-heading">${sideTab === 'search' ? 'Поиск' : sideTab === 'outline' ? 'Символы' : 'Проект'}</span>
          <div class="ide-side-btns">
            <button type="button" class="ide-icon-btn" data-action="ide-new-file" title="Новый файл" aria-label="Новый файл">${icon('filePlus')}</button>
            <button type="button" class="ide-icon-btn" data-action="ide-new-folder" title="Новая папка" aria-label="Новая папка">${icon('folderPlus')}</button>
            <button type="button" class="ide-icon-btn" data-action="ide-delete-file" title="Удалить активный файл" aria-label="Удалить файл"${activeTab ? '' : ' disabled'}>${icon('trash')}</button>
            <button type="button" class="ide-icon-btn" data-action="ide-refresh" title="Обновить дерево файлов" aria-label="Обновить">${icon('refresh')}</button>
          </div>
        </div>
        <div class="ide-side-body" data-ide-side-body>${sideBody}</div>
      </aside>

      <main class="ide-main">
        <div class="ide-tabbar" role="tablist" aria-label="Открытые файлы">${renderTabs(tabs, activeIdx)}</div>
        <section class="ide-editor-host">${editorArea}</section>

        <section class="ide-panel${panelOpen ? '' : ' is-collapsed'}" data-ide-panel>
          <div class="ide-panel-bar">
            <div class="ide-panel-tabs" role="tablist" aria-label="Нижняя панель">
              <button type="button" class="ide-panel-tab${panelTab === 'output' ? ' is-active' : ''}" data-action="ide-panel-tab" data-id="output">Вывод</button>
              <button type="button" class="ide-panel-tab${panelTab === 'problems' ? ' is-active' : ''}" data-action="ide-panel-tab" data-id="problems">Проблемы${diagsCount ? ` <span class="ide-count-pill">${diagsCount}</span>` : ''}</button>
              <button type="button" class="ide-panel-tab${panelTab === 'preview' ? ' is-active' : ''}" data-action="ide-panel-tab" data-id="preview">Превью</button>
            </div>
            <button type="button" class="ide-icon-btn" data-action="ide-panel-toggle" title="${panelOpen ? 'Свернуть панель' : 'Развернуть панель'}" aria-label="Переключить панель">${icon(panelOpen ? 'chevronDown' : 'chevronUp')}</button>
          </div>
          ${panelOpen ? `<div class="ide-panel-content" data-ide-panel-body>${renderPanelBody(state)}</div>` : ''}
        </section>
      </main>
    </div>

    <footer class="ide-statusbar">
      <div class="ide-status-left">
        <span class="ide-status-msg" data-ide-status>${esc(state.statusMsg || (offline ? 'Офлайн-режим' : 'Готово'))}</span>
        ${toolchains ? `<span class="ide-status-tools" title="Доступные инструменты">${esc(toolchains)}</span>` : ''}
      </div>
      <div class="ide-status-right">
        ${activeTab ? `<span class="ide-status-item" data-ide-dirty>${activeTab.dirty ? 'Изменён' : 'Сохранён'}</span>` : ''}
        <span class="ide-status-item" data-ide-cursor>Ln ${cursor.line}, Col ${cursor.col}</span>
        <span class="ide-status-item">UTF-8</span>
        <span class="ide-status-item ide-status-lang">${esc(badge.label)}</span>
      </div>
    </footer>
  </div>`;
}

export function renderIdeModern(design, state = {}) {
  const cls = design === 'material' ? 'knt-ide' : 'mos-ide';
  return renderIdeShell(cls, state);
}

export function renderIdeAstra(state = {}) {
  return renderIdeShell('air-ide', state);
}
