import { CATALOG_TTL, FALLBACK_MODELS, MAX_BODY, DEFAULT_TIME_ZONE, ENDPOINT } from './config.mjs';
import { fetchCatalog, pickDefault } from './catalog.mjs';
import { TOOL_NAMES, TOOLS, validToolCall } from './tools.mjs';
import { validMessages } from './messages.mjs';
import { agentSettings, toolCapability } from '../../web/agent/settings.js';
import { buildSystemPrompt, contextBlock } from './prompt.mjs';
import { readStream } from './stream.mjs';

import {publicAccess, publicPrice} from './access.mjs';

export function createAgent({ port, key = process.env.OPENROUTER_API_KEY, fetchImpl = fetch, catalogSource, hosted = false, access = hosted ? publicAccess() : null } = {}) {
  const origins = new Set([`http://127.0.0.1:${port}`, `http://localhost:${port}`]);
  let catalog = null, catalogAt = 0;
  async function models() {
    if (hosted) return FALLBACK_MODELS;
    if (catalog && Date.now() - catalogAt < CATALOG_TTL) return catalog;
    try {
      catalog = await (catalogSource ? catalogSource() : fetchCatalog(fetchImpl));
      catalogAt = Date.now();
    } catch {
      // Каталог недоступен: используем запасной список и пробуем снова через пять минут.
      if (!catalog) catalog = FALLBACK_MODELS;
      catalogAt = Date.now() - CATALOG_TTL + 5 * 60 * 1000;
    }
    return catalog;
  }
  const json = (res, status, data) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...(status === 413 ? { Connection: 'close' } : {}) }); res.end(JSON.stringify(data)); };
  const localOnly = req => origins.has(`http://${req.headers.host}`) && (!req.headers.origin || origins.has(req.headers.origin)) && req.headers['sec-fetch-site'] !== 'cross-site';
  // На Vercel адрес заранее неизвестен: пускаем только запросы со своего же сайта.
  const sameSite = req => { try { return (!req.headers.origin || new URL(req.headers.origin).host === req.headers.host) && req.headers['sec-fetch-site'] !== 'cross-site'; } catch { return false; } };
  async function body(req) {
    if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) throw new Error('Нужен JSON');
    // Hosted Node adapters may have already consumed and parsed the request stream.
    if (req.body !== undefined) {
      const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
      if (Buffer.byteLength(raw) > MAX_BODY) throw Object.assign(new Error('Запрос слишком большой'), { status: 413 });
      let parsed;
      try { parsed = JSON.parse(raw); } catch { throw new Error('Некорректный JSON'); }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Нужен JSON-объект');
      return parsed;
    }
    const chunks = []; let length = 0;
    for await (const chunk of req) { length += chunk.length; if (length > MAX_BODY) throw Object.assign(new Error('Запрос слишком большой'), { status: 413 }); chunks.push(chunk); }
    let parsed;
    try { parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new Error('Некорректный JSON'); }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Нужен JSON-объект');
    return parsed;
  }
  return async (req, res, url) => {
    if (url.pathname !== '/agent/config' && url.pathname !== '/agent/chat') return false;
    if (!(hosted ? sameSite(req) : localOnly(req))) { json(res, 403, { error: 'Доступ только из KarrentaOS' }); return true; }
    if (url.pathname === '/agent/config') {
      if (req.method !== 'GET') { json(res, 405, { error: 'Используйте GET' }); return true; }
      const list = await models();
      json(res, 200, { configured: Boolean(key) && (!hosted || access.ready), requiresAuth:hosted, models: list, defaultModel: pickDefault(list), tools: [...TOOL_NAMES] });
      return true;
    }
    if (req.method !== 'POST') { json(res, 405, { error: 'Используйте POST' }); return true; }
    let user;
    if (hosted) try { user = access.identify(req.headers.authorization); } catch (error) { json(res,error.status,{error:error.message}); return true; }
    if (!key) { json(res, 503, { error: 'Задайте OPENROUTER_API_KEY (файл .env или переменные окружения Vercel) и перезапустите сервер' }); return true; }
    try {
      const data = await body(req);
      if (!validMessages(data.messages)) throw new Error('Некорректные сообщения');
      const list = await models();
      const model = list.some(item => item.id === data.model) ? data.model : pickDefault(list);
      const parsed = new Date(data.now);
      const now = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
      const timeZone = typeof data.timeZone === 'string' && data.timeZone.length <= 64 ? data.timeZone : DEFAULT_TIME_ZONE;
      const prefs=agentSettings({agentSettings:data.settings});
      const enabledTools=TOOLS.filter(tool=>{const cap=toolCapability(tool.function.name);return !cap||prefs[cap];});
      const enabledNames=new Set(enabledTools.map(t=>t.function.name));
      const system = buildSystemPrompt(now, timeZone) + `\n\nРежим доступа: ${prefs.access}. Пользовательские инструкции: ${prefs.instructions || 'нет'}.` + contextBlock(data.context, data.memory);
      const stream = data.stream === true;
      const settle = hosted ? await access.reserve(user,list.find(item=>item.id===model),prefs.maxTokens) : null;
      const upstream = await fetchImpl(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}`, 'X-Title': 'KarrentaOS' },
        body: JSON.stringify({ model, ...(hosted ? {provider:{max_price:publicPrice}, ...(stream ? {stream_options:{include_usage:true}} : {})} : {}), max_tokens:prefs.maxTokens,temperature:prefs.temperature,messages: [{ role:'system',content:system }, ...data.messages], tools:enabledTools,tool_choice:'auto', ...(stream ? { stream: true } : {}) }),
        signal: AbortSignal.timeout(90000),
      });
      if (!upstream.ok) { json(res, 502, { error: `OpenRouter ответил ошибкой ${upstream.status}` }); return true; }
      const finish = (content, calls) => {
        const kept = calls.filter(call=>validToolCall(call)&&enabledNames.has(call.function.name)).slice(0,prefs.maxCalls);
        // dropped — сколько вызовов не выполнено (лишние или некорректные), клиент сообщает об этом пользователю и модели.
        return { reply: String(content ?? ''), tool_calls: kept, dropped: calls.length - kept.length };
      };
      if (!stream || !upstream.body || !String(upstream.headers.get('content-type') || '').includes('event-stream')) {
        const result = await upstream.json();
        await settle?.(result.usage?.cost)?.catch?.(() => {});
        const message = result.choices?.[0]?.message ?? {};
        json(res, 200, finish(message.content, message.tool_calls ?? []));
        return true;
      }
      // Потоковый ответ: текст уходит клиенту по мере генерации строками NDJSON, вызовы инструментов собираются по кусочкам.
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Accel-Buffering': 'no' });
      const send = event => { if (!res.destroyed && !res.writableEnded) try { res.write(JSON.stringify(event) + '\n'); } catch {} };
      try {
        let cost;
        const { content, calls } = await readStream(upstream.body, {
          usage: usage => { cost = usage.cost; },
          text: delta => send({ type: 'delta', text: delta }),
          thinking: () => send({ type: 'thinking' }),
          tool: name => send({ type: 'tool', name }),
        });
        await settle?.(cost)?.catch?.(() => {});
        send({ type: 'done', ...finish(content, calls) });
      } catch (error) {
        send({ type: 'error', error: error.name === 'TimeoutError' ? 'Модель отвечает слишком долго' : String(error.message).slice(0, 180) });
      }
      res.end();
    } catch (error) {
      if (res.headersSent) { res.end(); return true; }
      json(res, error.status || 400, { error: error.name === 'TimeoutError' ? 'Модель отвечает слишком долго' : String(error.message).slice(0, 180) });
    }
    return true;
  };
}
