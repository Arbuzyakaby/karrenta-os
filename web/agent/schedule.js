// Расписание агента (4.0): напоминания и отложенные задачи. Хранятся в state.agentSchedule и срабатывают,
// пока KarrentaOS открыта; пропущенное за время закрытия срабатывает при следующем запуске.
const MAX = 30;
const list = api => (api.state.agentSchedule = Array.isArray(api.state.agentSchedule) ? api.state.agentSchedule.filter(item => item && Number.isFinite(item.at)).slice(0, MAX) : []);

// Момент «YYYY-MM-DDTHH:MM» в часовом поясе пользователя → метка времени.
export function zonedTime(local, zone) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(local || ''));
  if (!m) return NaN;
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  if (!zone) return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).getTime();
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(guess).map(p => [p.type, p.value]));
  const shown = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute);
  return guess - (shown - guess);
}
const zoneOf = api => api.state.settings.clockZone === 'local' ? undefined : api.state.settings.clockZone || 'Europe/Minsk';

export function scheduleAdd(api, args, now = Date.now()) {
  const text = String(args.text || '').trim().slice(0, 600);
  if (!text) throw new Error('Пустое напоминание');
  const at = args.at ? zonedTime(args.at, zoneOf(api)) : now + Math.max(1, Math.min(10080, Number(args.minutes) || 0)) * 60000;
  if (!Number.isFinite(at)) throw new Error('Время: minutes или at в формате YYYY-MM-DDTHH:MM');
  if (!args.at && !args.minutes) throw new Error('Укажите minutes или at');
  if (at < now - 60000) throw new Error('Это время уже прошло');
  const items = list(api);
  if (items.length >= MAX) throw new Error(`Не больше ${MAX} запланированных дел`);
  const item = { id: 's' + now.toString(36) + Math.random().toString(36).slice(2, 5), at, text, action: args.action === 'agent' ? 'agent' : 'notify', repeat: args.repeat === 'daily' ? 'daily' : 'none' };
  items.push(item); items.sort((a, b) => a.at - b.at);
  api.persist();
  return item;
}
export const scheduleList = api => list(api).map(item => ({ ...item, when: new Date(item.at).toISOString() }));
export function scheduleCancel(api, id) {
  const items = list(api), item = items.find(x => x.id === id);
  if (!item) throw new Error('Такого напоминания нет');
  api.state.agentSchedule = items.filter(x => x.id !== id); api.persist();
  return item;
}
// Срабатывание: уведомление или запуск агента. Ежедневное переносится на сутки вперёд.
export function scheduleTick(api, run, now = Date.now()) {
  const items = list(api), due = items.filter(item => item.at <= now);
  if (!due.length) return [];
  for (const item of due) {
    run(item);
    if (item.repeat === 'daily') { do item.at += 864e5; while (item.at <= now); }
  }
  api.state.agentSchedule = items.filter(item => item.repeat === 'daily' || item.at > now);
  api.persist();
  return due;
}
