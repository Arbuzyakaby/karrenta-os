export const MAX_BODY = 256 * 1024;
export const MAX_MESSAGES = 40;
export const MAX_CHARS = 8000;
export const MAX_TOOL_CALLS = 10;
export const ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';
export const DEFAULT_TIME_ZONE = 'Europe/Minsk';
export const APPS = ['files', 'browser', 'notes', 'gallery', 'music', 'calendar', 'calculator', 'terminal', 'settings', 'trash', 'tasks', 'focus', 'paint', 'windows', 'about', 'games', 'ide'];
export const CATALOG_URL = 'https://openrouter.ai/api/v1/models';
export const CATALOG_TTL = 60 * 60 * 1000;
export const FALLBACK_MODELS = [
  { id: 'deepseek/deepseek-v4.1-flash-1017', label: 'DeepSeek V4.1 Flash 1017', provider: 'deepseek', price: 0.3, context: 1048576 },
  { id: 'deepseek/deepseek-v4.1-flash', label: 'DeepSeek V4.1 Flash', provider: 'deepseek', price: 0.045, context: 1048576 },
  { id: 'deepseek/deepseek-v4-flash-0731', label: 'DeepSeek V4 Flash 0731', provider: 'deepseek', price: 0.119, context: 1048576 },
];
