import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createAgent, validMessages } from '../agent.mjs';

function startServer(options) {
  let agent;
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (!await agent(req, res, url)) { res.writeHead(404); res.end(); }
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => {
    agent = createAgent({ ...options, port: server.address().port });
    resolve(server);
  }));
}

async function post(port, body, headers = {}) {
  const res = await fetch(`http://127.0.0.1:${port}/agent/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Host: `127.0.0.1:${port}`, ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
}

test('validMessages accepts only short user and assistant turns', () => {
  assert.equal(validMessages([{ role: 'user', content: 'привет' }]), true);
  assert.equal(validMessages([]), false);
  assert.equal(validMessages([{ role: 'system', content: 'x' }]), false);
  assert.equal(validMessages([{ role: 'user', content: '' }]), false);
  assert.equal(validMessages([{ role: 'user', content: 'x'.repeat(8001) }]), false);
});

test('agent route forwards chat to OpenRouter with the server-side key', async () => {
  const calls = [];
  const fakeFetch = async (url, options) => {
    calls.push({ url, options });
    return new Response(JSON.stringify({ choices: [{ message: { content: 'ответ' } }] }), { status: 200 });
  };
  const server = await startServer({ key: 'test-key', model: 'test/model', fetchImpl: fakeFetch });
  const { port } = server.address();
  try {
    const result = await post(port, { messages: [{ role: 'user', content: 'вопрос' }] });
    assert.equal(result.status, 200);
    assert.equal(result.data.reply, 'ответ');
    assert.equal(calls[0].url, 'https://openrouter.ai/api/v1/chat/completions');
    assert.equal(calls[0].options.headers.Authorization, 'Bearer test-key');
    const sent = JSON.parse(calls[0].options.body);
    assert.equal(sent.model, 'test/model');
    assert.equal(sent.messages.at(-1).content, 'вопрос');
  } finally {
    server.close();
  }
});

test('agent route refuses without a key and rejects foreign origins', async () => {
  const server = await startServer({ key: '', fetchImpl: async () => { throw new Error('не должен вызываться'); } });
  const { port } = server.address();
  try {
    const noKey = await post(port, { messages: [{ role: 'user', content: 'x' }] });
    assert.equal(noKey.status, 503);
    const foreign = await post(port, { messages: [{ role: 'user', content: 'x' }] }, { Origin: 'https://evil.example' });
    assert.equal(foreign.status, 403);
  } finally {
    server.close();
  }
});
