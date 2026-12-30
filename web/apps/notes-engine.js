// KarrentaOS 7.7 — Блокнот 3.0: чистое ядро (zero DOM dependencies).

export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}[c]));

export const NOTE_TEMPLATES = [
  {
    id: 'blank',
    name: 'Пустая заметка',
    title: 'Новая заметка',
    body: '',
  },
  {
    id: 'dayplan',
    name: 'План дня',
    title: 'План дня',
    body: [
      '# План дня',
      '',
      '## Главные задачи',
      '☐ Определить 3 приоритета',
      '☐ Разобрать входящие сообщения',
      '☐ Запланировать перерыв',
      '',
      '## Встречи и звонки',
      '• 10:00 — ',
      '• 14:30 — ',
      '',
      '## Итоги',
      '❝ ',
      '',
      '#план #день',
    ].join('\n'),
  },
  {
    id: 'meeting',
    name: 'Встреча',
    title: 'Заметки со встречи',
    body: [
      '# Заметки со встречи',
      '',
      '**Участники:** ',
      '**Дата:** ',
      '',
      '## Повестка',
      '1. Статус текущих задач',
      '2. Открытые вопросы',
      '3. Следующие шаги',
      '',
      '## Решения',
      '• ',
      '',
      '## Договорённости',
      '☐ Отправить резюме встречи',
      '☐ Обновить сроки',
      '',
      '#встреча #работа',
    ].join('\n'),
  },
  {
    id: 'project',
    name: 'Проект',
    title: 'Карточка проекта',
    body: [
      '# Название проекта',
      '',
      '## Цель',
      'Краткое описание ожидаемого результата.',
      '',
      '## Этапы',
      '☐ Исследование и требования',
      '☐ Прототип',
      '☐ Реализация',
      '☐ Проверка и запуск',
      '',
      '## План и сроки',
      '| Этап | Срок | Статус |',
      '| --- | --- | --- |',
      '| Старт | — | В плане |',
      '| Релиз | — | Ожидает |',
      '',
      '## Ссылки и заметки',
      '• ',
      '',
      '#проект',
    ].join('\n'),
  },
  {
    id: 'checklist',
    name: 'Чек-лист',
    title: 'Чек-лист',
    body: [
      '# Чек-лист',
      '',
      '## Подготовка',
      '☐ Проверить исходные данные',
      '☐ Подготовить материалы',
      '',
      '## Выполнение',
      '☐ Шаг 1',
      '☐ Шаг 2',
      '☐ Шаг 3',
      '',
      '## Проверка',
      '☐ Убедиться, что всё готово',
      '',
      '#чеклист #задачи',
    ].join('\n'),
  },
];

const FENCE_RE = /^\s*```/;
const CHECK_LINE_RE = /^(\s*)(?:(☐|☑)\s*|([-*])\s+\[([ xX])\]\s*)(.*)$/;
const HEADING_RE = /^(#{1,3})\s+(.+?)\s*$/;
const TAG_RE = /(?<=^|\s)#([\p{L}\p{N}_][\p{L}\p{N}_-]*)/gu;

function normalizeText(body) {
  return String(body ?? '');
}

function splitLines(body) {
  return normalizeText(body).split(/\r?\n/);
}

/**
 * Estimates reading time in minutes (200 words/min, minimum 1 min).
 */
export function readingTimeMinutes(body) {
  const words = (normalizeText(body).trim().match(/\S+/g) || []).length;
  return Math.max(1, Math.round(words / 200));
}

/**
 * Counts checklist items outside fenced code blocks.
 */
export function checklistStats(body) {
  const rawLines = splitLines(body);
  let total = 0;
  let done = 0;
  let inFence = false;
  for (const line of rawLines) {
    if (FENCE_RE.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const m = line.match(CHECK_LINE_RE);
    if (!m) continue;
    total++;
    if (m[2] === '☑' || (m[4] && m[4].toLowerCase() === 'x')) {
      done++;
    }
  }
  const pct = total ? Math.round((done / total) * 100) : 0;
  return { total, done, pct };
}

/**
 * Computes word/char/line/reading-time and checklist completion metrics,
 * ignoring fenced code blocks for checklist counting.
 */
export function noteMetrics(body) {
  const text = normalizeText(body);
  const words = (text.trim().match(/\S+/g) || []).length;
  const chars = text.length;
  const rawLines = splitLines(text);
  const lines = text.length === 0 ? 0 : rawLines.length;
  const minutes = Math.max(1, Math.round(words / 200));
  const { total: checksTotal, done: checksDone, pct: checksPct } = checklistStats(text);
  return { words, chars, lines, minutes, checksTotal, checksDone, checksPct };
}

/**
 * Extracts unique lowercase `#тег` strings outside fenced code blocks and inline code.
 * Ignores Markdown headings (`# Heading`).
 */
export function extractTags(body) {
  const lines = splitLines(body);
  const seen = new Set();
  const tags = [];
  let inFence = false;

  for (const line of lines) {
    if (FENCE_RE.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    // Skip inline code spans so `#not-a-tag` inside backticks is ignored.
    const cleaned = line.replace(/`[^`]*`/g, ' ');
    TAG_RE.lastIndex = 0;
    let m;
    while ((m = TAG_RE.exec(cleaned)) !== null) {
      const tag = m[1].toLowerCase();
      if (!seen.has(tag)) {
        seen.add(tag);
        tags.push(tag);
      }
    }
  }
  return tags;
}

/**
 * Extracts `#`, `##`, `###` headings outside fenced code blocks with 0-based line indices.
 */
export function extractOutline(body) {
  const lines = splitLines(body);
  const outline = [];
  let inFence = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (FENCE_RE.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const m = line.match(HEADING_RE);
    if (m) {
      outline.push({ level: m[1].length, text: m[2].trim(), line: i });
    }
  }
  return outline;
}

/**
 * Toggles `☐`↔`☑` or `- [ ]`↔`- [x]` (and `* [ ]`↔`* [x]`) on the exact 0-based line.
 */
export function toggleCheckLine(body, lineIndex) {
  const text = normalizeText(body);
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const idx = Number(lineIndex);
  if (!Number.isInteger(idx) || idx < 0 || idx >= lines.length) return text;

  const line = lines[idx];
  const m = line.match(/^(\s*)(☐|☑)/);
  if (m) {
    const next = m[2] === '☐' ? '☑' : '☐';
    lines[idx] = m[1] + next + line.slice(m[0].length);
    return lines.join(eol);
  }
  const md = line.match(/^(\s*[-*]\s+)\[([ xX])\]/);
  if (md) {
    const next = md[2].toLowerCase() === 'x' ? ' ' : 'x';
    lines[idx] = md[1] + '[' + next + ']' + line.slice(md[0].length);
    return lines.join(eol);
  }
  return text;
}

function lineBounds(text, pos) {
  const safePos = Math.max(0, Math.min(text.length, pos));
  const start = text.lastIndexOf('\n', safePos - 1) + 1;
  const nl = text.indexOf('\n', safePos);
  const end = nl < 0 ? text.length : nl;
  return { start, end };
}

/**
 * Pure formatting engine returning `{ value, start, end }`.
 */
export function applyFormat(body, selStart, selEnd, kind) {
  const text = normalizeText(body);
  let start = Math.max(0, Math.min(text.length, Number.isFinite(selStart) ? selStart : 0));
  let end = Math.max(start, Math.min(text.length, Number.isFinite(selEnd) ? selEnd : start));
  const selected = text.slice(start, end);

  const wrap = (open, close = open) => {
    // Unwrap if the outer text already wraps the selection.
    if (
      start >= open.length &&
      text.slice(start - open.length, start) === open &&
      text.slice(end, end + close.length) === close
    ) {
      const value = text.slice(0, start - open.length) + selected + text.slice(end + close.length);
      return { value, start: start - open.length, end: end - open.length };
    }
    // Unwrap if the selection itself includes the wrapper.
    if (
      selected.length >= open.length + close.length &&
      selected.startsWith(open) &&
      selected.endsWith(close)
    ) {
      const inner = selected.slice(open.length, selected.length - close.length);
      const value = text.slice(0, start) + inner + text.slice(end);
      return { value, start, end: start + inner.length };
    }
    const inserted = open + selected + close;
    const value = text.slice(0, start) + inserted + text.slice(end);
    return {
      value,
      start: start + open.length,
      end: start + open.length + selected.length,
    };
  };

  if (kind === 'bold') return wrap('**');
  if (kind === 'italic') return wrap('*');
  if (kind === 'strike') return wrap('~~');
  if (kind === 'code') return wrap('`');

  if (kind === 'heading1' || kind === 'heading') {
    const prefix = kind === 'heading1' ? '# ' : '## ';
    const b = lineBounds(text, start);
    const line = text.slice(b.start, b.end);
    let nextLine;
    let delta;
    if (line.startsWith(prefix)) {
      nextLine = line.slice(prefix.length);
      delta = -prefix.length;
    } else if (/^#{1,3}\s+/.test(line)) {
      const oldPrefix = line.match(/^#{1,3}\s+/)[0];
      nextLine = prefix + line.slice(oldPrefix.length);
      delta = prefix.length - oldPrefix.length;
    } else {
      nextLine = prefix + line;
      delta = prefix.length;
    }
    const value = text.slice(0, b.start) + nextLine + text.slice(b.end);
    return {
      value,
      start: Math.max(b.start, start + delta),
      end: Math.max(b.start, end + delta),
    };
  }

  const prefixMap = { check: '☐ ', bullet: '• ', ordered: '1. ', quote: '❝ ' };
  if (kind in prefixMap) {
    const prefix = prefixMap[kind];
    const b = lineBounds(text, start);
    const line = text.slice(b.start, b.end);
    if (line.startsWith(prefix)) {
      const value = text.slice(0, b.start) + line.slice(prefix.length) + text.slice(b.end);
      return {
        value,
        start: Math.max(b.start, start - prefix.length),
        end: Math.max(b.start, end - prefix.length),
      };
    }
    const value = text.slice(0, b.start) + prefix + line + text.slice(b.end);
    return { value, start: start + prefix.length, end: end + prefix.length };
  }

  if (kind === 'codeblock') {
    const before = start > 0 && text[start - 1] !== '\n' ? '\n' : '';
    const after = end < text.length && text[end] !== '\n' ? '\n' : '';
    const open = before + '```\n';
    const close = '\n```' + after;
    const inserted = open + selected + close;
    const value = text.slice(0, start) + inserted + text.slice(end);
    const innerStart = start + open.length;
    return { value, start: innerStart, end: innerStart + selected.length };
  }

  if (kind === 'table') {
    const before = start > 0 && text[start - 1] !== '\n' ? '\n' : '';
    const after = end < text.length && text[end] !== '\n' ? '\n' : '';
    const tpl = '| Колонка 1 | Колонка 2 |\n| --- | --- |\n| Значение 1 | Значение 2 |';
    const inserted = before + tpl + after;
    const value = text.slice(0, start) + inserted + text.slice(end);
    const caret = start + before.length + 2;
    return { value, start: caret, end: caret + 'Колонка 1'.length };
  }

  if (kind === 'rule') {
    const b = lineBounds(text, end);
    const rule = '\n────────────\n';
    const value = text.slice(0, b.end) + rule + text.slice(b.end);
    const caret = b.end + rule.length;
    return { value, start: caret, end: caret };
  }

  return { value: text, start, end };
}

/**
 * Returns non-overlapping `{ start, end }` match offsets.
 */
export function findMatches(body, query, caseSensitive = false) {
  const text = normalizeText(body);
  const needleRaw = String(query ?? '');
  if (!needleRaw) return [];

  const haystack = caseSensitive ? text : text.toLowerCase();
  const needle = caseSensitive ? needleRaw : needleRaw.toLowerCase();
  if (!needle.length) return [];

  const matches = [];
  let pos = 0;
  while (pos <= haystack.length - needle.length) {
    const idx = haystack.indexOf(needle, pos);
    if (idx === -1) break;
    matches.push({ start: idx, end: idx + needle.length });
    pos = idx + needle.length;
  }
  return matches;
}

/**
 * Replaces a single `{ start, end }` match in `body`.
 */
export function replaceMatch(body, match, replacement) {
  const text = normalizeText(body);
  if (!match || !Number.isInteger(match.start) || !Number.isInteger(match.end)) {
    return { value: text, cursor: 0 };
  }
  const rep = String(replacement ?? '');
  const s = Math.max(0, Math.min(text.length, match.start));
  const e = Math.max(s, Math.min(text.length, match.end));
  return {
    value: text.slice(0, s) + rep + text.slice(e),
    cursor: s + rep.length,
  };
}

/**
 * Replaces all non-overlapping matches of `query` in `body`.
 */
export function replaceAllMatches(body, query, replacement, caseSensitive = false) {
  const text = normalizeText(body);
  const matches = findMatches(text, query, caseSensitive);
  if (!matches.length) return { value: text, count: 0 };
  const rep = String(replacement ?? '');
  let out = '';
  let last = 0;
  for (const m of matches) {
    out += text.slice(last, m.start) + rep;
    last = m.end;
  }
  out += text.slice(last);
  return { value: out, count: matches.length };
}

/**
 * Filters and sorts notes. Pinned notes ALWAYS appear first.
 */
export function filterAndSortNotes(notes, { query = '', filter = 'all', tag = '', sort = 'updated' } = {}) {
  const list = Array.isArray(notes) ? notes.filter(n => n && !n.deleted) : [];
  const q = String(query ?? '').trim().toLowerCase();
  const cleanTag = String(tag ?? '').trim().replace(/^#/, '').toLowerCase();

  const filtered = list.filter(note => {
    if (filter === 'pinned' && !note.pinned) return false;
    if (filter === 'tasks' && noteMetrics(note.body).checksTotal === 0) return false;
    if (cleanTag && !extractTags(note.body).includes(cleanTag)) return false;
    if (q) {
      const hay = ((note.title || '') + ' ' + (note.body || '')).toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return filtered.sort((a, b) => {
    const pinDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
    if (pinDiff !== 0) return pinDiff;
    if (sort === 'title') {
      const cmp = String(a.title || '').localeCompare(String(b.title || ''), 'ru', { sensitivity: 'base' });
      if (cmp !== 0) return cmp;
    }
    if (sort === 'created') {
      const diff = (b.created || b.updated || 0) - (a.created || a.updated || 0);
      if (diff !== 0) return diff;
    }
    return (b.updated || 0) - (a.updated || 0);
  });
}

function safeHttpUrl(url) {
  const raw = String(url ?? '').trim().replace(/&amp;/g, '&');
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return esc(parsed.href);
    }
  } catch {
    return null;
  }
  return null;
}

function renderInline(rawLine) {
  const slots = [];
  const hold = (html) => {
    const key = `\u0000NMD${slots.length}\u0000`;
    slots.push(html);
    return key;
  };

  // Escape EVERYTHING first for strict XSS safety.
  let s = esc(rawLine);

  // Inline code spans protected from further parsing.
  s = s.replace(/`([^`\n]+)`/g, (_, code) => hold(`<code>${code}</code>`));

  // Safe links `[text](url)` with strict http/https whitelist.
  s = s.replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (full, label, href) => {
    const safe = safeHttpUrl(href);
    if (!safe) return full;
    return hold(`<a href="${safe}" target="_blank" rel="noopener noreferrer">${label}</a>`);
  });

  // Inline `#тег` badges (not preceded by word char, not `# `).
  s = s.replace(/(?<=^|\s)#([\p{L}\p{N}_][\p{L}\p{N}_-]*)/gu, (_, tag) => {
    const lower = tag.toLowerCase();
    return hold(`<button type="button" class="note-md-tag" data-action="note-tag" data-id="${esc(lower)}">#${tag}</button>`);
  });

  // Emphasis & strikethrough.
  s = s.replace(/\*\*([^\n*]+(?:\*(?!\*)[^\n*]*)*)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/~~([^\n~]+)~~/g, '<del>$1</del>');
  s = s.replace(/(?<!\*)\*([^\n*]+)\*(?!\*)/g, '<em>$1</em>');

  // Restore placeholders.
  s = s.replace(/\u0000NMD(\d+)\u0000/g, (_, i) => slots[Number(i)] ?? '');
  return s;
}

function isRuleLine(line) {
  const t = line.trim();
  return /^(?:[-*_]\s*){3,}$/.test(t) || /^─{3,}$/.test(t);
}

function splitTableCells(line) {
  const t = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return t.split('|').map(c => c.trim());
}

function isTableDivider(line) {
  const t = line.trim();
  if (!t.includes('|')) return false;
  const cells = splitTableCells(t);
  return cells.length > 0 && cells.every(c => /^:?-{2,}:?$/.test(c));
}

/**
 * XSS-safe Markdown renderer for Блокнот 2.0 live preview & HTML export.
 */
export function renderNoteMarkdown(body) {
  const text = normalizeText(body);
  if (!text.trim()) {
    return '<p class="note-md-empty">Начните писать — здесь появится предпросмотр.</p>';
  }

  const lines = splitLines(text);
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block.
    const fenceOpen = line.match(/^\s*```([\w.+-]*)\s*$/);
    if (fenceOpen) {
      const lang = fenceOpen[1] || '';
      const codeLines = [];
      const startLine = i;
      i++;
      while (i < lines.length && !FENCE_RE.test(lines[i])) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      const badge = lang ? `<span class="note-md-lang">${esc(lang)}</span>` : '';
      out.push(`<div class="note-md-codewrap" data-note-line="${startLine}">${badge}<pre><code>${esc(codeLines.join('\n'))}</code></pre></div>`);
      continue;
    }

    // Blank line.
    if (!line.trim()) {
      i++;
      continue;
    }

    // Heading h1..h3.
    const h = line.match(HEADING_RE);
    if (h) {
      const lvl = h[1].length;
      out.push(`<h${lvl} data-note-line="${i}">${renderInline(h[2])}</h${lvl}>`);
      i++;
      continue;
    }

    // Horizontal rule.
    if (isRuleLine(line)) {
      out.push(`<hr data-note-line="${i}">`);
      i++;
      continue;
    }

    // Pipe table.
    if (line.includes('|') && i + 1 < lines.length && isTableDivider(lines[i + 1])) {
      const startLine = i;
      const headers = splitTableCells(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        rows.push(splitTableCells(lines[i]));
        i++;
      }
      const headHtml = headers.map(c => `<th>${renderInline(c)}</th>`).join('');
      const bodyHtml = rows
        .map(r => `<tr>${headers.map((_, ci) => `<td>${renderInline(r[ci] ?? '')}</td>`).join('')}</tr>`)
        .join('');
      out.push(`<div class="note-md-tablewrap" data-note-line="${startLine}"><table class="note-md-table"><thead><tr>${headHtml}</tr></thead><tbody>${bodyHtml}</tbody></table></div>`);
      continue;
    }

    // Blockquote (`> ` or `❝ `).
    if (/^\s*(?:>|❝)\s?/.test(line)) {
      const startLine = i;
      const qLines = [];
      while (i < lines.length && /^\s*(?:>|❝)\s?/.test(lines[i])) {
        qLines.push(lines[i].replace(/^\s*(?:>|❝)\s?/, ''));
        i++;
      }
      out.push(`<blockquote data-note-line="${startLine}">${qLines.map(renderInline).join('<br>')}</blockquote>`);
      continue;
    }

    // Checklist items (`☐`, `☑`, `- [ ]`, `- [x]`, `* [ ]`, `* [x]`).
    if (CHECK_LINE_RE.test(line)) {
      const items = [];
      while (i < lines.length) {
        const cm = lines[i].match(CHECK_LINE_RE);
        if (!cm) break;
        const done = cm[2] === '☑' || Boolean(cm[4] && cm[4].toLowerCase() === 'x');
        const checkMark = done
          ? '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true"><path d="M3 8.5L6.5 12L13 4.5"/></svg>'
          : '';
        items.push(`<button type="button" class="note-md-check" data-action="note-check-line" data-id="${i}" aria-pressed="${done}"${done ? ' data-done="true"' : ''} data-note-line="${i}"><span class="note-md-box" aria-hidden="true">${checkMark}</span><span class="note-md-check-text">${renderInline(cm[5])}</span></button>`);
        i++;
      }
      out.push(`<div class="note-md-checklist">${items.join('')}</div>`);
      continue;
    }

    // Bullet list (`- `, `* `, `• `).
    if (/^\s*(?:[-*•])\s+/.test(line)) {
      const items = [];
      while (i < lines.length) {
        const bm = lines[i].match(/^\s*(?:[-*•])\s+(.*)$/);
        if (!bm || CHECK_LINE_RE.test(lines[i])) break;
        items.push(`<li data-note-line="${i}">${renderInline(bm[1])}</li>`);
        i++;
      }
      out.push(`<ul class="note-md-list">${items.join('')}</ul>`);
      continue;
    }

    // Ordered list (`1. `).
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items = [];
      while (i < lines.length) {
        const om = lines[i].match(/^\s*\d+[.)]\s+(.*)$/);
        if (!om) break;
        items.push(`<li data-note-line="${i}">${renderInline(om[1])}</li>`);
        i++;
      }
      out.push(`<ol class="note-md-list">${items.join('')}</ol>`);
      continue;
    }

    // Regular paragraph (group contiguous non-special lines).
    const startLine = i;
    const pLines = [];
    while (i < lines.length) {
      const cur = lines[i];
      if (!cur.trim()) break;
      if (
        FENCE_RE.test(cur) ||
        HEADING_RE.test(cur) ||
        isRuleLine(cur) ||
        CHECK_LINE_RE.test(cur) ||
        /^\s*(?:>|❝)\s?/.test(cur) ||
        /^\s*(?:[-*•])\s+/.test(cur) ||
        /^\s*\d+[.)]\s+/.test(cur) ||
        (cur.includes('|') && i + 1 < lines.length && isTableDivider(lines[i + 1]))
      ) {
        break;
      }
      pLines.push(cur);
      i++;
    }
    if (pLines.length) {
      out.push(`<p data-note-line="${startLine}">${pLines.map(renderInline).join('<br>')}</p>`);
    } else {
      i++;
    }
  }

  return out.join('\n');
}

/**
 * Generates a standalone UTF-8 HTML document wrapping `renderNoteMarkdown(body)`.
 */
export function exportNoteHtml(title, body) {
  const safeTitle = esc(title || 'Заметка');
  const htmlBody = renderNoteMarkdown(body);
  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${safeTitle}</title>
<style>
  :root { color-scheme: light dark; }
  body { font: 16px/1.65 system-ui, -apple-system, "Segoe UI", sans-serif; max-width: 780px; margin: 40px auto; padding: 0 24px; color: #16181d; background: #fff; }
  @media (prefers-color-scheme: dark) {
    body { color: #e9ecf2; background: #14171d; }
    pre, blockquote, th { background: #1e232c !important; }
    th, td, hr { border-color: #303746 !important; }
  }
  h1, h2, h3 { line-height: 1.25; margin: 1.4em 0 .5em; }
  h1 { font-size: 2rem; margin-top: 0; border-bottom: 1px solid #d7dce6; padding-bottom: .3em; }
  p { margin: .65em 0; }
  code { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: .92em; padding: 2px 6px; border-radius: 5px; background: rgba(127,127,127,.14); }
  pre { overflow-x: auto; padding: 14px 16px; border-radius: 8px; background: #f3f5f8; margin: 1em 0; }
  pre code { background: none; padding: 0; }
  .note-md-codewrap { position: relative; }
  .note-md-lang { position: absolute; top: 8px; right: 10px; font-size: 11px; text-transform: uppercase; opacity: .65; }
  blockquote { margin: 1em 0; padding: 10px 16px; border-left: 4px solid #EF4444; background: #F5F5F5; }
  hr { border: 0; border-top: 2px solid #D4D4D4; margin: 1.4em 0; }
  table { border-collapse: collapse; width: 100%; margin: 1em 0; }
  th, td { border: 2px solid #D4D4D4; padding: 8px 12px; text-align: left; }
  th { background: #F5F5F5; font-weight: 700; }
  .note-md-checklist { display: flex; flex-direction: column; gap: 6px; margin: .85em 0; }
  .note-md-check { display: flex; align-items: flex-start; gap: 12px; width: 100%; background: #FAFAFA; border: 2px solid #E5E5E5; padding: 8px 12px; font: inherit; color: #0A0A0A; text-align: left; }
  .note-md-box { width: 20px; height: 20px; border: 2px solid #0A0A0A; background: #FAFAFA; display: inline-grid; place-items: center; flex: none; }
  .note-md-box svg { width: 14px; height: 14px; display: block; }
  .note-md-check[aria-pressed="true"] { background: #F5F5F5; border-color: #D4D4D4; box-shadow: inset 4px 0 0 0 #EF4444; }
  .note-md-check[aria-pressed="true"] .note-md-box { background: #EF4444; border-color: #EF4444; color: #0A0A0A; }
  .note-md-check[aria-pressed="true"] .note-md-check-text { text-decoration: line-through; text-decoration-thickness: 2px; color: #737373; }
  .note-md-tag { border: 2px solid #D4D4D4; background: #F5F5F5; color: #0A0A0A; padding: 1px 7px; font: 700 .85em/1.3 monospace; }
  a { color: #0A0A0A; text-decoration: underline; text-underline-offset: 2px; }
</style>
</head>
<body>
<article>
<h1>${safeTitle}</h1>
${htmlBody}
</article>
</body>
</html>`;
}
