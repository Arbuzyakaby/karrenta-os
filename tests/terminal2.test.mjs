import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createKNFS } from '../web/core/knfs.js';
import { tokenize, parseScript, expandVars, shellCommand } from '../web/apps/terminal/shell.js';
import { COMMANDS_META, executePipeline, completeInput, formatNeofetch, formatSysinfo } from '../web/apps/terminal/engine.js';

function fixture() {
  const state = {
    schemaVersion: 3,
    files: [
      { id: 'docs', name: 'Документы', parent: 'home', type: 'folder' },
      { id: 'downloads', name: 'Загрузки', parent: 'home', type: 'folder' },
    ],
    notes: [],
    tasks: [],
    events: [],
  };
  let n = 0;
  const fs = createKNFS(state, { persist: () => true, uuid: () => `id-${++n}` });
  const session = { cwd: 'home', env: {}, aliases: {}, lastExit: 0 };
  return { state, fs, session };
}

test('parseScript parses chains (;, &&, ||), pipes (|), quotes, redirects and unclosed quote errors', () => {
  const parsed = parseScript('echo "a | b && c" ; ls -l | grep txt > out.txt && echo ok || echo fail');
  assert.equal(parsed.length, 4);
  assert.deepEqual(parsed.map(p => p.op), ['start', 'seq', 'and', 'or']);
  assert.deepEqual(parsed[0].pipeline, { stages: ['echo "a | b && c"'], redirect: null });
  assert.deepEqual(parsed[1].pipeline, { stages: ['ls -l', 'grep txt'], redirect: { mode: '>', target: 'out.txt' } });
  assert.deepEqual(parsed[2].pipeline, { stages: ['echo ok'], redirect: null });
  assert.deepEqual(parsed[3].pipeline, { stages: ['echo fail'], redirect: null });

  const appendParsed = parseScript('ls | grep md >> "Мои заметки.txt"');
  assert.deepEqual(appendParsed[0].pipeline.redirect, { mode: '>>', target: 'Мои заметки.txt' });

  assert.throws(() => parseScript('echo "не закрыто'), /кавычки/);
  assert.throws(() => parseScript('ls |'), /конвейере/);
  assert.throws(() => parseScript('ls &&'), /&&/);
  assert.throws(() => parseScript('ls >'), /перенаправления/);
  assert.equal(tokenize('echo "a b" c').length, 3);
});

test('expandVars expands $VAR, ${VAR}, $? outside single quotes and preserves single quotes', () => {
  const env = { USER: 'guest', CITY: 'Минск', '?': '2' };
  assert.equal(expandVars('echo $USER из ${CITY}, код $?', env), 'echo guest из Минск, код 2');
  assert.equal(expandVars('echo "$USER ${CITY} $?"', env), 'echo "guest Минск 2"');
  assert.equal(expandVars("echo '$USER ${CITY} $?'", env), "echo '$USER ${CITY} $?'");
  assert.equal(expandVars('echo \\$USER', env), 'echo $USER');
  assert.equal(expandVars('echo $MISSING_VAR', env), 'echo ');
});

test('pipelines: ls | grep, cat | sort | uniq, cat | head | wc, echo | tr | base64', () => {
  const { fs, session } = fixture();
  fs.create('alpha.txt', { content: 'banana\napple\ncherry\napple\nbanana\napple\n' });
  fs.create('beta.md', { content: '# title' });
  fs.create('gamma.txt', { content: 'ok' });

  const p1 = executePipeline(fs, session, 'ls | grep txt');
  assert.equal(p1.exitCode, 0);
  assert.ok(p1.output.includes('alpha.txt'));
  assert.ok(p1.output.includes('gamma.txt'));
  assert.ok(!p1.output.includes('beta.md'));

  const p2 = executePipeline(fs, session, 'cat alpha.txt | sort | uniq -c');
  assert.equal(p2.exitCode, 0);
  assert.match(p2.output, /3 apple/);
  assert.match(p2.output, /2 banana/);
  assert.match(p2.output, /1 cherry/);

  const p3 = executePipeline(fs, session, 'cat alpha.txt | head -n 3 | wc');
  assert.equal(p3.exitCode, 0);
  assert.equal(p3.output, '3 строк, 3 слов, 19 симв.');

  const p4 = executePipeline(fs, session, 'echo Привет | tr ет ия | base64');
  assert.equal(p4.exitCode, 0);
  const decoded = executePipeline(fs, session, `echo ${p4.output} | base64 -d`);
  assert.equal(decoded.exitCode, 0);
  assert.equal(decoded.output, 'Привия');
});

test('chaining (&&, ||, ;) and redirection after pipe', () => {
  const { fs, session } = fixture();
  fs.create('a.txt', { content: 'one' });
  fs.create('b.txt', { content: 'two' });
  fs.create('c.md', { content: 'three' });

  const okChain = executePipeline(fs, session, 'echo first && echo second');
  assert.equal(okChain.exitCode, 0);
  assert.equal(okChain.output, 'first\nsecond');

  const skipAnd = executePipeline(fs, session, 'cat missing.txt && echo NEVER || echo FALLBACK');
  assert.equal(skipAnd.exitCode, 0);
  assert.match(skipAnd.output, /FALLBACK/);
  assert.ok(!skipAnd.output.includes('NEVER'));

  const skipOr = executePipeline(fs, session, 'echo OK || echo NEVER');
  assert.equal(skipOr.exitCode, 0);
  assert.equal(skipOr.output, 'OK');

  const seq = executePipeline(fs, session, 'cat missing.txt ; echo AFTER');
  assert.equal(seq.exitCode, 0);
  assert.match(seq.output, /AFTER/);

  const redir = executePipeline(fs, session, 'ls | grep txt > out.txt');
  assert.equal(redir.exitCode, 0);
  assert.match(redir.output, /Записано:.*out\.txt/);
  const saved = fs.read('out.txt');
  assert.ok(saved.includes('a.txt') && saved.includes('b.txt') && !saved.includes('c.md'));

  executePipeline(fs, session, 'echo extra >> out.txt');
  assert.ok(fs.read('out.txt').endsWith('extra\n'));
});

test('env, export, unset, alias, unalias and alias recursion guard', () => {
  const { fs, session } = fixture();

  executePipeline(fs, session, 'export FOO=bar CITY=Minsk');
  assert.equal(executePipeline(fs, session, 'echo $FOO-$CITY').output, 'bar-Minsk');
  assert.match(executePipeline(fs, session, 'env').output, /FOO=bar/);

  executePipeline(fs, session, 'unset FOO');
  assert.equal(executePipeline(fs, session, 'echo "[$FOO]"').output, '[]');

  executePipeline(fs, session, "alias greet='echo Привет'");
  assert.equal(executePipeline(fs, session, 'greet мир').output, 'Привет мир');
  assert.match(executePipeline(fs, session, 'alias').output, /alias greet='echo Привет'/);

  // Recursion guard: self-referencing alias must not stack overflow.
  executePipeline(fs, session, 'alias loop=loop');
  const loopRes = executePipeline(fs, session, 'loop');
  assert.equal(loopRes.exitCode, 1);

  executePipeline(fs, session, 'unalias greet');
  assert.equal(executePipeline(fs, session, 'greet').exitCode, 1);

  // Alias with pipe!
  fs.create('one.txt', { content: '1' });
  fs.create('two.md', { content: '2' });
  executePipeline(fs, session, "alias txts='ls | grep txt'");
  assert.match(executePipeline(fs, session, 'txts').output, /one\.txt/);
  assert.ok(!executePipeline(fs, session, 'txts').output.includes('two.md'));

  // $? tracking
  executePipeline(fs, session, 'cat nope.txt');
  assert.equal(executePipeline(fs, session, 'echo $?').output, '1');
  assert.equal(executePipeline(fs, session, 'echo $?').output, '0');
});

test('new KNFS & text commands: ls -l/-a, tree, find (ё=е), tail, nl, sort, uniq, rev, base64, json, stat, du', () => {
  const { fs, session } = fixture();
  const folder = fs.create('Проект', { type: 'folder' });
  fs.create('.hidden', { content: 'secret' });
  fs.create('Полет.txt', { content: 'первая строка\nвторая строка\nтретья строка\nчетвёртая\n' }, folder.id);
  fs.create('data.json', { content: '{"b":2,"a":1}' });

  const lsNormal = shellCommand(fs, session, 'ls');
  assert.ok(!lsNormal.includes('.hidden'));
  assert.ok(shellCommand(fs, session, 'ls -a').includes('.hidden'));
  assert.match(shellCommand(fs, session, 'ls -l'), /d\s+—\s+Проект\//);

  const treeOut = shellCommand(fs, session, 'tree');
  assert.match(treeOut, /├── |└── /);
  assert.match(treeOut, /Полет\.txt/);
  assert.match(treeOut, /\d+ папок, \d+ файлов/);

  const findOut = shellCommand(fs, session, 'find полёт');
  assert.match(findOut, /Полет\.txt/);

  assert.equal(shellCommand(fs, session, 'tail -n 2 Проект/Полет.txt'), 'третья строка\nчетвёртая');
  assert.match(shellCommand(fs, session, 'nl Проект/Полет.txt'), /^\s*1\s+первая строка/);
  assert.equal(shellCommand(fs, session, 'sort -ru', { stdin: 'б\nа\nа\nв\n' }), 'в\nб\nа');
  assert.equal(shellCommand(fs, session, 'uniq -c', { stdin: 'x\nx\ny\n' }), '   2 x\n   1 y');
  assert.equal(shellCommand(fs, session, 'rev', { stdin: 'привет\nabc\n' }), 'тевирп\ncba');

  const b64 = shellCommand(fs, session, 'base64 "Привет, мир! 🚀"');
  assert.equal(shellCommand(fs, session, `base64 -d ${b64}`), 'Привет, мир! 🚀');

  const pretty = shellCommand(fs, session, 'json data.json');
  assert.equal(pretty, '{\n  "b": 2,\n  "a": 1\n}');
  assert.throws(() => shellCommand(fs, session, 'json', { stdin: '{broken' }), /JSON/);

  const statOut = shellCommand(fs, session, 'stat data.json');
  assert.match(statOut, /Имя:\s+data\.json/);
  assert.match(statOut, /Тип:\s+текст/);
  assert.match(statOut, /Размер:/);

  const duOut = shellCommand(fs, session, 'du Проект');
  assert.match(duOut, /1 файлов, 0 папок/);
});

test('grep flags (-i, -n, -v) work with files and stdin', () => {
  const { fs, session } = fixture();
  fs.create('notes.txt', { content: 'Alpha\nbeta\nALPHA two\ngamma\n' });

  assert.equal(shellCommand(fs, session, 'grep -i alpha notes.txt'), 'Alpha\nALPHA two');
  assert.equal(shellCommand(fs, session, 'grep -in alpha notes.txt'), '1: Alpha\n3: ALPHA two');
  assert.equal(shellCommand(fs, session, 'grep -iv alpha notes.txt'), 'beta\ngamma');
  assert.equal(shellCommand(fs, session, 'grep -n beta', { stdin: 'Alpha\nbeta\n' }), '2: beta');
});

test('completeInput completes commands, open apps, nested & spaced Russian paths', () => {
  const { fs, session } = fixture();
  const myProj = fs.create('Мой проект', { type: 'folder' });
  fs.create('отчёт за май.txt', { content: 'ok' }, myProj.id);
  fs.create('отчёт за июнь.txt', { content: 'ok' }, myProj.id);
  fs.create('readme.md', { content: 'hi' }, myProj.id);

  const cmdSingle = completeInput('neof', fs, session, ['notes', 'terminal']);
  assert.equal(cmdSingle.completed, 'neofetch');
  assert.deepEqual(cmdSingle.suggestions, ['neofetch']);

  const cmdMulti = completeInput('t', fs, session, []);
  assert.ok(cmdMulti.suggestions.includes('tail'));
  assert.ok(cmdMulti.suggestions.includes('tree'));

  const appComp = completeInput('open term', fs, session, ['notes', 'terminal', 'files']);
  assert.equal(appComp.completed, 'open terminal');

  const spacedFolder = completeInput('cd Мой', fs, session, []);
  assert.equal(spacedFolder.completed, 'cd "Мой проект/"');

  const nestedMulti = completeInput('cat "Мой проект/от', fs, session, []);
  assert.equal(nestedMulti.suggestions.length, 2);
  assert.ok(nestedMulti.completed.includes('отчёт за '));

  const nestedSingle = completeInput('cat "Мой проект/re', fs, session, []);
  assert.equal(nestedSingle.completed, 'cat "Мой проект/readme.md"');

  const pipedComp = completeInput('ls | gr', fs, session, []);
  assert.equal(pipedComp.completed, 'ls | grep');
});

test('COMMANDS_META, formatNeofetch and formatSysinfo produce crisp output', () => {
  const names = new Set(COMMANDS_META.map(c => c.name));
  for (const required of ['ls', 'tree', 'find', 'grep', 'tail', 'base64', 'json', 'stat', 'du', 'env', 'alias', 'sysinfo', 'neofetch', 'eval', 'which']) {
    assert.ok(names.has(required), `COMMANDS_META missing ${required}`);
  }

  const neo = formatNeofetch({ label: '6.0.0', codename: 'Мозаика', design: 'mosaic', filesCount: 7, cwdPath: '~', cpuCores: 8, ramText: '8 / 16 ГБ' });
  assert.match(neo, /KarrentaOS 6\.0\.0/);
  assert.match(neo, /Мозаика/);
  assert.match(neo, /7 объектов/);

  const sys = formatSysinfo({
    server: {
      connected: true,
      cpuCores: 4,
      uptimeSeconds: 3665,
      http: { rps: 2.5, avgLatencyMs: 1.4, total: 42 },
      current: { cpuPct: 24.5, memPct: 50, memUsed: 4 * 1024 ** 3, memTotal: 8 * 1024 ** 3, serverRssBytes: 12 * 1024 ** 2, cores: [20, 30, 15, 35] },
    },
    client: { fps: 60, heapUsed: 32 * 1024 ** 2 },
  });
  assert.match(sys, /Rust-сервер подключён/);
  assert.match(sys, /24\.5%/);
  assert.match(sys, /60 FPS/);
  assert.match(sys, /C00 \[/);
});
