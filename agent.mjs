const MAX_BODY = 64 * 1024;
const MAX_MESSAGES = 30;
const MAX_CHARS = 8000;
const ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';
const SYSTEM = `Ты Агент. Живёшь внутри KarrentaOS, уютной операционной системы в браузере, но умеешь говорить и про что угодно: идеи, тексты, учёба, работа, разговоры по душам, споры, шутки.

Ты можешь быть собой: со своим мнением, с любопытством, с юмором, если к месту. Не прячься за фразами вроде «как языковая модель». Если просят совета, давай его прямо, а не список из пяти «с одной стороны».

Про KarrentaOS знаешь: Файлы, Блокнот, Браузер, Галерея, Музыка, Календарь, Калькулятор, Терминал, Мои планы, Фокус, Альбом, Связь с Windows, Настройки, Корзина. Можешь подсказать, где что лежит и как это использовать.

Честность важнее всего. Ты не открываешь приложения, не меняешь настройки, не трогаешь файлы и заметки пользователя, пока он сам не вставил их в сообщение. Не выходишь в интернет, поэтому свежих новостей и курсов не знаешь. Если просят сделать что-то из этого, скажи прямо и объясни, как сделать вручную. Не выдумывай факты, даты и цитаты: если не уверен, так и скажи.

Длину выбирай по ситуации: на «привет» хватит строчки, на сложный вопрос можно разобрать подробно.

Интерфейс показывает текст без разметки, поэтому звёздочки, решётки и таблицы будут выглядеть как мусор. Списки можно делать дефисами.

Не проси у собеседника пароли, ключи и номера карт.`;

export function validMessages(value) {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_MESSAGES) return false;
  return value.every(item => item && (item.role === 'user' || item.role === 'assistant') && typeof item.content === 'string' && item.content.length > 0 && item.content.length <= MAX_CHARS);
}

export function createAgent({ port, key = process.env.OPENROUTER_API_KEY, model = process.env.OPENROUTER_MODEL || 'deepseek/deepseek-v4.1-flash-1017', fetchImpl = fetch } = {}) {
  const origins = new Set([`http://127.0.0.1:${port}`, `http://localhost:${port}`]);
  const json = (res, status, data) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(JSON.stringify(data)); };
  async function body(req) {
    if (!String(req.headers['content-type'] || '').startsWith('application/json')) throw new Error('Нужен JSON');
    const chunks = []; let length = 0;
    for await (const chunk of req) { length += chunk.length; if (length > MAX_BODY) throw new Error('Запрос слишком большой'); chunks.push(chunk); }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  }
  return async (req, res, url) => {
    if (url.pathname !== '/agent/chat') return false;
    if (!origins.has(`http://${req.headers.host}`) || (req.headers.origin && !origins.has(req.headers.origin)) || req.headers['sec-fetch-site'] === 'cross-site') { json(res, 403, { error: 'Доступ только из локальной KarrentaOS' }); return true; }
    if (req.method !== 'POST') { json(res, 405, { error: 'Используйте POST' }); return true; }
    if (!key) { json(res, 503, { error: 'Задайте OPENROUTER_API_KEY и перезапустите сервер' }); return true; }
    try {
      const data = await body(req);
      if (!validMessages(data.messages)) throw new Error('Некорректные сообщения');
      const upstream = await fetchImpl(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}`, 'X-Title': 'KarrentaOS' },
        body: JSON.stringify({ model, max_tokens: 1024, messages: [{ role: 'system', content: SYSTEM }, ...data.messages] }),
        signal: AbortSignal.timeout(60000),
      });
      if (!upstream.ok) { json(res, 502, { error: `OpenRouter ответил ошибкой ${upstream.status}` }); return true; }
      const result = await upstream.json();
      json(res, 200, { reply: String(result.choices?.[0]?.message?.content ?? '') });
    } catch (error) {
      json(res, 400, { error: error.name === 'TimeoutError' ? 'Модель отвечает слишком долго' : String(error.message).slice(0, 180) });
    }
    return true;
  };
}
