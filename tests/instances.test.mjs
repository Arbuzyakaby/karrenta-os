import test from 'node:test';
import assert from 'node:assert/strict';
import { appOf, nextWindowId, windowsOf, windowNumber, MULTI, MAX_WINDOWS } from '../web/system/instances.js';
import { autoScale, maxScale, resolveScale, SCALES } from '../web/system/scale.js';

test('extra windows get numbered ids while the first keeps the app id', () => {
  assert.equal(appOf('notes~3'), 'notes');
  assert.equal(appOf('music'), 'music');
  assert.equal(nextWindowId('notes', []), 'notes');
  assert.equal(nextWindowId('notes', ['notes']), 'notes~2');
  assert.equal(nextWindowId('notes', ['notes', 'notes~2', 'files']), 'notes~3');
  assert.equal(nextWindowId('notes', ['notes~2']), 'notes', 'the first name is reused when it is free');
  assert.equal(nextWindowId('files', ['files', 'files~3']), 'files~2', 'gaps are filled');
  assert.equal(nextWindowId('music', ['music']), null, 'other apps keep a single window');
  assert.deepEqual(windowsOf('files', ['files', 'notes', 'files~2']), ['files', 'files~2']);
  assert.equal(windowNumber('files~4'), 4);
  assert.equal(windowNumber('files'), 1);
  assert.deepEqual([...MULTI].sort(), ['files', 'notes']);
});

test('the window limit stops runaway windows', () => {
  const ids = ['notes', ...Array.from({ length: MAX_WINDOWS - 1 }, (_, i) => `notes~${i + 2}`)];
  assert.equal(nextWindowId('notes', ids), null);
});

test('auto scale follows the screen like Windows display settings', () => {
  assert.equal(autoScale({ width: 1366, height: 768 }), 100);
  assert.equal(autoScale({ width: 1920, height: 1080 }), 125);
  assert.equal(autoScale({ width: 2560, height: 1440 }), 125);
  assert.equal(autoScale({ width: 3840, height: 2160 }), 150);
  assert.equal(autoScale({ width: 5120, height: 2880 }), 175);
  assert.equal(autoScale({ width: 390, height: 844 }), 100, 'phones stay at 100 %');
  assert.equal(autoScale({ width: 2560, height: 700 }), 100, 'a short screen keeps room for windows');
});

test('manual scale is limited to what fits on the screen', () => {
  assert.equal(maxScale({ width: 1920, height: 1080 }), 150);
  assert.equal(resolveScale('200', { width: 1920, height: 1080 }), 150);
  assert.equal(resolveScale('125', { width: 3840, height: 2160 }), 125);
  assert.equal(resolveScale('auto', { width: 3840, height: 2160 }), 150);
  assert.equal(resolveScale('333', { width: 3840, height: 2160 }), 100, 'unknown values fall back to 100 %');
  assert.deepEqual(SCALES, [50, 67, 75, 80, 90, 100, 125, 150, 175, 200]);
  assert.equal(resolveScale('75', { width: 1366, height: 768 }), 75, 'scales below 100 % always fit');
});
