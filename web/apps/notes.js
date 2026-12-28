import { api, local, formatDate, download } from './shared.js';
import { esc, icon } from '../ui/icons.js';
import { formatDateLocale, formatDateTimeLocale, getLang } from '../core/i18n.js';
import { skyEmpty } from '../ui/empty.js';
import { renderNotesModern, renderOutlineItems } from './notes-modern.js';
import {
  NOTE_TEMPLATES,
  noteMetrics,
  extractTags,
  extractOutline,
  toggleCheckLine,
  applyFormat,
  findMatches,
  replaceMatch,
  replaceAllMatches,
  filterAndSortNotes,
  renderNoteMarkdown,
  exportNoteHtml,
} from './notes-engine.js';

const liveNotes = () => (api.state.notes || []).filter(n => !n.deleted);

export function currentNote() {
  return liveNotes().find(n => n.id === local.notes?.selected) || liveNotes()[0];
}

function ensureNotesState() {
  const s = local.notes;
  if (!s) return { selected: null, sidebar: true, query: '', view: 'edit', filter: 'all', tag: '', sort: 'updated', findOpen: false, findQuery: '', replaceText: '', findCase: false, findIndex: 0, outlineOpen: false, templateMenu: false, exportMenu: false };
  if (!('view' in s)) s.view = 'edit';
  if (!('filter' in s)) s.filter = 'all';
  if (!('tag' in s)) s.tag = '';
  if (!('sort' in s)) s.sort = 'updated';
  if (!('findOpen' in s)) s.findOpen = false;
  if (!('findQuery' in s)) s.findQuery = '';
  if (!('replaceText' in s)) s.replaceText = '';
  if (!('findCase' in s)) s.findCase = false;
  if (!('findIndex' in s)) s.findIndex = 0;
  if (!('outlineOpen' in s)) s.outlineOpen = false;
  if (!('templateMenu' in s)) s.templateMenu = false;
  if (!('exportMenu' in s)) s.exportMenu = false;
  if (!('query' in s)) s.query = '';
  return s;
}

const formatNoteStats = m => `${m.words} сл. · ${m.chars} симв. · ${m.minutes} мин чтения`;
const noteShort = ts => {
  const d = new Date(ts || Date.now());
  const now = new Date();
  const diff = Math.floor((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
  return diff === 0 ? formatDateTimeLocale(d, { hour: '2-digit', minute: '2-digit' }) : diff === 1 ? 'Вчера' : formatDateLocale(d, { day: 'numeric', month: 'short' });
};

function collectAllTags(notes) {
  const counts = new Map();
  for (const n of notes) {
    for (const tag of extractTags(n.body)) {
      counts.set(tag, (counts.get(tag) || 0) + 1);
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], getLang())).map(([t]) => t);
}

function safeFileName(title) {
  return (String(title || 'Заметка').trim().replace(/[\\/:*?"<>|]+/g, '_') || 'Заметка');
}

function updateFindCounter(root, note, ns) {
  const el = root.querySelector('[data-note-find-count]');
  if (!el || !note) return;
  if (!ns.findQuery) {
    el.textContent = '0';
    return;
  }
  const matches = findMatches(note.body, ns.findQuery, ns.findCase);
  if (!matches.length) {
    el.textContent = '0 / 0';
    return;
  }
  const idx = ((ns.findIndex % matches.length) + matches.length) % matches.length;
  ns.findIndex = idx;
  el.textContent = `${idx + 1} / ${matches.length}`;
}

function scrollBodyToLine(body, lineIndex) {
  const lines = body.value.split('\n');
  const target = Math.max(0, Math.min(lines.length - 1, Number(lineIndex) || 0));
  let offset = 0;
  for (let i = 0; i < target; i++) offset += lines[i].length + 1;
  body.focus({ preventScroll: true });
  body.setSelectionRange(offset, offset);
  const cs = typeof getComputedStyle === 'function' ? getComputedStyle(body) : null;
  const lh = parseFloat(cs?.lineHeight) || 24;
  body.scrollTop = Math.max(0, target * lh - lh * 2);
}

function selectMatchInEditor(root, delta = 0) {
  const ns = ensureNotesState();
  const note = currentNote();
  if (!note || !ns.findQuery) return;
  const matches = findMatches(note.body, ns.findQuery, ns.findCase);
  if (!matches.length) {
    updateFindCounter(root, note, ns);
    return;
  }
  ns.findIndex = ((ns.findIndex + delta) % matches.length + matches.length) % matches.length;
  if (ns.view === 'preview') {
    ns.view = 'split';
    api.refresh('notes');
  }
  const body = root.querySelector('.note-body');
  const m = matches[ns.findIndex];
  if (body && m) {
    body.focus({ preventScroll: true });
    body.setSelectionRange(m.start, m.end);
    const lineBefore = body.value.slice(0, m.start).split('\n').length - 1;
    const cs = typeof getComputedStyle === 'function' ? getComputedStyle(body) : null;
    const lh = parseFloat(cs?.lineHeight) || 24;
    body.scrollTop = Math.max(0, lineBefore * lh - lh * 3);
  }
  updateFindCounter(root, note, ns);
}

const AIR_FORMATS = [
  ['heading', '', 'H2', 'Заголовок H2'],
  ['bold', '', 'B', 'Жирный (Ctrl+B)'],
  ['italic', '', 'I', 'Курсив (Ctrl+I)'],
  ['code', 'code', '', 'Код (Ctrl+E)'],
  ['check', 'checklist', '', 'Список задач'],
  ['bullet', 'list', '', 'Маркер'],
  ['quote', 'edit', '', 'Цитата'],
  ['codeblock', '', '{}', 'Блок кода'],
  ['table', 'table', '', 'Таблица'],
  ['rule', 'minus', '', 'Разделитель'],
];

const VIEWS = [
  ['edit', 'Редактор'],
  ['split', 'Сплит'],
  ['preview', 'Просмотр'],
];

const FILTERS = [
  ['all', 'Все'],
  ['pinned', 'Закреп.'],
  ['tasks', 'Задачи'],
];

function renderAstraNotes(ctx) {
  const {
    note, all, list, query, zen, withList, saved, stats, shortTime, formatDate: fmtDate,
    templates, allTags, metrics, outline, previewHtml, matches, findIndex, noteState, metricsOf,
  } = ctx;

  const item = n => {
    const m = metricsOf(n.body);
    const pinHtml = n.pinned ? `<span class="note-pin-badge" aria-label="Закреплена">${icon('pin')}</span>` : '';
    const chkHtml = m.checksTotal > 0
      ? `<span class="note-item-checks" data-note-item-checks>${icon('checklist')}${m.checksDone}/${m.checksTotal}</span>`
      : `<span class="note-item-checks" data-note-item-checks hidden></span>`;
    return `<button class="air-note-item ${n.id === note?.id ? 'selected' : ''} ${n.pinned ? 'is-pinned' : ''}" data-action="note-select" data-id="${esc(n.id)}" data-search="${esc((n.title + ' ' + n.body).toLowerCase())}" aria-current="${n.id === note?.id}"><b>${pinHtml}<span class="note-item-title">${esc(n.title || 'Без названия')}</span></b><span>${esc(n.body.replace(/\s+/g, ' ').slice(0, 64)) || 'Пустая заметка'}</span><time>${esc(shortTime(n.updated))}</time>${chkHtml}</button>`;
  };

  const sidebar = `<aside class="air-notes-list" aria-label="Список заметок">
    <header class="air-notes-head">
      <h2>Заметки<small>${all.length}</small></h2>
      <div class="note-pop-anchor">
        <button type="button" class="icon-button air-round" data-action="note-new" aria-label="Новая заметка" title="Новая заметка">${icon('plus')}</button>
        <button type="button" class="icon-button air-round" data-action="note-template-toggle" aria-expanded="${Boolean(noteState.templateMenu)}" aria-label="Создать из шаблона" title="Шаблоны">${icon('chevronDown')}</button>
        ${noteState.templateMenu ? `<div class="note-popover" role="menu">${templates.map(t => `<button type="button" role="menuitem" class="note-pop-item" data-action="note-template" data-id="${esc(t.id)}">${esc(t.name)}</button>`).join('')}</div>` : ''}
      </div>
      <button type="button" class="icon-button air-round air-notes-close" data-action="note-sidebar" aria-label="Скрыть список заметок">${icon('close')}</button>
    </header>
    <label class="air-notes-search">${icon('search')}<input data-field="note-search" type="search" placeholder="Поиск" aria-label="Поиск по заметкам" value="${esc(query)}"></label>
    <div class="air-note-filters" role="group" aria-label="Фильтры">
      ${FILTERS.map(([fid, flabel]) => `<button type="button" class="air-note-chip ${noteState.filter === fid ? 'active' : ''}" data-action="note-filter" data-id="${fid}" aria-pressed="${noteState.filter === fid}">${flabel}</button>`).join('')}
      <button type="button" class="air-note-chip" data-action="note-sort" aria-label="Переключить сортировку">${noteState.sort === 'title' ? 'А–Я' : 'Новые'}</button>
    </div>
    ${allTags.length ? `<div class="note-tags-strip air-note-tags">${allTags.slice(0, 10).map(t => `<button type="button" class="note-tag-chip ${noteState.tag === t ? 'active' : ''}" data-action="note-tag" data-id="${esc(t)}" aria-pressed="${noteState.tag === t}">#${esc(t)}</button>`).join('')}</div>` : ''}
    <div class="air-notes-items">${list.map(item).join('')}<p class="notes-none" ${list.length ? 'hidden' : ''}>Ничего не найдено</p></div>
  </aside>`;

  const tool = ([kind, ico, txt, label]) => `<button type="button" class="icon-button note-fmt-btn" data-action="note-insert" data-id="${kind}" aria-label="${label}" title="${label}">${ico ? icon(ico) : `<span class="note-fmt-txt">${txt}</span>`}</button>`;
  const viewSeg = note ? `<div class="air-island air-note-seg" role="group" aria-label="Режим">${VIEWS.map(([vid, vlabel]) => `<button type="button" class="air-seg-btn ${noteState.view === vid ? 'active' : ''}" data-action="note-view" data-id="${vid}" aria-pressed="${noteState.view === vid}">${vlabel}</button>`).join('')}</div>` : '';

  const bar = `<div class="air-note-bar" role="toolbar" aria-label="Заметка">
    <div class="air-island">${zen ? '' : `<button type="button" class="icon-button sidebar-toggle" data-action="note-sidebar" aria-label="${local.notes.sidebar ? 'Скрыть' : 'Показать'} список заметок" aria-pressed="${Boolean(local.notes.sidebar)}" title="Список заметок">${icon('sidebar')}</button>`}<button type="button" class="icon-button" data-action="note-zen" aria-label="${zen ? 'Выйти из режима чистого листа' : 'Режим чистого листа'}" aria-pressed="${zen}" title="${zen ? 'Выйти · Esc' : 'Чистый лист'}">${icon(zen ? 'restore' : 'maximize')}</button></div>
    ${viewSeg}
    ${note ? `<div class="air-island note-format">${AIR_FORMATS.map(tool).join('')}</div>` : ''}
    <div class="air-island">
      ${note ? `<button type="button" class="icon-button" data-action="note-find-toggle" aria-pressed="${Boolean(noteState.findOpen)}" aria-label="Поиск и замена" title="Поиск и замена">${icon('search')}</button>
      <button type="button" class="icon-button" data-action="note-outline-toggle" aria-pressed="${Boolean(noteState.outlineOpen)}" aria-label="Содержание" title="Содержание">${icon('details')}</button>
      <button type="button" class="icon-button" data-action="note-pin" aria-pressed="${Boolean(note.pinned)}" aria-label="${note.pinned ? 'Открепить' : 'Закрепить'}" title="${note.pinned ? 'Открепить' : 'Закрепить'}">${icon(note.pinned ? 'unpin' : 'pin')}</button>
      <button type="button" class="icon-button" data-action="note-duplicate" aria-label="Дублировать" title="Дублировать">${icon('copy')}</button>
      <button type="button" class="icon-button" data-open="windows" data-note-windows="${esc(note.id)}" aria-label="Отправить заметку в Windows" title="Отправить в Windows">${icon('windows')}</button>
      <button type="button" class="icon-button" data-action="note-window" aria-label="Открыть в новом окне" title="Открыть в новом окне · Ctrl+клик по заметке">${icon('external')}</button>` : ''}
      <div class="note-pop-anchor">
        <button type="button" class="icon-button" data-action="note-export-toggle" aria-expanded="${Boolean(noteState.exportMenu)}" aria-label="Скачать заметку" title="Экспорт">${icon('download')}</button>
        ${noteState.exportMenu ? `<div class="note-popover note-popover-end" role="menu"><button type="button" role="menuitem" class="note-pop-item" data-action="note-export-fmt" data-id="md"><span>Markdown</span><small>.md</small></button><button type="button" role="menuitem" class="note-pop-item" data-action="note-export-fmt" data-id="txt"><span>Текст</span><small>.txt</small></button><button type="button" role="menuitem" class="note-pop-item" data-action="note-export-fmt" data-id="html"><span>Страница</span><small>.html</small></button></div>` : ''}
      </div>
      <button type="button" class="icon-button" data-action="note-delete" aria-label="Удалить заметку" title="В корзину">${icon('trash')}</button>
    </div>
  </div>`;

  const findCounter = noteState.findQuery ? (matches.length ? `${findIndex + 1} / ${matches.length}` : '0 / 0') : '0';
  const findBar = note && noteState.findOpen ? `<div class="note-find-bar air-find-bar" role="search" aria-label="Поиск и замена">
    <div class="note-find-row">
      <input class="note-find-input" data-field="note-find" type="search" placeholder="Найти в заметке…" aria-label="Найти в заметке" value="${esc(noteState.findQuery || '')}">
      <span class="note-find-count" data-note-find-count>${esc(findCounter)}</span>
      <button type="button" class="icon-button note-mini-btn" data-action="note-find-case" aria-pressed="${Boolean(noteState.findCase)}" title="Регистр">Aa</button>
      <button type="button" class="icon-button note-mini-btn" data-action="note-find-prev" title="Предыдущее">${icon('chevronUp')}</button>
      <button type="button" class="icon-button note-mini-btn" data-action="note-find-next" title="Следующее">${icon('chevronDown')}</button>
      <button type="button" class="icon-button note-mini-btn" data-action="note-find-toggle" title="Закрыть">${icon('close')}</button>
    </div>
    <div class="note-find-row">
      <input class="note-find-input" data-field="note-replace" type="text" placeholder="Заменить на…" aria-label="Заменить на" value="${esc(noteState.replaceText || '')}">
      <button type="button" class="air-note-chip note-find-act" data-action="note-replace-one">Заменить</button>
      <button type="button" class="air-note-chip note-find-act" data-action="note-replace-all">Все</button>
    </div>
  </div>` : '';

  const showEditor = noteState.view !== 'preview';
  const showPreview = noteState.view !== 'edit';
  const checkWrap = `<div class="note-check-bar" data-note-check-wrap ${metrics.checksTotal ? '' : 'hidden'}><div class="note-check-track"><div class="note-check-fill" data-note-check-progress style="width:${metrics.checksPct}%"></div></div><span class="note-check-label" data-note-check-label>${metrics.checksDone} / ${metrics.checksTotal} · ${metrics.checksPct}%</span></div>`;
  const outlinePane = noteState.outlineOpen
    ? `<aside class="note-outline air-outline" aria-label="Содержание"><div class="note-outline-head"><b>Содержание</b><button type="button" class="icon-button note-mini-btn" data-action="note-outline-toggle" aria-label="Закрыть">${icon('close')}</button></div><div class="note-outline-list" data-note-outline-list>${renderOutlineItems(outline)}</div></aside>`
    : '';

  const editor = note
    ? `${findBar}<div class="air-sheet air-rise view-${esc(noteState.view)}">
        <div class="note-date">${esc(fmtDate(note.updated))}${note.pinned ? ' · Закреплена' : ''}</div>
        <input class="note-title" data-field="note-title" aria-label="Заголовок заметки" value="${esc(note.title)}" placeholder="Без названия">
        ${checkWrap}
        <div class="note-workspace view-${esc(noteState.view)}">
          <div class="note-panes view-${esc(noteState.view)}">
            ${showEditor ? `<textarea data-field="note-body" class="note-body" aria-label="Текст заметки" placeholder="С чего начнём?" spellcheck="false">${esc(note.body)}</textarea>` : ''}
            ${showPreview ? `<div class="note-md-preview air-preview" data-note-preview aria-label="Предпросмотр заметки">${previewHtml}</div>` : ''}
          </div>
          ${outlinePane}
        </div>
      </div><footer class="note-footer"><span>${esc(stats)}</span><span class="note-autosave">${esc(saved)}</span></footer>`
    : skyEmpty({ glyph: 'note', title: 'Чистый лист', text: 'Создайте заметку, чтобы начать.', actions: `<button type="button" class="primary-button" data-action="note-new">${icon('plus')}Новая заметка</button>` });

  return `<div class="air-notes ${withList ? 'with-list' : ''} ${zen ? 'is-zen' : ''}">${withList ? sidebar : ''}<section class="air-note">${bar}${editor}</section></div>`;
}

export function renderNotes() {
  const ns = ensureNotesState();
  const note = currentNote();
  const zen = Boolean(ns.zen);
  const all = liveNotes();
  const list = filterAndSortNotes(all, {
    query: ns.query || '',
    filter: ns.filter,
    tag: ns.tag,
    sort: ns.sort,
  });
  const withList = Boolean(ns.sidebar) && !zen;
  const design = api.state.settings?.design;
  const saved = api.isSaved() ? 'Сохранено' : 'Проверьте сообщение о сохранении';
  const allTags = collectAllTags(all);
  const metrics = note ? noteMetrics(note.body) : { words: 0, chars: 0, lines: 0, minutes: 0, checksTotal: 0, checksDone: 0, checksPct: 0 };
  const stats = note ? formatNoteStats(metrics) : '';
  const outline = note ? extractOutline(note.body) : [];
  const previewHtml = note ? renderNoteMarkdown(note.body) : '';
  const matches = note && ns.findOpen ? findMatches(note.body, ns.findQuery, ns.findCase) : [];
  const findIndex = matches.length ? ((ns.findIndex % matches.length) + matches.length) % matches.length : 0;

  const ctx = {
    note,
    all,
    list,
    query: ns.query || '',
    zen,
    withList,
    saved,
    stats,
    shortTime: noteShort,
    formatDate,
    sidebarOpen: Boolean(ns.sidebar),
    templates: NOTE_TEMPLATES,
    allTags,
    metrics,
    outline,
    previewHtml,
    matches,
    findIndex,
    noteState: ns,
    metricsOf: noteMetrics,
  };

  if (design === 'mosaic' || design === 'material') {
    return renderNotesModern(design, ctx);
  }
  return renderAstraNotes(ctx);
}

function insertNote(kind, root) {
  const ns = ensureNotesState();
  if (ns.view === 'preview') {
    ns.view = 'split';
    api.refresh('notes');
  }
  const body = root.querySelector('.note-body');
  if (!body) return;
  const res = applyFormat(body.value, body.selectionStart, body.selectionEnd, kind);
  body.value = res.value;
  body.setSelectionRange(res.start, res.end);
  body.focus({ preventScroll: true });
  updateNote('body', body.value, root);
}

function indentLines(body, outdent, root) {
  const val = body.value;
  const s = body.selectionStart;
  const e = body.selectionEnd;
  const lineStart = val.lastIndexOf('\n', s - 1) + 1;
  const lineEndNl = val.indexOf('\n', e > s && val[e - 1] === '\n' ? e - 1 : e);
  const blockEnd = lineEndNl < 0 ? val.length : lineEndNl;
  const block = val.slice(lineStart, blockEnd);
  const lines = block.split('\n');
  let deltaFirst = 0;
  let deltaTotal = 0;

  const nextLines = lines.map((line, i) => {
    if (outdent) {
      const m = line.match(/^ {1,2}/);
      const cut = m ? m[0].length : 0;
      if (i === 0) deltaFirst = -cut;
      deltaTotal -= cut;
      return line.slice(cut);
    }
    if (i === 0) deltaFirst = 2;
    deltaTotal += 2;
    return '  ' + line;
  });

  const nextBlock = nextLines.join('\n');
  body.value = val.slice(0, lineStart) + nextBlock + val.slice(blockEnd);
  const newStart = Math.max(lineStart, s + deltaFirst);
  const newEnd = Math.max(newStart, e + deltaTotal);
  body.setSelectionRange(newStart, newEnd);
  body.focus({ preventScroll: true });
  updateNote('body', body.value, root);
}

export function notesInput(field, value, root) {
  const ns = ensureNotesState();
  const note = currentNote();
  if (field === 'note-find') {
    ns.findQuery = value;
    ns.findIndex = 0;
    updateFindCounter(root, note, ns);
    return true;
  }
  if (field === 'note-replace') {
    ns.replaceText = value;
    return true;
  }
  return false;
}

export function bindNoteKeys(root) {
  const findEl = root.querySelector('[data-field="note-find"]');
  if (findEl) {
    findEl.oninput = e => { notesInput('note-find', e.target.value, root); };
  }
  const repEl = root.querySelector('[data-field="note-replace"]');
  if (repEl) {
    repEl.oninput = e => { notesInput('note-replace', e.target.value, root); };
  }

  // Bind on the inner notes shell so apps/index.js `root.onkeydown` does not overwrite it.
  const shell = root.querySelector('.mos-notes, .knt-notes, .air-notes');
  if (!shell) return;

  shell.onkeydown = e => {
    const ns = ensureNotesState();
    const mod = e.ctrlKey || e.metaKey;
    const key = (e.key || '').toLowerCase();

    if (e.key === 'Escape') {
      if (ns.templateMenu || ns.exportMenu) {
        e.preventDefault();
        ns.templateMenu = false;
        ns.exportMenu = false;
        api.refresh('notes');
        return;
      }
      if (ns.findOpen) {
        e.preventDefault();
        ns.findOpen = false;
        api.refresh('notes');
        root.querySelector('.note-body')?.focus({ preventScroll: true });
        return;
      }
      if (ns.zen) {
        e.preventDefault();
        ns.zen = false;
        api.refresh('notes');
        return;
      }
    }

    if (mod && !e.altKey && !e.shiftKey && key === 'f') {
      e.preventDefault();
      ns.findOpen = true;
      ns.templateMenu = false;
      ns.exportMenu = false;
      api.refresh('notes');
      const input = root.querySelector('[data-field="note-find"]');
      input?.focus({ preventScroll: true });
      input?.select();
      return;
    }
    if (mod && !e.altKey && !e.shiftKey && key === 'h') {
      e.preventDefault();
      ns.findOpen = true;
      ns.templateMenu = false;
      ns.exportMenu = false;
      api.refresh('notes');
      const target = root.querySelector(ns.findQuery ? '[data-field="note-replace"]' : '[data-field="note-find"]');
      target?.focus({ preventScroll: true });
      target?.select();
      return;
    }
    if (mod && e.shiftKey && !e.altKey && key === 'p') {
      e.preventDefault();
      const order = ['edit', 'split', 'preview'];
      ns.view = order[(order.indexOf(ns.view) + 1) % order.length];
      api.refresh('notes');
      if (ns.view !== 'preview') root.querySelector('.note-body')?.focus({ preventScroll: true });
      return;
    }

    if (e.target?.dataset?.field === 'note-find' && e.key === 'Enter') {
      e.preventDefault();
      selectMatchInEditor(root, e.shiftKey ? -1 : 1);
      return;
    }
    if (e.target?.dataset?.field === 'note-replace' && e.key === 'Enter') {
      e.preventDefault();
      replaceOne(root);
      return;
    }

    const body = root.querySelector('.note-body');
    if (!body || e.target !== body) return;

    if (mod && !e.shiftKey && !e.altKey) {
      if (key === 'b') { e.preventDefault(); insertNote('bold', root); return; }
      if (key === 'i') { e.preventDefault(); insertNote('italic', root); return; }
      if (key === 'e') { e.preventDefault(); insertNote('code', root); return; }
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      indentLines(body, e.shiftKey, root);
      return;
    }

    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    const pos = body.selectionStart;
    const start = body.value.lastIndexOf('\n', pos - 1) + 1;
    const line = body.value.slice(start, pos);

    const chk = line.match(/^(\s*)(-\s+\[[ xX]\]\s+)(.*)$/);
    if (chk) {
      e.preventDefault();
      if (!chk[3]) body.setRangeText('', start, pos, 'end');
      else body.setRangeText('\n' + chk[1] + '- [ ] ', pos, pos, 'end');
      updateNote('body', body.value, root);
      return;
    }
    const ord = line.match(/^(\s*)(\d+)\.\s+(.*)$/);
    if (ord) {
      e.preventDefault();
      if (!ord[3]) body.setRangeText('', start, pos, 'end');
      else body.setRangeText('\n' + ord[1] + (Number(ord[2]) + 1) + '. ', pos, pos, 'end');
      updateNote('body', body.value, root);
      return;
    }
    const dash = line.match(/^(\s*)(-\s+)(.*)$/);
    if (dash) {
      e.preventDefault();
      if (!dash[3]) body.setRangeText('', start, pos, 'end');
      else body.setRangeText('\n' + dash[1] + '- ', pos, pos, 'end');
      updateNote('body', body.value, root);
      return;
    }
    const m = line.match(/^(\s*)(☐|☑|•|❝) /);
    if (!m) return;
    e.preventDefault();
    if (line.trim().length <= 1) body.setRangeText('', start, pos, 'end');
    else body.setRangeText('\n' + m[1] + (m[2] === '☑' ? '☐' : m[2]) + ' ', pos, pos, 'end');
    updateNote('body', body.value, root);
  };
}

function newNote(root) {
  const ns = ensureNotesState();
  const note = api.fs.createNote();
  ns.selected = note.id;
  ns.templateMenu = false;
  api.refresh('notes');
  const input = root.querySelector('.note-title');
  input?.focus({ preventScroll: true });
  input?.select();
}

export function updateNote(field, value, root) {
  const note = currentNote();
  if (!note) return;
  const ns = ensureNotesState();
  try { note[field] = value; } catch (error) { api.toast(error.message); return; }
  note.updated = Date.now();
  const saved = api.persist();
  api.refresh('files');
  api.widgets?.();

  const metrics = noteMetrics(note.body);
  const selected = [...root.querySelectorAll('[data-action="note-select"]')].find(el => el.dataset.id === note.id);
  if (selected) {
    const titleEl = selected.querySelector('.note-item-title') || selected.querySelector('b');
    if (titleEl) titleEl.textContent = note.title || 'Без названия';
    const previewSpan = [...selected.querySelectorAll('span')].find(el => !el.classList.contains('note-item-title') && !el.classList.contains('note-pin-badge') && !el.classList.contains('note-item-checks'));
    if (previewSpan) previewSpan.textContent = note.body.replace(/\s+/g, ' ').slice(0, 64) || 'Пустая заметка';
    selected.dataset.search = (note.title + ' ' + note.body).toLowerCase();
    const when = selected.querySelector('time');
    if (when) when.textContent = noteShort(note.updated);
    const chk = selected.querySelector('[data-note-item-checks]');
    if (chk) {
      if (metrics.checksTotal > 0) {
        chk.hidden = false;
        chk.innerHTML = `${icon('checklist')}${metrics.checksDone}/${metrics.checksTotal}`;
      } else {
        chk.hidden = true;
      }
    }
  }

  const count = root.querySelector('.note-footer > span');
  if (count) count.textContent = formatNoteStats(metrics);

  // Live split preview & progress/outline sync without touching textarea focus or caret.
  const preview = root.querySelector('[data-note-preview]');
  if (preview) preview.innerHTML = renderNoteMarkdown(note.body);

  const chkWrap = root.querySelector('[data-note-check-wrap]');
  if (chkWrap) chkWrap.hidden = metrics.checksTotal === 0;
  const chkFill = root.querySelector('[data-note-check-progress]');
  if (chkFill) chkFill.style.width = `${metrics.checksPct}%`;
  const chkLabel = root.querySelector('[data-note-check-label]');
  if (chkLabel) chkLabel.textContent = `${metrics.checksDone} / ${metrics.checksTotal} · ${metrics.checksPct}%`;

  const outlineList = root.querySelector('[data-note-outline-list]');
  if (outlineList) outlineList.innerHTML = renderOutlineItems(extractOutline(note.body));

  if (ns.findOpen) updateFindCounter(root, note, ns);

  const status = root.querySelector('.note-autosave');
  if (status) {
    if (saved) {
      status.textContent = 'Сохранение…';
      api.flushWrites().then(ok => { if (status.isConnected) status.textContent = ok ? 'Сохранено' : 'Проверьте сообщение о сохранении'; });
    } else status.textContent = 'Проверьте сообщение о сохранении';
  }
}

// Клик по ☐ или ☑ в начале строки переключает отметку.
export function bindNoteChecks(root) {
  const body = root.querySelector('.note-body');
  if (!body) return;
  body.onclick = () => {
    const pos = body.selectionStart;
    const lineStart = body.value.lastIndexOf('\n', pos - 1) + 1;
    const mark = body.value[lineStart];
    if ((mark !== '☐' && mark !== '☑') || pos - lineStart > 1) return;
    body.value = body.value.slice(0, lineStart) + (mark === '☐' ? '☑' : '☐') + body.value.slice(lineStart + 1);
    body.setSelectionRange(pos, pos);
    updateNote('body', body.value, root);
  };
}

function replaceOne(root) {
  const ns = ensureNotesState();
  const note = currentNote();
  if (!note || !ns.findQuery) return;
  const matches = findMatches(note.body, ns.findQuery, ns.findCase);
  if (!matches.length) { updateFindCounter(root, note, ns); return; }
  const idx = ((ns.findIndex % matches.length) + matches.length) % matches.length;
  const res = replaceMatch(note.body, matches[idx], ns.replaceText);
  const body = root.querySelector('.note-body');
  if (body) {
    body.value = res.value;
    body.setSelectionRange(res.cursor, res.cursor);
  }
  updateNote('body', res.value, root);
  const remaining = findMatches(note.body, ns.findQuery, ns.findCase);
  ns.findIndex = remaining.length ? idx % remaining.length : 0;
  updateFindCounter(root, note, ns);
}

function replaceAll(root) {
  const ns = ensureNotesState();
  const note = currentNote();
  if (!note || !ns.findQuery) return;
  const res = replaceAllMatches(note.body, ns.findQuery, ns.replaceText, ns.findCase);
  if (!res.count) { api.toast('Совпадений не найдено'); return; }
  const body = root.querySelector('.note-body');
  if (body) body.value = res.value;
  ns.findIndex = 0;
  updateNote('body', res.value, root);
  api.toast(`Заменено совпадений: ${res.count}`);
}

export function notesClick(id, e, root, action, key) {
  const ns = ensureNotesState();
  const note = currentNote();

  if (action === 'note-sidebar') { ns.sidebar = !ns.sidebar; api.refresh('notes'); return; }
  if (action === 'note-zen') { ns.zen = !ns.zen; api.refresh('notes'); root.querySelector('.note-body')?.focus({ preventScroll: true }); return; }
  if (action === 'note-select') {
    if (e.ctrlKey || e.metaKey) { api.open('notes', { newWindow: true, noteId: key }); return; }
    ns.selected = key;
    ns.findIndex = 0;
    ns.templateMenu = false;
    ns.exportMenu = false;
    if (root.querySelector('.air-notes, .mos-notes, .knt-notes')?.offsetWidth < 600) ns.sidebar = false;
    api.refresh('notes');
    return;
  }
  if (action === 'note-window') { api.open('notes', { newWindow: true, noteId: note?.id }); return; }
  if (action === 'note-new') { newNote(root); return; }
  if (action === 'note-insert') { insertNote(key, root); return; }

  if (action === 'note-view') {
    if (key === 'edit' || key === 'split' || key === 'preview') {
      ns.view = key;
      ns.templateMenu = false;
      ns.exportMenu = false;
      api.refresh('notes');
    }
    return;
  }
  if (action === 'note-filter') {
    if (key === 'all' || key === 'pinned' || key === 'tasks') {
      ns.filter = key;
      api.refresh('notes');
    }
    return;
  }
  if (action === 'note-tag') {
    ns.tag = ns.tag === key ? '' : key;
    api.refresh('notes');
    return;
  }
  if (action === 'note-sort') {
    ns.sort = ns.sort === 'updated' ? 'title' : 'updated';
    api.refresh('notes');
    return;
  }
  if (action === 'note-pin' && note) {
    note.pinned = !note.pinned;
    note.updated = Date.now();
    api.persist();
    api.refresh('notes');
    api.toast(note.pinned ? 'Заметка закреплена' : 'Заметка откреплена');
    return;
  }
  if (action === 'note-duplicate' && note) {
    const copy = api.fs.createNote((note.title || 'Без названия') + ' (копия)');
    copy.body = note.body;
    copy.pinned = false;
    copy.updated = Date.now();
    api.persist();
    ns.selected = copy.id;
    api.refresh('notes');
    api.toast('Копия заметки создана');
    return;
  }
  if (action === 'note-template-toggle') {
    ns.templateMenu = !ns.templateMenu;
    ns.exportMenu = false;
    api.refresh('notes');
    return;
  }
  if (action === 'note-template') {
    const tpl = NOTE_TEMPLATES.find(t => t.id === key);
    if (!tpl) return;
    const created = api.fs.createNote(tpl.title);
    created.body = tpl.body;
    created.updated = Date.now();
    api.persist();
    ns.selected = created.id;
    ns.templateMenu = false;
    api.refresh('notes');
    return;
  }
  if (action === 'note-find-toggle') {
    ns.findOpen = !ns.findOpen;
    ns.templateMenu = false;
    ns.exportMenu = false;
    api.refresh('notes');
    if (ns.findOpen) {
      const input = root.querySelector('[data-field="note-find"]');
      input?.focus({ preventScroll: true });
      input?.select();
    }
    return;
  }
  if (action === 'note-find-next') { selectMatchInEditor(root, 1); return; }
  if (action === 'note-find-prev') { selectMatchInEditor(root, -1); return; }
  if (action === 'note-find-case') {
    ns.findCase = !ns.findCase;
    ns.findIndex = 0;
    api.refresh('notes');
    return;
  }
  if (action === 'note-replace-one') { replaceOne(root); return; }
  if (action === 'note-replace-all') { replaceAll(root); return; }
  if (action === 'note-outline-toggle') {
    ns.outlineOpen = !ns.outlineOpen;
    api.refresh('notes');
    return;
  }
  if (action === 'note-jump-line') {
    const lineIdx = Number(key);
    const body = root.querySelector('.note-body');
    if (body) scrollBodyToLine(body, lineIdx);
    const previewNode = root.querySelector(`[data-note-preview] [data-note-line="${lineIdx}"]`);
    previewNode?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    return;
  }
  if (action === 'note-check-line' && note) {
    const next = toggleCheckLine(note.body, Number(key));
    const body = root.querySelector('.note-body');
    if (body) body.value = next;
    updateNote('body', next, root);
    return;
  }
  if (action === 'note-export-toggle') {
    ns.exportMenu = !ns.exportMenu;
    ns.templateMenu = false;
    api.refresh('notes');
    return;
  }
  if (action === 'note-export-fmt' && note) {
    const base = safeFileName(note.title);
    if (key === 'md') download(base + '.md', note.body, 'text/markdown;charset=utf-8');
    else if (key === 'html') download(base + '.html', exportNoteHtml(note.title, note.body), 'text/html;charset=utf-8');
    else download(base + '.txt', note.body, 'text/plain;charset=utf-8');
    ns.exportMenu = false;
    api.refresh('notes');
    return;
  }
  if (action === 'note-export' && note) {
    download(safeFileName(note.title) + '.txt', note.body);
    return;
  }
  if (action === 'note-delete' && note) {
    api.fs.trash(note.fileId);
    ns.selected = liveNotes()[0]?.id;
    api.persist();
    api.refresh('notes');
    api.refresh('trash');
    api.refresh('files');
    api.toast('Заметка перемещена в корзину');
  }
}
