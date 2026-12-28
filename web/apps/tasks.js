import { api, ui, changed } from './extras-shared.js';
import { esc, icon } from '../ui/icons.js';
import { formatDateLocale } from '../core/i18n.js';
import { skyEmpty } from '../ui/empty.js';
import { renderTasksModern } from './tasks-modern.js';

export const plansLabel=n=>`${n} ${n%100>=11&&n%100<=14?'задач':n%10===1?'задача':n%10>=2&&n%10<=4?'задачи':'задач'} в планах`;
// 5.4 «Простор»: одна спокойная лента — «Сегодня», «Позже», «Когда-нибудь» и свёрнутое «Готово».
// Кольцо показывает прогресс дня: сделанное сегодня против того, что на сегодня осталось.
const localDay=offset=>{const d=new Date();d.setDate(d.getDate()+offset);return d.toLocaleDateString('en-CA');};
export function dayProgress(tasks,today=localDay(0)){
  const doneToday=tasks.filter(t=>t.done&&t.doneAt&&new Date(t.doneAt).toLocaleDateString('en-CA')===today).length;
  const left=tasks.filter(t=>!t.done&&t.due&&t.due<=today).length;
  return {doneToday,left,percent:doneToday+left?Math.round(doneToday/(doneToday+left)*100):0};
}
export function renderTasks() {
  const all=api.state.tasks||[],today=localDay(0),tomorrow=localDay(1);
  const order=(a,b)=>Number(b.priority)-Number(a.priority)||(a.due||'9').localeCompare(b.due||'9');
  const open=all.filter(t=>!t.done).sort(order),done=all.filter(t=>t.done).sort((a,b)=>(b.doneAt||0)-(a.doneAt||0));
  const groups=[['today','Сегодня','sun',open.filter(t=>t.due&&t.due<=today)],['later','Позже','calendar',open.filter(t=>t.due&&t.due>today)],['someday','Когда-нибудь','cloud',open.filter(t=>!t.due)]].filter(g=>g[3].length);
  const {doneToday,left,percent}=dayProgress(all,today),overdue=open.filter(t=>t.due&&t.due<today).length;
  const when=t=>t.due?(t.due===today?'Сегодня':t.due===tomorrow?'Завтра':t.due<today?'Просрочено · '+formatDateLocale(new Date(t.due+'T12:00:00'),{day:'numeric',month:'long'}):formatDateLocale(new Date(t.due+'T12:00:00'),{day:'numeric',month:'long'})):'';
  const design=api.state.settings?.design;
  if(design==='mosaic'||design==='material'){
    const priorityCount=open.filter(t=>t.priority).length;
    const subtitle=!all.length?'Освободите голову для новых идей.':left?`Осталось на сегодня: ${left}${overdue?` · <b class="task-warn">просрочено ${overdue}</b>`:''}`:doneToday?'На сегодня всё сделано. Можно выдохнуть.':open.length?'На сегодня ничего срочного.':'Все планы выполнены.';
    return renderTasksModern(design,{all,open,done,groups,doneToday,left,percent,overdue,priorityCount,subtitle,when,doneOpen:Boolean(ui.tasksDone),today});
  }
  const row=t=>`<article class="air-task ${t.done?'done':''} ${t.priority?'priority':''} ${!t.done&&t.due&&t.due<today?'overdue':''}"><button data-extra="task-toggle" data-id="${esc(t.id)}" role="checkbox" aria-checked="${t.done}" aria-label="${t.done?'Вернуть в планы':'Завершить'} ${esc(t.title)}" class="air-check">${icon('check')}</button><div class="air-task-text"><b>${esc(t.title)}</b>${t.due||t.priority?`<small>${t.due?`<span class="air-task-due">${esc(when(t))}</span>`:''}${t.priority?`<span class="air-task-flag">${icon('starFill')}Важное</span>`:''}</small>`:''}</div><div class="air-task-actions"><button class="icon-button ${t.priority?'starred':''}" data-extra="task-priority" data-id="${esc(t.id)}" aria-label="Важность ${esc(t.title)}" aria-pressed="${Boolean(t.priority)}">${icon(t.priority?'starFill':'star')}</button><button class="icon-button" data-extra="task-remove" data-id="${esc(t.id)}" aria-label="Удалить задачу ${esc(t.title)}">${icon('trash')}</button></div></article>`;
  const r=26,len=2*Math.PI*r;
  const subtitle=!all.length?'Освободите голову для новых идей.':left?`Осталось на сегодня: ${left}${overdue?` · <b class="air-warn">просрочено ${overdue}</b>`:''}`:doneToday?'На сегодня всё сделано. Можно выдохнуть.':open.length?'На сегодня ничего срочного.':'Все планы выполнены.';
  const list=groups.length?groups.map(([id,title,ico,items])=>`<section class="air-task-group" data-group="${id}"><h3>${icon(ico)}${title}<span>${items.length}</span></h3>${items.map(row).join('')}</section>`).join(''):skyEmpty({glyph:'checklist',title:done.length?'Всё сделано':'Немного свободного места',text:done.length?'Отличный повод для короткой прогулки.':'Запишите одну задачу. Дальше будет легче.',tone:'mint'});
  const doneBlock=done.length?`<section class="air-task-group air-task-done ${ui.tasksDone?'open':''}"><h3><button class="air-task-fold" data-extra="tasks-done" aria-expanded="${Boolean(ui.tasksDone)}">${icon('check')}Готово<span>${done.length}</span>${icon('chevronDown')}</button></h3>${ui.tasksDone?done.map(row).join(''):''}</section>`:'';
  return `<div class="air-tasks"><header class="air-tasks-hero air-rise"><svg class="air-ring" viewBox="0 0 64 64" role="img" aria-label="Прогресс дня ${percent}%"><circle cx="32" cy="32" r="${r}" class="track"/><circle cx="32" cy="32" r="${r}" class="bar" style="stroke-dasharray:${(len*percent/100).toFixed(1)} ${len.toFixed(1)}"/><text x="32" y="37" text-anchor="middle">${percent}<tspan dy="-7" font-size="8">%</tspan></text></svg><div><span class="air-kicker">Маленькие шаги</span><h1>Мои планы</h1><p>${subtitle}</p></div></header>
  <form class="air-task-new" data-extra-form="task"><span class="air-check ghost" aria-hidden="true">${icon('plus')}</span><input name="title" placeholder="Что дальше? Нажмите Enter" aria-label="Новая задача" maxlength="180" required autocomplete="off"><input type="date" name="due" aria-label="Срок" title="Срок"><label class="air-star-toggle" title="Важное"><input type="checkbox" name="priority" aria-label="Важное">${icon('star')}</label><button class="primary-button" aria-label="Добавить задачу">Добавить</button></form>
  <div class="air-task-list">${list}${doneBlock}</div></div>`;
}
export function tasksClick(action, key) {
  if(action==='tasks-filter'){ui.tasks=key;api.refresh('tasks');}
  if(action==='tasks-done'){ui.tasksDone=!ui.tasksDone;api.refresh('tasks');}
  if(action.startsWith('task-')){
    const t=api.state.tasks.find(t=>t.id===key);if(!t)return;
    if(action==='task-toggle'){t.done=!t.done;t.doneAt=t.done?Date.now():undefined;}
    if(action==='task-priority')t.priority=!t.priority;
    if(action==='task-remove') {api.state.tasks=(api.state.tasks||[]).filter(t=>t.id!==key);const safe=(String(t.title||'Задача').replace(/[\/\\\x00-\x1f]/g,'_').trim().slice(0,80)||'Задача')+'.txt';const f=api.fs.importFile({name:safe,content:t.title+'\n'+(t.due||''),type:'text'},'docs');api.fs.trash(f.id);api.refresh('trash');}
    changed();
  }
}
