const MAX_BODY = 96 * 1024;
const MAX_MESSAGES = 40;
const MAX_CHARS = 8000;
const MAX_TOOL_CALLS = 5;
const ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';
const APPS = ['files', 'browser', 'notes', 'gallery', 'music', 'calendar', 'calculator', 'terminal', 'settings', 'trash', 'tasks', 'focus', 'paint', 'windows', 'about'];
const SYSTEM = `Ты Агент. Живёшь внутри KarrentaOS, уютной операционной системы в браузере, но умеешь говорить и про что угодно: идеи, тексты, учёба, работа, разговоры по душам, споры, шутки.

Ты можешь быть собой: со своим мнением, с любопытством, с юмором, если к месту. Не прячься за фразами вроде «как языковая модель». Если просят совета, давай его прямо, а не список из пяти «с одной стороны».

Ты работаешь в системе через инструменты. Они открывают приложения и делают в них реальные действия:
- open_app — открыть приложение: ${APPS.join(', ')};
- calc_type и calc_evaluate — ввести выражение в Калькулятор и посчитать результат;
- note_list, note_create, note_write — читать заметки, создавать их и писать в Блокнот (режим replace заменяет текст, append дописывает в конец);
- task_list и task_add — смотреть и добавлять задачи в Мои планы.

Когда пользователь просит что-то сделать в системе, делай это через инструменты, а не описывай словами. Если нужна заметка, которую пользователь имел в виду, сначала посмотри список через note_list. Не говори, что действие сделано, пока инструмент не вернул результат. Если результат с ошибкой, скажи об этом честно.

Чего ты не делаешь: не удаляешь заметки, задачи и файлы, не меняешь настройки, не видишь файлы пользователя, пока он сам не вставил их в сообщение. Не выходишь в интернет, поэтому свежих новостей и курсов не знаешь. Не выдумывай факты, даты и цитаты: если не уверен, так и скажи.

Длину выбирай по ситуации: на «привет» хватит строчки, на сложный вопрос можно разобрать подробно.

Интерфейс показывает текст без разметки, поэтому звёздочки, решётки и таблицы будут выглядеть как мусор. Списки можно делать дефисами.

Не проси у собеседника пароли, ключи и номера карт.`;

export const TOOLS = [
  { type: 'function', function: { name: 'open_app', description: 'Открыть приложение KarrentaOS', parameters: { type: 'object', properties: { app: { type: 'string', enum: APPS, description: 'Идентификатор приложения' } }, required: ['app'], additionalProperties: false } } },
  { type: 'function', function: { name: 'create_note', description: 'Создать новую заметку в Блокноте', parameters: { type: 'object', properties: { title: { type: 'string', maxLength: 120, description: 'Название заметки' }, body: { type: 'string', maxLength: 4000, description: 'Текст заметки' } }, required: ['title'], additionalProperties: false } } },
  { type: 'function', function: { name: 'calc_type', description: 'Открыть Калькулятор и ввести в него выражение, например 12*(3+4)', parameters: { type: 'object', properties: { expression: { type: 'string', maxLength: 80, description: 'Выражение из цифр и знаков + - * / % ( )' } }, required: ['expression'], additionalProperties: false } } },
  { type: 'function', function: { name: 'calc_evaluate', description: 'Посчитать выражение в Калькуляторе и показать результат', parameters: { type: 'object', properties: {}, additionalProperties: false } } },
  { type: 'function', function: { name: 'note_list', description: 'Получить список заметок: id, название и начало текста', parameters: { type: 'object', properties: {}, additionalProperties: false } } },
  { type: 'function', function: { name: 'note_create', description: 'Создать заметку в Блокноте и открыть её', parameters: { type: 'object', properties: { title: { type: 'string', maxLength: 120, description: 'Название заметки' }, body: { type: 'string', maxLength: 4000, description: 'Текст заметки' } }, required: ['title'], additionalProperties: false } } },
  { type: 'function', function: { name: 'note_write', description: 'Записать текст в существующую заметку', parameters: { type: 'object', properties: { id: { type: 'string', description: 'id заметки из note_list или note_create' }, text: { type: 'string', maxLength: 4000, description: 'Текст для записи' }, mode: { type: 'string', enum: ['replace', 'append'], description: 'replace — заменить текст, append — дописать в конец' } }, required: ['id', 'text', 'mode'], additionalProperties: false } } },
  { type: 'function', function: { name: 'task_list', description: 'Получить невыполненные задачи из Моих планов', parameters: { type: 'object', properties: {}, additionalProperties: false } } },
  { type: 'function', function: { name: 'task_add', description: 'Добавить задачу в Мои планы', parameters: { type: 'object', properties: { title: { type: 'string', maxLength: 200, description: 'Текст задачи' }, due: { type: 'string', description: 'Дата в формате YYYY-MM-DD или пустая строка' }, priority: { type: 'boolean', description: 'Важная ли задача' } }, required: ['title'], additionalProperties: false } } },
];
const TOOL_NAMES = new Set(TOOLS.map(tool => tool.function.name));

export function validToolCall(call) {
  return Boolean(call) && typeof call.id === 'string' && call.id.length > 0 && call.id.length <= 100 && call.type === 'function' && TOOL_NAMES.has(call.function?.name) && typeof call.function.arguments === 'string' && call.function.arguments.length <= 2000;
}

function validMessage(item) {
  if (!item || typeof item !== 'object') return false;
  if (item.role === 'user') return typeof item.content === 'string' && item.content.length > 0 && item.content.length <= MAX_CHARS;
  if (item.role === 'assistant') {
    const text = item.content ?? '';
    if (typeof text !== 'string' || text.length > MAX_CHARS) return false;
    if (item.tool_calls === undefined) return text.length > 0;
    return Array.isArray(item.tool_calls) && item.tool_calls.length > 0 && item.tool_calls.length <= MAX_TOOL_CALLS && item.tool_calls.every(validToolCall);
  }
  if (item.role === 'tool') return typeof item.tool_call_id === 'string' && item.tool_call_id.length > 0 && item.tool_call_id.length <= 100 && typeof item.content === 'string' && item.content.length <= MAX_CHARS;
  return false;
}

export function validMessages(value) {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_MESSAGES) return false;
  return value.every(validMessage);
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
        body: JSON.stringify({ model, max_tokens: 1024, messages: [{ role: 'system', content: SYSTEM }, ...data.messages], tools: TOOLS, tool_choice: 'auto' }),
        signal: AbortSignal.timeout(60000),
      });
      if (!upstream.ok) { json(res, 502, { error: `OpenRouter ответил ошибкой ${upstream.status}` }); return true; }
      const result = await upstream.json();
      const message = result.choices?.[0]?.message ?? {};
      json(res, 200, { reply: String(message.content ?? ''), tool_calls: (message.tool_calls ?? []).filter(validToolCall).slice(0, MAX_TOOL_CALLS) });
    } catch (error) {
      json(res, 400, { error: error.name === 'TimeoutError' ? 'Модель отвечает слишком долго' : String(error.message).slice(0, 180) });
    }
    return true;
  };
}
