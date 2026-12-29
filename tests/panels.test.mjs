import test from 'node:test';
import assert from 'node:assert/strict';
import { dockZone, dockApps, renderDockBar, renderTray, panelMenu, trayClock, clockParts, unreadCount, magnifyScale, systemMenu } from '../web/system/panels.js';
import { normalizeAppearance, appearanceDefaults, customizationPage } from '../web/ui/customization.js';
import { workArea, topInset } from '../web/system/geometry.js';
import { cornerAt } from '../web/system/corner-drop.js';
import { detectShake, spanOf, placeWindow } from '../web/system/motion.js';
import { checkSetting, normalizeSchema, describeSettings, SCHEMA } from '../web/core/settings-schema.js';

test('dock drop zone picks the nearest side edge and the place along it', () => {
  assert.deepEqual(dockZone(720, 880, 1440, 900), { position: 'bottom', align: 'center' });
  assert.deepEqual(dockZone(100, 860, 1440, 900), { position: 'bottom', align: 'left' });
  assert.deepEqual(dockZone(1400, 870, 1440, 900), { position: 'bottom', align: 'right' });
  assert.deepEqual(dockZone(30, 450, 1440, 900), { position: 'left', align: 'center' });
  assert.deepEqual(dockZone(1420, 120, 1440, 900), { position: 'right', align: 'left' });
  assert.deepEqual(dockZone(720, 20, 1440, 900), { position: 'top', align: 'center' });
  assert.deepEqual(dockZone(1300, 15, 1440, 900), { position: 'top', align: 'right' });
});

test('Dock 7.0 reserves exact architectural rail height/width on every edge', () => {
  const vp = { width: 1440, height: 900 };
  const top = workArea(vp, { dockPosition: 'top', dockSize: 48 }, { width: 1440, height: 48 });
  assert.equal(top.top, 52);
  assert.equal(top.bottom, 894);
  const bottom = workArea(vp, { dockPosition: 'bottom', dockSize: 48 }, { width: 1440, height: 48 });
  assert.equal(bottom.top, 8);
  assert.equal(bottom.bottom, 900 - 52);
  const left = workArea(vp, { dockPosition: 'left', dockSize: 56 }, { width: 56, height: 900 });
  assert.equal(left.left, 60);
  const phone = workArea({ width: 390, height: 844 }, { dockPosition: 'top', dockSize: 48 }, { height: 48 });
  assert.equal(phone.top, 8, 'phones keep the Dock at the bottom');
});

test('legacy 3.x-6.x settings migrate cleanly to Mosaic 7.0 defaults and strip retired keys', () => {
  const s = normalizeAppearance({
    design: 'astrasky', barStyle: 'islands', barClock: 'full', barSeconds: true,
    barShowSearch: false, barShowControls: false, panelMaterial: 'tint',
    wallpaper: 'dusk', grain: false, accent: '#53724f', font: 'roboto',
    konturScheme: 'vibrant', skyMotion: true, glassBlur: 30,
  });
  assert.equal(s.trayClock, 'full');
  assert.equal(s.traySeconds, true);
  assert.equal(s.trayShowSearch, false);
  assert.equal(s.trayShowStatus, false);
  assert.equal(s.font, 'karrenta-radius', 'Roboto migrates to Karrenta Radius');
  assert.equal(s.wallpaper, 'zune', 'Legacy dark sky maps to Zune Obsidian');
  assert.equal(s.accent, '#53724f', 'custom hex accent is preserved');
  for (const key of ['design', 'barStyle', 'panelMaterial', 'grain', 'konturScheme', 'skyMotion', 'glassBlur', 'waterMode']) {
    assert.ok(!(key in s), key + ' is retired');
  }
});

test('work area starts at top edge and respects safeTop on phones', () => {
  const vp = { width: 1440, height: 900 };
  const area = workArea(vp, { dockPosition: 'bottom', dockSize: 48 }, { width: 1440, height: 48 });
  assert.equal(area.top, topInset(vp));
  assert.equal(area.top, 8);
  assert.equal(area.bottom, 848);
  assert.equal(workArea({ ...vp, safeTop: 30 }, { dockPosition: 'bottom' }).top, 38);
});

test('dock tray shows only the parts the user enabled, with an unread badge', () => {
  const base = normalizeAppearance({});
  const tray = renderTray(base, 3);
  for (const part of ['data-shell="ask"', 'data-shell="search"', 'data-shell="controls"', 'data-shell="notifications"', 'id="tray-time"', 'kd-badge']) assert.ok(tray.includes(part), part);
  assert.equal(renderTray({ ...base, trayShowAgent: false, trayShowSearch: false, trayShowStatus: false, trayShowNotifications: false, trayClock: 'hidden' }), '');
  assert.ok(!renderTray(base, 0).includes('kd-badge'));
  const html = renderDockBar({ settings: base, windows: new Map(), focused: null });
  assert.ok(html.includes('kd-start') && html.includes('kd-strip') && html.includes('kd-tray'), '3-zone architectural taskbar');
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

test('panel menus and settings pages expose Mosaic 7.0 controls without legacy switchers', () => {
  const s = normalizeAppearance({ pinnedApps: ['notes'] });
  assert.ok(panelMenu('app', { settings: s, app: 'notes', running: true }).includes('data-panel="unpin:notes"'));
  for (const action of ['set:dockPosition=bottom', 'set:dockPosition=top', 'set:dockPosition=left', 'set:dockPosition=right']) {
    assert.ok(panelMenu('dock', { settings: s }).includes(`data-panel="${action}"`), action);
  }
  assert.ok(systemMenu('7.0.0').includes('data-shell="lock"'));
  assert.ok(customizationPage('dock', s).includes('dockPosition'));
  for (const page of ['personalization', 'desktop', 'windows', 'motion', 'accessibility', 'keyboard']) assert.ok(customizationPage(page, s), page);
  assert.equal(customizationPage('topbar', s), null);
});

test('tray clock follows the chosen format', () => {
  const now = new Date('2026-10-29T10:05:09Z');
  const s = { clockZone: 'UTC', clockFormat: '24' };
  assert.equal(trayClock(now, { ...s, trayClock: 'time' }), '10:05');
  assert.equal(trayClock(now, { ...s, trayClock: 'time', traySeconds: true }), '10:05:09');
  assert.match(trayClock(now, { ...s, trayClock: 'date' }), /^29 окт\s+10:05$/);
  assert.deepEqual(clockParts(now, { ...s, trayClock: 'date' }), { time: '10:05', date: '29 окт' });
});

test('hot corners, disabled lens (always 1), shake and window size classes', () => {
  assert.equal(cornerAt(0, 0, 1440, 900), 'TL');
  assert.equal(cornerAt(1439, 899, 1440, 900), 'BR');
  assert.equal(cornerAt(700, 0, 1440, 900), null);
  assert.equal(magnifyScale(0, 50, .4), 1, 'Dock 7.0 removes buggy lens magnification');
  const shake = [], drag = [];
  for (let i = 0; i < 14; i++) { shake.push({ x: 500 + (i % 2 ? 60 : -60), y: 300, t: i * 40 }); drag.push({ x: 500 + i * 30, y: 300, t: i * 40 }); }
  assert.ok(detectShake(shake, 'normal'));
  assert.ok(!detectShake(drag, 'normal'));
  assert.equal(spanOf(380), 'xs'); assert.equal(spanOf(800), 'm'); assert.equal(spanOf(1400), 'xl');
  const area = { left: 0, top: 0, right: 1440, bottom: 852, width: 1440, height: 852 };
  const p = placeWindow('browser', area, 1050, 680);
  assert.ok(p.left >= area.left && p.top >= area.top && p.left + p.width <= area.right);
});

test('settings registry validates every key for the agent and for imports', () => {
  assert.deepEqual(checkSetting('dockPosition', 'left'), { ok: true, value: 'left' });
  assert.deepEqual(checkSetting('dockPosition', 'top'), { ok: true, value: 'top' });
  assert.equal(checkSetting('dockPosition', 'middle').ok, false);
  assert.deepEqual(checkSetting('dockSize', 99), { ok: true, value: 54 });
  assert.deepEqual(checkSetting('dockClick', 'focus'), { ok: true, value: 'focus' });
  assert.deepEqual(checkSetting('uiSounds', 'true'), { ok: true, value: true });
  assert.equal(checkSetting('design', 'astrasky').ok, false, 'design switcher is gone');
  assert.equal(checkSetting('waterMode', 'calm').ok, false);
  assert.equal(checkSetting('accent', 'red').ok, false);
  assert.equal(checkSetting('nope', 1).ok, false);
  const s = normalizeSchema({ dockPosition: 'lava', textSize: 'x' });
  assert.equal(s.dockPosition, 'bottom'); assert.equal(s.textSize, 100);
  assert.ok(SCHEMA.length >= 60);
  assert.ok(describeSettings(s, 'windows').some(item => item.key === 'snapQuarters'));
});
