import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createAgent } from '../server/agent/index.mjs';
import { readStream } from '../server/agent/stream.mjs';
import { contextBlock } from '../server/agent/prompt.mjs';
import { TOOLS } from '../server/agent/tools.mjs';
import { FALLBACK_MODELS as MODELS } from '../server/agent/config.mjs';
import { approvalRequired, agentSettings } from '../web/agent/settings.js';

const sse = chunks => new Response(new ReadableStream({
  start(controller) {
    const encoder = new TextEncoder();
    for (const chunk of chunks) controller.enqueue(encoder.encode(typeof chunk === 'string' ? chunk : `data: ${JSON.stringify(chunk)}\n\n`));
    controller.enqueue(encoder.encode('data: [DONE]\n\n'));
    controller.close();
  },
}), { status: 200, headers: { 'Content-Type': 'text/event-stream' } });

test('stream reader joins text deltas and tool call fragments split across chunks', async () => {
  const texts = [];
  const { content, calls } = await readStream(sse([
    { choices: [{ delta: { content: 'При' } }] },
    'data: {"choices":[{"delta":{"content":"вет"}}]}\n',
    '\n',
    { choices: [{ delta: { tool_calls: [{ index: 0, id: 'c1', function: { name: 'task_list', arguments: '' } }] } }] },
    { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '{}' } }, { index: 1, function: { name: 'plan_update', arguments: '{"steps":' } }] } }] },
    { choices: [{ delta: { tool_calls: [{ index: 1, function: { arguments: '[]}' } }] } }] },
  ]).body, { text: delta => texts.push(delta) });
  assert.equal(content, 'Привет');
  assert.deepEqual(texts, ['При', 'вет']);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].id, 'c1');
  assert.equal(calls[0].function.arguments, '{}');
  assert.equal(calls[1].function.name, 'plan_update');
  assert.equal(calls[1].function.arguments, '{"steps":[]}');
  assert.ok(calls[1].id, 'missing ids are generated');
});

test('stream mode forwards NDJSON deltas and a final message with validated tool calls', async () => {
  let sent;
  const fetchImpl = async (url, options) => { sent = JSON.parse(options.body); return sse([{ choices: [{ delta: { content: 'Готово' } }] }, { choices: [{ delta: { tool_calls: [{ index: 0, id: 'x', function: { name: 'not_a_tool', arguments: '{}' } }] } }] }]); };
  const server = await new Promise(resolve => { let agent; const s = http.createServer(async (req, res) => { if (!await agent(req, res, new URL(req.url, 'http://localhost'))) { res.writeHead(404); res.end(); } }); s.listen(0, '127.0.0.1', () => { agent = createAgent({ key: 'k', fetchImpl, catalogSource: async () => MODELS, port: s.address().port }); resolve(s); }); });
  try {
    const port = server.address().port;
    const res = await fetch(`http://127.0.0.1:${port}/agent/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: [{ role: 'user', content: 'привет' }], stream: true, context: 'Окна: notes', memory: [{ id: 'm1', text: 'Зовут Аня' }] }) });
    assert.match(res.headers.get('content-type'), /ndjson/);
    const events = (await res.text()).trim().split('\n').map(line => JSON.parse(line));
    assert.deepEqual(events[0], { type: 'delta', text: 'Готово' });
    const done = events.at(-1);
    assert.equal(done.type, 'done');
    assert.equal(done.reply, 'Готово');
    assert.equal(done.tool_calls.length, 0);
    assert.equal(done.dropped, 1);
    assert.equal(sent.stream, true);
    assert.match(sent.messages[0].content, /Окна: notes/);
    assert.match(sent.messages[0].content, /\[m1\] Зовут Аня/);
  } finally { server.close(); }
});

test('context block trims client data and ignores malformed memory', () => {
  const block = contextBlock('x'.repeat(9000), [{ id: 'a', text: 'факт' }, { text: 'без id' }, null, 'строка']);
  assert.ok(block.length < 6200);
  assert.match(block, /\[a\] факт/);
  assert.doesNotMatch(block, /без id/);
  assert.equal(contextBlock(undefined, undefined), '');
});

test('new system tools are declared and follow access modes', () => {
  const names = new Set(TOOLS.map(tool => tool.function.name));
  for (const name of ['plan_update', 'memory_save', 'memory_forget', 'browser_open', 'window_list', 'app_close', 'music_control', 'settings_set', 'notify', 'task_remove']) assert.ok(names.has(name), name);
  const auto = agentSettings({ agentSettings: { access: 'auto' } }), manual = agentSettings({ agentSettings: { access: 'manual' } }), full = agentSettings({ agentSettings: { access: 'full' } });
  assert.equal(approvalRequired(auto, 'plan_update', {}), false);
  assert.equal(approvalRequired(manual, 'memory_save', {}), false);
  assert.equal(approvalRequired(auto, 'task_remove', { id: 'x' }), true);
  assert.equal(approvalRequired(full, 'task_remove', { id: 'x' }), false);
  assert.equal(approvalRequired(manual, 'settings_set', { key: 'theme', value: 'dark' }), true);
  assert.equal(approvalRequired(auto, 'settings_set', { key: 'theme', value: 'dark' }), false);
});
