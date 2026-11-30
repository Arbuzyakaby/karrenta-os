import test from 'node:test';
import assert from 'node:assert/strict';
import { dockZone, dockApps, renderDockBar, renderTray, panelMenu, trayClock, clockParts, unreadCount, magnifyScale, systemMenu } from '../web/system/panels.js';
import { normalizeAppearance, appearanceDefaults, customizationPage } from '../web/ui/customization.js';
import { workArea, topInset } from '../web/system/geometry.js';
import { cornerAt } from '../web/system/corner-drop.js';
import { detectShake, spanOf, placeWindow } from '../web/system/motion.js';
import { checkSetting, normalizeSchema, upgradeLegacySettings, describeSettings, SCHEMA } from '../web/core/settings-schema.js';

test('dock drop zone picks the nearest side edge and the place along it', () => {
  assert.deepEqual(dockZone(720, 880, 1440, 900), { position: 'bottom', align: 'center' });
  assert.deepEqual(dockZone(100, 860, 1440, 900), { position: 'bottom', align: 'left' });
  assert.deepEqual(dockZone(1400, 870, 1440, 900), { position: 'bottom', align: 'right' });
  assert.deepEqual(dockZone(30, 450, 1440, 900), { position: 'left', align: 'center' });
  assert.deepEqual(dockZone(1420, 120, 1440, 900), { position: 'right', align: 'left' });
  assert.deepEqual(dockZone(720, 20, 1440, 900), { position: 'top', align: 'center' }, '5.2: the top edge takes the Dock too');
  assert.deepEqual(dockZone(1300, 15, 1440, 900), { position: 'top', align: 'right' });
});

test('5.2: a top Dock pushes windows down and the edge margin is reserved', () => {
  const vp = { width: 1440, height: 900 };
  const top = workArea(vp, { dockPosition: 'top', dockStyle: 'floating' }, { width: 900, height: 70 });
  assert.equal(top.top, 70 + 10 + 10, 'Dock height, its margin and a gap');
  assert.equal(top.bottom, 900 - 8, 'the bottom edge is free');
  const far = workArea(vp, { dockPosition: 'bottom', dockStyle: 'floating', dockMargin: 30 }, { height: 70 });
  assert.equal(far.bottom, 900 - (70 + 30 + 10));
  const phone = workArea({ width: 390, height: 844 }, { dockPosition: 'top' }, { height: 70 });
  assert.equal(phone.top, 8, 'phones keep the Dock at the bottom');
});

test('top bar settings from 3.x move into the tray and old keys disappear', () => {
  const s = normalizeAppearance({ barStyle: 'islands', barClock: 'full', barSeconds: true, barShowSearch: false, barShowControls: false, panelMaterial: 'tint', dockAutoHide: true, wallpaper: 'dusk', grain: false, accent: '#53724f' });
  assert.equal(s.trayClock, 'full');
  assert.equal(s.traySeconds, true);
  assert.equal(s.trayShowSearch, false);
  assert.equal(s.trayShowStatus, false);
  assert.equal(s.dockAutoHide, 'always');
  assert.equal(s.wallpaper, 'dusk', 'AstraSky keeps the dusk sky');
  assert.equal(normalizeAppearance({ wallpaper: 'deep' }).wallpaper, 'aurora', 'deep water becomes the aurora night sky');
  assert.equal(normalizeAppearance({ wallpaper: 'mint', windowButtons: 'drops' }).windowButtons, 'astra', '4.x defaults move to AstraSky');
  assert.equal(normalizeAppearance({ wallpaper: 'mint' }).wallpaper, 'dawn', 'retired 4.x wallpapers become sky wallpapers');
  assert.equal(normalizeAppearance({ wallpaper: 'lagoon' }).wallpaper, 'zenith');
  const retired = normalizeAppearance({ waterMode: 'living', lightAngle: 90, texture: 'ceramic', waterTint: 'sea', waterSounds: true });
  for (const key of ['waterMode', 'lightAngle', 'texture', 'waterTint', 'relief', 'caustics', 'highlight', 'waterSounds']) assert.ok(!(key in retired), key + ' is gone');
  assert.equal(retired.uiSounds, true, 'interface sounds keep the old choice');
  assert.equal(s.accent, appearanceDefaults.accent);
  assert.ok(!('barStyle' in s) && !('panelMaterial' in s) && !('grain' in s));
  assert.equal(upgradeLegacySettings({ dockAutoHide: false }).dockAutoHide, 'never');
});

test('work area starts at the top edge now that the top bar is gone', () => {
  const vp = { width: 1440, height: 900 };
  const area = workArea(vp, { dockPosition: 'bottom', dockStyle: 'floating' }, { width: 900, height: 70 });
  assert.equal(area.top, topInset(vp));
  assert.equal(area.top, 8);
  assert.ok(area.bottom <= 900 - 70);
  assert.equal(workArea({ ...vp, safeTop: 30 }).top, 38, 'phones keep clear of the notch');
  const smart = workArea(vp, { dockPosition: 'bottom', dockAutoHide: 'smart' }, { height: 70 });
  assert.equal(smart.bottom, 900 - 12, 'a hiding Dock leaves the room to windows');
  const bar = workArea(vp, { dockPosition: 'left', dockStyle: 'bar' }, { width: 70, height: 600 });
  const floating = workArea(vp, { dockPosition: 'left', dockStyle: 'floating' }, { width: 70, height: 600 });
  assert.ok(bar.left < floating.left, 'an edge-attached Dock reserves less room');
});

test('dock tray shows only the parts the user enabled, with an unread badge', () => {
  const base = normalizeAppearance({});
  const tray = renderTray(base, 3);
  for (const part of ['data-shell="ask"', 'data-shell="search"', 'data-shell="controls"', 'data-shell="notifications"', 'id="tray-time"', 'kd-badge']) assert.ok(tray.includes(part), part);
  assert.equal(renderTray({ ...base, trayShowAgent: false, trayShowSearch: false, trayShowStatus: false, trayShowNotifications: false, trayClock: 'hidden' }), '');
  assert.ok(!renderTray(base, 0).includes('kd-badge'));
  assert.ok(renderDockBar({ settings: base, windows: new Map(), focused: null }).includes('kd-tray'));
  assert.ok(!renderDockBar({ settings: { ...base, shellMode: 'corner' }, windows: new Map(), focused: null }).includes('kd-tray'), 'the corner drop replaces the tray');
  assert.equal(unreadCount({ notifications: [{ at: 5 }, { at: 10 }], notificationsSeen: 6 }), 1);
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
});

test('panel menus and settings pages expose the same actions', () => {
  const s = normalizeAppearance({ pinnedApps: ['notes'] });
  assert.ok(panelMenu('app', { settings: s, app: 'notes', running: true }).includes('data-panel="unpin:notes"'));
  for (const action of ['set:dockPosition=left', 'set:dockPosition=top', 'toggle:dockLocked', 'set:shellMode=corner', 'set:dockAutoHide=smart']) assert.ok(panelMenu('dock', { settings: s }).includes(`data-panel="${action}"`), action);
  assert.ok(systemMenu('4.0.0').includes('data-shell="lock"'));
  assert.ok(customizationPage('dock', s).includes('data-panel="set:dockStyle=minimal"'));
  assert.ok(customizationPage('shell', s).includes('data-panel="set:shellMode=corner"'));
  assert.ok(customizationPage('shell', { ...s, shellMode: 'corner' }).includes('data-panel="set:cornerPosition=bl"'));
  for (const page of ['appearance', 'material', 'desktop', 'windows', 'motion', 'accessibility', 'keyboard']) assert.ok(customizationPage(page, s), page);
  assert.equal(customizationPage('topbar', s), null, 'the top bar page is gone');
});

test('tray clock follows the chosen format', () => {
  const now = new Date('2026-10-29T10:05:09Z');
  const s = { clockZone: 'UTC', clockFormat: '24' };
  assert.equal(trayClock(now, { ...s, trayClock: 'time' }), '10:05');
  assert.equal(trayClock(now, { ...s, trayClock: 'time', traySeconds: true }), '10:05:09');
  assert.match(trayClock(now, { ...s, trayClock: 'date' }), /^29 окт\s+10:05$/);
  assert.deepEqual(clockParts(now, { ...s, trayClock: 'date' }), { time: '10:05', date: '29 окт' });
});

test('hot corners, dock lens, shake and window size classes', () => {
  assert.equal(cornerAt(0, 0, 1440, 900), 'TL');
  assert.equal(cornerAt(1439, 899, 1440, 900), 'BR');
  assert.equal(cornerAt(700, 0, 1440, 900), null);
  assert.ok(magnifyScale(0, 50, .4) > magnifyScale(40, 50, .4), 'the icon under the pointer is the largest');
  assert.equal(magnifyScale(500, 50, .4), 1);
  assert.equal(magnifyScale(0, 50, 0), 1);
  const shake = [], drag = [];
  for (let i = 0; i < 14; i++) { shake.push({ x: 500 + (i % 2 ? 60 : -60), y: 300, t: i * 40 }); drag.push({ x: 500 + i * 30, y: 300, t: i * 40 }); }
  assert.ok(detectShake(shake, 'normal'));
  assert.ok(!detectShake(drag, 'normal'), 'a plain drag is not a shake');
  assert.ok(!detectShake(shake.map(p => ({ ...p, x: 500 + (p.x - 500) / 6 })), 'normal'), 'tiny wiggles do not count');
  assert.equal(spanOf(380), 'xs'); assert.equal(spanOf(800), 'm'); assert.equal(spanOf(1400), 'xl');
  const area = { left: 8, top: 8, right: 1432, bottom: 800, width: 1424, height: 792 };
  const p = placeWindow('browser', area, 1050, 680);
  assert.ok(p.left >= area.left && p.top >= area.top && p.left + p.width <= area.right);
});

test('settings registry validates every key for the agent and for imports', () => {
  assert.deepEqual(checkSetting('dockPosition', 'left'), { ok: true, value: 'left' });
  assert.deepEqual(checkSetting('dockPosition', 'top'), { ok: true, value: 'top' });
  assert.equal(checkSetting('dockPosition', 'middle').ok, false);
  assert.deepEqual(checkSetting('dockMargin', 99), { ok: true, value: 40 });
  assert.deepEqual(checkSetting('dockClick', 'focus'), { ok: true, value: 'focus' });
  for (const key of ['dockMargin', 'dockLocked', 'dockTooltips', 'dockBounce', 'dockSeparators', 'dockBlur', 'dockShadow', 'dockHideDelay', 'dockClick']) assert.ok(SCHEMA.some(item => item.key === key && item.section === 'dock'), key);
  assert.deepEqual(checkSetting('glassBlur', 400), { ok: true, value: 40 });
  assert.deepEqual(checkSetting('uiSounds', 'true'), { ok: true, value: true });
  assert.equal(checkSetting('waterMode', 'calm').ok, false, 'water settings are gone');
  assert.equal(checkSetting('accent', 'red').ok, false);
  assert.equal(checkSetting('nope', 1).ok, false);
  const s = normalizeSchema({ dockPosition: 'lava', textSize: 'x' });
  assert.equal(s.dockPosition, 'bottom'); assert.equal(s.textSize, 100);
  assert.ok(SCHEMA.length >= 70, 'many new settings');
  assert.ok(describeSettings(s, 'windows').some(item => item.key === 'shakeToMinimize'));
});
