import test from 'node:test';
import assert from 'node:assert/strict';
import { APPS } from '../server/agent/config.mjs';
import { TOOLS, TOOL_NAMES, validToolCall } from '../server/agent/tools.mjs';
import { buildSystemPrompt } from '../server/agent/prompt.mjs';
import { agentDefaults, agentSettings, toolCapability, approvalRequired } from '../web/agent/settings.js';
import { setExtrasApi } from '../web/apps/extras-shared.js';
import { agentTool } from '../web/agent/client-tools.js';
import { agentSnapshot } from '../web/agent/system.js';

const NEW_TOOLS = [
  'ide_list_files',
  'ide_read_file',
  'ide_write_file',
  'ide_search',
  'ide_diagnostics',
  'ide_run',
  'browser_search',
  'browser_read',
  'games_open',
  'telemetry_snapshot',
  'note_pin',
  'note_template',
];

const prefs = access => ({ ...agentSettings({}), access });

test('KarrentaOS 6.0 APPS parity and all 12 new tools registered', () => {
  assert.ok(APPS.includes('games'), 'APPS includes games');
  assert.ok(APPS.includes('ide'), 'APPS includes ide');

  const openAppEnum = TOOLS.find(t => t.function.name === 'open_app').function.parameters.properties.app.enum;
  assert.ok(openAppEnum.includes('games'));
  assert.ok(openAppEnum.includes('ide'));

  for (const name of NEW_TOOLS) {
    assert.ok(TOOL_NAMES.has(name), `TOOL_NAMES contains ${name}`);
    assert.equal(TOOLS.filter(t => t.function.name === name).length, 1, `single definition for ${name}`);
    assert.equal(
      validToolCall({ id: 'call_' + name, type: 'function', function: { name, arguments: '{}' } }),
      true,
      `validToolCall accepts ${name}`
    );
  }
});

test('toolCapability and approvalRequired match KarrentaOS 6.0 rules', () => {
  assert.equal(agentDefaults.allowIde, true);

  for (const name of ['ide_list_files', 'ide_read_file', 'ide_write_file', 'ide_search', 'ide_diagnostics', 'ide_run']) {
    assert.equal(toolCapability(name), 'allowIde', name);
  }
  assert.equal(toolCapability('note_pin'), 'allowNotes');
  assert.equal(toolCapability('note_template'), 'allowNotes');
  assert.equal(toolCapability('browser_search'), null);
  assert.equal(toolCapability('browser_read'), null);
  assert.equal(toolCapability('games_open'), null);
  assert.equal(toolCapability('telemetry_snapshot'), null);

  for (const ro of [
    'ide_list_files',
    'ide_read_file',
    'ide_search',
    'ide_diagnostics',
    'browser_search',
    'browser_read',
    'games_open',
    'telemetry_snapshot',
    'note_pin',
    'note_template',
  ]) {
    assert.equal(approvalRequired(prefs('auto'), ro, {}), false, `auto no prompt: ${ro}`);
    assert.equal(approvalRequired(prefs('manual'), ro, {}), false, `manual no prompt: ${ro}`);
  }

  for (const rw of ['ide_write_file', 'ide_run']) {
    assert.equal(approvalRequired(prefs('manual'), rw, { path: 'main.rs' }), true, `manual asks: ${rw}`);
    assert.equal(approvalRequired(prefs('auto'), rw, { path: 'main.rs' }), false, `auto runs: ${rw}`);
    assert.equal(approvalRequired(prefs('full'), rw, { path: 'main.rs' }), false, `full runs: ${rw}`);
  }

  for (const cmd of ['tree', 'find .js', 'tail log.txt', 'nl a.txt', 'sort a.txt', 'uniq a.txt', 'rev hi', 'tr a b', 'base64 hi', 'json {}', 'stat a.txt', 'du', 'neofetch', 'sysinfo', 'env']) {
    assert.equal(approvalRequired(prefs('auto'), 'terminal_run', { command: cmd }), false, `terminal 2.0 read-only: ${cmd}`);
  }
});

test('system prompt reflects KarrentaOS 7.0, Mosaic 7.0, 10 languages, and presets', () => {
  const prompt = buildSystemPrompt(new Date('2026-12-29T12:00:00Z'), 'Europe/Minsk');
  assert.match(prompt, /KarrentaOS 7\.0/);
  for (const preset of ['editorial', 'zune', 'construct', 'monolith']) {
    assert.ok(prompt.includes(preset), `prompt lists preset ${preset}`);
  }
  assert.ok(!prompt.includes('astrasky'), 'retired design removed from prompt');
  for (const token of ['ide_run', 'browser_search', 'browser_read', 'games_open', 'telemetry_snapshot', 'note_pin', 'note_template', 'neofetch', 'sysinfo', 'karrenta-radius', 'be-latn', 'ru-old']) {
    assert.ok(prompt.includes(token), `prompt mentions ${token}`);
  }
});

test('client executors handle note_pin, note_template, games_open, terminal 2.0, and snapshot', async () => {
  const opened = [];
  const terminalCalls = [];
  let selectedNote = null;
  let persisted = 0;
  const refreshed = [];

  const mockApi = {
    state: {
      settings: { design: 'material', language: 'en', dark: true, accent: '#4c6fff', wallpaper: 'aurora', shellMode: 'tray', dockPosition: 'bottom', clockZone: 'UTC' },
      notes: [{ id: 'n1', title: 'Тест', body: 'Привет', pinned: false, deleted: false, updated: 1 }],
      tasks: [],
      files: [],
      events: [],
      games: { best: { snake: 42, tetris: 1200, g2048: 2048 } },
      focus: {},
      agent: { chats: [{ id: 'c1', title: 'Чат', log: [], history: [] }], active: 'c1' },
      agentSettings: { autoOpen: true },
    },
    persist: () => { persisted += 1; },
    refresh: app => { refreshed.push(app); },
    open: (app, opts) => { opened.push({ app, opts }); },
    selectNote: id => { selectedNote = id; },
    windowsInfo: () => [],
    fs: {
      createNote: (title, body) => {
        const note = { id: 'n_tpl_' + mockApi.state.notes.length, title, body, fileId: 'f1', pinned: false, deleted: false, updated: Date.now() };
        mockApi.state.notes.unshift(note);
        return note;
      },
      path: () => '/home/guest/Заметки/note.txt',
    },
    terminal: {
      run: async cmd => {
        terminalCalls.push(cmd);
        return `ok:${cmd}`;
      },
    },
    ide: {
      activePath: () => 'demo/main.rs',
    },
  };
  setExtrasApi(mockApi);

  const pinRes = await agentTool('note_pin', { id: 'n1', pinned: true });
  assert.equal(pinRes.result.pinned, true);
  assert.equal(mockApi.state.notes.find(n => n.id === 'n1').pinned, true);
  assert.ok(persisted >= 1);
  assert.ok(refreshed.includes('notes'));

  const tplRes = await agentTool('note_template', { template: 'meeting', title: 'Планерка' });
  assert.equal(tplRes.result.title, 'Планерка');
  assert.equal(tplRes.result.template, 'meeting');
  assert.equal(selectedNote, tplRes.result.id);
  assert.ok(opened.some(o => o.app === 'notes'));
  const created = mockApi.state.notes.find(n => n.id === tplRes.result.id);
  assert.match(created.body, /Заметки со встречи/);

  const gameRes = await agentTool('games_open', { game: 'tetris' });
  assert.equal(gameRes.result.opened, 'tetris');
  assert.equal(gameRes.result.best.tetris, 1200);
  assert.ok(opened.some(o => o.app === 'games' && o.opts?.game === 'tetris'));

  const treeRes = await agentTool('terminal_run', { command: 'tree' });
  assert.equal(treeRes.result.output, 'ok:tree');
  const sysRes = await agentTool('terminal_run', { command: 'sysinfo' });
  assert.equal(sysRes.result.output, 'ok:sysinfo');
  assert.deepEqual(terminalCalls, ['tree', 'sysinfo']);

  const snap = agentSnapshot(mockApi);
  assert.match(snap, /оформление material/);
  assert.match(snap, /язык en/);
  assert.match(snap, /demo\/main\.rs/);
  assert.match(snap, /Змейка 42/);
});
