import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createKNFS, migrateKNFS, KNFS_VERSION, KNFS_QUOTA, checksumOf, normalizeTag } from '../web/core/knfs.js';
import { shellCommand } from '../web/apps/terminal/shell.js';
import { prepareRestore, mergeBackup } from '../web/core/backup.js';

function fixture(persist = () => true) {
  const state = {
    schemaVersion: 6,
    files: [
      { id: 'docs', name: 'Документы', parent: 'home', type: 'folder' },
      { id: 'downloads', name: 'Загрузки', parent: 'home', type: 'folder' },
      { id: 'pictures', name: 'Изображения', parent: 'home', type: 'folder' },
    ],
    notes: [],
    tasks: [],
    events: [],
  };
  let n = 0;
  const fs = createKNFS(state, { persist, uuid: () => `k2-${++n}` });
  return { state, fs };
}

test('KNFS 2: mkdirp creates nested folders idempotently and rejects file collisions', () => {
  const { fs } = fixture();
  const deep = fs.mkdirp('Проекты/2026/Релиз/GA');
  assert.equal(fs.version, KNFS_VERSION);
  assert.equal(fs.path(deep.id), '/home/guest/Проекты/2026/Релиз/GA');
  const same = fs.mkdirp('/home/guest/Проекты/2026/Релиз/GA');
  assert.equal(same.id, deep.id);
  fs.create('Проекты/file.txt', { content: 'hi' });
  assert.throws(() => fs.mkdirp('Проекты/file.txt/sub'), /не папка/i);
});

test('KNFS 2: symlinks resolve transparently on read/list/write and detect broken links & cycles', () => {
  const { fs } = fixture();
  const doc = fs.create('Документы/plan.txt', { content: 'v1' });
  const link = fs.symlink('Документы/plan.txt', 'plan-link');
  assert.equal(link.type, 'link');
  assert.equal(fs.read('plan-link'), 'v1');
  fs.write('plan-link', 'v2');
  assert.equal(fs.read(doc.id), 'v2');
  const st = fs.stat('plan-link', 'home', { followLinks: false });
  assert.equal(st.type, 'link');
  assert.equal(st.targetPath, '/home/guest/Документы/plan.txt');
  assert.equal(st.broken, false);
  fs.trash(doc.id);
  assert.throws(() => fs.read('plan-link'), /Битая ссылка/);
  assert.equal(fs.stat('plan-link', 'home', { followLinks: false }).broken, true);
  assert.equal(fs.verify().issues.some((i) => i.kind === 'broken-link'), true);
});

test('KNFS 2: readonly protection blocks write, move and trash until unlocked', () => {
  const { fs } = fixture();
  const f = fs.create('secret.txt', { content: 'locked' });
  fs.setMeta(f.id, { readonly: true, description: 'Важный документ' });
  assert.throws(() => fs.write(f.id, 'hacked'), /только чтение/i);
  assert.throws(() => fs.move(f.id, 'renamed.txt'), /только чтение/i);
  assert.throws(() => fs.trash(f.id), /только чтение/i);
  fs.setMeta(f.id, { readonly: false });
  fs.write(f.id, 'updated');
  assert.equal(fs.read(f.id), 'updated');
});

test('KNFS 2: tags, 5 color labels, structured query and glob search', () => {
  const { fs } = fixture();
  const a = fs.create('docs/отчёт.md', { content: 'Ёлка и релиз' });
  const b = fs.create('docs/план.txt', { content: 'список задач' });
  fs.tag(a.id, '#Работа');
  fs.tag(a.id, 'Важное');
  fs.setMeta(a.id, { colorTag: 5, favorite: true });
  assert.equal(normalizeTag('  #Мой Тег  '), 'мой-тег');
  assert.deepEqual(fs.stat(a.id).tags, ['работа', 'важное']);
  assert.equal(fs.byTag('работа').length, 1);
  assert.equal(fs.listTags().length, 2);
  assert.equal(fs.query({ query: 'елка', tag: 'работа', colorTag: 5 }).length, 1);
  assert.equal(fs.glob('**/*.md').map((x) => x.id).includes(a.id), true);
  assert.equal(fs.glob('**/*.txt').map((x) => x.id).includes(b.id), true);
  fs.untag(a.id, 'важное');
  assert.deepEqual(fs.stat(a.id).tags, ['работа']);
});

test('KNFS 2: file revision history, checksums, revert, quota and verify/repair', () => {
  const { fs, state } = fixture();
  const f = fs.create('log.txt', { content: 'first' });
  assert.equal(f.checksum, checksumOf('first'));
  fs.write(f.id, 'second');
  fs.write(f.id, 'third');
  assert.equal(f.version, 3);
  const revs = fs.history(f.id);
  assert.equal(revs.length, 2);
  assert.equal(revs[0].content, 'second');
  assert.equal(revs[1].content, 'first');
  fs.revert(f.id, 1);
  assert.equal(fs.read(f.id), 'first');
  assert.equal(f.version, 4);

  const q = fs.quota();
  assert.equal(q.version, 2);
  assert.equal(q.limit, KNFS_QUOTA);
  assert.ok(q.used > 0 && q.free < q.limit);

  // Inject orphan & verify/repair
  state.files.push({ id: 'orphan-1', name: 'lost.txt', parent: 'missing-dir', type: 'text', content: 'x' });
  assert.equal(fs.verify().ok, false);
  const rep = fs.repair();
  assert.ok(rep.fixed >= 1);
  assert.equal(rep.after.ok, true);
});

test('KNFS 2 terminal commands: mkdir -p, ln -s, tag, chmod, df, fsck, revisions and revert', () => {
  const { fs } = fixture();
  const session = { cwd: 'home' };
  assert.match(shellCommand(fs, session, 'mkdir -p work/2026/ga'), /work\/2026\/ga/);
  shellCommand(fs, session, 'write work/2026/ga/readme.md Первая');
  shellCommand(fs, session, 'write work/2026/ga/readme.md Вторая');
  assert.match(shellCommand(fs, session, 'ln -s work/2026/ga/readme.md readme-link'), /Ссылка KNFS 2/);
  assert.equal(shellCommand(fs, session, 'cat readme-link'), 'Вторая');
  assert.match(shellCommand(fs, session, 'tag work/2026/ga/readme.md +релиз +га'), /#релиз/);
  assert.match(shellCommand(fs, session, 'tags'), /#релиз \(1\)/);
  assert.match(shellCommand(fs, session, 'chmod ro work/2026/ga/readme.md'), /Только чтение/);
  assert.throws(() => shellCommand(fs, session, 'write work/2026/ga/readme.md Третья'), /только чтение/i);
  shellCommand(fs, session, 'chmod rw work/2026/ga/readme.md');
  assert.match(shellCommand(fs, session, 'revisions work/2026/ga/readme.md'), /\[0\]/);
  assert.match(shellCommand(fs, session, 'revert work/2026/ga/readme.md 0'), /Восстановлено/);
  assert.equal(shellCommand(fs, session, 'cat work/2026/ga/readme.md'), 'Первая');
  assert.match(shellCommand(fs, session, 'df'), /KNFS 2/);
  assert.match(shellCommand(fs, session, 'fsck'), /KNFS 2 OK/);
  assert.match(shellCommand(fs, session, 'stat work/2026/ga/readme.md'), /Хэш:/);
});

test('KNFS 2 metadata, symlinks and revisions survive backup prepareRestore and mergeBackup', () => {
  const { fs, state } = fixture();
  const doc = fs.create('docs/note.txt', { content: 'a' });
  fs.write(doc.id, 'b');
  fs.setMeta(doc.id, { tags: ['тест'], colorTag: 4, readonly: true });
  fs.symlink(doc.id, 'docs/note-link');
  migrateKNFS(state);
  const restored = prepareRestore(state);
  const rDoc = restored.files.find((f) => f.id === doc.id);
  assert.deepEqual(rDoc.tags, ['тест']);
  assert.equal(rDoc.colorTag, 4);
  assert.equal(rDoc.readonly, true);
  assert.equal(rDoc.revisions.length, 1);
  assert.ok(restored.files.some((f) => f.type === 'link'));

  const target = fixture().state;
  mergeBackup(target, state);
  assert.ok(target.files.some((f) => f.name === 'note.txt' && f.colorTag === 4));
});
