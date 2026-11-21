import test from 'node:test';
import assert from 'node:assert/strict';
import { TOOLS, TOOL_NAMES } from '../server/agent/tools.mjs';
import { approvalRequired, agentSettings, toolCapability } from '../web/agent/settings.js';
import { scheduleAdd, scheduleTick, scheduleCancel, zonedTime } from '../web/agent/schedule.js';

const prefs = access => ({ ...agentSettings({}), access });

test('agent tools cover windows, desktop, every AstraSky setting and the schedule', () => {
  for (const name of ['window_focus', 'window_snap', 'window_bounds', 'window_arrange', 'window_minimize_others', 'window_close', 'show_desktop', 'screen_read', 'widget_add', 'widget_remove', 'dock_pin', 'desktop_shortcut', 'shell_open', 'settings_get', 'settings_set', 'settings_reset', 'style_preset_apply', 'schedule_add', 'schedule_list', 'schedule_cancel', 'plan_update']) assert.ok(TOOL_NAMES.has(name), name);
  assert.equal(TOOLS.filter(t => t.function.name === 'settings_set').length, 1, 'one settings_set, from the registry');
  const keys = TOOLS.find(t => t.function.name === 'settings_set').function.parameters.properties.changes.propertyNames.enum;
  for (const key of ['skyMotion', 'explorerView', 'nightLight', 'shellMode', 'shakeToMinimize', 'dockAutoHide', 'theme']) assert.ok(keys.includes(key), key);
  for (const key of ['waterMode', 'lightAngle', 'texture']) assert.ok(!keys.includes(key), key + ' is not offered to the agent');
  assert.ok(!keys.some(key => key.startsWith('bar')), 'no top bar keys');
});

test('desktop tools ask only when they remove something or start the agent later', () => {
  assert.equal(approvalRequired(prefs('auto'), 'window_snap', { window: 'notes', side: 'left' }), false);
  assert.equal(approvalRequired(prefs('auto'), 'settings_set', { changes: { theme: 'dark' } }), false);
  assert.equal(approvalRequired(prefs('auto'), 'settings_reset', { section: 'dock' }), true);
  assert.equal(approvalRequired(prefs('auto'), 'widget_remove', { id: 'x' }), true);
  assert.equal(approvalRequired(prefs('auto'), 'schedule_add', { text: 'чай', minutes: 5 }), false);
  assert.equal(approvalRequired(prefs('auto'), 'schedule_add', { text: 'отчёт', minutes: 5, action: 'agent' }), true);
  assert.equal(approvalRequired(prefs('manual'), 'window_snap', {}), true);
  assert.equal(approvalRequired(prefs('manual'), 'screen_read', {}), false);
  assert.equal(approvalRequired(prefs('full'), 'settings_reset', {}), false);
  assert.equal(toolCapability('window_arrange'), 'allowWindows');
  assert.equal(toolCapability('window_list'), null);
  assert.equal(toolCapability('settings_set'), 'allowSettings');
  assert.equal(toolCapability('schedule_add'), 'allowSchedule');
  assert.equal(agentSettings({}).maxRounds, 40);
});

test('schedule fires reminders once and repeats daily ones', () => {
  const api = { state: { settings: { clockZone: 'UTC' }, agentSchedule: [] }, persist: () => true };
  const now = Date.UTC(2026, 10, 2, 9, 0);
  const once = scheduleAdd(api, { text: 'Позвонить', minutes: 10 }, now);
  const daily = scheduleAdd(api, { text: 'Вода', at: '2026-11-02T09:05', repeat: 'daily' }, now);
  assert.equal(once.at, now + 600000);
  assert.equal(daily.at, Date.UTC(2026, 10, 2, 9, 5));
  assert.throws(() => scheduleAdd(api, { text: 'Вчера', at: '2026-11-01T09:00' }, now));
  const fired = [];
  scheduleTick(api, item => fired.push(item.text), now + 11 * 60000);
  assert.deepEqual(fired.sort(), ['Вода', 'Позвонить']);
  assert.equal(api.state.agentSchedule.length, 1, 'the daily reminder stays');
  assert.ok(api.state.agentSchedule[0].at > now + 11 * 60000);
  scheduleCancel(api, daily.id);
  assert.equal(api.state.agentSchedule.length, 0);
  assert.equal(zonedTime('2026-11-02T12:00', 'Europe/Minsk'), Date.UTC(2026, 10, 2, 9, 0), 'Minsk is UTC+3');
});
