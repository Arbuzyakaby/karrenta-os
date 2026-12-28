import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { arrange } from '../web/anniversary/layout.js';
import { prepareRestore } from '../web/core/backup.js';
import { normalizeSchema } from '../web/core/settings-schema.js';
import { editionApps, appIcon } from '../web/ui/icons.js';

test('desktop layout gives the moved widget priority without overlapping its neighbours', () => {
  const items = [
    { id: 'one', size: 'S', x: 0, y: 0 },
    { id: 'two', size: 'M', x: 0, y: 0 },
    { id: 'three', size: 'L', x: 0, y: 0 },
  ];
  const positions = arrange(items, 4, 2, 'three');
  assert.equal(positions.size, 3);
  assert.deepEqual(positions.get('three').cells, [0, 1, 4, 5]);
  const cells = [...positions.values()].flatMap((x) => x.cells);
  assert.equal(new Set(cells).size, 7);
  assert.ok(cells.every((x) => x >= 0 && x < 8));
  assert.equal(arrange(items, 2, 2).size, 2);
  assert.equal(items[1].x, 0);
});
test('Heritage and 12 orbital wallpapers survive normalization', () => {
  for (let i = 0; i < 12; i++) {
    const s = normalizeSchema({ design: 'heritage', wallpaper: 'orbit' + i });
    assert.equal(s.design, 'heritage');
    assert.equal(s.wallpaper, 'orbit' + i);
  }
  for (const name of Object.keys(editionApps)) {
    assert.ok(appIcon(name).includes('as-app-' + name));
    assert.ok(!appIcon(name).includes('undefined'));
  }
});
test('a mixed desktop with sticky note and saved space survives backup validation', () => {
  const widgets = {
    edition: 26,
    items: [{ id: 'a', type: 'paper', design: 'heritage', memo: 'мысль', tone: 1, size: 'M', x: 0, y: 0 }],
  };
  const layout = { apps: ['files'], settings: { design: 'mosaic' }, icons: {}, info: [], instances: {}, widgets };
  const backup = {
    notes: [],
    files: [],
    settings: {},
    widgets,
    anniversary: { spaces: [{ id: 'base', layout }], journal: [], shortcuts: { S: 'shelf' } },
  };
  assert.equal(prepareRestore(backup).anniversary.spaces[0].layout.widgets.items[0].memo, 'мысль');
  for (const bad of [
    { days: {} },
    { shortcuts: [] },
    { points: [{ id: 'x' }] },
    { alarms: [{ id: 'a', at: 'tomorrow' }] },
  ]) {
    assert.throws(() => prepareRestore({ ...backup, anniversary: bad }));
  }
  widgets.items[0].tone = 'invalid';
  assert.throws(() => prepareRestore(backup));
});
test('the two archival builds use sandboxed frames and block network requests', async () => {
  const museum = await readFile(new URL('../web/anniversary/museum.js', import.meta.url), 'utf8');
  assert.match(museum, /sandbox="allow-scripts"/);
  for (const n of [1, 2]) {
    const html = await readFile(new URL('../web/assets/museum/' + n + '.html', import.meta.url), 'utf8');
    assert.match(html, /default-src 'none'/);
    assert.doesNotMatch(html, /<script[^>]*\bsrc=/i);
  }
});
