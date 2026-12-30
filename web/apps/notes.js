import { api, local, formatDate, download } from './shared.js';
import { icon } from '../ui/icons.js';
import { formatDateLocale, formatDateTimeLocale, getLang } from '../core/i18n.js';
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

// Native Rust Notes 3.0 Engine (/system/notes/*) runtime bridge
export const rustNotesState = {
  online: false,
  checked: false,
  inflight: false,
  engine: null,
  version: null,
};

const rootRenderState = new WeakMap();

function getRenderState(root) {
  let st = rootRenderState.get(root);
  if (!st) {
    st = { timer: null, gen: 0 };
    rootRenderState.set(root, st);
  }
  return st;
}

function canUseRustNotes() {
  if (typeof fetch !== 'function' || typeof window === 'undefined') return false;
  if (typeof location === 'object' && location?.protocol && !/^https?:$/.test(location.protocol)) {
    return false;
  }
  return true;
}

async function rustNotesPost(path, payload) {
  if (!canUseRustNotes()) return null;
  try {
    const res = await fetch(path, {
      method: 'POST',
      cache: 'no-store',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res || !res.ok) return null;
    const data = await res.json();
    if (data && data.ok) {
      rustNotesState.online = true;
      rustNotesState.checked = true;
      return data;
    }
    return null;
  } catch {
    rustNotesState.checked = true;
    rustNotesState.online = false;
    return null;
  }
}

function applyRustRenderResult(root, note, data) {
  const preview = root.querySelector('[data-note-preview]');
  if (preview && typeof data.html === 'string') {
    preview.innerHTML = data.html;
  }

  const checkTotal = Number(data.checkTotal) || 0;
  const checkDone = Number(data.checkDone) || 0;
  const checksPct = checkTotal > 0 ? Math.round((checkDone / checkTotal) * 100) : 0;
  const metrics = {
    words: Number(data.words) || 0,
    chars: Number(data.chars) || 0,
    lines: Number(data.lines) || 0,
    minutes: Number(data.readingMinutes) || 1,
    checksTotal: checkTotal,
    checksDone: checkDone,
    checksPct,
  };

  const count = root.querySelector('[data-note-stats]') || root.querySelector('.note-footer > span');
  if (count) count.textContent = formatNoteStats(metrics);

  const chkWrap = root.querySelector('[data-note-check-wrap]');
  if (chkWrap) chkWrap.hidden = metrics.checksTotal === 0;
  const chkFill = root.querySelector('[data-note-check-progress]');
  if (chkFill) chkFill.style.width = `${metrics.checksPct}%`;
  const chkLabel = root.querySelector('[data-note-check-label]');
  if (chkLabel) chkLabel.textContent = `${metrics.checksDone} / ${metrics.checksTotal} · ${metrics.checksPct}%`;

  const outlineList = root.querySelector('[data-note-outline-list]');
  if (outlineList && Array.isArray(data.outline)) {
    outlineList.innerHTML = renderOutlineItems(data.outline);
  }

  const selected = [...(root.querySelectorAll?.('[data-action="note-select"]') || [])]
    .find(el => el.dataset?.id === note.id);
  const chk = selected?.querySelector?.('[data-note-item-checks]');
  if (chk) {
    if (metrics.checksTotal > 0) {
      chk.hidden = false;
      chk.innerHTML = `${icon('checklist')}${metrics.checksDone}/${metrics.checksTotal}`;
    } else {
      chk.hidden = true;
    }
  }
}

function scheduleRustRender(root, { debounceMs = 120, immediate = false } = {}) {
  if (!root || !canUseRustNotes()) return;
  if (rustNotesState.checked && !rustNotesState.online) return;
  const note = currentNote();
  if (!note) return;

  const st = getRenderState(root);
  if (st.timer) {
    clearTimeout(st.timer);
    st.timer = null;
  }
  const gen = ++st.gen;
  const noteId = note.id;
  const title = note.title || '';
  const body = note.body || '';

  const run = async () => {
    if (st.gen !== gen || root.isConnected === false) return;
    const data = await rustNotesPost('/system/notes/render', { title, body });
    if (!data || !data.ok) return;
    if (st.gen !== gen || root.isConnected === false) return;
    const active = currentNote();
    if (!active || active.id !== noteId || (active.body || '') !== body || (active.title || '') !== title) {
      return;
    }
    applyRustRenderResult(root, active, data);
  };

  if (immediate || debounceMs <= 0) {
    void run();
  } else {
    st.timer = setTimeout(() => {
      st.timer = null;
      void run();
    }, debounceMs);
  }
}

export function probeRustNotesStatus(root) {
  if (!canUseRustNotes() || rustNotesState.checked || rustNotesState.inflight) return null;
  rustNotesState.inflight = true;
  return fetch('/system/notes/status', { cache: 'no-store' })
    .then(res => (res && res.ok ? res.json() : null))
    .then(data => {
      if (data && data.ok) {
        rustNotesState.online = true;
        rustNotesState.engine = data.engine || 'rust-notes-3.0';
        rustNotesState.version = data.version || '3.0.0';
        if (root && root.isConnected !== false && root.querySelector?.('[data-note-preview]')) {
          scheduleRustRender(root, { immediate: true });
        }
      } else {
        rustNotesState.online = false;
      }
      return data;
    })
    .catch(() => {
      rustNotesState.online = false;
      return null;
    })
    .finally(() => {
      rustNotesState.checked = true;
      rustNotesState.inflight = false;
    });
}

function applyNoteBody(root, next) {
  const body = root.querySelector('.note-body');
  if (body) body.value = next;
  updateNote('body', next, root);
}

function localExportNote(note, format) {
  const base = safeFileName(note.title);
  if (format === 'md') {
    download(base + '.md', note.body, 'text/markdown;charset=utf-8');
  } else if (format === 'html') {
    download(base + '.html', exportNoteHtml(note.title, note.body), 'text/html;charset=utf-8');
  } else {
    download(base + '.txt', note.body, 'text/plain;charset=utf-8');
  }
}

function exportNoteWithFallback(note, format) {
  const fmt = format === 'md' || format === 'html' ? format : 'txt';
  if (!canUseRustNotes() || (rustNotesState.checked && !rustNotesState.online)) {
    localExportNote(note, fmt);
    return;
  }
  const title = note.title || '';
  const body = note.body || '';
  void rustNotesPost('/system/notes/export', { title, body, format: fmt }).then(data => {
    if (data && data.ok && typeof data.content === 'string' && data.filename) {
      download(data.filename, data.content, data.mime || 'text/plain;charset=utf-8');
    } else {
      localExportNote({ title, body }, fmt);
    }
  });
}

export function currentNote() {
  return liveNotes().find(n => n.id === local.notes?.selected) || liveNotes()[0];
}

function ensureNotesState() {
  const s = local.notes;
  if (!s) {
    return {
      selected: null, sidebar: true, query: '', view: 'edit', filter: 'all', tag: '',
      sort: 'updated', findOpen: false, findQuery: '', replaceText: '', findCase: false,
      findIndex: 0, outlineOpen: false, templateMenu: false, exportMenu: false, zen: false,
    };
  }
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
  if (!('zen' in s)) s.zen = false;
  return s;
}

const SORT_ORDER = ['updated', 'title', 'created'];

function formatNoteStats(m) {
  const base = `${m.words} сл. · ${m.chars} симв. · ~${m.minutes} мин`;
  return m.checksTotal > 0 ? `${base} · ${m.checksDone}/${m.checksTotal} задач` : base;
}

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
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], getLang()))
    .map(([t]) => t);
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
  const saved = api.isSaved() ? 'Сохранено' : 'Проверьте сообщение о сохранении';
  const allTags = collectAllTags(all);
  const metrics = note
    ? noteMetrics(note.body)
    : { words: 0, chars: 0, lines: 0, minutes: 0, checksTotal: 0, checksDone: 0, checksPct: 0 };
  const stats = note ? formatNoteStats(metrics) : '';
  const outline = note ? extractOutline(note.body) : [];
  const previewHtml = note ? renderNoteMarkdown(note.body) : '';
  const matches = note && ns.findOpen ? findMatches(note.body, ns.findQuery, ns.findCase) : [];
  const findIndex = matches.length ? ((ns.findIndex % matches.length) + matches.length) % matches.length : 0;

  return renderNotesModern('mosaic', {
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
    tagsOf: extractTags,
  });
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
  if (canUseRustNotes()) {
    const st = getRenderState(root);
    if (st.timer) {
      clearTimeout(st.timer);
      st.timer = null;
    }
    st.gen += 1;
    probeRustNotesStatus(root);
    if (rustNotesState.online && root.querySelector?.('[data-note-preview]')) {
      scheduleRustRender(root, { immediate: true });
    }
  }

  const findEl = root.querySelector('[data-field="note-find"]');
  if (findEl) {
    findEl.oninput = e => { notesInput('note-find', e.target.value, root); };
  }
  const repEl = root.querySelector('[data-field="note-replace"]');
  if (repEl) {
    repEl.oninput = e => { notesInput('note-replace', e.target.value, root); };
  }

  const shell = root.querySelector('.mos-notes');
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
    const previewSpan = selected.querySelector('.note-item-snippet');
    if (previewSpan) previewSpan.textContent = note.body.replace(/\s+/g, ' ').trim().slice(0, 72) || 'Пустая заметка';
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

  const count = root.querySelector('[data-note-stats]') || root.querySelector('.note-footer > span');
  if (count) count.textContent = formatNoteStats(metrics);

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

  scheduleRustRender(root, { debounceMs: 120 });

  const status = root.querySelector('.note-autosave');
  if (status) {
    if (saved) {
      status.textContent = 'Сохранение…';
      api.flushWrites().then(ok => { if (status.isConnected) status.textContent = ok ? 'Сохранено' : 'Проверьте сообщение о сохранении'; });
    } else status.textContent = 'Проверьте сообщение о сохранении';
  }
}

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
    if (root.querySelector('.mos-notes')?.offsetWidth < 600) ns.sidebar = false;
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
    if (SORT_ORDER.includes(key)) {
      ns.sort = key;
    } else {
      ns.sort = SORT_ORDER[(SORT_ORDER.indexOf(ns.sort) + 1) % SORT_ORDER.length];
    }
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
    const line = Number(key);
    if (!canUseRustNotes() || (rustNotesState.checked && !rustNotesState.online)) {
      applyNoteBody(root, toggleCheckLine(note.body, line));
      return;
    }
    const noteId = note.id;
    const baseBody = note.body;
    const st = getRenderState(root);
    const gen = ++st.gen;
    void rustNotesPost('/system/notes/toggle-check', { body: baseBody, line }).then(data => {
      const active = currentNote();
      if (!active || active.id !== noteId || active.body !== baseBody || st.gen !== gen) return;
      const next = (data && data.ok && typeof data.body === 'string')
        ? data.body
        : toggleCheckLine(baseBody, line);
      applyNoteBody(root, next);
    });
    return;
  }
  if (action === 'note-export-toggle') {
    ns.exportMenu = !ns.exportMenu;
    ns.templateMenu = false;
    api.refresh('notes');
    return;
  }
  if (action === 'note-export-fmt' && note) {
    exportNoteWithFallback(note, key);
    ns.exportMenu = false;
    api.refresh('notes');
    return;
  }
  if (action === 'note-export' && note) {
    exportNoteWithFallback(note, 'txt');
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
