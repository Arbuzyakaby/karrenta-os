// Системные инструменты агента 3.3: план задачи, память, браузер, окна, музыка, настройки и уведомления.
// Плюс снимок состояния системы, который отправляется модели вместе с каждым запросом.
import { apps } from '../ui/icons.js';
import { eventsBetween, todayIso } from '../apps/calendar.js';
import { release } from '../core/release.js';
import { localeTag } from '../core/i18n.js';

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
  const gamesBest = api.state.games?.best;
  const gamesSummary = gamesBest ? `Змейка ${gamesBest.snake || 0}, Тетрис ${gamesBest.tetris || 0}, 2048 ${gamesBest.g2048 || 0}` : 'нет записей';
  const ideActive = (() => { try { return api.ide?.activePath?.() || ''; } catch { return ''; } })();
  const lines = [
    `KarrentaOS ${release.version}, оформление ${s.design || 'mosaic'}, язык ${s.language || 'ru'}, тема ${s.dark ? 'тёмная' : 'светлая'}, акцент ${s.accent || '—'}, обои ${s.customWallpaper ? 'свои' : s.wallpaper}.`,
    `Окна: ${windows.length ? windows.map(w => `${w.window || w.app}${w.focused ? ' (активно)' : ''}${w.minimized ? ' (свёрнуто)' : ''}${w.maximized ? ' (развёрнуто)' : ''}${w.bounds ? ` [${Math.round(w.bounds.left)},${Math.round(w.bounds.top)} ${Math.round(w.bounds.width)}×${Math.round(w.bounds.height)}]` : ''}`).join(', ') : 'нет открытых'}.`,
    `Рабочая область: ${(() => { const a = api.desk?.area?.(); return a ? `${Math.round(a.left)},${Math.round(a.top)} ${Math.round(a.width)}×${Math.round(a.height)}` : '—'; })()}. Часы и статус: ${s.shellMode === 'corner' ? 'звезда в углу' : 'трей Dock'}, Dock ${s.dockPosition}.`,
    ...(ideActive ? [`Активный файл в IDE: ${text(ideActive, 200)}.`] : []),
    `Игры (рекорды): ${gamesSummary}.`,
    `Запланировано: ${(api.state.agentSchedule || []).slice(0, 5).map(x => `${new Date(x.at).toLocaleString(localeTag(s.language), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} «${text(x.text, 40)}» [${x.id}]`).join('; ') || 'ничего'}.`,
    `Задачи: ${open.length} открыто${overdue.length ? `, ${overdue.length} просрочено` : ''}. ${open.slice(0, 6).map(t => `«${text(t.title, 60)}»${t.due ? ' до ' + t.due : ''} [${t.id}]`).join('; ')}`,
    `События сегодня: ${eventsBetween(api, today, today).slice(0, 6).map(e => `${e.time || 'весь день'} ${text(e.title, 60)}`).join('; ') || 'нет'}.`,
    `Последние заметки: ${api.state.notes.filter(n => !n.deleted).sort((a, b) => (b.updated || 0) - (a.updated || 0)).slice(0, 5).map(n => `«${text(n.title, 50)}» [${n.id}]`).join(', ') || 'нет'}.`,
    `Папки в /home/guest: ${api.state.files.filter(f => f.parent === 'home' && f.type === 'folder' && !f.deleted).map(f => f.name).join(', ')}.`,
    `Фокус: ${api.state.focus?.endAt ? 'идёт сессия' : 'не запущен'}. Не беспокоить: ${s.dnd ? 'вкл' : 'выкл'}.`,
  ];
  return lines.join('\n').slice(0, 5000);
}

// Возвращает {label, result} или null, если инструмент не системный. onPlan получает новый план.
export async function runSystemTool(api, name, args, { chat, onPlan } = {}) {
  if (name === 'plan_update') {
    const status = value => ['pending', 'active', 'done', 'failed'].includes(value) ? value : 'pending';
    const steps = (Array.isArray(args.steps) ? args.steps : []).slice(0, 16).map(step => ({
      title: text(step?.title, 120).trim(), status: status(step?.status),
      substeps: (Array.isArray(step?.substeps) ? step.substeps : []).slice(0, 6).map(sub => ({ title: text(sub?.title, 100).trim(), status: status(sub?.status) })).filter(sub => sub.title),
    })).filter(step => step.title);
    if (!steps.length) throw new Error('План пуст');
    if (chat) chat.plan = steps;
    onPlan?.(steps);
    const done = steps.filter(step => step.status === 'done').length, failed = steps.filter(step => step.status === 'failed').length;
    return { label: `${done} из ${steps.length}${failed ? `, не удалось: ${failed}` : ''}`, result: { steps: steps.length, done, failed } };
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
