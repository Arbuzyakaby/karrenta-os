// Системные инструменты агента 3.3: план задачи, память, браузер, окна, музыка, настройки и уведомления.
// Плюс снимок состояния системы, который отправляется модели вместе с каждым запросом.
import { apps } from '../ui/icons.js';
import { normalizeAppearance } from '../ui/customization.js';
import { eventsBetween, todayIso } from '../apps/calendar.js';
import { release } from '../core/release.js';

const zoneOf = api => api.state.settings.clockZone === 'local' ? Intl.DateTimeFormat().resolvedOptions().timeZone : api.state.settings.clockZone || 'Europe/Minsk';
const text = (value, max) => String(value ?? '').slice(0, max);

export function agentMemory(api) {
  api.state.agentMemory = Array.isArray(api.state.agentMemory) ? api.state.agentMemory.filter(item => item && typeof item.text === 'string').slice(0, 40) : [];
  return api.state.agentMemory;
}

export function agentSnapshot(api) {
  const s = api.state.settings, today = todayIso(zoneOf(api));
  const open = api.state.tasks.filter(t => !t.done);
  const overdue = open.filter(t => t.due && t.due < today);
  const windows = api.windowsInfo?.() || [];
  const lines = [
    `KarrentaOS ${release.version}, тема ${s.dark ? 'тёмная' : 'светлая'}, акцент ${s.accent || '—'}, обои ${s.customWallpaper ? 'свои' : s.wallpaper}.`,
    `Окна: ${windows.length ? windows.map(w => `${w.window || w.app}${w.focused ? ' (активно)' : ''}${w.minimized ? ' (свёрнуто)' : ''}`).join(', ') : 'нет открытых'}.`,
    `Задачи: ${open.length} открыто${overdue.length ? `, ${overdue.length} просрочено` : ''}. ${open.slice(0, 6).map(t => `«${text(t.title, 60)}»${t.due ? ' до ' + t.due : ''} [${t.id}]`).join('; ')}`,
    `События сегодня: ${eventsBetween(api, today, today).slice(0, 6).map(e => `${e.time || 'весь день'} ${text(e.title, 60)}`).join('; ') || 'нет'}.`,
    `Последние заметки: ${api.state.notes.filter(n => !n.deleted).sort((a, b) => (b.updated || 0) - (a.updated || 0)).slice(0, 5).map(n => `«${text(n.title, 50)}» [${n.id}]`).join(', ') || 'нет'}.`,
    `Папки в /home/guest: ${api.state.files.filter(f => f.parent === 'home' && f.type === 'folder' && !f.deleted).map(f => f.name).join(', ')}.`,
    `Фокус: ${api.state.focus?.endAt ? 'идёт сессия' : 'не запущен'}. Не беспокоить: ${s.dnd ? 'вкл' : 'выкл'}.`,
  ];
  return lines.join('\n').slice(0, 5000);
}

const SETTINGS = {
  theme: value => { if (!['light', 'dark', 'system', 'auto'].includes(value)) throw new Error('Тема: light, dark или system'); return { theme: value === 'system' ? 'auto' : value }; },
  accent: value => { if (!/^#[0-9a-f]{6}$/i.test(value)) throw new Error('Акцент в формате #rrggbb'); return { accent: value.toLowerCase() }; },
  wallpaper: value => { if (!['sage', 'sand', 'dusk', 'lavender'].includes(value)) throw new Error('Обои: sage, sand, dusk или lavender'); return { wallpaper: value, customWallpaper: undefined }; },
  textSize: value => ({ textSize: Math.max(100, Math.min(130, Number(value) || 100)) }),
  uiScale: value => { if (!['auto', '100', '125', '150', '175', '200'].includes(String(value))) throw new Error('Масштаб: auto, 100, 125, 150, 175 или 200'); return { uiScale: String(value) }; },
  motion: value => ({ motion: value === 'true' }),
  grain: value => ({ grain: value === 'true' }),
  dnd: value => ({ dnd: value === 'true' }),
  dockPosition: value => { if (!['bottom', 'left', 'right'].includes(value)) throw new Error('Dock: bottom, left или right'); return { dockPosition: value }; },
  dockStyle: value => { if (!['floating', 'bar', 'minimal'].includes(value)) throw new Error('Вид Dock: floating, bar или minimal'); return { dockStyle: value }; },
  barStyle: value => { if (!['islands', 'floating', 'full'].includes(value)) throw new Error('Верхняя панель: islands, floating или full'); return { barStyle: value }; },
  volume: value => ({ volume: Math.max(0, Math.min(100, Number(value) || 0)) }),
  brightness: value => ({ brightness: Math.max(45, Math.min(100, Number(value) || 100)) }),
};

// Возвращает {label, result} или null, если инструмент не системный. onPlan получает новый план.
export async function runSystemTool(api, name, args, { chat, onPlan } = {}) {
  if (name === 'plan_update') {
    const steps = (Array.isArray(args.steps) ? args.steps : []).slice(0, 12).map(step => ({ title: text(step?.title, 120).trim(), status: ['pending', 'active', 'done'].includes(step?.status) ? step.status : 'pending' })).filter(step => step.title);
    if (!steps.length) throw new Error('План пуст');
    if (chat) chat.plan = steps;
    onPlan?.(steps);
    const done = steps.filter(step => step.status === 'done').length;
    return { label: `${done} из ${steps.length}`, result: { steps: steps.length, done } };
  }
  if (name === 'memory_save') {
    const fact = text(args.fact, 300).trim();
    if (!fact) throw new Error('Пустой факт');
    const memory = agentMemory(api);
    const same = memory.find(item => item.text.toLowerCase() === fact.toLowerCase());
    if (same) return { label: fact, result: { id: same.id, existed: true } };
    const item = { id: 'm' + Date.now().toString(36), text: fact, at: Date.now() };
    memory.unshift(item); api.state.agentMemory = memory.slice(0, 40); api.persist();
    return { label: fact, result: { id: item.id } };
  }
  if (name === 'memory_forget') {
    const memory = agentMemory(api), item = memory.find(m => m.id === args.id);
    if (!item) throw new Error('Такого факта нет в памяти');
    api.state.agentMemory = memory.filter(m => m.id !== args.id); api.persist();
    return { label: item.text, result: { id: item.id, forgotten: true } };
  }
  if (name === 'browser_open') {
    const target = text(args.target, 500).trim();
    if (!target) throw new Error('Пустой адрес');
    api.open('browser', { url: target });
    return { label: target.slice(0, 60), result: { opened: target } };
  }
  if (name === 'window_list') {
    const list = api.windowsInfo?.() || [];
    return { label: `${list.length} окон`, result: list };
  }
  if (name === 'app_close') {
    if (!apps[args.app]) throw new Error('Нет такого приложения');
    if (args.app === 'agent') throw new Error('Агент не закрывает своё окно');
    const open = (api.windowsInfo?.() || []).some(w => w.app === args.app);
    if (open) api.close(args.app);
    return { label: apps[args.app].title, result: { closed: open } };
  }
  if (name === 'music_control') {
    if (!['play', 'pause', 'next', 'prev', 'status'].includes(args.action)) throw new Error('Неизвестное действие');
    const result = await api.music.control(args.action);
    return { label: `${result.playing ? '▶' : '❚❚'} ${result.track}`, result };
  }
  if (name === 'settings_set') {
    const change = SETTINGS[args.key];
    if (!change) throw new Error('Эту настройку агент не меняет');
    const patch = change(text(args.value, 20).trim());
    const before = { ...api.state.settings };
    Object.assign(api.state.settings, patch);
    if (patch.customWallpaper === undefined && 'customWallpaper' in patch) delete api.state.settings.customWallpaper;
    api.state.settings = normalizeAppearance(api.state.settings);
    if (api.persist() === false) { api.state.settings = before; throw new Error('Не удалось сохранить настройку'); }
    api.applySettings(); api.refresh('settings');
    return { label: `${args.key} → ${args.value}`, result: { key: args.key, value: api.state.settings[args.key] ?? args.value } };
  }
  if (name === 'notify') {
    const message = text(args.message, 160).trim();
    if (!message) throw new Error('Пустое уведомление');
    api.toast(message);
    return { label: message, result: { shown: true } };
  }
  if (name === 'task_remove') {
    const task = api.state.tasks.find(t => t.id === args.id);
    if (!task) throw new Error('Задача не найдена');
    api.state.tasks = api.state.tasks.filter(t => t.id !== args.id);
    api.persist(); api.refresh('tasks'); api.widgets?.();
    return { label: task.title, result: { id: task.id, removed: true } };
  }
  return null;
}
