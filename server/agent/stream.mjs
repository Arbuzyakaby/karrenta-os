// Разбор SSE OpenRouter: собирает текст и вызовы инструментов из дельт.
export async function readStream(body, on = {}) {
  const reader = body.getReader(), decoder = new TextDecoder();
  let buffer = '', content = '';
  const calls = [];
  const handle = line => {
    if (!line.startsWith('data:')) return;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') return;
    let chunk;
    try { chunk = JSON.parse(payload); } catch { return; }
    if (chunk.error) throw new Error(chunk.error.message || 'Ошибка модели');
    if (chunk.usage) on.usage?.(chunk.usage);
    const delta = chunk.choices?.[0]?.delta || {};
    if (delta.reasoning || delta.reasoning_content) on.thinking?.();
    if (typeof delta.content === 'string' && delta.content) { content += delta.content; on.text?.(delta.content); }
    for (const part of delta.tool_calls || []) {
      const index = Number.isInteger(part.index) && part.index >= 0 && part.index < 64 ? part.index : calls.length;
      const call = calls[index] ||= { id: '', type: 'function', function: { name: '', arguments: '' } };
      if (part.id) call.id = part.id;
      if (part.function?.name && !call.function.name) { call.function.name = part.function.name; on.tool?.(call.function.name); }
      if (part.function?.arguments) call.function.arguments += part.function.arguments;
    }
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let i;
    while ((i = buffer.indexOf('\n')) >= 0) { handle(buffer.slice(0, i).trim()); buffer = buffer.slice(i + 1); }
  }
  if (buffer.trim()) handle(buffer.trim());
  const list = calls.filter(Boolean).map((call, i) => ({ ...call, id: call.id || `call_${i}_${Date.now().toString(36)}`, function: { ...call.function, arguments: call.function.arguments || '{}' } }));
  return { content, calls: list };
}
