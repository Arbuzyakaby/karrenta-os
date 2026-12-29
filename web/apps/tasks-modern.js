import { esc, icon } from '../ui/icons.js';
import { skyEmpty } from '../ui/empty.js';

function renderMosaicTasks({ all, open, done, groups, doneToday, left, percent, overdue, priorityCount, subtitle, when, doneOpen, today }) {
  const row = t => `<article class="mos-task ${t.done ? 'done' : ''} ${t.priority ? 'priority' : ''} ${!t.done && t.due && t.due < today ? 'overdue' : ''}">
    <button data-extra="task-toggle" data-id="${esc(t.id)}" role="checkbox" aria-checked="${Boolean(t.done)}" aria-label="${t.done ? 'Вернуть в планы' : 'Завершить'} ${esc(t.title)}" class="mos-check">${icon('check')}</button>
    <div class="mos-task-body">
      <b>${esc(t.title)}</b>
      ${t.due || t.priority ? `<div class="mos-task-meta">${t.due ? `<span class="mos-due">${esc(when(t))}</span>` : ''}${t.priority ? `<span class="mos-flag">${icon('starFill')}Важное</span>` : ''}</div>` : ''}
    </div>
    <div class="mos-task-ops">
      <button class="mos-op-btn ${t.priority ? 'starred' : ''}" data-extra="task-priority" data-id="${esc(t.id)}" aria-label="Важность ${esc(t.title)}" aria-pressed="${Boolean(t.priority)}">${icon(t.priority ? 'starFill' : 'star')}</button>
      <button class="mos-op-btn mos-op-del" data-extra="task-remove" data-id="${esc(t.id)}" aria-label="Удалить задачу ${esc(t.title)}">${icon('trash')}</button>
    </div>
  </article>`;

  const kpis = `<div class="mos-tasks-kpis">
    <div class="mos-kpi mos-kpi-progress">
      <div class="mos-kpi-top"><b>${percent}%</b><span>${icon('check')}</span></div>
      <small>прогресс дня${doneToday ? ` · готово ${doneToday}` : ''}</small>
      <div class="mos-kpi-bar" aria-hidden="true"><i style="width:${percent}%"></i></div>
    </div>
    <div class="mos-kpi mos-kpi-today">
      <div class="mos-kpi-top"><b>${left}</b><span>${icon('sun')}</span></div>
      <small>осталось на сегодня</small>
    </div>
    <div class="mos-kpi ${overdue ? 'mos-kpi-overdue' : 'mos-kpi-priority'}">
      <div class="mos-kpi-top"><b>${overdue || priorityCount}</b><span>${icon(overdue ? 'clock' : 'starFill')}</span></div>
      <small>${overdue ? 'просрочено задач' : 'важных задач'}</small>
    </div>
  </div>`;

  const form = `<form class="mos-task-form" data-extra-form="task">
    <span class="mos-form-glyph" aria-hidden="true">${icon('plus')}</span>
    <input name="title" placeholder="Новая задача — нажмите Enter" aria-label="Новая задача" maxlength="180" required autocomplete="off">
    <input type="date" name="due" aria-label="Срок" title="Срок">
    <label class="mos-star-toggle" title="Важное"><input type="checkbox" name="priority" aria-label="Важное">${icon('star')}</label>
    <button class="mos-task-submit" type="submit" aria-label="Добавить задачу">Добавить</button>
  </form>`;

  const board = groups.length
    ? `<div class="mos-task-board">${groups.map(([id, title, ico, items]) => `<section class="mos-task-col" data-group="${esc(id)}">
        <header class="mos-col-head"><h3>${icon(ico)}<span>${esc(title)}</span></h3><span class="mos-col-count">${items.length}</span></header>
        <div class="mos-col-items">${items.map(row).join('')}</div>
      </section>`).join('')}</div>`
    : `<div class="mos-task-empty">${skyEmpty({ glyph: 'checklist', title: done.length ? 'Всё сделано' : 'Немного свободного места', text: done.length ? 'Отличный повод для короткой прогулки.' : 'Запишите одну задачу. Дальше будет легче.', tone: 'mint' })}</div>`;

  const doneBlock = done.length
    ? `<section class="mos-task-done ${doneOpen ? 'open' : ''}">
        <button class="mos-done-bar" data-extra="tasks-done" aria-expanded="${Boolean(doneOpen)}">
          ${icon('check')}<span>Готово</span><b class="mos-done-count">${done.length}</b><span class="mos-done-chev">${icon('chevronDown')}</span>
        </button>
        ${doneOpen ? `<div class="mos-done-list">${done.map(row).join('')}</div>` : ''}
      </section>`
    : '';

  return `<div class="mos-tasks">
    <header class="mos-tasks-head"><h1>Мои планы</h1><p>${subtitle}</p></header>
    ${kpis}
    ${form}
    <div class="mos-tasks-scroll">${board}${doneBlock}</div>
  </div>`;
}

export function renderTasksModern(_design, ctx) {
  return renderMosaicTasks(ctx);
}
