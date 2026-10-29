import test from 'node:test';
import assert from 'node:assert/strict';
import { addEvent, eventsBetween, deleteEvent, renderCalendarView, isoDate } from '../web/apps/calendar.js';

function fakeApi() {
  return { state: { events: [] }, persist() { this.saved = (this.saved || 0) + 1; }, refresh() {}, toast() {} };
}

test('events are validated and kept in date and time order', () => {
  const api = fakeApi();
  addEvent(api, { date: '2026-10-30', time: '18:00', title: 'Ужин' });
  addEvent(api, { date: '2026-10-30', time: '09:30', title: 'Зарядка' });
  addEvent(api, { date: '2026-10-31', title: 'День без времени' });
  assert.deepEqual(eventsBetween(api, '2026-10-30', '2026-10-30').map(e => e.title), ['Зарядка', 'Ужин']);
  assert.throws(() => addEvent(api, { date: '30.10.2026', title: 'x' }), /ГГГГ-ММ-ДД/);
  assert.throws(() => addEvent(api, { date: '2026-10-30', time: '25:00', title: 'x' }), /ЧЧ:ММ/);
  assert.throws(() => addEvent(api, { date: '2026-10-30', title: '   ' }), /название/);
  assert.equal(api.saved, 3);
});

test('deleteEvent removes only the chosen event', () => {
  const api = fakeApi();
  const first = addEvent(api, { date: '2026-10-30', title: 'Один' });
  addEvent(api, { date: '2026-10-30', title: 'Два' });
  deleteEvent(api, first.id);
  assert.deepEqual(api.state.events.map(e => e.title), ['Два']);
});

test('calendar view marks busy days and renders escaped titles', () => {
  const api = fakeApi();
  addEvent(api, { date: isoDate(2026, 9, 12), time: '10:00', title: '<script>x</script>' });
  const html = renderCalendarView({ year: 2026, month: 9, day: 12 }, api);
  assert.match(html, /calendar-dot/);
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<script>x/);
});
