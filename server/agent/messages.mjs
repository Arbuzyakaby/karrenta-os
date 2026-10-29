import { MAX_CHARS, MAX_TOOL_CALLS, MAX_MESSAGES } from './config.mjs';
import { validToolCall } from './tools.mjs';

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
