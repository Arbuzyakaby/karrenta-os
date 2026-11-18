import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createAgent } from '../server/agent/index.mjs';
import { validMessages } from '../server/agent/messages.mjs';
import { fetchCatalog } from '../server/agent/catalog.mjs';
import { FALLBACK_MODELS as MODELS } from '../server/agent/config.mjs';
import { trimAgentHistory } from '../web/agent/history.js';

test('agent context trimming keeps tool exchanges valid even at the smallest context setting',()=>{
  const history=[{role:'user',content:'task'}];
  for(let step=0;step<4;step++){history.push({role:'assistant',content:'',tool_calls:[{id:'c'+step,type:'function',function:{name:'file_list',arguments:'{}'}}]},{role:'tool',tool_call_id:'c'+step,content:'x'.repeat(7000)});}
  const trimmed=trimAgentHistory(history,4);assert.equal(trimmed[0].role,'user');assert.ok(trimmed.length>0);assert.equal(validMessages(trimmed),true);assert.equal(history.length,9);
});

test('agent settings control model parameters, capability exposure and tool limits',async()=>{
  let sent;
  const server=await startServer({key:'test-key',fetchImpl:async(url,options)=>{sent=JSON.parse(options.body);return new Response(JSON.stringify({choices:[{message:{tool_calls:['file_list','calendar_list','system_status'].map((name,i)=>({id:'s'+i,type:'function',function:{name,arguments:'{}'}}))}}]}));}});
  try{const result=await post(server.address().port,{messages:[{role:'user',content:'test'}],settings:{allowFiles:false,maxCalls:1,temperature:.2,maxTokens:1024,instructions:'Кратко'}});assert.equal(result.status,200);assert.equal(sent.temperature,.2);assert.equal(sent.max_tokens,1024);assert.ok(!sent.tools.some(t=>t.function.name==='file_list'));assert.match(sent.messages[0].content,/Кратко/);assert.equal(result.data.tool_calls.length,1);assert.equal(result.data.dropped,2);}finally{server.close();}
});

function startServer(options) {
  let agent;
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (!await agent(req, res, url)) { res.writeHead(404); res.end(); }
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => {
    agent = createAgent({ catalogSource: async () => MODELS, ...options, port: server.address().port });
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
  const server = await startServer({ key: 'test-key', fetchImpl: fakeFetch });
  const { port } = server.address();
  try {
    const result = await post(port, { messages: [{ role: 'user', content: 'вопрос' }] });
    assert.equal(result.status, 200);
    assert.equal(result.data.reply, 'ответ');
    assert.equal(calls[0].url, 'https://openrouter.ai/api/v1/chat/completions');
    assert.equal(calls[0].options.headers.Authorization, 'Bearer test-key');
    const sent = JSON.parse(calls[0].options.body);
    assert.equal(sent.model, MODELS[0].id);
    assert.match(sent.messages[0].content, /Сейчас: /);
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

test('agent accepts tool history, forwards tools and returns valid tool calls only', async () => {
  const sent = [];
  const fakeFetch = async (url, options) => {
    sent.push(JSON.parse(options.body));
    return new Response(JSON.stringify({ choices: [{ message: { content: '', tool_calls: [
      { id: 'c1', type: 'function', function: { name: 'calc_type', arguments: '{"expression":"2+2"}' } },
      { id: 'c2', type: 'function', function: { name: 'rm_everything', arguments: '{}' } },
    ] } }] }), { status: 200 });
  };
  const server = await startServer({ key: 'test-key', fetchImpl: fakeFetch });
  const { port } = server.address();
  try {
    const history = [
      { role: 'user', content: 'посчитай' },
      { role: 'assistant', content: '', tool_calls: [{ id: 'p1', type: 'function', function: { name: 'open_app', arguments: '{"app":"calculator"}' } }] },
      { role: 'tool', tool_call_id: 'p1', content: '{"ok":true}' },
    ];
    assert.equal(validMessages(history), true);
    assert.equal(validMessages([{ role: 'assistant', content: '', tool_calls: [{ id: 'x', type: 'function', function: { name: 'delete_all', arguments: '{}' } }] }]), false);
    const result = await post(port, { messages: history });
    assert.equal(result.status, 200);
    assert.deepEqual(result.data.tool_calls.map(call => call.function.name), ['calc_type']);
    assert.ok(sent[0].tools.some(tool => tool.function.name === 'calc_type'));
    assert.equal(sent[0].tool_choice, 'auto');
  } finally {
    server.close();
  }
});

test('agent uses only allowed models and sends the current date', async () => {
  const sent = [];
  const fakeFetch = async (url, options) => {
    sent.push(JSON.parse(options.body));
    return new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), { status: 200 });
  };
  const server = await startServer({ key: 'test-key', fetchImpl: fakeFetch });
  const { port } = server.address();
  try {
    const messages = [{ role: 'user', content: 'какой сегодня день?' }];
    await post(port, { messages, model: 'evil/model', now: '2026-10-29T06:40:00Z', timeZone: 'Europe/Moscow' });
    await post(port, { messages, model: MODELS[1].id, now: '2026-10-29T06:40:00Z', timeZone: 'Europe/Moscow' });
    assert.equal(sent[0].model, MODELS[0].id);
    assert.equal(sent[1].model, MODELS[1].id);
    assert.match(sent[0].messages[0].content, /29 октября 2026/);
    const config = await fetch(`http://127.0.0.1:${port}/agent/config`, { headers: { Host: `127.0.0.1:${port}` } });
    const data = await config.json();
    assert.equal(data.configured, true);
    assert.equal(data.models.length, MODELS.length);
  } finally {
    server.close();
  }
});

test('model catalog keeps only text models that accept tools', async () => {
  const fakeCatalog = async () => new Response(JSON.stringify({ data: [
    { id: 'b/with-tools', name: 'B', supported_parameters: ['tools'], pricing: { prompt: '0.000001' }, context_length: 1000, architecture: { output_modalities: ['text'] } },
    { id: 'a/no-tools', name: 'A', supported_parameters: ['temperature'], pricing: { prompt: '0' } },
    { id: 'a/with-tools', name: 'A2', supported_parameters: ['tools'], pricing: { prompt: '0' }, architecture: { output_modalities: ['image'] } },
    { id: 'a/batch:batch', name: 'AB', supported_parameters: ['tools'], pricing: { prompt: '0' } },
    { id: 'a/ok', name: 'AO', supported_parameters: ['tools'], pricing: { prompt: '0.0000002' } },
  ] }), { status: 200 });
  const list = await fetchCatalog(fakeCatalog);
  assert.deepEqual(list.map(model => model.id), ['a/ok', 'b/with-tools']);
  assert.equal(list[1].price, 1);
});

test('terminal_run is a registered tool that the server accepts', async () => {
  const { TOOLS, validToolCall } = await import('../server/agent/tools.mjs');
  assert.ok(TOOLS.some(tool => tool.function.name === 'terminal_run'));
  assert.equal(validToolCall({ id: 't', type: 'function', function: { name: 'terminal_run', arguments: '{"command":"ls"}' } }), true);
  assert.equal(validToolCall({ id: 't', type: 'function', function: { name: 'shell_exec', arguments: '{"command":"rm -rf /"}' } }), false);
});

test('agent reports how many tool calls were dropped instead of hiding them', async () => {
  const calls = Array.from({ length: 12 }, (_, i) => ({ id: `c${i}`, type: 'function', function: { name: 'note_list', arguments: '{}' } }));
  const server = await startServer({ key: 'test-key', fetchImpl: async () => new Response(JSON.stringify({ choices: [{ message: { content: '', tool_calls: calls } }] }), { status: 200 }) });
  const { port } = server.address();
  try {
    const result = await post(port, { messages: [{ role: 'user', content: 'много заметок' }] });
    assert.equal(result.data.tool_calls.length, 10);
    assert.equal(result.data.dropped, 2);
  } finally {
    server.close();
  }
});

test('hosted agent (Vercel) accepts same-site requests on any host and rejects cross-site ones', async () => {
  const agent = createAgent({ hosted: true, key: 'k', catalogSource: async () => MODELS });
  const run = async headers => {
    let status, out = '';
    const res = { writeHead: s => { status = s; }, end: d => { out = d; } };
    await agent({ method: 'GET', headers }, res, new URL('http://x/agent/config'));
    return { status, data: JSON.parse(out) };
  };
  const ok = await run({ host: 'kos.vercel.app', origin: 'https://kos.vercel.app', 'sec-fetch-site': 'same-origin' });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.configured, false); assert.equal(ok.data.requiresAuth,true);
  assert.equal((await run({ host: 'kos.vercel.app', origin: 'https://evil.example' })).status, 403);
  assert.equal((await run({ host: 'kos.vercel.app', 'sec-fetch-site': 'cross-site' })).status, 403);
});
