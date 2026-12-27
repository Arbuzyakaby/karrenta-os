import test from 'node:test';
import assert from 'node:assert/strict';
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
} from '../web/apps/notes-engine.js';

test('NOTE_TEMPLATES defines the 5 required Russian templates', () => {
  assert.deepEqual(
    NOTE_TEMPLATES.map(t => t.id),
    ['blank', 'dayplan', 'meeting', 'project', 'checklist'],
  );
  for (const tpl of NOTE_TEMPLATES) {
    assert.ok(typeof tpl.name === 'string' && tpl.name.length > 0);
    assert.ok(typeof tpl.title === 'string' && tpl.title.length > 0);
    assert.equal(typeof tpl.body, 'string');
  }
  assert.equal(NOTE_TEMPLATES.find(t => t.id === 'blank').body, '');
  assert.ok(noteMetrics(NOTE_TEMPLATES.find(t => t.id === 'dayplan').body).checksTotal > 0);
  assert.ok(noteMetrics(NOTE_TEMPLATES.find(t => t.id === 'checklist').body).checksTotal > 0);
});

test('noteMetrics counts words, chars, lines, reading time and checklists outside code fences', () => {
  assert.deepEqual(noteMetrics(''), {
    words: 0, chars: 0, lines: 0, minutes: 1, checksTotal: 0, checksDone: 0, checksPct: 0,
  });

  const body = [
    '# Заголовок',
    '☐ Первая',
    '☑ Вторая',
    '- [ ] Третья',
    '- [x] Четвёртая',
    '* [X] Пятая',
    '```md',
    '☐ Внутри кода не считается',
    '- [ ] И это тоже',
    '```',
  ].join('\n');

  const m = noteMetrics(body);
  assert.equal(m.checksTotal, 5);
  assert.equal(m.checksDone, 3);
  assert.equal(m.checksPct, 60);
  assert.equal(m.lines, 10);
  assert.equal(m.chars, body.length);
  assert.ok(m.words > 10);
  assert.equal(m.minutes, 1);
});

test('extractTags returns unique lowercase unicode tags and ignores headings and code', () => {
  const body = [
    '# Заголовок не тег',
    '## Тоже не тег',
    'Текст #Работа #учёба_2026 #План-Б #работа',
    'Два подряд: #один #два',
    'Внутри строки не#тег и `#в_коде`',
    '```txt',
    '#в_блоке_кода',
    '```',
    'Чистый хеш # и ещё #',
  ].join('\n');

  assert.deepEqual(
    extractTags(body),
    ['работа', 'учёба_2026', 'план-б', 'один', 'два'],
  );
});

test('extractOutline returns h1..h3 headings with 0-based line indices outside code fences', () => {
  const body = [
    '# Раздел 1',
    'Обычный текст',
    '## Подраздел 1.1',
    '```bash',
    '# комментарий в коде',
    '## тоже в коде',
    '```',
    '### Деталь',
    '#### Глубокий (вне h1..h3)',
    '#РазделБезПробела',
  ].join('\n');

  assert.deepEqual(extractOutline(body), [
    { level: 1, text: 'Раздел 1', line: 0 },
    { level: 2, text: 'Подраздел 1.1', line: 2 },
    { level: 3, text: 'Деталь', line: 7 },
  ]);
});

test('toggleCheckLine toggles ☐/☑ and - [ ]/- [x] on exact line preserving indentation and CRLF', () => {
  const sample = '  ☐ Задача 1\r\n- [ ] Задача 2\r\n* [X] Задача 3\r\nОбычная строка';
  const s1 = toggleCheckLine(sample, 0);
  assert.equal(s1.split('\r\n')[0], '  ☑ Задача 1');
  const s2 = toggleCheckLine(s1, 0);
  assert.equal(s2.split('\r\n')[0], '  ☐ Задача 1');

  const s3 = toggleCheckLine(s2, 1);
  assert.equal(s3.split('\r\n')[1], '- [x] Задача 2');
  const s4 = toggleCheckLine(s3, 2);
  assert.equal(s4.split('\r\n')[2], '* [ ] Задача 3');

  // Non-check and out-of-range lines are unchanged.
  assert.equal(toggleCheckLine(sample, 3), sample);
  assert.equal(toggleCheckLine(sample, -1), sample);
  assert.equal(toggleCheckLine(sample, 99), sample);
});

test('applyFormat supports all 12 formatting kinds and toggles wrappers', () => {
  let r = applyFormat('привет мир', 7, 10, 'bold');
  assert.equal(r.value, 'привет **мир**');
  assert.equal(r.value.slice(r.start, r.end), 'мир');
  // Calling bold again unwraps surrounding `**`.
  r = applyFormat(r.value, r.start, r.end, 'bold');
  assert.equal(r.value, 'привет мир');

  assert.equal(applyFormat('слово', 0, 5, 'italic').value, '*слово*');
  assert.equal(applyFormat('слово', 0, 5, 'strike').value, '~~слово~~');
  assert.equal(applyFormat('x=1', 0, 3, 'code').value, '`x=1`');

  assert.equal(applyFormat('Заголовок', 0, 0, 'heading').value, '## Заголовок');
  assert.equal(applyFormat('## Заголовок', 0, 0, 'heading').value, 'Заголовок');

  assert.equal(applyFormat('дело', 0, 0, 'check').value, '☐ дело');
  assert.equal(applyFormat('☐ дело', 0, 0, 'check').value, 'дело');
  assert.equal(applyFormat('пункт', 0, 0, 'bullet').value, '• пункт');
  assert.equal(applyFormat('шаг', 0, 0, 'ordered').value, '1. шаг');
  assert.equal(applyFormat('цитата', 0, 0, 'quote').value, '❝ цитата');

  const cb = applyFormat('const a = 1;', 0, 12, 'codeblock');
  assert.equal(cb.value, '```\nconst a = 1;\n```');

  const tbl = applyFormat('', 0, 0, 'table');
  assert.ok(tbl.value.includes('| Колонка 1 | Колонка 2 |'));
  assert.ok(tbl.value.includes('| --- | --- |'));

  const rl = applyFormat('строка', 2, 2, 'rule');
  assert.equal(rl.value, 'строка\n────────────\n');
});

test('findMatches, replaceMatch and replaceAllMatches handle case sensitivity and non-overlapping matches', () => {
  const text = 'Привет мир, привет МИР, привет!';
  assert.deepEqual(findMatches(text, ''), []);

  const insensitive = findMatches(text, 'мир', false);
  assert.equal(insensitive.length, 2);
  assert.deepEqual(insensitive, [{ start: 7, end: 10 }, { start: 19, end: 22 }]);

  const sensitive = findMatches(text, 'МИР', true);
  assert.deepEqual(sensitive, [{ start: 19, end: 22 }]);

  // Non-overlapping check: 'aa' in 'aaaa' => 2 matches, not 3.
  assert.deepEqual(findMatches('aaaa', 'aa'), [{ start: 0, end: 2 }, { start: 2, end: 4 }]);

  const one = replaceMatch(text, sensitive[0], 'KarrentaOS');
  assert.equal(one.value, 'Привет мир, привет KarrentaOS, привет!');
  assert.equal(one.cursor, 29);

  const all = replaceAllMatches(text, 'привет', 'Салют', false);
  assert.equal(all.count, 3);
  assert.equal(all.value, 'Салют мир, Салют МИР, Салют!');
});

test('filterAndSortNotes filters by pinned/tasks/tag/query and always keeps pinned notes first', () => {
  const notes = [
    { id: '1', title: 'Яблоко', body: '#еда\n☐ купить', updated: 100, pinned: false },
    { id: '2', title: 'Апельсин', body: '#еда #фрукты', updated: 300, pinned: false },
    { id: '3', title: 'Заметка', body: '#работа', updated: 50, pinned: true },
    { id: '4', title: 'Чек-лист', body: '- [x] готово #работа', updated: 20, pinned: true },
    { id: '5', title: 'Удалена', body: '#работа', updated: 999, pinned: true, deleted: true },
  ];

  // Updated sort: pinned first (3 updated 50, 4 updated 20), then unpinned (2 updated 300, 1 updated 100).
  assert.deepEqual(
    filterAndSortNotes(notes, { sort: 'updated' }).map(n => n.id),
    ['3', '4', '2', '1'],
  );

  // Title sort: pinned first (3 'Заметка', 4 'Чек-лист'), then unpinned (2 'Апельсин', 1 'Яблоко').
  assert.deepEqual(
    filterAndSortNotes(notes, { sort: 'title' }).map(n => n.id),
    ['3', '4', '2', '1'],
  );

  assert.deepEqual(
    filterAndSortNotes(notes, { filter: 'pinned' }).map(n => n.id),
    ['3', '4'],
  );

  assert.deepEqual(
    filterAndSortNotes(notes, { filter: 'tasks' }).map(n => n.id),
    ['4', '1'],
  );

  assert.deepEqual(
    filterAndSortNotes(notes, { tag: '#РАБОТА' }).map(n => n.id),
    ['3', '4'],
  );

  assert.deepEqual(
    filterAndSortNotes(notes, { query: 'апель' }).map(n => n.id),
    ['2'],
  );
});

test('renderNoteMarkdown renders rich markdown safely and blocks javascript:/data: links', () => {
  const md = [
    '# Главный',
    '## Подзаголовок',
    '### Третий',
    'Текст **жирный** *курсив* ~~нет~~ `код()` #план',
    '```js',
    'const x = "<script>alert(1)</script>";',
    '```',
    '☐ Не сделано',
    '- [x] Выполнено',
    '- Пункт A',
    '* Пункт B',
    '• Пункт C',
    '1. Первый',
    '2. Второй',
    '> Цитата',
    '---',
    '| A | B |',
    '| --- | --- |',
    '| 1 | 2 |',
    '[Сайт](https://example.com/path?a=1&b=2)',
    '[Плохо](javascript:alert(1))',
    '[Дата](data:text/html,<script>alert(1)</script>)',
    '<img src=x onerror=alert(1)>',
  ].join('\n');

  const html = renderNoteMarkdown(md);
  assert.ok(html.includes('<h1 data-note-line="0">Главный</h1>'));
  assert.ok(html.includes('<h2 data-note-line="1">Подзаголовок</h2>'));
  assert.ok(html.includes('<h3 data-note-line="2">Третий</h3>'));
  assert.ok(html.includes('<strong>жирный</strong>'));
  assert.ok(html.includes('<em>курсив</em>'));
  assert.ok(html.includes('<del>нет</del>'));
  assert.ok(html.includes('<code>код()</code>'));
  assert.ok(html.includes('class="note-md-lang">js</span>'));
  assert.ok(html.includes('class="note-md-tag" data-action="note-tag" data-id="план">#план</button>'));
  assert.ok(html.includes('<button type="button" class="note-md-check" data-action="note-check-line" data-id="7" aria-pressed="false"'));
  assert.ok(html.includes('<button type="button" class="note-md-check" data-action="note-check-line" data-id="8" aria-pressed="true"'));
  assert.ok(html.includes('<ul class="note-md-list">'));
  assert.ok(html.includes('<ol class="note-md-list">'));
  assert.ok(html.includes('<blockquote data-note-line="14">Цитата</blockquote>'));
  assert.ok(html.includes('<hr data-note-line="15">'));
  assert.ok(html.includes('<table class="note-md-table">'));
  assert.ok(html.includes('href="https://example.com/path?a=1&amp;b=2"'));

  // XSS & unsafe protocol assertions.
  assert.ok(!html.includes('<script>'));
  assert.ok(!html.includes('<img src=x'));
  assert.ok(!html.includes('href="javascript:'));
  assert.ok(!html.includes('href="data:'));
});

test('exportNoteHtml creates a standalone UTF-8 HTML document with escaped title and rendered body', () => {
  const doc = exportNoteHtml('План <XSS>', '## Шаг 1\n☐ Сделать');
  assert.ok(doc.startsWith('<!doctype html>'));
  assert.ok(doc.includes('<meta charset="utf-8">'));
  assert.ok(doc.includes('<title>План &lt;XSS&gt;</title>'));
  assert.ok(doc.includes('<h1>План &lt;XSS&gt;</h1>'));
  assert.ok(doc.includes('<h2 data-note-line="0">Шаг 1</h2>'));
  assert.ok(!doc.includes('<XSS>'));
});
