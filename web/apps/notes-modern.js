import { esc, icon } from '../ui/icons.js';
import { skyEmpty } from '../ui/empty.js';
import { getSoulPhrase, frogBadgeHtml } from '../core/soul.js';

const RIBBON_ITEMS = [
  { kind: 'heading1', text: 'H1', label: 'Заголовок H1' },
  { kind: 'heading', text: 'H2', label: 'Заголовок H2' },
  { kind: 'bold', text: 'B', label: 'Жирный (Ctrl+B)', cls: 'fmt-bold' },
  { kind: 'italic', text: 'I', label: 'Курсив (Ctrl+I)', cls: 'fmt-italic' },
  { kind: 'code', text: 'Код', label: 'Встроенный код (Ctrl+E)', cls: 'fmt-mono' },
  { kind: 'bullet', text: 'Список', label: 'Маркированный список' },
  { kind: 'check', text: 'Чекбокс', label: 'Чек-лист' },
  { kind: 'quote', text: 'Цитата', label: 'Цитата' },
  { kind: 'rule', text: 'Линия', label: 'Разделитель' },
];

const VIEWS = [
  { id: 'edit', label: 'Правка' },
  { id: 'split', label: 'Раздельно' },
  { id: 'preview', label: 'Чтение' },
];

const FILTERS = [
  { id: 'all', label: 'Все' },
  { id: 'pinned', label: 'Закреп.' },
  { id: 'tasks', label: 'Задачи' },
];

const SORT_LABELS = {
  updated: 'Обновлено',
  title: 'А–Я',
  created: 'Создано',
};

export function renderOutlineItems(outline) {
  if (!outline || !outline.length) {
    return '<p class="note-outline-empty">Добавьте заголовки # ## ### для структуры.</p>';
  }
  return outline
    .map(item => `<button type="button" class="note-outline-item lvl-${item.level}" data-action="note-jump-line" data-id="${item.line}">${esc(item.text)}</button>`)
    .join('');
}

function renderTemplateMenu(templates) {
  return `<div class="mos-popover note-popover" role="menu" aria-label="Шаблоны заметок">
    ${templates.map(t => `<button type="button" role="menuitem" class="mos-pop-item note-pop-item" data-action="note-template" data-id="${esc(t.id)}">${esc(t.name)}</button>`).join('')}
  </div>`;
}

function renderExportMenu() {
  return `<div class="mos-popover mos-popover-end note-popover" role="menu" aria-label="Экспорт заметки">
    <button type="button" role="menuitem" class="mos-pop-item note-pop-item" data-action="note-export-fmt" data-id="md"><span>Markdown</span><small>.md</small></button>
    <button type="button" role="menuitem" class="mos-pop-item note-pop-item" data-action="note-export-fmt" data-id="txt"><span>Текст</span><small>.txt</small></button>
    <button type="button" role="menuitem" class="mos-pop-item note-pop-item" data-action="note-export-fmt" data-id="html"><span>Страница</span><small>.html</small></button>
  </div>`;
}

function renderFindBar(ns, matchCount, matchIndex) {
  if (!ns.findOpen) return '';
  const counter = ns.findQuery
    ? (matchCount ? `${matchIndex + 1} / ${matchCount}` : '0 / 0')
    : '0';
  return `<div class="mos-find-bar note-find-bar" role="search" aria-label="Поиск и замена">
    <div class="note-find-row">
      <input class="note-find-input" data-field="note-find" type="search" placeholder="Найти в заметке…" aria-label="Найти в заметке" value="${esc(ns.findQuery || '')}">
      <span class="note-find-count" data-note-find-count>${esc(counter)}</span>
      <button type="button" class="mos-icon-btn note-mini-btn" data-action="note-find-case" aria-pressed="${Boolean(ns.findCase)}" aria-label="Учитывать регистр" title="Учитывать регистр">Aa</button>
      <button type="button" class="mos-icon-btn note-mini-btn" data-action="note-find-prev" aria-label="Предыдущее совпадение" title="Предыдущее">${icon('chevronUp')}</button>
      <button type="button" class="mos-icon-btn note-mini-btn" data-action="note-find-next" aria-label="Следующее совпадение" title="Следующее">${icon('chevronDown')}</button>
      <button type="button" class="mos-icon-btn note-mini-btn" data-action="note-find-toggle" aria-label="Закрыть поиск" title="Закрыть · Esc">${icon('close')}</button>
    </div>
    <div class="note-find-row">
      <input class="note-find-input" data-field="note-replace" type="text" placeholder="Заменить на…" aria-label="Заменить на" value="${esc(ns.replaceText || '')}">
      <button type="button" class="mos-chip note-find-act" data-action="note-replace-one">Заменить</button>
      <button type="button" class="mos-chip note-find-act" data-action="note-replace-all">Все</button>
    </div>
  </div>`;
}

function renderCheckProgress(metrics) {
  const hidden = !metrics || metrics.checksTotal === 0;
  const pct = metrics?.checksPct ?? 0;
  const label = metrics ? `${metrics.checksDone} / ${metrics.checksTotal} · ${pct}%` : '0 / 0 · 0%';
  return `<div class="note-check-bar" data-note-check-wrap ${hidden ? 'hidden' : ''}>
    <div class="note-check-track"><div class="note-check-fill" data-note-check-progress style="width:${pct}%"></div></div>
    <span class="note-check-label" data-note-check-label>${esc(label)}</span>
  </div>`;
}

function renderRibbon() {
  return `<div class="mos-note-ribbon" role="toolbar" aria-label="Форматирование Markdown">
    ${RIBBON_ITEMS.map(item => `<button type="button" class="mos-ribbon-btn ${item.cls || ''}" data-action="note-insert" data-id="${item.kind}" aria-label="${item.label}" title="${item.label}">${item.text}</button>`).join('')}
  </div>`;
}

function renderWorkspace(note, ns, zen, previewHtml, outline) {
  const view = ns.view || 'edit';
  const showEditor = view === 'edit' || view === 'split';
  const showPreview = view === 'preview' || view === 'split';
  const showOutline = Boolean(ns.outlineOpen) && !zen;

  const paneEditor = showEditor
    ? `<textarea data-field="note-body" class="note-body" aria-label="Текст заметки" placeholder="Начните писать… Поддерживается Markdown, чек-листы и #теги." spellcheck="false">${esc(note.body)}</textarea>`
    : '';
  const panePreview = showPreview
    ? `<div class="note-md-preview mos-preview" data-note-preview aria-label="Предпросмотр заметки">${previewHtml}</div>`
    : '';
  const outlineDrawer = showOutline
    ? `<aside class="mos-outline note-outline" aria-label="Содержание"><div class="note-outline-head"><b>Содержание</b><button type="button" class="mos-icon-btn note-mini-btn" data-action="note-outline-toggle" aria-label="Закрыть содержание">${icon('close')}</button></div><div class="note-outline-list" data-note-outline-list>${renderOutlineItems(outline)}</div></aside>`
    : '';

  return `<div class="note-workspace view-${esc(view)}">
    <div class="note-panes view-${esc(view)}">${paneEditor}${panePreview}</div>
    ${outlineDrawer}
  </div>`;
}

function renderTagStrip(allTags, activeTag) {
  if (!allTags || !allTags.length) return '';
  return `<div class="mos-tags note-tags-strip" role="group" aria-label="Фильтр по тегам">
    ${allTags.slice(0, 12).map(t => `<button type="button" class="mos-tag-chip note-tag-chip ${activeTag === t ? 'active' : ''}" data-action="note-tag" data-id="${esc(t)}" aria-pressed="${activeTag === t}">#${esc(t)}</button>`).join('')}
  </div>`;
}

function renderMosaicNotes(ctx) {
  const {
    note, all, list, query, zen, withList, saved, stats, shortTime, formatDate, sidebarOpen,
    templates = [], allTags = [], metrics = { checksTotal: 0, checksDone: 0, checksPct: 0 },
    outline = [], previewHtml = '', matches = [], findIndex = 0, noteState = {},
    metricsOf = () => ({ checksTotal: 0, checksDone: 0, checksPct: 0 }),
    tagsOf = () => [],
  } = ctx;

  const view = noteState.view || 'edit';
  const sortKey = noteState.sort || 'updated';

  const item = n => {
    const selected = n.id === note?.id;
    const search = (n.title + ' ' + n.body).toLowerCase();
    const preview = n.body.replace(/\s+/g, ' ').trim().slice(0, 72) || 'Пустая заметка';
    const m = metricsOf(n.body);
    const cardTags = tagsOf(n.body).slice(0, 3);
    const pinHtml = n.pinned ? `<span class="note-pin-badge" title="Закреплена" aria-label="Закреплена">${icon('pin')}</span>` : '';
    const chkHtml = m.checksTotal > 0
      ? `<span class="note-item-checks" data-note-item-checks>${icon('checklist')}${m.checksDone}/${m.checksTotal}</span>`
      : `<span class="note-item-checks" data-note-item-checks hidden></span>`;
    const tagsHtml = cardTags.length
      ? `<span class="note-card-tags">${cardTags.map(t => `<span class="note-card-tag">#${esc(t)}</span>`).join('')}</span>`
      : '';
    return `<button type="button" class="mos-note-tile ${selected ? 'selected' : ''} ${n.pinned ? 'is-pinned' : ''}" data-action="note-select" data-id="${esc(n.id)}" data-search="${esc(search)}" aria-current="${selected}">
      <b>${pinHtml}<span class="note-item-title">${esc(n.title || 'Без названия')}</span></b>
      <time>${esc(shortTime(n.updated))}</time>
      <span class="note-item-snippet">${esc(preview)}</span>
      <span class="note-card-meta">${chkHtml}${tagsHtml}</span>
    </button>`;
  };

  const sidebar = `<aside class="mos-notes-rail" aria-label="Список заметок">
    <header class="mos-notes-head">
      <div class="mos-notes-title"><h2>Заметки</h2><span class="mos-notes-count">${all.length}</span></div>
      <div class="mos-notes-head-actions">
        <div class="note-pop-anchor">
          <button type="button" class="mos-btn mos-btn-accent" data-action="note-new" aria-label="Новая заметка" title="Новая заметка">${icon('plus')}<span>Новая</span></button>
          <button type="button" class="mos-icon-btn mos-tpl-btn" data-action="note-template-toggle" aria-expanded="${Boolean(noteState.templateMenu)}" aria-label="Создать из шаблона" title="Шаблоны">${icon('chevronDown')}</button>
          ${noteState.templateMenu ? renderTemplateMenu(templates) : ''}
        </div>
        <button type="button" class="mos-icon-btn mos-notes-close" data-action="note-sidebar" aria-label="Скрыть список заметок">${icon('close')}</button>
      </div>
    </header>
    <label class="mos-notes-search">${icon('search')}<input data-field="note-search" type="search" placeholder="Поиск по заметкам" aria-label="Поиск по заметкам" value="${esc(query)}"></label>
    <div class="mos-filter-row" role="group" aria-label="Фильтры заметок">
      ${FILTERS.map(f => `<button type="button" class="mos-chip ${(noteState.filter || 'all') === f.id ? 'active' : ''}" data-action="note-filter" data-id="${f.id}" aria-pressed="${(noteState.filter || 'all') === f.id}">${f.label}</button>`).join('')}
      <button type="button" class="mos-chip mos-sort-chip" data-action="note-sort" title="Сортировка: Обновлено / А–Я / Создано" aria-label="Переключить сортировку">${icon('sort')}<span>${SORT_LABELS[sortKey] || SORT_LABELS.updated}</span></button>
    </div>
    ${renderTagStrip(allTags, noteState.tag)}
    <div class="mos-notes-list">${list.map(item).join('')}<p class="notes-none" ${list.length ? 'hidden' : ''}>Ничего не найдено</p></div>
  </aside>`;

  const viewTabs = note ? `<div class="mos-notes-views" role="group" aria-label="Режим отображения">
    ${VIEWS.map(v => `<button type="button" class="mos-view-btn ${view === v.id ? 'active' : ''}" data-action="note-view" data-id="${v.id}" aria-pressed="${view === v.id}">${v.label}</button>`).join('')}
  </div>` : '';

  const bar = `<header class="mos-note-bar" role="toolbar" aria-label="Блокнот 3.0">
    <div class="mos-bar-group">
      ${zen ? '' : `<button type="button" class="mos-icon-btn mos-sidebar-btn" data-action="note-sidebar" aria-label="${sidebarOpen ? 'Скрыть' : 'Показать'} список заметок" aria-pressed="${Boolean(sidebarOpen)}" title="Список заметок">${icon('sidebar')}</button>`}
      <span class="mos-note-kicker">Блокнот 3.0</span>
    </div>
    ${viewTabs}
    <span class="mos-bar-spacer"></span>
    <div class="mos-bar-group mos-bar-actions">
      <button type="button" class="mos-focus-btn ${zen ? 'active' : ''}" data-action="note-zen" aria-label="${zen ? 'Выйти из режима фокуса' : 'Режим фокуса'}" aria-pressed="${zen}" title="${zen ? 'Выйти · Esc' : 'Фокус'}">${icon(zen ? 'restore' : 'maximize')}<span>Фокус</span></button>
      ${note ? `<button type="button" class="mos-icon-btn" data-action="note-find-toggle" aria-pressed="${Boolean(noteState.findOpen)}" aria-label="Поиск и замена" title="Поиск и замена (Ctrl+F / Ctrl+H)">${icon('search')}</button>
      ${zen ? '' : `<button type="button" class="mos-icon-btn" data-action="note-outline-toggle" aria-pressed="${Boolean(noteState.outlineOpen)}" aria-label="Содержание" title="Содержание">${icon('details')}</button>`}
      <button type="button" class="mos-icon-btn" data-action="note-pin" aria-pressed="${Boolean(note.pinned)}" aria-label="${note.pinned ? 'Открепить заметку' : 'Закрепить заметку'}" title="${note.pinned ? 'Открепить' : 'Закрепить'}">${icon(note.pinned ? 'unpin' : 'pin')}</button>
      <button type="button" class="mos-icon-btn" data-action="note-duplicate" aria-label="Дублировать заметку" title="Дублировать">${icon('copy')}</button>
      <button type="button" class="mos-icon-btn" data-open="windows" data-note-windows="${esc(note.id)}" aria-label="Отправить заметку в Windows" title="Отправить в Windows">${icon('windows')}</button>
      <button type="button" class="mos-icon-btn" data-action="note-window" aria-label="Открыть в новом окне" title="Открыть в новом окне · Ctrl+клик по заметке">${icon('external')}</button>
      <div class="note-pop-anchor">
        <button type="button" class="mos-icon-btn" data-action="note-export-toggle" aria-expanded="${Boolean(noteState.exportMenu)}" aria-label="Скачать заметку" title="Экспорт">${icon('download')}</button>
        ${noteState.exportMenu ? renderExportMenu() : ''}
      </div>
      <button type="button" class="mos-icon-btn mos-danger" data-action="note-delete" aria-label="Удалить заметку" title="В корзину">${icon('trash')}</button>` : ''}
    </div>
  </header>`;

  const ribbon = note && view !== 'preview' ? renderRibbon() : '';

  const editor = note
    ? `${ribbon}${renderFindBar(noteState, matches.length, findIndex)}
      <div class="mos-note-sheet view-${esc(view)}">
        <div class="mos-note-meta">
          <span class="mos-note-stamp">${esc(formatDate(note.updated))}</span>
          ${note.pinned ? `<span class="mos-note-pin-tag">${icon('pin')}Закреплена</span>` : ''}
        </div>
        <input class="note-title" data-field="note-title" aria-label="Заголовок заметки" value="${esc(note.title)}" placeholder="Без названия">
        ${renderCheckProgress(metrics)}
        ${renderWorkspace(note, noteState, zen, previewHtml, outline)}
      </div>
      <footer class="note-footer mos-note-foot"><span data-note-stats>${esc(stats)}</span><span class="kos-soul-line mos-note-whisper" data-soul-cycle="notes" title="Нажмите для новой тёплой фразы">${esc(getSoulPhrase('notes'))}</span><span class="note-autosave">${frogBadgeHtml('kos-frog-tiny', 'Лягушка-мастер')}${esc(saved)}</span></footer>`
    : `<div class="mos-note-empty">${frogBadgeHtml('kos-frog-empty', 'Лягушка-мастер')}${skyEmpty({ glyph: 'note', title: 'Чистый лист', text: 'Создайте заметку или выберите шаблон, чтобы начать.', actions: `<button type="button" class="mos-btn mos-btn-accent" data-action="note-new">${icon('plus')}<span>Новая заметка</span></button>` })}</div>`;

  return `<div class="mos-notes ${withList ? 'with-list' : ''} ${zen ? 'is-zen' : ''}">${withList ? sidebar : ''}<section class="mos-note-main">${bar}${editor}</section></div>`;
}

export function renderNotesModern(_design, ctx) {
  return renderMosaicNotes(ctx);
}
