import { esc, icon } from '../ui/icons.js';
import { skyEmpty } from '../ui/empty.js';

function prepareCalendarData(view, api, helpers) {
  const { isoDate, dateOf, shift, zone, todayIso, eventsBetween, eventTone } = helpers;
  const mode = view.mode || 'month';
  const tz = zone(api);
  const today = todayIso(tz);
  const selected = isoDate(view.year, view.month, view.day);
  const editing = (api.state.events || []).find(e => e.id === view.edit);
  const sel = dateOf(selected);
  const label = iso => dateOf(iso).toLocaleDateString('ru-RU', { timeZone: 'UTC', day: 'numeric', month: 'long', weekday: 'long' });
  const monthName = sel.toLocaleDateString('ru-RU', { timeZone: 'UTC', month: 'long' });
  const weekday = sel.toLocaleDateString('ru-RU', { timeZone: 'UTC', weekday: 'long' });
  const dayMonth = sel.toLocaleDateString('ru-RU', { timeZone: 'UTC', month: 'long' });
  const selShort = sel.toLocaleDateString('ru-RU', { timeZone: 'UTC', day: 'numeric', month: 'long' });
  const dayEvents = eventsBetween(api, selected, selected);
  const sun = api.state.settings?.weekStart === 'sun';
  const back = iso => sun ? dateOf(iso).getUTCDay() : (dateOf(iso).getUTCDay() + 6) % 7;
  const first = isoDate(view.year, view.month, 1);
  const start = mode === 'week' ? shift(selected, -back(selected)) : shift(first, -back(first));
  const dates = Array.from({ length: mode === 'week' ? 7 : 42 }, (_, i) => shift(start, i));
  const names = sun ? ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'] : ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  const compose = view.compose || Boolean(editing);
  const upcoming = eventsBetween(api, today, '9999-12-31').filter(e => e.date !== selected).slice(0, 5);
  const prevLabel = mode === 'month' ? 'Предыдущий месяц' : mode === 'week' ? 'Предыдущая неделя' : 'Предыдущий день';
  const nextLabel = prevLabel.replace('Предыдущ', 'Следующ');
  return { mode, tz, today, selected, editing, sel, label, monthName, year: view.year, weekday, dayMonth, selShort, dayEvents, dates, names, compose, upcoming, prevLabel, nextLabel, eventsBetween, eventTone, dateOf };
}

function renderMosaicCalendar(data, api) {
  const { mode, tz, today, selected, editing, sel, label, monthName, year, weekday, dayMonth, selShort, dayEvents, dates, names, compose, upcoming, prevLabel, nextLabel, eventsBetween, eventTone, dateOf } = data;
  const limit = mode === 'week' ? 6 : 2;
  const card = e => `<article class="mos-cal-event tone-${eventTone(e.title)}">
    <time>${esc(e.time || 'весь день')}</time>
    <button class="mos-cal-event-title" data-action="calendar-event-edit" data-id="${esc(e.id)}" title="Изменить">${esc(e.title)}</button>
    <button class="mos-cal-del" data-action="calendar-event-delete" data-id="${esc(e.id)}" aria-label="Удалить событие ${esc(e.title)}">${icon('close')}</button>
  </article>`;

  const cells = dates.map(iso => {
    const events = eventsBetween(api, iso, iso);
    const outside = Number(iso.slice(5, 7)) - 1 !== sel.getUTCMonth() && mode === 'month';
    return `<button class="mos-cal-cell ${iso === today ? 'today' : ''} ${iso === selected ? 'picked' : ''} ${outside ? 'outside' : ''}" data-action="calendar-pick" data-id="${iso}" aria-label="${esc(label(iso))}, событий: ${events.length}" aria-pressed="${iso === selected}">
      <span class="mos-cal-cell-top"><span class="mos-cal-num">${Number(iso.slice(8))}</span>${events.length ? '<i class="calendar-dot"></i>' : ''}</span>
      <span class="mos-cal-bars">${events.slice(0, limit).map(e => `<small class="tone-${eventTone(e.title)}">${e.time ? `<b>${esc(e.time)}</b> ` : ''}${esc(e.title)}</small>`).join('')}${events.length > limit ? `<small class="more">+${events.length - limit}</small>` : ''}</span>
    </button>`;
  }).join('');

  const board = mode === 'day'
    ? `<div class="mos-cal-dayview">${dayEvents.length ? `<ol class="mos-cal-timeline">${dayEvents.map(e => `<li>${card(e)}</li>`).join('')}</ol>` : skyEmpty({ glyph: 'calendar', title: 'День свободен', text: 'Добавьте событие или просто оставьте день для себя.', tone: 'mint', actions: `<button class="mos-cal-cta" data-action="calendar-compose">${icon('plus')}<span>Событие</span></button>` })}</div>`
    : `<div class="mos-cal-grid ${mode}" role="grid">${names.map(d => `<span class="mos-cal-weekday">${d}</span>`).join('')}${cells}</div>`;

  const form = `<form class="mos-cal-form" data-form="calendar-event">
    <header><h3>${editing ? 'Изменить событие' : 'Новое событие'}</h3><button class="mos-cal-icon" type="button" data-action="calendar-cancel" aria-label="Закрыть форму">${icon('close')}</button></header>
    <label>Название<input name="title" maxlength="200" placeholder="Что запланировать" aria-label="Название события" value="${esc(editing?.title || '')}" required></label>
    <div class="mos-cal-form-row">
      <label>Дата<input name="date" type="date" aria-label="Дата события" value="${editing?.date || selected}" required></label>
      <label>Время<input name="time" type="time" aria-label="Время события" value="${esc(editing?.time || '')}"></label>
    </div>
    <p class="mos-cal-hint">Без времени — событие на весь день.</p>
    <div class="mos-cal-form-actions"><button class="mos-cal-flat" type="button" data-action="calendar-cancel">Отмена</button><button class="mos-cal-cta" type="submit">${editing ? 'Сохранить' : 'Добавить'}</button></div>
  </form>`;

  const side = `<aside class="mos-cal-side">
    <section class="mos-cal-hero ${selected === today ? 'is-today' : ''}">
      <div class="mos-cal-big">${sel.getUTCDate()}</div>
      <div class="mos-cal-hero-meta"><b>${esc(weekday)}</b><small>${esc(dayMonth)} ${sel.getUTCFullYear()}${selected === today ? ' · сегодня' : ''}</small></div>
      <button class="mos-cal-note-btn" data-action="calendar-note" aria-label="Записать план в заметку" title="В заметку">${icon('note')}</button>
    </section>
    ${mode !== 'day' ? (dayEvents.length ? `<div class="mos-cal-list">${dayEvents.map(card).join('')}</div>` : '<p class="mos-cal-free">На этот день планов нет.</p>') : ''}
    ${compose ? form : `<button class="mos-cal-add" data-action="calendar-compose">${icon('plus')}<span>Добавить событие<small>${esc(selShort)}</small></span></button>`}
    ${upcoming.length ? `<section class="mos-cal-upcoming calendar-upcoming"><h3>Ближайшее</h3>${upcoming.map(e => `<button data-action="calendar-pick" data-id="${e.date}"><i class="mos-up-bar tone-${eventTone(e.title)}"></i><span>${esc(e.title)}</span><time>${esc(dateOf(e.date).toLocaleDateString('ru-RU', { timeZone: 'UTC', day: 'numeric', month: 'short' }))}${e.time ? ' · ' + esc(e.time) : ''}</time></button>`).join('')}</section>` : ''}
  </aside>`;

  return `<div class="mos-cal mode-${mode}">
    <header class="mos-cal-head">
      <div class="mos-cal-title"><h1>${esc(monthName)} <span>${year}</span></h1><small>${esc(tz)}</small></div>
      <div class="mos-cal-tools">
        <div class="mos-cal-nav">
          <button class="mos-cal-icon" data-action="calendar-prev" aria-label="${prevLabel}" title="${prevLabel}">${icon('back')}</button>
          <button class="mos-cal-flat" data-action="calendar-today">Сегодня</button>
          <button class="mos-cal-icon" data-action="calendar-next" aria-label="${nextLabel}" title="${nextLabel}">${icon('chevron')}</button>
        </div>
        <button class="mos-cal-cta" data-action="calendar-compose" aria-label="Новое событие" title="Новое событие">${icon('plus')}<span>Событие</span></button>
      </div>
    </header>
    <nav class="mos-cal-pivots" aria-label="Вид календаря">${[['month', 'Месяц'], ['week', 'Неделя'], ['day', 'День']].map(([id, text]) => `<button class="${id === mode ? 'selected' : ''}" data-action="calendar-mode" data-id="${id}" aria-pressed="${id === mode}">${text}</button>`).join('')}</nav>
    <div class="mos-cal-body">${side}<section class="mos-cal-board">${board}</section></div>
  </div>`;
}

function renderKonturCalendar(data, api) {
  const { mode, tz, today, selected, editing, sel, label, monthName, year, weekday, dayMonth, selShort, dayEvents, dates, names, compose, upcoming, prevLabel, nextLabel, eventsBetween, eventTone, dateOf } = data;
  const limit = mode === 'week' ? 6 : 2;
  const card = e => `<article class="knt-cal-event tone-${eventTone(e.title)}">
    <time>${esc(e.time || 'весь день')}</time>
    <button class="knt-cal-event-title" data-action="calendar-event-edit" data-id="${esc(e.id)}" title="Изменить">${esc(e.title)}</button>
    <button class="knt-cal-icon" data-action="calendar-event-delete" data-id="${esc(e.id)}" aria-label="Удалить событие ${esc(e.title)}">${icon('close')}</button>
  </article>`;

  const cells = dates.map(iso => {
    const events = eventsBetween(api, iso, iso);
    const outside = Number(iso.slice(5, 7)) - 1 !== sel.getUTCMonth() && mode === 'month';
    return `<button class="knt-cal-cell ${iso === today ? 'today' : ''} ${iso === selected ? 'picked' : ''} ${outside ? 'outside' : ''}" data-action="calendar-pick" data-id="${iso}" aria-label="${esc(label(iso))}, событий: ${events.length}" aria-pressed="${iso === selected}">
      <span class="knt-cal-cell-top"><span class="knt-cal-num">${Number(iso.slice(8))}</span>${events.length ? '<i class="calendar-dot"></i>' : ''}</span>
      <span class="knt-cal-chips">${events.slice(0, limit).map(e => `<small class="tone-${eventTone(e.title)}">${e.time ? `<b>${esc(e.time)}</b> ` : ''}${esc(e.title)}</small>`).join('')}${events.length > limit ? `<small class="more">+${events.length - limit}</small>` : ''}</span>
    </button>`;
  }).join('');

  const board = mode === 'day'
    ? `<div class="knt-cal-dayview">${dayEvents.length ? `<ol class="knt-cal-timeline">${dayEvents.map(e => `<li>${card(e)}</li>`).join('')}</ol>` : skyEmpty({ glyph: 'calendar', title: 'День свободен', text: 'Добавьте событие или просто оставьте день для себя.', tone: 'mint', actions: `<button class="knt-cal-fab knt-cal-fab-inline" data-action="calendar-compose">${icon('plus')}<span>Новое событие</span></button>` })}</div>`
    : `<div class="knt-cal-grid ${mode}" role="grid">${names.map(d => `<span class="knt-cal-weekday">${d}</span>`).join('')}${cells}</div>`;

  const form = `<form class="knt-cal-form" data-form="calendar-event">
    <header><h3>${editing ? 'Изменить событие' : 'Новое событие'}</h3><button class="knt-cal-icon" type="button" data-action="calendar-cancel" aria-label="Закрыть форму">${icon('close')}</button></header>
    <label>Название<input name="title" maxlength="200" placeholder="Что запланировать" aria-label="Название события" value="${esc(editing?.title || '')}" required></label>
    <div class="knt-cal-form-row">
      <label>Дата<input name="date" type="date" aria-label="Дата события" value="${editing?.date || selected}" required></label>
      <label>Время<input name="time" type="time" aria-label="Время события" value="${esc(editing?.time || '')}"></label>
    </div>
    <p class="knt-cal-hint">Без времени — событие на весь день.</p>
    <div class="knt-cal-form-actions"><button class="knt-cal-pill" type="button" data-action="calendar-cancel">Отмена</button><button class="knt-cal-primary" type="submit">${editing ? 'Сохранить' : 'Добавить'}</button></div>
  </form>`;

  const side = `<aside class="knt-cal-side">
    <section class="knt-cal-daycard">
      <div class="knt-cal-big">${sel.getUTCDate()}</div>
      <div class="knt-cal-daycopy"><b>${esc(weekday)}</b><small>${esc(dayMonth)} ${sel.getUTCFullYear()}${selected === today ? ' · сегодня' : ''}</small></div>
      <button class="knt-cal-icon" data-action="calendar-note" aria-label="Записать план в заметку" title="В заметку">${icon('note')}</button>
    </section>
    ${mode !== 'day' ? (dayEvents.length ? `<div class="knt-cal-list">${dayEvents.map(card).join('')}</div>` : '<p class="knt-cal-free">На этот день планов нет.</p>') : ''}
    ${compose ? form : `<button class="knt-cal-add" data-action="calendar-compose">${icon('plus')}<span>Новое событие<small>на ${esc(selShort)}</small></span></button>`}
    ${upcoming.length ? `<section class="knt-cal-upcoming calendar-upcoming"><h3>Ближайшее</h3>${upcoming.map(e => `<button data-action="calendar-pick" data-id="${e.date}"><i class="knt-dot tone-${eventTone(e.title)}"></i><span>${esc(e.title)}</span><time>${esc(dateOf(e.date).toLocaleDateString('ru-RU', { timeZone: 'UTC', day: 'numeric', month: 'short' }))}${e.time ? ' · ' + esc(e.time) : ''}</time></button>`).join('')}</section>` : ''}
  </aside>`;

  return `<div class="knt-cal mode-${mode}">
    <header class="knt-cal-head">
      <div class="knt-cal-title"><h1>${esc(monthName)} <span>${year}</span></h1><small>${esc(tz)}</small></div>
      <div class="knt-cal-tools">
        <nav class="knt-cal-seg" aria-label="Вид календаря">${[['month', 'Месяц'], ['week', 'Неделя'], ['day', 'День']].map(([id, text]) => `<button class="${id === mode ? 'selected' : ''}" data-action="calendar-mode" data-id="${id}" aria-pressed="${id === mode}">${text}</button>`).join('')}</nav>
        <div class="knt-cal-nav">
          <button class="knt-cal-icon" data-action="calendar-prev" aria-label="${prevLabel}" title="${prevLabel}">${icon('back')}</button>
          <button class="knt-cal-pill" data-action="calendar-today">Сегодня</button>
          <button class="knt-cal-icon" data-action="calendar-next" aria-label="${nextLabel}" title="${nextLabel}">${icon('chevron')}</button>
        </div>
        <button class="knt-cal-fab" data-action="calendar-compose" aria-label="Новое событие" title="Новое событие">${icon('plus')}</button>
      </div>
    </header>
    <div class="knt-cal-body"><section class="knt-cal-board">${board}</section>${side}</div>
  </div>`;
}

export function renderCalendarModern(design, view, api, helpers) {
  const data = prepareCalendarData(view, api, helpers);
  return design === 'mosaic' ? renderMosaicCalendar(data, api) : renderKonturCalendar(data, api);
}
