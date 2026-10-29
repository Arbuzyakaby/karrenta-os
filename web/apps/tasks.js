import { api, ui, changed } from './extras-shared.js';
import { esc, icon } from '../ui/icons.js';

const taskGroups = {all:'Все задачи',today:'На сегодня',done:'Выполненные'};
export const plansLabel=n=>`${n} ${n%100>=11&&n%100<=14?'задач':n%10===1?'задача':n%10>=2&&n%10<=4?'задачи':'задач'} в планах`;
export function renderTasks() {
  const all=api.state.tasks;
  const day=offset=>{const d=new Date();d.setDate(d.getDate()+offset);return d.toLocaleDateString('en-CA');};
  const today=day(0),tomorrow=day(1);
  const list=all.filter(t=>ui.tasks==='done'?t.done:!t.done&&(ui.tasks!=='today'||t.due===today||(t.due&&t.due<today))).sort((a,b)=>Number(b.priority)-Number(a.priority)||(a.due||'9').localeCompare(b.due||'9'));
  const done=all.filter(t=>t.done).length,percent=all.length?Math.round(done/all.length*100):0;
  const open=all.filter(t=>!t.done),overdue=open.filter(t=>t.due&&t.due<today).length,dueToday=open.filter(t=>t.due===today).length;
  // Невыполненные задачи разложены по срокам, выполненные идут одним списком.
  const groups=ui.tasks==='done'?[['Выполнено',list]]:[['Просрочено',list.filter(t=>t.due&&t.due<today)],['Сегодня',list.filter(t=>t.due===today)],['Завтра',list.filter(t=>t.due===tomorrow)],['Позже',list.filter(t=>t.due&&t.due>tomorrow)],['Без срока',list.filter(t=>!t.due)]].filter(([,items])=>items.length);
  const when=t=>t.due?(t.due===today?'Сегодня':t.due===tomorrow?'Завтра':new Date(t.due+'T12:00:00').toLocaleDateString('ru-RU',{day:'numeric',month:'long'})):'';
  const row=t=>`<article class="task-row ${t.done?'done':''} ${t.priority?'priority':''} ${!t.done&&t.due&&t.due<today?'overdue':''}"><button data-extra="task-toggle" data-id="${esc(t.id)}" role="checkbox" aria-checked="${t.done}" aria-label="${t.done?'Вернуть в планы':'Завершить'} ${esc(t.title)}" class="task-check">${icon('check')}</button><div class="task-text"><b>${esc(t.title)}</b>${t.due||t.priority?`<small>${t.due?`<span class="task-due">${icon('calendar')}${esc(when(t))}</span>`:''}${t.priority?`<span class="task-flag">${icon('star')}Важное</span>`:''}</small>`:''}</div><div class="task-actions"><button class="icon-button ${t.priority?'starred':''}" data-extra="task-priority" data-id="${esc(t.id)}" aria-label="Важность ${esc(t.title)}">${icon('star')}</button><button class="icon-button" data-extra="task-remove" data-id="${esc(t.id)}" aria-label="Удалить задачу ${esc(t.title)}">${icon('trash')}</button></div></article>`;
  return `<div class="tasks-layout tasks-v33 extra-page"><header class="tasks-hero"><div class="tasks-ring" style="--p:${percent*3.6}deg" aria-label="Выполнено ${percent}%"><span>${percent}<small>%</small></span></div><div><span class="section-kicker">Маленькие шаги</span><h1>Мои планы</h1><p>${all.length?`${done} из ${all.length} выполнено${overdue?` · <b class="tasks-warn">${overdue} просрочено</b>`:''}${dueToday?` · ${dueToday} на сегодня`:''}`:'Освободите голову для новых идей.'}</p></div></header><div class="segmented" aria-label="Фильтр задач">${Object.entries(taskGroups).map(([key,label])=>`<button data-extra="tasks-filter" data-id="${key}" class="${ui.tasks===key?'selected':''}">${label}<span class="segment-count">${key==='done'?done:key==='today'?dueToday+overdue:open.length}</span></button>`).join('')}</div><form class="task-create" data-extra-form="task"><span class="task-create-icon">${icon('plus')}</span><input name="title" placeholder="Новая задача — нажмите Enter" aria-label="Новая задача" maxlength="180" required autocomplete="off"><input type="date" name="due" aria-label="Дата задачи"><label class="task-star-toggle" title="Важное"><input type="checkbox" name="priority" aria-label="Важное">${icon('star')}</label><button class="primary-button" aria-label="Добавить задачу">Добавить</button></form><div class="task-list" data-view="${ui.tasks}">${groups.length?groups.map(([title,items])=>`<section class="task-group"><h3>${title}<span>${items.length}</span></h3>${items.map(row).join('')}</section>`).join(''):`<div class="app-empty">${icon('checklist')}<h2>${ui.tasks==='done'?'Пока без галочек':ui.tasks==='today'?'На сегодня всё':'Немного свободного места'}</h2><p>${ui.tasks==='done'?'Завершённые задачи появятся здесь.':'Запишите одну задачу. Дальше будет легче.'}</p></div>`}</div></div>`;
}
export function tasksClick(action, key) {
  if(action==='tasks-filter'){ui.tasks=key;api.refresh('tasks');}
  if(action.startsWith('task-')){
    const t=api.state.tasks.find(t=>t.id===key);if(!t)return;
    if(action==='task-toggle')t.done=!t.done;
    if(action==='task-priority')t.priority=!t.priority;
    if(action==='task-remove') {api.state.tasks=api.state.tasks.filter(t=>t.id!==key);const f=api.fs.importFile({name:t.title.replace(/[\/\\]/g,'_').slice(0,80)+'.txt',content:t.title+'\n'+(t.due||''),type:'text'},'docs');api.fs.trash(f.id);api.refresh('trash');}
    changed();
  }
}
