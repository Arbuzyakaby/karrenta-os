import test from 'node:test';
import assert from 'node:assert/strict';
import { dockZone, dockApps, renderTopBar, renderDockBar, panelMenu, trayClock } from '../web/system/panels.js';
import { normalizeAppearance, appearanceDefaults, customizationPage } from '../web/ui/customization.js';
import { workArea, barBottom, barHeight } from '../web/system/geometry.js';

test('dock drop zone picks the nearest side edge and the place along it', () => {
  assert.deepEqual(dockZone(720, 880, 1440, 900), { position: 'bottom', align: 'center' });
  assert.deepEqual(dockZone(100, 860, 1440, 900), { position: 'bottom', align: 'left' });
  assert.deepEqual(dockZone(1400, 870, 1440, 900), { position: 'bottom', align: 'right' });
  assert.deepEqual(dockZone(30, 450, 1440, 900), { position: 'left', align: 'center' });
  assert.deepEqual(dockZone(1420, 120, 1440, 900), { position: 'right', align: 'left' });
});

test('panel settings normalize to known values and keep old settings working', () => {
  const s = normalizeAppearance({ barStyle: 'weird', dockStyle: 'bar', barSize: 'huge', barCenter: 'clock', barShowSearch: 'yes', panelMaterial: 'tint' });
  assert.equal(s.barStyle, appearanceDefaults.barStyle);
  assert.equal(s.dockStyle, 'bar');
  assert.equal(s.barSize, 'regular');
  assert.equal(s.barCenter, 'clock');
  assert.equal(s.barShowSearch, true);
  assert.equal(s.panelMaterial, 'tint');
  const legacy = normalizeAppearance({ dockPosition: 'left', dockSize: 52 });
  assert.equal(legacy.dockPosition, 'left');
  assert.equal(legacy.dockLauncher, true);
  assert.equal(legacy.dockTrash, true);
});

test('work area starts below the top bar for every bar style and size', () => {
  for (const barStyle of ['islands', 'floating', 'full']) for (const barSize of ['compact', 'regular', 'large']) for (const touch of [false, true]) {
    const vp = { width: 1440, height: 900, touch };
    const settings = { barStyle, barSize, dockPosition: 'bottom', dockStyle: 'floating' };
    const area = workArea(vp, settings, { width: 600, height: 70 });
    assert.equal(area.top, barBottom(vp, settings));
    assert.ok(area.top >= barHeight(settings, touch));
    assert.ok(area.bottom <= 900 - 70);
  }
  assert.equal(barBottom({ width: 1440, height: 900 }, { barAutoHide: true }), 8);
  assert.equal(barBottom({ width: 1440, height: 900, touch: true }, { barAutoHide: true, barSize: 'regular', barStyle: 'full' }), 48);
  assert.equal(barBottom({ width: 390, height: 800 }, { barStyle: 'islands' }), 44);
  const bar = workArea({ width: 1440, height: 900 }, { dockPosition: 'left', dockStyle: 'bar' }, { width: 70, height: 600 });
  const floating = workArea({ width: 1440, height: 900 }, { dockPosition: 'left', dockStyle: 'floating' }, { width: 70, height: 600 });
  assert.ok(bar.left < floating.left, 'an edge-attached Dock reserves less room');
});

test('top bar shows only the parts the user enabled', () => {
  const base = normalizeAppearance({});
  const full = renderTopBar({ settings: base, focused: 'notes', workspace: 1, spaceCounts: [1, 0, 2] });
  for (const part of ['data-shell="system"', 'data-shell="current"', 'data-workspace="2"', 'data-shell="search"', 'data-shell="controls"', 'id="tray-time"', 'data-shell="notifications"']) assert.ok(full.includes(part), part);
  assert.equal((full.match(/kp-space-dot/g) || []).length, 2);
  const minimal = renderTopBar({ settings: { ...base, barShowBrand: false, barShowApp: false, barShowSearch: false, barShowControls: false, barShowNotifications: false, barClock: 'hidden', barCenter: 'none' }, focused: null, workspace: 0 });
  assert.equal(minimal, '');
  const clockCenter = renderTopBar({ settings: { ...base, barCenter: 'clock' }, focused: null, workspace: 0 });
  assert.equal((clockCenter.match(/id="tray-time"/g) || []).length, 1, 'the clock is never rendered twice');
});

test('dock lists pinned apps, then open ones, then the trash, each part optional', () => {
  const s = normalizeAppearance({ pinnedApps: ['notes', 'files'] });
  const windows = new Map([['files', { minimized: false }], ['paint', { minimized: true }]]);
  const html = renderDockBar({ settings: s, windows, focused: 'files' });
  const order = [...html.matchAll(/data-dock-app="(\w+)"/g)].map(m => m[1]);
  assert.deepEqual(order, ['notes', 'files', 'paint', 'trash']);
  assert.ok(html.includes('kd-launcher'));
  assert.ok(/class="kd-item running minimized/.test(html));
  assert.deepEqual(dockApps({ ...s, dockRecent: false }, ['files', 'paint']).recent, []);
  assert.deepEqual(dockApps({ ...s, dockPinned: false }, ['files', 'paint']), { pinned: [], recent: ['files', 'paint'] });
  const bare = renderDockBar({ settings: { ...s, dockLauncher: false, dockTrash: false }, windows: new Map(), focused: null });
  assert.ok(!bare.includes('kd-launcher') && !bare.includes('data-dock-app="trash"'));
});

test('panel menus and settings pages expose the same panel actions', () => {
  const s = normalizeAppearance({ pinnedApps: ['notes'] });
  assert.ok(panelMenu('app', { settings: s, app: 'notes', running: true }).includes('data-panel="unpin:notes"'));
  assert.ok(panelMenu('app', { settings: s, app: 'paint', running: false }).includes('data-panel="pin:paint"'));
  assert.ok(panelMenu('dock', { settings: s }).includes('data-panel="set:dockPosition=left"'));
  assert.ok(panelMenu('bar', { settings: s }).includes('data-panel="set:barStyle=full"'));
  assert.ok(customizationPage('dock', s).includes('data-panel="set:dockStyle=minimal"'));
  assert.ok(customizationPage('topbar', s).includes('data-panel="set:barCenter=clock"'));
});

test('tray clock follows the chosen format', () => {
  const now = new Date('2026-10-29T10:05:09Z');
  const s = { clockZone: 'UTC', clockFormat: '24' };
  assert.equal(trayClock(now, { ...s, barClock: 'time' }), '10:05');
  assert.equal(trayClock(now, { ...s, barClock: 'time', barSeconds: true }), '10:05:09');
  assert.match(trayClock(now, { ...s, barClock: 'date' }), /^29 окт\s+10:05$/);
  assert.match(trayClock(now, { ...s, barClock: 'full' }), /^чт, 29 окт\s+10:05$|^чт 29 окт\s+10:05$/);
});
