import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { fitBounds, resizeBounds } from '../web/system/geometry.js';
import { setScale, uiScale } from '../web/system/scale.js';
import { createKNFS, migrateKNFS, validName } from '../web/core/knfs.js';
import { mergeBackup, prepareRestore } from '../web/core/backup.js';
import { dockApps } from '../web/system/panels.js';
import { todayIso } from '../web/apps/calendar.js';
import { readStream } from '../server/agent/stream.mjs';
import { fetchCatalog, pickDefault } from '../server/agent/catalog.mjs';
import { createBridge } from '../server/bridge.mjs';
import { createAgent } from '../server/agent/index.mjs';

const vp = { width: 1280, height: 800, area: { left: 8, top: 8, right: 1272, bottom: 720, width: 1264, height: 712 } };

test('geometry: fitBounds and resizeBounds sanitize NaN, Infinity, and undefined values', () => {
  const fitted = fitBounds({ left: NaN, top: Infinity, width: undefined, height: NaN }, vp);
  for (const key of ['left', 'top', 'width', 'height']) {
    assert.ok(Number.isFinite(fitted[key]), `${key} should be finite`);
  }
  assert.ok(fitted.left >= vp.area.left && fitted.left + fitted.width <= vp.area.right);
  assert.ok(fitted.top >= vp.area.top && fitted.top + fitted.height <= vp.area.bottom);

  const resized = resizeBounds({ left: 100, top: 100, width: 500, height: 400 }, 'se', NaN, Infinity, vp);
  assert.equal(resized.width, 500);
  assert.equal(resized.height, 400);
  assert.ok(Number.isFinite(resized.left) && Number.isFinite(resized.top));
});

test('scale: setScale ignores zero, negative, and non-finite values', () => {
  setScale(1.25);
  assert.equal(uiScale(), 1.25);
  setScale(0);
  assert.equal(uiScale(), 1);
  setScale(-2);
  assert.equal(uiScale(), 1);
  setScale(NaN);
  assert.equal(uiScale(), 1);
  setScale(1.5, -1);
  assert.equal(uiScale(), 1.5);
  setScale(1);
});

test('knfs: note titles are trimmed and sanitized to remain valid backup filenames', () => {
  const state = {
    schemaVersion: 2,
    files: [{ id: 'docs', name: 'Документы', type: 'folder', parent: 'home' }],
    notes: [{ id: 'n1', title: '   Привет\x00мир   ', body: 'hi', updated: 1 }],
  };
  migrateKNFS(state);
  const migratedFile = state.files.find(f => f.id === state.notes[0].fileId);
  assert.ok(validName(migratedFile.name), `Expected valid migrated name, got ${JSON.stringify(migratedFile.name)}`);

  const fs = createKNFS(state);
  const created = fs.createNote('   \t\n  ', 'body');
  const createdFile = fs.get(created.fileId);
  assert.ok(validName(createdFile.name), `Expected valid created name, got ${JSON.stringify(createdFile.name)}`);

  created.title = '  Новое\x07название  ';
  assert.ok(validName(fs.get(created.fileId).name), 'Renamed note filename must pass validName');

  created.title = '   ';
  assert.ok(validName(fs.get(created.fileId).name), 'Whitespace-only title must fall back cleanly');
});

test('knfs: copy skips descendants under a deleted intermediate folder and .. handles null parent', () => {
  const state = {
    schemaVersion: 5,
    desktopFolder: 'desktop',
    files: [
      { id: 'desktop', name: 'Рабочий стол', type: 'folder', parent: 'home' },
      { id: 'root', name: 'Root', type: 'folder', parent: 'home' },
      { id: 'sub', name: 'Sub', type: 'folder', parent: 'root', deleted: true },
      { id: 'orphan', name: 'Orphan.txt', type: 'text', parent: 'sub', content: 'x', deleted: false },
      { id: 'ok', name: 'Ok.txt', type: 'text', parent: 'root', content: 'y', deleted: false },
      { id: 'broken', name: 'Broken', type: 'folder', parent: null, deleted: false },
    ],
    notes: [],
  };
  const fs = createKNFS(state);
  const cloned = fs.copy('root', '/home/guest/RootCopy');
  const clonedItems = state.files.filter(f => f.id === cloned.id || f.parent === cloned.id);
  assert.equal(clonedItems.length, 2);
  assert.ok(state.files.every(f => f.id === 'broken' || typeof f.parent === 'string'));
  assert.equal(fs.get('..', 'broken').id, 'home');
});

test('backup: prepareRestore migrates legacy wallpaper.webp to 7.0 SVG and mergeBackup initializes missing tasks', () => {
  const restored = prepareRestore({
    schemaVersion: 5,
    notes: [],
    files: [
      { id: 'wallpaper', name: 'Тихая форма.webp', type: 'image', parent: 'home', src: './assets/wallpaper.webp' },
    ],
  });
  assert.equal(restored.files.find(f => f.id === 'wallpaper').src, './assets/wallpapers/editorial.svg');

  const target = { schemaVersion: 5, files: [], notes: [] };
  mergeBackup(target, { files: [], notes: [], tasks: [{ title: 'Задача 1', done: false }] });
  assert.equal(target.tasks.length, 1);
  assert.equal(target.tasks[0].title, 'Задача 1');
});

test('panels: dockApps ignores unknown or removed app ids', () => {
  const res = dockApps({ pinnedApps: ['files', 'nonexistent_app', 'notes'] }, ['ghost_app', 'music', 'trash']);
  assert.deepEqual(res.pinned, ['files', 'notes']);
  assert.deepEqual(res.recent, ['music']);
});

test('calendar: todayIso falls back safely on invalid time zone', () => {
  const value = todayIso('Invalid/Zone_Does_Not_Exist', new Date('2026-12-27T12:00:00Z'));
  assert.match(value, /^\d{4}-\d{2}-\d{2}$/);
});

test('agent stream: readStream clamps negative and huge tool_call indices', async () => {
  const payload = [
    'data: {"choices":[{"delta":{"tool_calls":[{"index":-5,"id":"c1","function":{"name":"list","arguments":"{}"}}]}}]}',
    'data: {"choices":[{"delta":{"tool_calls":[{"index":999999,"id":"c2","function":{"name":"read","arguments":"{}"}}]}}]}',
    'data: [DONE]',
  ].join('\n\n') + '\n\n';
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(payload));
      controller.close();
    },
  });
  const result = await readStream(stream);
  assert.equal(result.calls.length, 2);
  assert.equal(result.calls[0].id, 'c1');
  assert.equal(result.calls[1].id, 'c2');
});

test('agent catalog: fetchCatalog rejects malformed payload and pickDefault handles empty list', async () => {
  await assert.rejects(() => fetchCatalog(async () => ({ ok: true, json: async () => ({ nope: true }) })));
  assert.ok(typeof pickDefault([]) === 'string' && pickDefault([]).length > 0);
});

async function startTestServer(handler) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (await handler(req, res, url)) return;
    res.writeHead(404);
    res.end();
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return { server, port: server.address().port };
}

test('bridge: validates JSON bodies case-insensitively and returns 413 for oversized payloads', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kos-stab-bridge-'));
  let bridge, server;
  try {
    await mkdir(dir, { recursive: true });
    bridge = createBridge({ folder: dir, port: 0, platform: 'linux' });
    const started = await startTestServer(async (req, res, url) => {
      req.headers.host = '127.0.0.1:0';
      return bridge(req, res, url);
    });
    server = started.server;
    const base = `http://127.0.0.1:${started.port}`;
    const sess = await (await fetch(base + '/bridge/session')).json();
    const headers = { 'X-Karrenta-Token': sess.token, 'Content-Type': 'Application/JSON' };

    const badJson = await fetch(base + '/bridge/folder', { method: 'POST', headers, body: '{broken' });
    assert.equal(badJson.status, 400);
    assert.match((await badJson.json()).error, /JSON/);

    const nonObj = await fetch(base + '/bridge/folder', { method: 'POST', headers, body: '[]' });
    assert.equal(nonObj.status, 400);
    assert.match((await nonObj.json()).error, /JSON/);

    const huge = await fetch(base + '/bridge/folder', { method: 'POST', headers, body: '{"a":"' + 'x'.repeat(3 * 1024 * 1024) + '"}' });
    assert.equal(huge.status, 413);

    const ok = await fetch(base + '/bridge/folder', { method: 'POST', headers, body: JSON.stringify({ path: 'TestFolder' }) });
    assert.equal(ok.status, 201);
  } finally {
    bridge?.close?.();
    await new Promise(resolve => server ? server.close(resolve) : resolve());
    await rm(dir, { recursive: true, force: true });
  }
});

test('agent route: malformed JSON returns 400, oversized returns 413, settle error does not fail reply', async () => {
  const agent = createAgent({
    port: 0,
    key: 'test-key',
    hosted: false,
    catalogSource: async () => [{ id: 'test/model', label: 'Test', provider: 'test', price: 0, context: 8192 }],
    fetchImpl: async () => ({
      ok: true,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({ choices: [{ message: { content: 'Привет!' } }], usage: { cost: 0.001 } }),
    }),
  });
  const { server, port } = await startTestServer(async (req, res, url) => {
    req.headers.host = '127.0.0.1:0';
    return agent(req, res, url);
  });
  try {
    const base = `http://127.0.0.1:${port}`;
    const headers = { 'Content-Type': 'Application/JSON; charset=utf-8' };

    const bad = await fetch(base + '/agent/chat', { method: 'POST', headers, body: '{bad' });
    assert.equal(bad.status, 400);

    const nonObj = await fetch(base + '/agent/chat', { method: 'POST', headers, body: 'null' });
    assert.equal(nonObj.status, 400);

    const big = await fetch(base + '/agent/chat', { method: 'POST', headers, body: JSON.stringify({ pad: 'a'.repeat(300 * 1024) }) });
    assert.equal(big.status, 413);

    const ok = await fetch(base + '/agent/chat', { method: 'POST', headers, body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }) });
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).reply, 'Привет!');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('agent route: hosted reply survives Redis settle() failure', async () => {
  const access = {
    ready: true,
    identify: () => 'user1',
    reserve: async () => async () => { throw new Error('Redis unavailable'); },
  };
  const agent = createAgent({
    port: 0,
    key: 'test-key',
    hosted: true,
    access,
    fetchImpl: async () => ({
      ok: true,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({ choices: [{ message: { content: 'Успешно' } }], usage: { cost: 0.001 } }),
    }),
  });
  const { server, port } = await startTestServer(async (req, res, url) => {
    req.headers.host = `127.0.0.1:${port}`;
    return agent(req, res, url);
  });
  try {
    const res = await fetch(`http://127.0.0.1:${port}/agent/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer secret' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }),
    });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).reply, 'Успешно');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
