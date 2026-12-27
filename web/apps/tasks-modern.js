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

function renderKonturTasks({ all, open, done, groups, doneToday, left, percent, overdue, priorityCount, subtitle, when, doneOpen, today }) {
  const r = 28, len = 2 * Math.PI * r;
  const row = t => `<article class="knt-task ${t.done ? 'done' : ''} ${t.priority ? 'priority' : ''} ${!t.done && t.due && t.due < today ? 'overdue' : ''}">
    <button data-extra="task-toggle" data-id="${esc(t.id)}" role="checkbox" aria-checked="${Boolean(t.done)}" aria-label="${t.done ? 'Вернуть в планы' : 'Завершить'} ${esc(t.title)}" class="knt-check">${icon('check')}</button>
    <div class="knt-task-body">
      <b>${esc(t.title)}</b>
      ${t.due || t.priority ? `<div class="knt-task-chips">${t.due ? `<span class="knt-chip knt-chip-due">${icon('calendar')}${esc(when(t))}</span>` : ''}${t.priority ? `<span class="knt-chip knt-chip-flag">${icon('starFill')}Важное</span>` : ''}</div>` : ''}
    </div>
    <div class="knt-task-ops">
      <button class="knt-icon-btn ${t.priority ? 'starred' : ''}" data-extra="task-priority" data-id="${esc(t.id)}" aria-label="Важность ${esc(t.title)}" aria-pressed="${Boolean(t.priority)}">${icon(t.priority ? 'starFill' : 'star')}</button>
      <button class="knt-icon-btn knt-op-del" data-extra="task-remove" data-id="${esc(t.id)}" aria-label="Удалить задачу ${esc(t.title)}">${icon('trash')}</button>
    </div>
  </article>`;

  const hero = `<header class="knt-tasks-hero">
    <svg class="knt-ring" viewBox="0 0 72 72" role="img" aria-label="Прогресс дня ${percent}%">
      <circle cx="36" cy="36" r="${r}" class="track"/>
      <circle cx="36" cy="36" r="${r}" class="bar" style="stroke-dasharray:${(len * percent / 100).toFixed(1)} ${len.toFixed(1)}"/>
      <text x="36" y="42" text-anchor="middle">${percent}<tspan dy="-7" font-size="9">%</tspan></text>
    </svg>
    <div class="knt-hero-copy">
      <h1>Мои планы</h1>
      <p>${subtitle}</p>
      <div class="knt-hero-pills">
        <span>Сегодня: <b>${left}</b></span>
        ${overdue ? `<span class="warn">Просрочено: <b>${overdue}</b></span>` : ''}
        ${priorityCount ? `<span>Важное: <b>${priorityCount}</b></span>` : ''}
        <span>Готово: <b>${done.length}</b></span>
      </div>
    </div>
  </header>`;

  const form = `<form class="knt-task-form" data-extra-form="task">
    <span class="knt-check ghost" aria-hidden="true">${icon('plus')}</span>
    <input name="title" placeholder="Что дальше? Нажмите Enter" aria-label="Новая задача" maxlength="180" required autocomplete="off">
    <input type="date" name="due" aria-label="Срок" title="Срок">
    <label class="knt-star-toggle" title="Важное"><input type="checkbox" name="priority" aria-label="Важное">${icon('star')}</label>
    <button class="knt-task-submit" type="submit" aria-label="Добавить задачу">Добавить</button>
  </form>`;

  const board = groups.length
    ? `<div class="knt-task-groups">${groups.map(([id, title, ico, items]) => `<section class="knt-task-group" data-group="${esc(id)}">
        <h3><span class="knt-group-ico">${icon(ico)}</span><span>${esc(title)}</span><span class="knt-count-chip">${items.length}</span></h3>
        <div class="knt-group-items">${items.map(row).join('')}</div>
      </section>`).join('')}</div>`
    : `<div class="knt-task-empty">${skyEmpty({ glyph: 'checklist', title: done.length ? 'Всё сделано' : 'Немного свободного места', text: done.length ? 'Отличный повод для короткой прогулки.' : 'Запишите одну задачу. Дальше будет легче.', tone: 'mint' })}</div>`;

  const doneBlock = done.length
    ? `<section class="knt-task-done ${doneOpen ? 'open' : ''}">
        <button class="knt-done-head" data-extra="tasks-done" aria-expanded="${Boolean(doneOpen)}">
          <span class="knt-group-ico">${icon('check')}</span><span>Готово</span><span class="knt-count-chip">${done.length}</span><span class="knt-done-chev">${icon('chevronDown')}</span>
        </button>
        ${doneOpen ? `<div class="knt-done-items">${done.map(row).join('')}</div>` : ''}
      </section>`
    : '';

  return `<div class="knt-tasks">${hero}${form}<div class="knt-tasks-scroll">${board}${doneBlock}</div></div>`;
}

export function renderTasksModern(design, ctx) {
  return design === 'mosaic' ? renderMosaicTasks(ctx) : renderKonturTasks(ctx);
}
