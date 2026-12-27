import { esc, icon } from '../../ui/icons.js';

export const SCHEME_ORDER = Object.freeze(['night', 'emerald', 'amber', 'paper']);
export const SCHEME_LABELS = Object.freeze({
  night: 'Ночь',
  emerald: 'Матрица',
  amber: 'Янтарь',
  paper: 'Бумага',
});

const QUICK_CMDS = [
  ['ls -l', 'ls -l', 't0'],
  ['tree', 'tree', 't1'],
  ['sysinfo', 'sysinfo', 't2'],
  ['neofetch', 'neofetch', 't3'],
  ['help', 'help', 't4'],
  ['clear', 'clear', 't5'],
];

export function renderTerminalModern(design, state = {}) {
  const {
    lines = [],
    cwdPath = '~',
    tabs = [{ index: 0, title: cwdPath, cwd: cwdPath, active: true }],
    fontSize = 13,
    scheme = 'night',
    schemeLabel = SCHEME_LABELS[scheme] || 'Ночь',
    searchOpen = false,
    searchQuery = '',
    suggestions = [],
    lastExit = 0,
  } = state;

  const isMos = design === 'mosaic';
  const p = isMos ? 'mos-tm' : 'knt-tm';
  const rootCls = isMos ? 'mos-term' : 'knt-term';
  const safeScheme = SCHEME_ORDER.includes(scheme) ? scheme : 'night';
  const q = String(searchQuery || '').trim().toLocaleLowerCase('ru-RU');
  let matchCount = 0;

  const tabsHtml = tabs.map(t => {
    const closeBtn = tabs.length > 1
      ? `<button type="button" class="${p}-tab-x" data-action="terminal-tab-close" data-id="${t.index}" aria-label="Закрыть вкладку ${esc(t.title)}">${icon('close')}</button>`
      : '';
    return `<div class="${p}-tab${t.active ? ' is-active' : ''}" role="presentation">
      <button type="button" class="${p}-tab-btn" role="tab" aria-selected="${Boolean(t.active)}" data-action="terminal-tab-switch" data-id="${t.index}" title="${esc(t.cwd)}">
        ${icon('terminal')}<span>${esc(t.title)}</span>
      </button>${closeBtn}
    </div>`;
  }).join('');

  const quickBar = QUICK_CMDS.map(([cmd, label, tone]) =>
    `<button type="button" class="${p}-quick ${tone}" data-action="terminal-quick" data-id="${esc(cmd)}" aria-label="Выполнить ${esc(cmd)}">${esc(label)}</button>`
  ).join('');

  const output = lines.map(line => {
    const text = String(line.text ?? '');
    const hit = Boolean(q) && text.toLocaleLowerCase('ru-RU').includes(q);
    if (hit) matchCount++;
    const tsHtml = line.ts && line.kind === 'command'
      ? `<time class="${p}-ts">${esc(line.ts)}</time>`
      : '';
    const exitHtml = line.kind === 'command' && typeof line.exitCode === 'number'
      ? `<span class="${p}-exit ${line.exitCode === 0 ? 'ok' : 'err'}" title="Код завершения: ${line.exitCode}">${line.exitCode}</span>`
      : '';
    const meta = (tsHtml || exitHtml) ? `<span class="${p}-meta">${tsHtml}${exitHtml}</span>` : '';
    return `<div class="terminal-line ${esc(line.kind || '')}${hit ? ' is-match' : ''}">${meta}<span class="${p}-text">${esc(text)}</span></div>`;
  }).join('');

  const searchBar = searchOpen
    ? `<div class="${p}-search" role="search">
        ${icon('search')}
        <input type="text" data-field="terminal-search" value="${esc(searchQuery)}" placeholder="Поиск по выводу…" aria-label="Поиск по выводу терминала" autocomplete="off" spellcheck="false">
        <span class="${p}-search-count" data-term-search-count>${q ? `${matchCount} совп.` : ''}</span>
        <button type="button" class="${p}-icon-btn" data-action="terminal-search-toggle" aria-label="Закрыть поиск">${icon('close')}</button>
      </div>`
    : '';

  const suggestBar = Array.isArray(suggestions) && suggestions.length > 1
    ? `<div class="${p}-suggest" role="listbox" aria-label="Варианты автодополнения">
        ${suggestions.slice(0, 14).map(sg =>
          `<button type="button" class="${p}-chip" data-action="terminal-complete" data-id="${esc(sg)}">${esc(sg)}</button>`
        ).join('')}
      </div>`
    : '';

  return `<div class="terminal-layout ${rootCls}" data-term-scheme="${esc(safeScheme)}" style="--term-size:${fontSize}px">
    <nav class="${p}-tabs" role="tablist" aria-label="Вкладки терминала">
      <div class="${p}-tabs-list">${tabsHtml}</div>
      <button type="button" class="${p}-tab-add" data-action="terminal-tab-new" aria-label="Новая вкладка" title="Новая вкладка">${icon('plus')}</button>
    </nav>
    <header class="${p}-top">
      <div class="${p}-cwd" title="${esc(cwdPath)}">
        ${icon('terminal')}
        <span>${esc(cwdPath)}</span>
      </div>
      <div class="${p}-quicks" role="group" aria-label="Быстрые команды">
        ${quickBar}
      </div>
      <div class="${p}-tools" role="toolbar" aria-label="Инструменты терминала">
        <button type="button" class="${p}-tool${searchOpen ? ' is-active' : ''}" data-action="terminal-search-toggle" aria-label="Поиск по выводу (Ctrl+F)" title="Поиск (Ctrl+F)">${icon('search')}</button>
        <button type="button" class="${p}-tool ${p}-font" data-action="terminal-font" data-id="-1" aria-label="Уменьшить шрифт" title="Уменьшить шрифт">A−</button>
        <button type="button" class="${p}-tool ${p}-font" data-action="terminal-font" data-id="1" aria-label="Увеличить шрифт" title="Увеличить шрифт">A+</button>
        <button type="button" class="${p}-tool ${p}-scheme" data-action="terminal-scheme" aria-label="Сменить цветовую схему" title="Цветовая схема">${icon('palette')}<span>${esc(schemeLabel)}</span></button>
        <button type="button" class="${p}-tool" data-action="terminal-copy" aria-label="Копировать вывод" title="Копировать вывод">${icon('copy')}</button>
      </div>
    </header>
    ${searchBar}
    <div class="terminal-output ${p}-output" data-term-scheme="${esc(safeScheme)}" aria-live="polite">${output}</div>
    ${suggestBar}
    <form class="terminal-prompt ${p}-prompt" data-form="terminal">
      <span class="${p}-user">guest@karrenta</span>
      <span class="terminal-path ${p}-path">${esc(cwdPath)}</span>
      <span class="${p}-sigil ${lastExit ? 'is-err' : 'is-ok'}" aria-hidden="true">❯</span>
      <input name="command" aria-label="Команда терминала" placeholder="Введите команду… (Tab — дополнение)" autocomplete="off" spellcheck="false">
    </form>
  </div>`;
}
