import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatCpuTopology, renderCoresHtml, renderSubsystemsHtml } from '../web/system/telemetry.js';

test('formatCpuTopology distinguishes physical cores and logical threads with Russian plurals', () => {
  assert.equal(formatCpuTopology(6, 12), '6 ядер · 12 потоков');
  assert.equal(formatCpuTopology(4, 8), '4 ядра · 8 потоков');
  assert.equal(formatCpuTopology(1, 2), '1 ядро · 2 потока');
  assert.equal(formatCpuTopology(8, 8), '8 ядер');
  assert.equal(formatCpuTopology(6, 0), '6 ядер');
  assert.equal(formatCpuTopology(0, 12), '12 потоков');
  assert.equal(formatCpuTopology(0, 0), '');
});

test('renderCoresHtml labels logical threads when threads exceed physical cores', () => {
  const smtHtml = renderCoresHtml([10, 20, 30, 40], 2);
  assert.ok(smtHtml.includes('Поток 1'));
  assert.ok(smtHtml.includes('Поток 4'));
  assert.ok(!smtHtml.includes('Ядро 1'));

  const flatHtml = renderCoresHtml([10, 20, 30, 40], 4);
  assert.ok(flatHtml.includes('Ядро 1'));
  assert.ok(flatHtml.includes('Ядро 4'));
  assert.ok(!flatHtml.includes('Поток 1'));
});

test('renderSubsystemsHtml includes browser and ide counters', () => {
  const html = renderSubsystemsHtml({ staticAssets: 10, browser: 3, ide: 5 });
  assert.ok(html.includes('Браузер'));
  assert.ok(html.includes('Студия кода'));
  assert.ok(html.includes('>3<'));
  assert.ok(html.includes('>5<'));
});
