import { test } from 'node:test';
import assert from 'node:assert/strict';
import { floodFill, History, nextZoom, fitZoom, clampZoom, snapAngle, shapeBox, dabs, smoothPoint, pushRecent, hexToRgba, rgbToHex, fitSize, clampSide, nextLayerName, clipBox, growBox, TOOLS, TOOL_DEFAULTS, optionKey } from '../web/apps/paint/engine.js';

const image = (w, h, rgba = [255, 255, 255, 255]) => { const d = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) d.set(rgba, i * 4); return d; };
const at = (d, w, x, y) => [...d.slice((y * w + x) * 4, (y * w + x) * 4 + 4)];

test('Album 2.0: flood fill stays inside a closed outline and reports its box', () => {
  const w = 10, h = 10, d = image(w, h);
  for (let i = 2; i <= 7; i++) for (const [x, y] of [[i, 2], [i, 7], [2, i], [7, i]]) d.set([0, 0, 0, 255], (y * w + x) * 4);
  const res = floodFill(d, w, h, 4, 4, [255, 0, 0, 255], 0);
  assert.equal(res.count, 16, 'the 4×4 inside');
  assert.deepEqual(res.box, { x: 3, y: 3, w: 4, h: 4 });
  assert.deepEqual(at(d, w, 4, 4), [255, 0, 0, 255]);
  assert.deepEqual(at(d, w, 0, 0), [255, 255, 255, 255], 'outside untouched');
  assert.deepEqual(at(d, w, 2, 2), [0, 0, 0, 255], 'outline untouched');
  assert.equal(floodFill(d, w, h, 4, 4, [255, 0, 0, 255], 0).count, 0, 'same colour fills nothing');
  assert.equal(floodFill(d, w, h, -1, 4, [0, 0, 255, 255]).count, 0, 'outside the canvas');
});

test('Album 2.0: fill tolerance takes in nearby shades only', () => {
  const w = 4, h = 1, d = image(w, h);
  d.set([240, 240, 240, 255], 4); d.set([100, 100, 100, 255], 8);
  assert.equal(floodFill(d.slice(), w, h, 0, 0, [0, 0, 0, 255], 0).count, 1);
  assert.equal(floodFill(d.slice(), w, h, 0, 0, [0, 0, 0, 255], 10).count, 2, '15 of 255 is within 10 %');
  assert.equal(floodFill(d.slice(), w, h, 0, 0, [0, 0, 0, 255], 100).count, 4);
});

test('Album 2.0: history undo/redo stacks respect step and memory limits', () => {
  const h = new History({ steps: 3, bytes: 1000 });
  for (const n of [1, 2, 3, 4]) h.push({ label: 'шаг ' + n, bytes: 100 });
  assert.equal(h.undoStack.length, 3, 'oldest step dropped');
  assert.equal(h.label(h.undoStack), 'шаг 4');
  const e = h.takeUndo(); h.keepRedo(e);
  assert.ok(h.canRedo); h.push({ label: 'новый', bytes: 100 });
  assert.equal(h.canRedo, false, 'a new step clears redo');
  const big = new History({ steps: 50, bytes: 250 });
  for (let i = 0; i < 5; i++) big.push({ label: 'x', bytes: 100 });
  assert.ok(big.used <= 250 && big.undoStack.length === 2, 'memory budget drops old steps');
});

test('Album 2.0: zoom steps, fit and clamping', () => {
  assert.equal(nextZoom(1, 1), 1.25); assert.equal(nextZoom(1, -1), .75);
  assert.equal(nextZoom(8, 1), 8); assert.equal(nextZoom(.1, -1), .1);
  assert.equal(clampZoom(20), 8); assert.equal(clampZoom('x'), 1);
  assert.equal(fitZoom(1200, 800, 2000, 1500), 1, 'never upscales on fit');
  assert.ok(Math.abs(fitZoom(1200, 800, 648, 448) - .5) < 1e-9);
});

test('Album 2.0: shape geometry — 45° snap, squares, from-centre boxes, arrow-free dabs', () => {
  const [x, y] = snapAngle(0, 0, 10, 9); assert.ok(Math.abs(x - y) < 1e-9, 'diagonal');
  assert.deepEqual(snapAngle(0, 0, 10, 1).map(Math.round), [10, 0]);
  assert.deepEqual(shapeBox(10, 10, 30, 20, { square: true }), { x: 10, y: 10, w: 20, h: 20 });
  assert.deepEqual(shapeBox(50, 50, 60, 55, { center: true }), { x: 40, y: 45, w: 20, h: 10 });
  assert.deepEqual(shapeBox(30, 30, 10, 20), { x: 10, y: 20, w: 20, h: 10 });
  const { points, carry } = dabs({ x: 0, y: 0, p: 1 }, { x: 10, y: 0, p: 0 }, 2.5);
  assert.deepEqual(points.map(p => p.x), [2.5, 5, 7.5, 10]); assert.equal(carry, 0);
  assert.ok(points[1].p > points[2].p, 'pressure fades along the segment');
  const s = smoothPoint({ x: 0, y: 0 }, { x: 10, y: 0, p: 1 }, 100); assert.ok(s.x > 0 && s.x < 10, 'smoothing lags behind');
  assert.deepEqual(smoothPoint({ x: 0, y: 0 }, { x: 10, y: 0, p: 1 }, 0).x, 10);
});

test('Album 2.0: colours, sizes, names and tools', () => {
  assert.deepEqual(hexToRgba('#4c6fff'), [76, 111, 255, 255]); assert.deepEqual(hexToRgba('#fff', 9), [255, 255, 255, 9]);
  assert.equal(rgbToHex(76, 111, 255), '#4c6fff');
  assert.deepEqual(pushRecent(['#000000', '#ffffff'], '#FFFFFF'), ['#ffffff', '#000000'], 'no duplicates, newest first');
  assert.equal(pushRecent([], 'red').length, 0, 'only #rrggbb');
  assert.deepEqual(fitSize(8192, 4096), [4096, 2048]); assert.equal(clampSide(5), 16); assert.equal(clampSide(99999), 4096);
  assert.equal(nextLayerName([{ name: 'Фон' }, { name: 'Слой 1' }]), 'Слой 2');
  assert.deepEqual(clipBox({ x: -5, y: -5, w: 20, h: 20 }, 10, 10), { x: 0, y: 0, w: 10, h: 10 });
  assert.equal(clipBox({ x: 20, y: 20, w: 5, h: 5 }, 10, 10), null);
  assert.deepEqual(growBox(null, 5, 5, 2), { x: 3, y: 3, w: 4, h: 4 });
  assert.equal(TOOLS.length, 14); assert.equal(new Set(TOOLS.map(t => t.key)).size, 14, 'every tool has its own key');
  for (const t of TOOLS) if (!['picker', 'move', 'hand'].includes(t.id)) assert.ok(TOOL_DEFAULTS[optionKey(t.id)], t.id);
});
