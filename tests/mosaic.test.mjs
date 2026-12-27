import test from 'node:test';
import assert from 'node:assert/strict';
import { fileCatalog, prepareLibrary, collections, route, choose } from '../web/apps/files/catalog.js';
import { renderStudio, applyBrush } from '../web/apps/paint/studio.js';
import { TOOL_DEFAULTS } from '../web/apps/paint/engine.js';
import { completeFocus } from '../web/apps/focus/clock.js';
import { materialColors } from '../web/ui/material.js';
import { migrateState } from '../web/core/migrations.js';
import { styleSnapshot, importStyle } from '../web/ui/customization.js';

const files = [
  {id:'a', parent:'home', type:'folder', name:'Фото'},
  {id:'b', parent:'a', type:'folder', name:'Осень'},
  {id:'c', parent:'b', type:'text', name:'Полёт', content:'Море', favorite:true, lastOpened:15},
  {id:'d', parent:'home', type:'text', name:'Полёт над морем', deleted:true},
  {id:'e', parent:'home', type:'text', name:'Полёт над морем'}
];
test('search traverses subfolders, folds ё and excludes unrelated and deleted files', () => {
  const cat = fileCatalog(files);
  const view = prepareLibrary({folder:'a'}, {}, cat);
  view.query = '  МОРЕ полет ';
  assert.deepEqual(collections(cat, view, {}, []).flatMap(g => g.items.map(f=>f.id)), ['c']);
  assert.deepEqual(cat.path('b').map(f=>f.id), ['home','a','b']);
  const cycle = fileCatalog([{...files[0],parent:'b'}, files[1]]);
  assert.deepEqual(cycle.descend('a').map(f=>f.id), ['b']);
  assert.equal(cycle.path('b').length,3);
});
test('pinned, recent and favorite sections do not duplicate items', () => {
  const v = prepareLibrary({}, {}, fileCatalog(files));
  const groups = collections(fileCatalog(files),v,{},['a','a','d']);
  assert.deepEqual(groups.flatMap(g => g.items.map(f=>f.id)), ['a','c']);
});
test('tabs retain their own search, sort and history through branching and closing', () => {
  const v = prepareLibrary({}, {}, fileCatalog(files));
  route(v,'visit','a'); route(v,'visit','b');
  v.query='море'; v.dir='desc';
  route(v,'add','home'); v.query='осень'; v.dir='asc';
  route(v,'switch',0);
  assert.deepEqual([v.folder,v.query,v.dir],['b','море','desc']);
  route(v,'step',-1); route(v,'visit','favorites'); route(v,'step',1);
  assert.equal(v.folder,'favorites');
  route(v,'close',0);
  assert.deepEqual([v.folder,v.query,v.dir],['home','осень','asc']);
  choose(v,['a','e'],'e',false,false); choose(v,['a','e'],'a',true,false);
  assert.deepEqual(v.selected,['a','e']);
  route(v,'visit','a');
  assert.deepEqual(v.selected,[]);
});
test('legacy profiles keep their original shell, style imports preserve personal settings', () => {
  const old = migrateState({schemaVersion:6, files:[], settings:{}, styleProfiles:[{settings:{}}]});
  assert.equal(old.settings.design,'astrasky');
  assert.equal(old.styleProfiles[0].settings.design,'astrasky');
  const current = {name:'Гость',wifi:false,autoLaunch:['paint'],design:'mosaic'};
  const changes = {...current,design:'material',wifi:true,autoLaunch:['files'],name:'А'};
  const style = styleSnapshot(changes);
  assert.equal(style.design,'material');
  assert.equal('wifi' in style || 'autoLaunch' in style,false);
  const result = importStyle({kind:'karrenta-style',settings:changes}, current);
  assert.deepEqual([result.design,result.name,result.wifi,result.autoLaunch],['material','Гость',false,['paint']]);
});
test('primary and surface text stay legible in both modes even with extreme accents', () => {
  function luminance(hex) {
    return hex.slice(1).match(/../g).reduce((sum,byte,i)=>{
      const x = parseInt(byte,16)/255;
      return sum + [0.2126,0.7152,0.0722][i]*(x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4);
    },0);
  }
  for (const dark of [true,false]) for (const seed of ['#ffffff','#000000','#ffef00','#155acb']) {
    const c = materialColors(seed,dark,false);
    for(const pair of [[c.primary,c.onPrimary],[c.surface,c.onSurface]]) {
      const [a,b] = pair.map(luminance).sort((x,y)=>x-y);
      assert.ok((b+0.05)/(a+0.05)>=4.5);
    }
  }
});
test('album workspaces expose every tool, brush presets do not overwrite pencil settings', () => {
  const state = {options:structuredClone(TOOL_DEFAULTS), primary:'#123456', secondary:'#ffffff',recent:[]};
  applyBrush(state,'wash');
  assert.equal(state.options.brush.size,48);
  assert.deepEqual(state.options.pencil,TOOL_DEFAULTS.pencil);
  const doc = {w:1200,h:800,name:'<x>',active:0,layers:[{name:'Фон'}],history:{}};
  const board = renderStudio(state,doc,[],'mosaic'), paper = renderStudio(state,doc,[],'material');
  for(const html of [board,paper]) {
    assert.equal(html.match(/data-extra="pa-tool"/g).length,14);
    assert.ok(!html.includes('<x>'));
  }
  assert.ok(board.indexOf('art-tools') < board.indexOf('pa-canvas'));
  assert.ok(paper.indexOf('art-tools') > paper.indexOf('pa-canvas'));
});
test('long focus sessions count 50 minutes, breaks do not add time', () => {
  const f={sessions:1,mode:'long',duration:3000,endAt:1};
  completeFocus(f,2); completeFocus(f,2);
  assert.equal(f.totalSeconds,4500);
  f.mode='break';f.endAt=3;completeFocus(f,4);
  assert.equal(f.totalSeconds,4500);
});

test('all 14 newly rewritten apps render from-scratch mosaic, material and legacy astrasky views with escaped XSS and required hooks', async () => {
  // Minimal browser shims for SSR-style rendering of apps that read window/localStorage/api.
  const store = new Map();
  globalThis.localStorage ??= { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
  globalThis.sessionStorage ??= globalThis.localStorage;
  globalThis.document ??= { addEventListener: () => {} };
  const xss = '<img src=x onerror=alert(1)>';
  const baseState = design => ({
    revision: 1,
    settings: { design, theme: 'light', dark: false, accent: '#155acb', wallpaper: 'native', name: 'Тест ' + xss, desktopApps: [], desktopFiles: [], clockZone: 'Europe/Minsk', weekStart: 'mon', volume: 50, wifi: true, bluetooth: false, dnd: false, nightLight: false },
    notes: [{ id: 'n1', fileId: 'f1', title: 'Заметка ' + xss, body: 'Текст ' + xss, updated: Date.now() }],
    files: [
      { id: 'home', name: 'Мои файлы', type: 'folder', parent: null },
      { id: 'docs', name: 'Документы', type: 'folder', parent: 'home' },
      { id: 'f1', name: 'doc.txt', type: 'text', parent: 'docs', content: 'hello ' + xss },
      { id: 'img1', name: 'pic ' + xss + '.png', type: 'image', parent: 'home', src: 'data:image/png;base64,AAAA', favorite: true },
      { id: 'del1', name: 'old ' + xss + '.txt', type: 'text', parent: 'docs', content: 'x', deleted: true, deletedAt: Date.now() },
    ],
    tasks: [{ id: 't1', title: 'Задача ' + xss, due: '2026-12-27', priority: true, done: false }],
    events: [{ id: 'e1', date: '2026-12-27', time: '10:00', title: 'Встреча ' + xss }],
    focus: { duration: 1500, remaining: 900, endAt: null, sessions: 2, totalSeconds: 3000, mode: 'focus' },
    browser: { bookmarks: ['https://example.com'], history: [{ url: 'https://example.com', at: Date.now() }], engine: 'google' },
    agent: { chats: [{ id: 'c1', title: 'Чат ' + xss, updated: Date.now(), log: [{ role: 'user', text: 'Привет ' + xss }] }], active: 'c1' },
    agentSettings: {},
    styleProfiles: [],
    notifications: [],
  });
  const makeApi = design => {
    const state = baseState(design);
    return {
      state,
      isSaved: () => true,
      persist: () => true,
      refresh: () => {},
      toast: () => {},
      applySettings: () => {},
      widgets: () => {},
      fs: {
        path: id => id === 'home' ? '/home/guest' : '/home/guest/doc.txt',
        list: () => state.files.filter(f => !f.deleted && f.parent === 'docs'),
        get: id => state.files.find(f => f.id === id),
      },
      agentModels: [],
      loadAgentConfig: () => {},
    };
  };

  const { setApi, local } = await import('../web/apps/shared.js');
  const { setExtrasApi, ui: extrasUi } = await import('../web/apps/extras-shared.js');
  const { renderNotes } = await import('../web/apps/notes.js');
  const { renderTasks } = await import('../web/apps/tasks.js');
  const { renderCalendarView } = await import('../web/apps/calendar.js');
  const { renderFocus } = await import('../web/apps/focus/index.js');
  const { renderCalculator } = await import('../web/apps/calculator.js');
  const { renderMusic } = await import('../web/apps/music.js');
  const { renderGallery } = await import('../web/apps/gallery.js');
  const { renderBrowserView } = await import('../web/apps/browser/view.js');
  const { renderAgent } = await import('../web/agent/chat-view.js');
  const { renderTerminal } = await import('../web/apps/terminal/index.js');
  const { renderWindowsView } = await import('../web/apps/windows/view.js');
  const { renderTrash } = await import('../web/apps/trash.js');
  const { renderAbout } = await import('../web/apps/about.js');
  const { renderSettings } = await import('../web/apps/settings.js');
  const { renderGames, initGames } = await import('../web/apps/games/index.js');
  const { renderIde, initIde } = await import('../web/apps/ide/index.js');

  const specs = [
    ['notes', () => renderNotes(), ['note-body', 'note-title', 'note-footer', 'note-autosave', 'note-select', 'note-search'], 'mos-notes', 'knt-notes', 'air-notes'],
    ['tasks', () => renderTasks(), ['data-extra-form="task"', 'task-toggle', 'task-priority', 'task-remove'], 'mos-tasks', 'knt-tasks', 'air-tasks'],
    ['calendar', api => renderCalendarView({ year: 2026, month: 11, day: 27 }, api), ['calendar-dot', 'calendar-pick', 'calendar-mode', 'calendar-compose'], 'mos-cal', 'knt-cal', 'air-cal'],
    ['focus', () => renderFocus(), ['data-focus-clock', 'data-focus-progress', '--elapsed', 'focus-toggle', 'focus-preset'], 'mos-focus', 'knt-focus', 'air-focus'],
    ['calculator', () => renderCalculator(), ['data-field="calc-expression"', 'data-calc-live', 'calc-key', 'calc-mode'], 'mos-calc', 'knt-calc', 'air-calc'],
    ['music', () => renderMusic(), ['music-progress', 'data-elapsed', 'data-field="music-seek"', 'music-play', 'music-list'], 'mos-music', 'knt-music', 'air-music'],
    ['gallery', () => renderGallery(), ['gallery-next', 'gallery-prev', 'gallery-grid', 'gallery-favorite'], 'mos-gallery', 'knt-gallery', 'air-gallery'],
    ['browser', api => renderBrowserView(api, { tabs: [{ url: 'karrenta://start', history: ['karrenta://start'], position: 0 }], active: 0, sidebar: true }), ['browser-tab', 'data-form="browser-search"', 'data-form="browser-address"', 'data-field="search-engine"'], 'mos-browser', 'knt-browser', 'browser-layout'],
    ['agent', () => renderAgent(), ['agent-log', 'data-extra-form="agent"', 'data-extra-field="agent-draft"', 'agent-composer'], 'mos-agent', 'knt-agent', 'agent-app'],
    ['terminal', () => renderTerminal(), ['terminal-output', 'data-form="terminal"', 'name="command"'], 'mos-term', 'knt-term', 'terminal-layout'],
    ['windows', api => renderWindowsView(api, { connected: true, devices: [{ drive: 'E', label: 'USB ' + xss, kind: 'removable', free: 1024, total: 2048 }], files: [{ name: 'a.txt', path: 'a.txt', type: 'text/plain', size: 10, knfs: true }], transfers: [], clipboard: 'hi', path: '', status: { host: 'PC', release: '10.0.22631', platform: 'win32' } }, { local: true }), ['bh-space', 'data-bh-canvas="awake"', 'data-bh-drop="shared"', 'data-bh-drop="device"', 'bh-planet', 'bh-sphere', 'bh-pop'], 'mos-bridge', 'knt-bridge', 'bh-app'],
    ['trash', () => renderTrash(), ['trash-restore-all', 'trash-empty', 'trash-restore'], 'mos-trash', 'knt-trash', 'air-trash'],
    ['about', () => renderAbout(), ['data-open="files"', 'data-open="settings"'], 'mos-about', 'knt-about', 'air-about'],
    ['settings', () => renderSettings(), ['as-settings-main', 'settings-page', 'data-field="settings-search"', 'data-design-choice'], 'mos-settings', 'knt-settings', 'as-settings'],
    ['games', () => renderGames(), ['data-action="games-open"', 'Змейка', 'Тетрис', 'Сапёр', '2048'], 'mos-games', 'knt-games', 'air-games'],
    ['ide', () => renderIde(), ['data-field="ide-editor"', 'data-action="ide-run"', 'data-action="ide-save"'], 'mos-ide', 'knt-ide', 'air-ide'],
  ];

  for (const [name, render, hooks, mosCls, kntCls, astroCls] of specs) {
    for (const [design, expectedCls] of [['mosaic', mosCls], ['material', kntCls], ['astrasky', astroCls]]) {
      const a = makeApi(design);
      setApi(a);
      setExtrasApi(a);
      initGames();
      if (local.games) local.games.view = 'hub';
      initIde();
      if (local.ide) {
        local.ide.tabs = [{ path: 'hello/index.js', name: 'index.js', lang: 'js', content: '// ' + xss + '\nconsole.log(1);', savedContent: '', dirty: true }];
        local.ide.active = 0;
      }
      local.notes.selected = 'n1';
      local.notes.sidebar = true;
      local.settings.section = 'home';
      local.settings.query = '';
      local.gallery.grid = false;
      local.gallery.index = 0;
      local.terminal.cwd = 'home';
      local.terminal.lines = [{ text: 'hi ' + xss, kind: '' }];
      extrasUi.agent.showChats = true;
      extrasUi.agent.draft = '';
      extrasUi.agent.busy = false;
      extrasUi.agent.stream = null;
      const html = render(a);
      assert.ok(html.includes(expectedCls), `${name} in ${design} must include class ${expectedCls}`);
      assert.ok(!html.includes(xss), `${name} in ${design} must escape XSS payloads`);
      for (const hook of hooks) {
        assert.ok(html.includes(hook), `${name} in ${design} missing hook: ${hook}`);
      }
      if (design === 'material' && name === 'focus') {
        assert.ok(html.includes('circle') && html.includes('class="bar"'), 'knt-focus must keep circle.bar inside [data-focus-progress]');
      }
    }
  }
});

test('materialColors keeps WCAG >= 4.5:1 across all 5 schemes, 3 contrast levels, and surface tones', () => {
  const lum = hex => hex.slice(1).match(/../g).reduce((sum, byte, i) => {
    const x = parseInt(byte, 16) / 255;
    return sum + [0.2126, 0.7152, 0.0722][i] * (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  }, 0);
  const ratio = (a, b) => {
    const [lo, hi] = [lum(a), lum(b)].sort((x, y) => x - y);
    return (hi + 0.05) / (lo + 0.05);
  };
  for (const seed of ['#ffffff', '#000000', '#ffef00', '#155acb']) {
    for (const dark of [false, true]) {
      for (const scheme of ['tonal', 'expressive', 'vibrant', 'neutral', 'monochrome']) {
        for (const contrast of ['standard', 'medium', 'high']) {
          for (const surfaceTone of ['soft', 'tinted', 'clean']) {
            const c = materialColors(seed, dark, contrast === 'high', { scheme, contrast, surfaceTone });
            assert.ok(ratio(c.primary, c.onPrimary) >= 4.5, `primary contrast ${seed}/${dark}/${scheme}/${contrast}/${surfaceTone}`);
            assert.ok(ratio(c.surface, c.onSurface) >= 4.5, `surface contrast ${seed}/${dark}/${scheme}/${contrast}/${surfaceTone}`);
          }
        }
      }
    }
  }
});

test('mosaic & kontur customization schema, styleSnapshot privacy, shellThemePage and telemetry dashboard', async () => {
  const { normalizeAppearance, shellThemePage } = await import('../web/ui/customization.js');
  const { renderTelemetryView } = await import('../web/apps/telemetry-view.js');
  const norm = normalizeAppearance({
    design: 'material',
    mosaicPalette: 'nordic',
    mosaicTileRadius: 9,
    mosaicGridGap: 'airy',
    mosaicMotifs: false,
    mosaicLiveTiles: false,
    mosaicHeaderStyle: 'accent',
    konturScheme: 'expressive',
    konturContrast: 'medium',
    konturExpressive: true,
    konturShape: 'rounded',
    konturSurfaceTone: 'tinted',
    konturRipple: false,
    telemetryEnabled: false,
    telemetryInterval: '5',
  });
  assert.equal(norm.mosaicPalette, 'nordic');
  assert.equal(norm.mosaicTileRadius, 9);
  assert.equal(norm.konturScheme, 'expressive');
  assert.equal(norm.konturContrast, 'medium');
  assert.equal(norm.telemetryEnabled, false);
  assert.equal(norm.telemetryInterval, '5');

  const snap = styleSnapshot(norm);
  assert.equal(snap.mosaicPalette, 'nordic');
  assert.equal(snap.konturScheme, 'expressive');
  assert.equal('telemetryEnabled' in snap, false);
  assert.equal('telemetryInterval' in snap, false);

  const stHtml = shellThemePage(norm);
  assert.ok(stHtml.includes('theme-playground'));
  assert.ok(stHtml.includes('mosaicPalette'));
  assert.ok(stHtml.includes('konturExpressive'));

  const mockApi = {
    state: {
      settings: norm,
      files: [{ id: 'f1', name: 'a.txt', type: 'text', content: 'hi' }],
      notes: [],
      tasks: [],
      events: [],
    },
    windowsInfo: () => [],
  };
  for (const [design, cls] of [['mosaic', 'mos-tel'], ['material', 'knt-tel'], ['astrasky', 'air-tel']]) {
    const html = renderTelemetryView(design, mockApi);
    assert.ok(html.includes(cls), `telemetry missing ${cls}`);
    assert.ok(html.includes('data-telemetry-root'));
    assert.ok(html.includes('tel-pause') && html.includes('tel-export') && html.includes('tel-reset'));
  }
});
