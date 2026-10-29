import { icon, esc } from './icons.js';

const pad = value => String(value).padStart(2, '0');
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const sortKey = event => `${event.date} ${event.time || '99:99'}`;

export const isoDate = (year, month, day) => `${year}-${pad(month + 1)}-${pad(day)}`;
export const todayIso = () => { const now = new Date(); return isoDate(now.getFullYear(), now.getMonth(), now.getDate()); };

export function eventsBetween(api, from, to) {
  return (api.state.events || []).filter(event => event.date >= from && event.date <= to).sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
}

export function addEvent(api, { date, time = '', title }) {
  if (!ISO_DATE.test(date)) throw new Error('Дата должна быть в формате ГГГГ-ММ-ДД');
  if (time && !CLOCK.test(time)) throw new Error('Время должно быть в формате ЧЧ:ММ');
  const text = String(title ?? '').trim().slice(0, 200);
  if (!text) throw new Error('Укажите название события');
  const event = { id: crypto.randomUUID(), date, time, title: text };
  api.state.events ||= [];
  api.state.events.push(event);
  api.persist();
  api.refresh('calendar');
  return event;
}

export function deleteEvent(api, id) {
  api.state.events = (api.state.events || []).filter(event => event.id !== id);
  api.persist();
  api.refresh('calendar');
}

export function calendarFormSubmit(api, data, view) {
  try {
    addEvent(api, { date: isoDate(view.year, view.month, view.day), time: String(data.get('time') || ''), title: data.get('title') });
  } catch (error) {
    api.toast(error.message);
  }
}

export function renderCalendarView(view, api) {
  const today = todayIso();
  const first = (new Date(view.year, view.month, 1).getDay() + 6) % 7;
  const count = new Date(view.year, view.month + 1, 0).getDate();
  const month = new Date(view.year, view.month).toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' });
  const monthStart = isoDate(view.year, view.month, 1), monthEnd = isoDate(view.year, view.month, count);
  const busy = new Set(eventsBetween(api, monthStart, monthEnd).map(event => event.date));
  const selected = isoDate(view.year, view.month, view.day);
  const dayEvents = eventsBetween(api, selected, selected);
  const upcoming = eventsBetween(api, today, isoDate(9999, 11, 31)).slice(0, 5);
  const weekday = new Date(view.year, view.month, view.day).toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
  const eventRow = event => `<div class="calendar-event"><span class="calendar-event-time">${esc(event.time || 'весь день')}</span><span class="calendar-event-title">${esc(event.title)}</span><button class="icon-button" data-action="calendar-event-delete" data-id="${esc(event.id)}" aria-label="Удалить событие">${icon('close')}</button></div>`;
  const cells = Array.from({ length: count }, (_, i) => {
    const day = i + 1, iso = isoDate(view.year, view.month, day);
    return `<button class="calendar-day ${iso === today ? 'today' : ''} ${view.day === day ? 'picked' : ''}" data-action="calendar-day" data-id="${day}">${day}${busy.has(iso) ? '<i class="calendar-dot"></i>' : ''}</button>`;
  }).join('');
  return `<div class="calendar-layout"><div class="calendar-heading"><div><p>Время для важного</p><h1>${month}</h1></div><div><button class="icon-button" data-action="calendar-prev" aria-label="Предыдущий месяц">${icon('back')}</button><button class="soft-button" data-action="calendar-today">Сегодня</button><button class="icon-button" data-action="calendar-next" aria-label="Следующий месяц">${icon('chevron')}</button></div></div><div class="calendar-grid">${['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(d => `<span class="weekday">${d}</span>`).join('')}${Array(first).fill('<span></span>').join('')}${cells}</div><div class="calendar-agenda"><div class="calendar-agenda-head"><span class="agenda-date">${esc(weekday)}</span><button class="icon-button" data-action="calendar-note" aria-label="Записать план в заметку">${icon('note')}</button></div>${dayEvents.length ? dayEvents.map(eventRow).join('') : `<p class="calendar-empty">${icon('leaf')}<span>Пока никаких планов.</span></p>`}<form class="calendar-form" data-form="calendar-event"><input name="time" type="time" aria-label="Время события"><input name="title" maxlength="200" placeholder="Что запланировать" aria-label="Название события" autocomplete="off" required><button class="soft-button" type="submit">Добавить</button></form></div>${upcoming.length ? `<div class="calendar-upcoming"><h2>Ближайшее</h2>${upcoming.map(event => `<div class="calendar-event"><span class="calendar-event-time">${esc(new Date(event.date + 'T00:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }))} ${esc(event.time)}</span><span class="calendar-event-title">${esc(event.title)}</span></div>`).join('')}</div>` : ''}</div>`;
}
