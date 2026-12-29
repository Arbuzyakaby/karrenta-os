import { api, ui, changed } from './extras-shared.js';
import { esc, icon } from '../ui/icons.js';
import { formatDateLocale } from '../core/i18n.js';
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
  const priorityCount=open.filter(t=>t.priority).length;
  const subtitle=!all.length?'Освободите голову для новых идей.':left?`Осталось на сегодня: ${left}${overdue?` · <b class="task-warn">просрочено ${overdue}</b>`:''}`:doneToday?'На сегодня всё сделано. Можно выдохнуть.':open.length?'На сегодня ничего срочного.':'Все планы выполнены.';
  return renderTasksModern('mosaic',{all,open,done,groups,doneToday,left,percent,overdue,priorityCount,subtitle,when,doneOpen:Boolean(ui.tasksDone),today});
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
