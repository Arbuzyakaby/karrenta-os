import test from 'node:test';
import assert from 'node:assert/strict';
import {
  autoIndentNewline,
  countLines,
  cursorLineCol,
  detectLang,
  extractSymbols,
  highlightCode,
  indentSelection,
  langBadge,
} from '../web/apps/ide/engine.js';
import { renderIdeAstra, renderIdeModern } from '../web/apps/ide/modern.js';

test('detectLang maps all required extensions accurately', () => {
  assert.equal(detectLang('hello/index.js'), 'js');
  assert.equal(detectLang('mod.mjs'), 'js');
  assert.equal(detectLang('cfg.cjs'), 'js');
  assert.equal(detectLang('types.ts'), 'ts');
  assert.equal(detectLang('View.tsx'), 'ts');
  assert.equal(detectLang('src/main.rs'), 'rust');
  assert.equal(detectLang('script.py'), 'python');
  assert.equal(detectLang('index.html'), 'html');
  assert.equal(detectLang('page.htm'), 'html');
  assert.equal(detectLang('style.css'), 'css');
  assert.equal(detectLang('package.json'), 'json');
  assert.equal(detectLang('README.md'), 'markdown');
  assert.equal(detectLang('run.sh'), 'sh');
  assert.equal(detectLang('notes.txt'), 'text');
  assert.equal(detectLang('Makefile'), 'text');
  assert.equal(detectLang('.gitignore'), 'text');
});

test('langBadge returns expected labels and colors', () => {
  assert.equal(langBadge('js').label, 'JS');
  assert.equal(langBadge('ts').label, 'TS');
  assert.equal(langBadge('rust').label, 'RS');
  assert.equal(langBadge('python').label, 'PY');
  assert.equal(langBadge('html').label, 'HTML');
  assert.equal(langBadge('css').label, 'CSS');
  assert.equal(langBadge('json').label, 'JSON');
  assert.equal(langBadge('markdown').label, 'MD');
  assert.equal(langBadge('sh').label, 'SH');
  assert.equal(langBadge('text').label, 'TXT');
  assert.equal(langBadge('unknown').label, 'TXT');
  assert.ok(langBadge('rust').color.startsWith('#'));
});

test('highlightCode highlights tokens and strictly escapes XSS payloads', () => {
  const xssHtml = '<script>alert(1)</script><img src=x onerror="alert(2)">';
  const outHtml = highlightCode(xssHtml, 'html');
  assert.ok(!outHtml.includes('<script>'), 'raw <script> must not appear');
  assert.ok(!outHtml.includes('<img '), 'raw <img> must not appear');
  assert.ok(outHtml.includes('&lt;'));
  assert.ok(outHtml.includes('tok-tag'));
  assert.ok(outHtml.includes('tok-attr'));
  assert.ok(outHtml.includes('tok-str'));

  const outJs = highlightCode('const x = 42; // comment\nfunction foo() { return "hi"; }', 'js');
  assert.ok(outJs.includes('tok-kw'));
  assert.ok(outJs.includes('tok-num'));
  assert.ok(outJs.includes('tok-com'));
  assert.ok(outJs.includes('tok-fn'));
  assert.ok(outJs.includes('tok-str'));

  const outRs = highlightCode('#[derive(Debug)]\npub fn run(n: u32) -> Result<String, ()> { println!("ok"); }', 'rust');
  assert.ok(outRs.includes('tok-attr'));
  assert.ok(outRs.includes('tok-kw'));
  assert.ok(outRs.includes('tok-fn'));
  assert.ok(outRs.includes('tok-type'));
  assert.ok(outRs.includes('tok-str'));

  const outPy = highlightCode('# hi\n@dec\ndef calc(x=1):\n  return "ok"', 'python');
  assert.ok(outPy.includes('tok-com'));
  assert.ok(outPy.includes('tok-attr'));
  assert.ok(outPy.includes('tok-kw'));
  assert.ok(outPy.includes('tok-fn'));

  const outJson = highlightCode('{"name": "kos", "v": 6, "ok": true}', 'json');
  assert.ok(outJson.includes('tok-attr'));
  assert.ok(outJson.includes('tok-str'));
  assert.ok(outJson.includes('tok-num'));
  assert.ok(outJson.includes('tok-kw'));

  const outCss = highlightCode('/* c */ .box { color: #ff00aa; width: 12px; }', 'css');
  assert.ok(outCss.includes('tok-com'));
  assert.ok(outCss.includes('tok-attr'));
  assert.ok(outCss.includes('tok-num'));

  const outMd = highlightCode('# Title\nUse `code` and **bold**', 'markdown');
  assert.ok(outMd.includes('tok-kw'));
  assert.ok(outMd.includes('tok-str'));
  assert.ok(outMd.includes('tok-fn'));

  const outSh = highlightCode('#!/bin/sh\necho "$HOME" --flag 10', 'sh');
  assert.ok(outSh.includes('tok-com'));
  assert.ok(outSh.includes('tok-kw'));
  assert.ok(outSh.includes('tok-str'));
  assert.ok(outSh.includes('tok-attr'));
  assert.ok(outSh.includes('tok-num'));
});

test('extractSymbols extracts JS, TS, Rust, Python, and Markdown symbols with 1-indexed lines', () => {
  const jsSyms = extractSymbols([
    'const VERSION = 6;',
    'export async function boot() {',
    '  return VERSION;',
    '}',
    'class Studio {}',
  ].join('\n'), 'js');
  assert.deepEqual(jsSyms, [
    { name: 'VERSION', kind: 'const', line: 1 },
    { name: 'boot', kind: 'function', line: 2 },
    { name: 'Studio', kind: 'class', line: 5 },
  ]);

  const rsSyms = extractSymbols([
    'pub struct App {}',
    'enum Mode { A, B }',
    'trait Run {}',
    'impl Run for App {',
    '  pub fn start(&self) {}',
    '}',
  ].join('\n'), 'rust');
  assert.deepEqual(rsSyms, [
    { name: 'App', kind: 'struct', line: 1 },
    { name: 'Mode', kind: 'enum', line: 2 },
    { name: 'Run', kind: 'trait', line: 3 },
    { name: 'App', kind: 'impl', line: 4 },
    { name: 'start', kind: 'fn', line: 5 },
  ]);

  const pySyms = extractSymbols([
    'class Engine:',
    '  def run(self):',
    '    pass',
  ].join('\n'), 'python');
  assert.deepEqual(pySyms, [
    { name: 'Engine', kind: 'class', line: 1 },
    { name: 'run', kind: 'def', line: 2 },
  ]);

  const mdSyms = extractSymbols([
    '# Top',
    '```sh',
    '# ignored comment',
    '```',
    '## Sub',
  ].join('\n'), 'markdown');
  assert.deepEqual(mdSyms, [
    { name: 'Top', kind: 'h1', line: 1 },
    { name: 'Sub', kind: 'h2', line: 5 },
  ]);
});

test('indentSelection handles single caret Tab, multiline Tab, and Shift+Tab', () => {
  const single = indentSelection('abc', 1, 1, false);
  assert.deepEqual(single, { value: 'a  bc', start: 3, end: 3 });

  const multi = indentSelection('a\nb\nc', 0, 5, false);
  assert.deepEqual(multi, { value: '  a\n  b\n  c', start: 2, end: 11 });

  const out = indentSelection('  a\n  b\nc', 2, 7, true);
  assert.deepEqual(out, { value: 'a\nb\nc', start: 0, end: 3 });
});

test('autoIndentNewline matches indent and adds two spaces after {, :, (', () => {
  const afterBrace = autoIndentNewline('  if (ok) {', 11);
  assert.deepEqual(afterBrace, { value: '  if (ok) {\n    ', pos: 16 });

  const afterColon = autoIndentNewline('def f():', 8);
  assert.deepEqual(afterColon, { value: 'def f():\n  ', pos: 11 });

  const afterParen = autoIndentNewline('  foo(', 6);
  assert.deepEqual(afterParen, { value: '  foo(\n    ', pos: 11 });

  const plain = autoIndentNewline('    x = 1', 9);
  assert.deepEqual(plain, { value: '    x = 1\n    ', pos: 14 });
});

test('countLines and cursorLineCol compute 1-indexed positions', () => {
  assert.equal(countLines(''), 1);
  assert.equal(countLines('a'), 1);
  assert.equal(countLines('a\nb\nc'), 3);
  assert.equal(countLines('a\n'), 2);

  assert.deepEqual(cursorLineCol('abc\ndef', 0), { line: 1, col: 1 });
  assert.deepEqual(cursorLineCol('abc\ndef', 3), { line: 1, col: 4 });
  assert.deepEqual(cursorLineCol('abc\ndef', 4), { line: 2, col: 1 });
  assert.deepEqual(cursorLineCol('abc\ndef', 6), { line: 2, col: 3 });
});

test('SSR render for mosaic, material, and astrasky escapes XSS and exposes required hooks', () => {
  const state = {
    backend: { checked: true, available: true, root: '<root>', toolchains: { node: true } },
    tree: [
      { name: '<evil>.html', path: 'bad/<evil>.html', kind: 'file', lang: 'html' },
    ],
    expanded: {},
    tabs: [
      {
        path: 'bad/<evil>.html',
        name: '<evil>.html',
        lang: 'html',
        content: '<script>alert(1)</script>',
        savedContent: '<script>alert(1)</script>',
        dirty: false,
      },
    ],
    active: 0,
    sideTab: 'explorer',
    panelOpen: true,
    panelTab: 'preview',
    previewHtml: '<script>alert(9)</script>',
    diagnostics: [{ line: 1, col: 1, severity: 'error', message: '<img onerror=1>' }],
    output: { stdout: '', stderr: '' },
    cursor: { line: 1, col: 1 },
    statusMsg: '<b>ok</b>',
  };

  for (const [label, html, expectedCls] of [
    ['mosaic', renderIdeModern('mosaic', state), 'mos-ide'],
    ['material', renderIdeModern('material', state), 'knt-ide'],
    ['astrasky', renderIdeAstra(state), 'air-ide'],
  ]) {
    assert.ok(html.includes(expectedCls), `${label}: root class`);
    assert.ok(html.includes('data-field="ide-editor"'), `${label}: editor textarea`);
    assert.ok(html.includes('data-action="ide-run"'), `${label}: run action`);
    assert.ok(html.includes('data-action="ide-save"'), `${label}: save action`);
    assert.ok(html.includes('sandbox="allow-scripts"'), `${label}: sandboxed preview`);
    assert.ok(!html.includes('allow-same-origin'), `${label}: must never include allow-same-origin`);
    assert.ok(!html.includes('<script>'), `${label}: must escape raw <script>`);
    assert.ok(!html.includes('<evil>'), `${label}: must escape filenames`);
    assert.ok(!html.includes('<b>ok</b>'), `${label}: must escape status`);
    assert.ok(!html.includes('<root>'), `${label}: must escape backend root`);
  }
});
