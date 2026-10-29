import { agentSettings, approvalRequired, toolCapability, accessLabel } from './agent-settings.js';
import {trimAgentHistory} from './agent-history.js';
import { renderWindowsView } from './windows.js';
import { runWorkspaceTool } from './agent-actions.js';
import { icon, esc, apps } from './icons.js';
import { focusRemaining, completeFocus } from './focus-clock.js';
import { addEvent, eventsBetween, todayIso } from './calendar.js';
import { release } from './release.js';
import { runSystemTool, agentSnapshot, agentMemory } from './agent-system.js';
import { autoFocus } from './ui-controls.js';

let api, ticker;
const ui = {tasks:'all', windows:{connected:false,busy:false,status:null,files:[],error:'',clipboard:'',noteId:null,path:''}, paint:{color:'#42684b',size:6,history:[],drawing:false}, agent:{busy:false,error:'',draft:'',showChats:true,loading:false,pickerOpen:false,step:0,attachments:[],attachOpen:false,operation:''}};
let bridgeToken = '';
const taskGroups = {all:'Все задачи',today:'На сегодня',done:'Выполненные'};
const clock = seconds => `${String(Math.floor(Math.max(0,seconds)/60)).padStart(2,'0')}:${String(Math.max(0,seconds)%60).padStart(2,'0')}`;
const plansLabel=n=>`${n} ${n%100>=11&&n%100<=14?'задач':n%10===1?'задача':n%10>=2&&n%10<=4?'задачи':'задач'} в планах`;
export function initExtras(value) {
  api=value;api.loadAgentConfig=loadAgentConfig;api.stopAgent=()=>agentAbort?.abort();
  api.state.tasks ||= [];
  api.state.focus ||= {duration:25*60,remaining:25*60,endAt:null,sessions:0,mode:'focus'};
  api.state.settings.motion ??= true;
  api.state.settings.widgets ??= true;
  if(!ticker){ticker=setInterval(tick,1000);window.addEventListener('focus',()=>{if(ui.windows.connected)loadBridge().then(()=>api.refresh('windows')).catch(e=>{ui.windows.error=e.message;api.refresh('windows');});});}
}
export function launchExtra(id,params) { if(id==='windows' && params.noteId) ui.windows.noteId=params.noteId; }
function remaining() {return focusRemaining(api.state.focus);}
function tick() {
  const f=api.state.focus;
  const completed=completeFocus(f);
  if(completed){api.persist();api.toast(completed!=='break'?'Сессия завершена. Время отдохнуть.':'Перерыв завершён. Можно продолжать.');api.refresh('focus');api.widgets?.();}
  document.querySelectorAll('[data-focus-clock]').forEach(el=>el.textContent=clock(remaining()));
  document.querySelectorAll('[data-focus-progress]').forEach(el=>el.style.setProperty('--progress',`${(1-remaining()/Math.max(1,f.duration))*360}deg`));
}
export function renderWidgets() {
  if(!api?.state.settings.widgets)return '';
  const task=api.state.tasks.find(t=>!t.done);
  return `<button class="desktop-widget glass" data-open="focus"><span class="widget-icon">${icon('timer')}</span><span><b>${api.state.focus.endAt?'Сейчас в фокусе':'Время для важного'}</b><small>${api.state.focus.endAt?'<span data-focus-clock>'+clock(remaining())+'</span> до перерыва':Math.round(api.state.focus.duration/60)+' минут без суеты'}</small></span>${icon('chevron')}</button><button class="desktop-widget glass" data-open="tasks"><span class="widget-icon">${icon('checklist')}</span><span><b>${task?esc(task.title):'С чистого листа'}</b><small>${plansLabel(api.state.tasks.filter(t=>!t.done).length)}</small></span>${icon('chevron')}</button>`;
}
function renderTasks() {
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
function renderFocus() {
  const f=api.state.focus;
  return `<div class="focus-layout extra-page"><header class="extra-heading"><div><span class="section-kicker">В своём ритме</span><h1>${f.mode==='break'?'Время отдохнуть':'Одна задача за раз'}</h1><p>Оставьте немного пространства для внимания.</p></div>${icon('leaf')}</header><div class="segmented focus-presets">${[['focus',25,'Фокус'],['long',50,'Глубокая работа'],['break',5,'Перерыв']].map(([id,minutes,name])=>`<button data-extra="focus-preset" data-id="${id}" class="${f.mode===id?'selected':''}">${name}<small>${minutes} мин</small></button>`).join('')}</div><div class="focus-dial" data-focus-progress style="--progress:${(1-remaining()/f.duration)*360}deg"><div><span data-focus-clock>${clock(remaining())}</span><small>${f.endAt?'Можно просто продолжать.':'Выберите одну важную вещь.'}</small></div></div><div class="focus-actions"><button class="icon-button" data-extra="focus-reset" aria-label="Сбросить таймер">${icon('refresh')}</button><button class="primary-button" data-extra="focus-toggle">${icon(f.endAt?'pause':'play')}${f.endAt?'Пауза':remaining()===0?'Ещё одна сессия':'Начать'}</button></div><p class="focus-stats">${icon('sun')} ${f.sessions} сессий завершено</p><p class="settings-help">Таймер продолжает идти, когда окно свёрнуто. Уведомление появится в KarrentaOS.</p></div>`;
}
function renderWindows() {return renderWindowsView(api,ui.windows);}
let paintImage=null;
function renderPaint() {
  const p=ui.paint;
  return `<div class="paint-layout"><div class="paint-toolbar app-toolbar"><div class="paint-colors">${['#42684b','#9ab08b','#d2b079','#c67f6a','#788ba5','#393d3a','#ffffff'].map(color=>`<button data-extra="paint-color" data-id="${color}" style="--swatch:${color}" class="${p.color===color?'selected':''}" aria-label="Цвет ${color}"></button>`).join('')}<input type="color" aria-label="Свой цвет" value="${p.color}" data-extra-field="paint-color"></div><label class="brush-size">Кисть <input type="range" min="1" max="36" value="${p.size}" data-extra-field="paint-size" aria-label="Размер кисти"></label></div><div class="paint-stage"><canvas width="1200" height="800" aria-label="Холст для рисования" tabindex="0"></canvas></div><footer class="paint-footer"><span>Альбом <small>1200 × 800</small></span><div><button class="icon-button" data-extra="paint-undo" aria-label="Отменить штрих">${icon('back')}</button><button class="icon-button" data-extra="paint-clear" aria-label="Очистить холст">${icon('trash')}</button><button class="soft-button" data-extra="paint-save">${icon('save')}В галерею</button></div></footer></div>`;
}
const agentApps=['files','browser','notes','gallery','music','calendar','calculator','terminal','settings','trash','tasks','focus','paint','windows','about'];
const agentSuggestions=[['checklist','Разбери мою неделю: задачи, события и что важнее всего'],['folder','Создай папку проекта с планом, заметками и задачами'],['moon','Включи тёмную тему, спокойную музыку и фокус на 25 минут'],['note','Найди всё о моих планах и собери сводку в заметку']];
const agentLabels={file_list:'Список файлов',file_search:'Поиск файлов',file_read:'Чтение файла',file_write:'Запись файла',file_mkdir:'Создание папки',file_move:'Перенос файла',file_copy:'Копирование',file_trash:'В корзину',file_restore:'Восстановление',file_open:'Открытие файла',task_update:'Изменение задачи',calendar_update:'Изменение события',calendar_delete:'Удаление события',open_app:'Открыто',calc_type:'Калькулятор',calc_evaluate:'Калькулятор',note_list:'Заметки',note_search:'Поиск заметок',note_read:'Заметка прочитана',note_create:'Заметка создана',note_write:'Заметка обновлена',task_list:'Задачи',task_add:'Задача добавлена',task_complete:'Задача выполнена',focus_start:'Фокус',terminal_run:'Терминал',calendar_list:'Календарь',calendar_add:'Событие добавлено',system_status:'Система',plan_update:'План',memory_save:'Запомнил',memory_forget:'Забыл',browser_open:'Браузер',window_list:'Окна',app_close:'Закрыто',music_control:'Музыка',settings_set:'Настройка',notify:'Уведомление',task_remove:'Задача удалена'};
const agentToolIcons={file:'file',note:'note',task:'checklist',calendar:'calendar',terminal:'terminal',focus:'timer',calc:'calc',open:'external',plan:'list',memory:'brain',browser:'globe',window:'layout',app:'close',music:'music',settings:'settings',notify:'bell',system:'info'};
const agentToolIcon=name=>agentToolIcons[name.split('_')[0]]||'spark';
const agentTerminalCommands=['help','ls','cd','pwd','cat','head','grep','wc','touch','mkdir','write','cp','mv','run','echo','calc','date','whoami'];
const agentLimit=8000;
const prefs=()=>agentSettings(api.state);
const agentOpen=(...args)=>{if(prefs().autoOpen)api.open(...args);};
let agentConfig=null, agentAbort=null;
const agentText=(value,max)=>String(value??'').slice(0,max);
const agentSave=()=>api.persist();
const agentTrim=history=>trimAgentHistory(history,prefs().contextMessages);
function parseArgs(text){try{const value=JSON.parse(text||'{}');return value&&typeof value==='object'?value:{};}catch{return {};}}
function agentStore(){api.state.agent||={chats:[],active:'',model:''};return api.state.agent;}
function newAgentChat(){const s=agentStore();const chat={id:crypto.randomUUID(),title:'Новый чат',updated:Date.now(),log:[],history:[]};s.chats.unshift(chat);s.chats=s.chats.slice(0,prefs().historyLimit);s.active=chat.id;return chat;}
function agentChat(){const s=agentStore();return s.chats.find(chat=>chat.id===s.active)||s.chats[0]||newAgentChat();}
function agentGrow(el){el.style.height='auto';el.style.height=`${Math.min(el.scrollHeight,150)}px`;}
function agentInline(text){return text.replace(/`([^`\n]+)`/g,'<code>$1</code>').replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>').replace(/(^|[\s(])\*([^*\n]+)\*/g,'$1<em>$2</em>');}
function agentMarkdown(source){
  const code=[];
  const text=esc(source).replace(/```[^\n]*\n?([\s\S]*?)```/g,(_,body)=>{code.push(body.replace(/\n$/,''));return `\u0000${code.length-1}\u0000`;});
  let html='',list='';
  const flush=()=>{if(list){html+=`</${list}>`;list='';}};
  for(const raw of text.split('\n')){
    const line=raw.trimEnd();let match;
    if((match=line.match(/^\u0000(\d+)\u0000$/))){flush();html+=`<pre><code>${code[Number(match[1])]}</code></pre>`;}
    else if((match=line.match(/^#{1,3}\s+(.*)/))){flush();html+=`<h4>${agentInline(match[1])}</h4>`;}
    else if((match=line.match(/^[-*]\s+(.*)/))){if(list!=='ul'){flush();html+='<ul>';list='ul';}html+=`<li>${agentInline(match[1])}</li>`;}
    else if((match=line.match(/^\d+\.\s+(.*)/))){if(list!=='ol'){flush();html+='<ol>';list='ol';}html+=`<li>${agentInline(match[1])}</li>`;}
    else if(!line){flush();}
    else{flush();html+=`<p>${agentInline(line)}</p>`;}
  }
  flush();
  return html;
}
async function loadAgentConfig(){
  if(agentConfig||ui.agent.loading)return;
  ui.agent.loading=true;
  try{agentConfig=await (await fetch('/agent/config',{signal:AbortSignal.timeout(5000)})).json();}
  catch{agentConfig={configured:false,models:[],defaultModel:''};ui.agent.error='Сервер агента не отвечает. Запустите Start-Karrenta.cmd.';}
  finally{ui.agent.loading=false;api.agentModels=agentConfig;api.refresh('agent');api.refresh('settings');}
}
export async function agentTool(name,args) {
  const workspace=runWorkspaceTool(api,name,args);if(workspace)return workspace;
  const system=await runSystemTool(api,name,args,{chat:agentChat(),onPlan:()=>api.refresh('agent')});if(system)return system;
  if(name==='open_app'){if(!agentApps.includes(args.app))throw new Error('Нет такого приложения');api.open(args.app);return {label:apps[args.app].title,result:{opened:args.app}};}
  if(name==='calc_type'){agentOpen('calculator');api.calculator.type(agentText(args.expression,80));api.refresh('calculator');const state=api.calculator.state();return {label:state.expression||'пусто',result:state};}
  if(name==='calc_evaluate'){agentOpen('calculator');api.calculator.evaluate();api.refresh('calculator');const state=api.calculator.state();return {label:state.result,result:state};}
  if(name==='note_list')return {label:`${api.state.notes.length} шт.`,result:api.state.notes.filter(n=>!n.deleted).slice(0,30).map(n=>({id:n.id,title:n.title,preview:(n.body||'').slice(0,120)}))};
  if(name==='note_search'){const query=agentText(args.query,120).trim().toLowerCase();if(!query)throw new Error('Пустой запрос');const found=api.state.notes.filter(n=>!n.deleted).filter(n=>`${n.title} ${n.body||''}`.toLowerCase().includes(query)).slice(0,10);return {label:`найдено ${found.length}`,result:found.map(n=>({id:n.id,title:n.title,preview:(n.body||'').slice(0,120)}))};}
  if(name==='note_read'){const note=api.state.notes.find(n=>n.id===args.id&&!n.deleted);if(!note)throw new Error('Заметка не найдена');return {label:note.title,result:{id:note.id,title:note.title,body:(note.body||'').slice(0,6000)}};}
  if(name==='note_create'){const note=api.fs.createNote(agentText(args.title,120).trim()||'Заметка',agentText(args.body,4000));api.selectNote(note.id);agentOpen('notes');return {label:note.title,result:{id:note.id,title:note.title,path:api.fs.path(note.fileId)}};}
  if(name==='note_write'){const note=api.state.notes.find(n=>n.id===args.id&&!n.deleted);if(!note)throw new Error('Заметка не найдена');api.fs.write(note.fileId,agentText(args.text,4000),{append:args.mode==='append'});api.selectNote(note.id);agentOpen('notes');return {label:note.title,result:{id:note.id,path:api.fs.path(note.fileId)}};}
  if(name==='task_list')return {label:'невыполненные',result:api.state.tasks.filter(t=>!t.done).slice(0,30).map(t=>({id:t.id,title:t.title,due:t.due,priority:t.priority}))};
  if(name==='task_add'){const title=agentText(args.title,200).trim();if(!title)throw new Error('Пустая задача');const due=/^\d{4}-\d{2}-\d{2}$/.test(args.due||'')?args.due:'';const task={id:crypto.randomUUID(),title,due,priority:args.priority===true,done:false};api.state.tasks.unshift(task);api.persist();agentOpen('tasks');api.refresh('tasks');api.widgets?.();return {label:title,result:{id:task.id,title}};}
  if(name==='task_complete'){const task=api.state.tasks.find(t=>t.id===args.id);if(!task)throw new Error('Задача не найдена');task.done=true;api.persist();agentOpen('tasks');api.refresh('tasks');api.widgets?.();return {label:task.title,result:{id:task.id,done:true}};}
  if(name==='focus_start'){const minutes=Number(args.minutes);if(![5,25,50].includes(minutes))throw new Error('Фокус бывает на 5, 25 или 50 минут');const f=api.state.focus;f.mode=minutes===5?'break':minutes===50?'long':'focus';f.duration=minutes*60;f.remaining=f.duration;f.endAt=Date.now()+f.duration*1000;api.persist();agentOpen('focus');api.refresh('focus');api.widgets?.();return {label:`${minutes} мин`,result:{started:true,minutes}};}
  if(name==='calendar_list'){
    const day=/^\d{4}-\d{2}-\d{2}$/;
    const from=day.test(args.from||'')?args.from:todayIso(api.state.settings.clockZone==='local'?Intl.DateTimeFormat().resolvedOptions().timeZone:api.state.settings.clockZone||'Europe/Minsk'), to=day.test(args.to||'')?args.to:from;
    const events=eventsBetween(api,from,to).slice(0,50).map(e=>({id:e.id,date:e.date,time:e.time,title:e.title}));
    return {label:`${events.length} шт.`,result:events};
  }
  if(name==='calendar_add'){
    const event=addEvent(api,{date:args.date,time:args.time||'',title:agentText(args.title,200)});
    agentOpen('calendar');
    return {label:`${event.date} ${event.time} ${event.title}`.trim(),result:{id:event.id}};
  }
  if(name==='system_status'){
    const today=todayIso(api.state.settings.clockZone==='local'?Intl.DateTimeFormat().resolvedOptions().timeZone:api.state.settings.clockZone||'Europe/Minsk');
    return {label:'данные',result:{now:new Date().toLocaleString('ru-RU'),timezone:Intl.DateTimeFormat().resolvedOptions().timeZone,version:release.version,notes:api.state.notes.length,openTasks:api.state.tasks.filter(t=>!t.done).length,eventsToday:eventsBetween(api,today,today).length}};
  }
  if(name==='terminal_run'){
    const command=agentText(args.command,300).trim();
    const word=command.split(/\s+/)[0]?.toLowerCase()||'';
    if(!agentTerminalCommands.includes(word))throw new Error(word?`Команда «${word}» агенту недоступна`:'Пустая команда');
    agentOpen('terminal');
    const output=(await api.terminal.run(command))||'';
    return {label:command.slice(0,60),result:{command,output:output.slice(0,4000)}};
  }
  throw new Error('Неизвестный инструмент');
}
// Ответ приходит потоком NDJSON: текст показывается по мере генерации. Если сервер ответил обычным JSON, работаем по-старому.
async function agentRequest(history,onEvent) {
  const s=agentStore();
  const signal=AbortSignal.any?AbortSignal.any([agentAbort.signal,AbortSignal.timeout(120000)]):agentAbort.signal;
  const res=await fetch('/agent/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({messages:history,model:s.model||prefs().model||agentConfig?.defaultModel,now:new Date().toISOString(),timeZone:api.state.settings.clockZone==='local'?Intl.DateTimeFormat().resolvedOptions().timeZone:api.state.settings.clockZone||'Europe/Minsk',settings:prefs(),stream:true,context:agentSnapshot(api),memory:agentMemory(api)}),signal});
  if(!String(res.headers.get('content-type')||'').includes('ndjson')||!res.body){const data=await res.json();if(!res.ok)throw new Error(data.error||'Агент не ответил');return data;}
  const reader=res.body.getReader(),decoder=new TextDecoder();let buffer='',final=null;
  const handle=line=>{if(!line.trim())return;let event;try{event=JSON.parse(line);}catch{return;}if(event.type==='error')throw new Error(event.error||'Агент не ответил');if(event.type==='done')final=event;else onEvent?.(event);};
  for(;;){const {done,value}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});let i;while((i=buffer.indexOf('\n'))>=0){handle(buffer.slice(0,i));buffer=buffer.slice(i+1);}}
  handle(buffer);
  if(!final)throw new Error('Ответ модели оборвался');
  return final;
}
// Потоковый текст обновляет только пузырь ответа, без перерисовки всего окна.
let streamFrame=0;
function paintStream(){
  if(streamFrame)return;
  streamFrame=requestAnimationFrame(()=>{
    streamFrame=0;const a=ui.agent,root=document.querySelector('.window-agent .app-content');if(!root||!a.stream)return;
    const bubble=root.querySelector('[data-agent-stream]');if(!bubble){api.refresh('agent');return;}
    const log=root.querySelector('.agent-log'),follow=log&&log.scrollHeight-log.clientHeight-log.scrollTop<90;
    bubble.innerHTML=a.stream.text?agentMarkdown(a.stream.text)+'<span class="agent-caret"></span>':`<p class="agent-stream-status">${esc(a.stream.status||'Думает…')}</p>`;
    const status=root.querySelector('[data-agent-stream-status]');if(status)status.textContent=a.stream.status||'';
    if(follow&&prefs().autoScroll)log.scrollTop=log.scrollHeight;
  });
}
const agentMaxCalls=10;
// Незакрытые вызовы инструментов после ошибки получают ответ «прервано», чтобы история оставалась корректной и прогресс не терялся.
function agentCloseOpenCalls(chat){
  for(let i=chat.history.length-1;i>=0;i--){
    const message=chat.history[i];
    if(message.role==='user')return;
    if(message.role==='assistant'&&message.tool_calls?.length){
      const answered=new Set(chat.history.slice(i+1).filter(item=>item.role==='tool').map(item=>item.tool_call_id));
      for(const call of message.tool_calls)if(!answered.has(call.id))chat.history.push({role:'tool',tool_call_id:call.id,content:JSON.stringify({ok:false,error:'Прервано ошибкой'})});
      return;
    }
  }
}
async function approveTool(name,args){
  const p=prefs(),cap=toolCapability(name);
  if(cap&&!p[cap])throw new Error('Инструмент выключен в Настройках → Агент');
  if(name==='terminal_run'&&!p.allowFiles&&!['help','date','whoami','calc'].includes(String(args.command||'').split(/\s+/)[0]))throw new Error('Файловые инструменты выключены');
  if(!approvalRequired(p,name,args,api.fs))return;
  await new Promise((yes,no)=>{
    const signal=agentAbort.signal;
    const finish=allowed=>{signal.removeEventListener('abort',aborted);ui.agent.approval=null;allowed?yes():no(new Error('Действие отклонено пользователем. Не повторяй без нового запроса.'));};
    const aborted=()=>{ui.agent.approval=null;no(new DOMException('Остановлено','AbortError'));};
    signal.addEventListener('abort',aborted,{once:true});
    let previous='';if(name==='file_write')try{previous=api.fs.read(args.path).slice(0,1200);}catch{}
    ui.agent.approval={name,args,previous,finish};api.refresh('agent');
  });
}
async function agentSend(text) {
  const a=ui.agent, chat=agentChat();
  if(!text||a.busy)return;
  // Короткие команды набираются прямо в поле ввода.
  if(/^\/(new|clear|memory|help)(\s|$)/i.test(text)){
    const command=text.slice(1).split(/\s+/)[0].toLowerCase();a.draft='';
    if(command==='new')newAgentChat();
    if(command==='clear')Object.assign(chat,{title:'Новый чат',log:[],history:[],plan:null});
    if(command==='memory')a.memoryOpen=true;
    if(command==='help')chat.log.push({role:'note',text:'Команды: /new — новый чат, /clear — очистить чат, /memory — память агента, /help — эта подсказка.'});
    agentSave();api.refresh('agent');return;
  }
  if(!agentConfig?.configured){a.error='Ключ OpenRouter не задан: добавьте OPENROUTER_API_KEY в .env и перезапустите сервер.';api.refresh('agent');return;}
  const attachments=a.attachments.filter(id=>api.state.files.some(f=>f.id===id&&!f.deleted)).map(id=>({id,path:api.fs.path(id),name:api.fs.get(id).name}));
  const context=attachments.length?'\n\nПрикреплённые файлы KNFS (прочитай file_read при необходимости):\n'+attachments.map(f=>f.path).join('\n'):'';
  chat.log.push({role:'user',text,attachments,at:Date.now()});chat.history.push({role:'user',content:(text+context).slice(0,8000)});a.attachments=[];a.attachOpen=false;
  if(chat.title==='Новый чат')chat.title=text.slice(0,48);
  chat.updated=Date.now();
  a.busy=true;a.error='';a.draft='';a.step=0;agentAbort=new AbortController();api.refresh('agent');
  try{
    const maxRounds=prefs().maxRounds;
    for(let round=0;round<maxRounds;round++){
      a.step=round+1;
      a.stream={text:'',status:round?'Продолжает задачу…':'Думает…'};api.refresh('agent');
      const reply=await agentRequest(agentTrim(chat.history),event=>{if(event.type==='delta')a.stream.text+=event.text;if(event.type==='thinking')a.stream.status='Размышляет…';if(event.type==='tool')a.stream.status=`Готовит действие: ${agentLabels[event.name]||event.name}`;paintStream();});
      a.stream=null;
      const said=(reply.reply||'').slice(0,8000);
      if(said)chat.log.push({role:'assistant',text:said,at:Date.now()});
      if(!reply.tool_calls?.length){chat.history.push({role:'assistant',content:said||'(пустой ответ)'});return;}
      chat.history.push({role:'assistant',content:said,tool_calls:reply.tool_calls});
      for(const call of reply.tool_calls){
        agentAbort.signal.throwIfAborted();a.operation=call.function.name;api.refresh('agent');
        let outcome;
        try{
          await approveTool(call.function.name,parseArgs(call.function.arguments));
          agentAbort.signal.throwIfAborted();
          const {label,result}=await agentTool(call.function.name,parseArgs(call.function.arguments));
          outcome={ok:true,result};
          let fileId;if(result?.path)try{fileId=api.fs.get(result.path).id;}catch{}
          chat.log.push({role:'action',ok:true,tool:call.function.name,text:`${agentLabels[call.function.name]||call.function.name}: ${label}`,fileId});
        }catch(error){if(error.name==='AbortError')throw error;outcome={ok:false,error:error.message};chat.log.push({role:'action',ok:false,tool:call.function.name,text:`${agentLabels[call.function.name]||call.function.name}: ${error.message}`});}
        chat.history.push({role:'tool',tool_call_id:call.id,content:JSON.stringify(outcome).slice(0,8000)});agentSave();api.refresh('agent');
      }
      if(reply.dropped){
        chat.log.push({role:'note',text:`Модель запросила больше ${agentMaxCalls} действий за раз: ${reply.dropped} пропущено.`});
        chat.history.push({role:'user',content:`Системная заметка: ${reply.dropped} вызовов инструментов не выполнены из-за лимита. Повтори их, если они ещё нужны.`});
      }
      api.refresh('agent');
    }
    chat.log.push({role:'note',text:`Агент выполнил ${prefs().maxRounds} шагов подряд и остановился, чтобы не уйти в цикл. Прогресс сохранён.`,more:true});
  }catch(error){
    agentCloseOpenCalls(chat);
    if(error.name==='AbortError')chat.log.push({role:'note',text:'Остановлено. Прогресс сохранён: напишите «продолжай», чтобы вернуться к задаче.',more:true});
    else chat.log.push({role:'note',text:`Ошибка: ${error.name==='TimeoutError'?'агент отвечает слишком долго':error.message}. Прогресс сохранён.`,more:true});
  }
  finally{a.busy=false;a.step=0;a.operation='';a.stream=null;agentAbort=null;chat.updated=Date.now();agentSave();api.refresh('agent');}
}
function agentRetry() {
  const chat=agentChat(), i=chat.log.map(m=>m.role).lastIndexOf('user');
  if(i<0||ui.agent.busy)return;
  const text=chat.log[i].text, j=chat.history.map(m=>m.role).lastIndexOf('user');
  chat.log=chat.log.slice(0,i);chat.history=j>=0?chat.history.slice(0,j):[];
  agentSend(text);
}
function agentAction(action,key) {
  if(ui.agent.busy&&['agent-new','agent-open-chat','agent-delete-chat','agent-clear'].includes(action)){api.toast('Сначала остановите текущую задачу агента');return;}
  if(action==='agent-approve'||action==='agent-deny'){ui.agent.approval?.finish(action==='agent-approve');return api.refresh('agent');}
  if(action==='agent-attach-toggle'){ui.agent.attachOpen=!ui.agent.attachOpen;return api.refresh('agent');}
  if(action==='agent-memory-toggle'){ui.agent.memoryOpen=!ui.agent.memoryOpen;return api.refresh('agent');}
  if(action==='agent-memory-forget'){api.state.agentMemory=agentMemory(api).filter(m=>m.id!==key);api.persist();return api.refresh('agent');}
  if(action==='agent-plan-toggle'){ui.agent.planCollapsed=!ui.agent.planCollapsed;return api.refresh('agent');}
  if(action==='agent-edit'){
    // Правка последнего сообщения: текст возвращается в поле ввода, ответы после него убираются.
    if(ui.agent.busy)return;const chat=agentChat(),i=chat.log.map(m=>m.role).lastIndexOf('user');if(i<0)return;
    const j=chat.history.map(m=>m.role).lastIndexOf('user');ui.agent.draft=chat.log[i].text;chat.log=chat.log.slice(0,i);chat.history=j>=0?chat.history.slice(0,j):[];agentSave();api.refresh('agent');
    requestAnimationFrame(()=>{const area=document.querySelector('.window-agent .agent-composer textarea');if(area){area.focus({preventScroll:true});area.setSelectionRange(area.value.length,area.value.length);agentGrow(area);}});return;
  }
  if(action==='agent-attach'){const a=ui.agent;if(a.attachments.includes(key))a.attachments=a.attachments.filter(x=>x!==key);else if(a.attachments.length<prefs().attachmentLimit)a.attachments.push(key);return api.refresh('agent');}
  const a=ui.agent, s=agentStore();
  if(action==='agent-suggest')return agentSend(key);
  if(action==='agent-stop')return agentAbort?.abort();
  if(action==='agent-retry')return agentRetry();
  if(action==='agent-picker-toggle'){a.pickerOpen=!a.pickerOpen;return api.refresh('agent');}
  if(action==='agent-picker-close'){a.pickerOpen=false;return api.refresh('agent');}
  if(action==='agent-model-pick'){s.model=key;a.pickerOpen=false;agentSave();return api.refresh('agent');}
  a.error='';
  if(action==='agent-new')newAgentChat();
  if(action==='agent-open-chat')s.active=key;
  if(action==='agent-delete-chat'){if(!confirm('Удалить этот чат? Заметки и задачи не пострадают.'))return;s.chats=s.chats.filter(chat=>chat.id!==key);if(s.active===key)s.active=s.chats[0]?.id||'';if(!s.chats.length)newAgentChat();}
  if(action==='agent-toggle-chats')a.showChats=!a.showChats;
  if(action==='agent-clear'){const chat=agentChat();Object.assign(chat,{title:'Новый чат',log:[],history:[],plan:null});}
  if(action==='agent-copy'){const message=agentChat().log[Number(key)];navigator.clipboard?.writeText(message?.text||'').then(()=>api.toast('Скопировано'),()=>api.toast('Не удалось скопировать'));}
  agentSave();api.refresh('agent');
}
const agentContext=tokens=>!tokens?'—':tokens>=1e6?`${(tokens/1e6).toFixed(1)}М`:`${Math.round(tokens/1000)}K`;
function renderAgentPicker(selected) {
  const list=agentConfig?.models||[];
  const providers=[...new Set(list.map(m=>m.provider))];
  return `<div class="agent-picker" role="dialog" aria-label="Выбор модели"><div class="agent-picker-head"><input type="search" class="agent-model-search" placeholder="Найти модель: название или поставщик" aria-label="Поиск модели" autocomplete="off"><button type="button" class="icon-button" data-extra="agent-picker-close" aria-label="Закрыть список моделей">${icon('close')}</button></div><div class="agent-picker-list">${providers.map(provider=>`<section class="agent-picker-group"><h3>${esc(provider)}</h3>${list.filter(m=>m.provider===provider).map(m=>`<button type="button" class="agent-picker-item ${m.id===selected?'selected':''}" data-extra="agent-model-pick" data-id="${esc(m.id)}" data-search="${esc(`${m.label} ${m.id}`.toLowerCase())}"><span class="agent-picker-name">${esc(m.label)}</span><span class="agent-picker-meta">${m.price?`$${m.price.toFixed(2)} за 1М`:'бесплатно'} · ${agentContext(m.context)}</span></button>`).join('')}</section>`).join('')}</div></div>`;
}
function renderAgent() {
  const a=ui.agent, s=agentStore(), chat=agentChat(), cfg=agentConfig, p=prefs();
  if(!cfg&&!a.loading)loadAgentConfig();
  const selected=s.model||p.model||cfg?.defaultModel;
  const current=cfg?.models?.find(m=>m.id===selected);
  const chats=s.chats.map(c=>`<div class="agent-chat-row ${c.id===chat.id?'selected':''}"><button type="button" data-extra="agent-open-chat" data-id="${esc(c.id)}"><b>${esc(c.title)}</b><small>${esc(new Date(c.updated).toLocaleDateString('ru-RU',{day:'numeric',month:'short'}))}</small></button><button type="button" class="agent-chat-delete" data-extra="agent-delete-chat" data-id="${esc(c.id)}" aria-label="Удалить чат">×</button></div>`).join('');
  const lastUser=chat.log.map(m=>m.role).lastIndexOf('user');
  // Подряд идущие действия собираются в одну раскрывающуюся группу, как журнал шагов.
  const actionRow=m=>`<li class="agent-step ${m.ok?'':'failed'}"><span class="agent-step-icon">${icon(m.ok?agentToolIcon(m.tool||''):'close')}</span><span class="agent-step-text">${esc(m.text)}</span>${m.fileId?`<button type="button" class="agent-step-open" data-open-file="${esc(m.fileId)}" aria-label="Открыть файл">${icon('external')}</button>`:''}</li>`;
  const live=a.busy&&a.operation&&!a.stream?`<li class="agent-step running"><span class="agent-step-icon"><i class="agent-spinner"></i></span><span class="agent-step-text">${esc(agentLabels[a.operation]||a.operation)}…</span></li>`:'';
  const plural=n=>n%10===1&&n%100!==11?'действие':n%10>=2&&n%10<=4&&(n%100<10||n%100>=20)?'действия':'действий';
  const group=(list,last)=>{const failed=list.filter(m=>!m.ok).length,running=last&&a.busy;return `<details class="agent-activity ${failed?'has-failed':''}" ${running?'open':''}><summary><span class="agent-activity-icon">${running?'<i class="agent-spinner"></i>':icon('check')}</span><span>${running?'Выполняю':'Выполнено'} · ${list.length} ${plural(list.length)}${failed?` · ${failed} с ошибкой`:''}</span>${icon('chevron')}</summary><ul>${list.map(actionRow).join('')}${last?live:''}</ul></details>`;};
  let html='',buffer=[];
  const flush=last=>{if(buffer.length&&p.showActions)html+=group(buffer,last);buffer=[];};
  chat.log.forEach((m,i)=>{
    if(m.role==='action'){buffer.push(m);return;}
    flush(false);
    if(m.role==='note'){html+=`<p class="agent-note">${esc(m.text)}</p>${m.more&&i===chat.log.length-1&&!a.busy?`<button type="button" class="agent-continue" data-extra="agent-suggest" data-id="Продолжай с того места, где остановился.">${icon('play')}Продолжить</button>`:''}`;return;}
    if(m.role==='user'){html+=`<div class="agent-message user"><div class="agent-body"><p>${esc(m.text)}</p>${(m.attachments||[]).map(f=>`<button class="agent-attachment" data-open-file="${esc(f.id)}">${icon('file')}${esc(f.name)}</button>`).join('')}</div>${i===lastUser&&!a.busy?`<div class="agent-tools"><button type="button" class="agent-tool" data-extra="agent-edit" aria-label="Изменить сообщение">${icon('pencil')}Изменить</button></div>`:''}</div>`;return;}
    const retry=i===chat.log.length-1&&i>lastUser&&!a.busy?`<button type="button" class="agent-tool" data-extra="agent-retry">${icon('refresh')}Заново</button>`:'';
    html+=`<div class="agent-message assistant"><span class="agent-avatar" aria-hidden="true">k.</span><div class="agent-body">${agentMarkdown(m.text)}</div><div class="agent-tools"><button type="button" class="agent-tool" data-extra="agent-copy" data-id="${i}">${icon('clipboard')}Копировать</button>${retry}</div></div>`;
  });
  if(buffer.length&&p.showActions)html+=group(buffer,true);
  else if(live)html+=`<details class="agent-activity" open><summary><span class="agent-activity-icon"><i class="agent-spinner"></i></span><span>Выполняю</span>${icon('chevron')}</summary><ul>${live}</ul></details>`;
  const stream=a.stream?`<div class="agent-message assistant streaming"><span class="agent-avatar" aria-hidden="true">k.</span><div class="agent-body" data-agent-stream>${a.stream.text?agentMarkdown(a.stream.text)+'<span class="agent-caret"></span>':`<p class="agent-stream-status"><i class="agent-spinner"></i>${esc(a.stream.status||'Думает…')}</p>`}</div></div>`:'';
  const planDone=chat.plan?.length?chat.plan.filter(x=>x.status==='done').length:0;
  const plan=chat.plan?.length?`<section class="agent-plan ${a.planCollapsed?'collapsed':''}" aria-label="План задачи"><button type="button" class="agent-plan-head" data-extra="agent-plan-toggle" aria-expanded="${!a.planCollapsed}"><span class="agent-plan-ring" style="--p:${planDone/chat.plan.length*360}deg"></span><b>План</b><span>${planDone} из ${chat.plan.length}</span>${icon('chevron')}</button>${a.planCollapsed?'':`<ol>${chat.plan.map(x=>`<li class="${x.status}"><span class="agent-plan-mark">${x.status==='done'?icon('check'):x.status==='active'?'<i class="agent-spinner"></i>':''}</span><span>${esc(x.title)}</span></li>`).join('')}</ol>`}</section>`:'';
  const memory=agentMemory(api);
  const memoryPanel=a.memoryOpen?`<section class="agent-memory" aria-label="Память агента"><header><b>${icon('brain')}Память</b><span>${memory.length} из 40</span><button type="button" class="icon-button" data-extra="agent-memory-toggle" aria-label="Закрыть память">${icon('close')}</button></header>${memory.length?`<ul>${memory.map(m=>`<li><span>${esc(m.text)}</span><button type="button" class="icon-button" data-extra="agent-memory-forget" data-id="${esc(m.id)}" aria-label="Забыть">${icon('trash')}</button></li>`).join('')}</ul>`:'<p>Пока пусто. Скажите агенту «запомни, что…» — и он будет помнить это во всех чатах.</p>'}</section>`:'';
  const empty=`<div class="agent-empty"><span class="agent-emblem">k.</span><h1>Чем помочь?</h1><p>Агент видит, что происходит в системе, работает с файлами, заметками, задачами, календарём, браузером, музыкой и настройками — и доводит дело до конца.</p><div class="agent-suggestions">${agentSuggestions.map(([ico,text])=>`<button class="agent-chip" type="button" data-extra="agent-suggest" data-id="${esc(text)}">${icon(ico)}<span>${esc(text)}</span></button>`).join('')}</div><p class="agent-hint">Команды: <code>/new</code> <code>/clear</code> <code>/memory</code> <code>/help</code></p></div>`;
  const banner=cfg&&!cfg.configured?'<div class="agent-banner">Ключ OpenRouter не задан. Добавьте OPENROUTER_API_KEY в файл .env в папке проекта и перезапустите сервер.</div>':'';
  const attached=a.attachments.map(id=>{const f=api.state.files.find(f=>f.id===id);return f?`<button type="button" class="agent-attachment" data-extra="agent-attach" data-id="${esc(id)}">${icon('file')}${esc(f.name)} ×</button>`:'';}).join('');
  const attachPicker=a.attachOpen?`<div class="agent-attach-picker"><h3>Файлы KNFS · до 8 вложений</h3>${api.state.files.filter(f=>!f.deleted&&f.type!=='folder').slice(0,200).map(f=>`<button type="button" class="${a.attachments.includes(f.id)?'selected':''}" data-extra="agent-attach" data-id="${esc(f.id)}">${icon('file')}<span>${esc(f.name)}<small>${esc(api.fs.path(f.id))}</small></span>${a.attachments.includes(f.id)?icon('check'):''}</button>`).join('')}</div>`:'';
  const pending=a.approval;
  const approval=pending?`<section class="agent-approval" role="region" aria-label="Подтверждение действия"><h3>Разрешить действие?</h3><p>${esc(agentLabels[pending.name]||pending.name)} · ${esc(pending.args.path||pending.args.id||pending.args.command||pending.args.title||'')}</p>${pending.previous?`<details><summary>Текущее содержимое</summary><pre>${esc(pending.previous)}</pre></details>`:''}${pending.args.text?`<details open><summary>Новый текст</summary><pre>${esc(pending.args.text.slice(0,1600))}</pre></details>`:''}<div><button class="primary-button" data-extra="agent-approve">Разрешить один раз</button><button class="soft-button" data-extra="agent-deny">Отказать</button></div></section>`:'';
  const locked=a.busy||(cfg&&!cfg.configured);
  const send=a.busy?'<button class="agent-send stop" type="button" data-extra="agent-stop" aria-label="Остановить" title="Остановить"><i class="agent-stop-glyph"></i></button>':`<button class="agent-send" type="submit" aria-label="Отправить" title="Отправить (Enter)" ${locked?'disabled':''}>${icon('next')}</button>`;
  const picker=a.pickerOpen&&cfg?.models?.length?renderAgentPicker(selected):'';
  const modelLabel=current?.label||(cfg?'Выбрать модель':'Загрузка моделей…');
  const status=a.busy?`<i class="agent-live-dot"></i>${a.step?`Шаг ${a.step}`:'Работает'}${a.operation?' · '+esc(agentLabels[a.operation]||a.operation):''}`:`${esc(accessLabel(p.access))} · ${esc(current?.label||'модель по умолчанию')}`;
  const newChat=`<button class="icon-button" type="button" data-extra="agent-new" aria-label="Новый чат" title="Новый чат">${icon('pencil')}</button>`;
  return `<div class="agent-app agent-v33 ${a.showChats?'with-chats':''}">${a.showChats?`<aside class="agent-sidebar app-sidebar"><div class="app-sidebar-head"><b>Чаты</b>${newChat}</div><div class="agent-chat-list">${chats}</div></aside>`:''}<section class="agent-main"><header class="app-toolbar agent-top"><button class="icon-button sidebar-toggle" type="button" data-extra="agent-toggle-chats" aria-label="${a.showChats?'Скрыть':'Показать'} список чатов" aria-pressed="${a.showChats}" title="Боковая панель">${icon('sidebar')}</button><div class="agent-title app-toolbar-title"><b>${esc(chat.title)}</b><small>${status}</small></div><div class="app-toolbar-actions"><button class="icon-button ${a.memoryOpen?'active':''}" type="button" data-extra="agent-memory-toggle" aria-label="Память агента" title="Память">${icon('brain')}${memory.length?`<span class="badge">${memory.length}</span>`:''}</button><button class="icon-button" data-open="settings" data-agent-settings-link aria-label="Настройки агента" title="Настройки агента">${icon('settings')}</button>${a.showChats?'':newChat}</div></header>${banner}${memoryPanel}<div class="agent-log" aria-live="polite">${plan}${chat.log.length||a.stream?html:empty}${stream}${approval}</div>${a.error?`<p class="agent-error" role="alert">${esc(a.error)}</p>`:''}<div class="agent-composer-wrap">${picker}${attachPicker}<div class="agent-attachments">${attached}</div><form class="agent-composer" data-extra-form="agent"><textarea name="message" rows="1" data-extra-field="agent-draft" aria-label="Сообщение агенту" placeholder="Спросите или поручите что-нибудь…  / — команды" maxlength="${agentLimit}" ${locked?'disabled':''}>${esc(a.draft)}</textarea><div class="agent-composer-bar"><button class="icon-button" type="button" data-extra="agent-attach-toggle" aria-label="Прикрепить файлы KNFS" title="Прикрепить файлы" aria-expanded="${a.attachOpen}" ${a.busy?'disabled':''}>${icon('plus')}</button><button type="button" class="agent-model-button ${a.pickerOpen?'open':''}" data-extra="agent-picker-toggle" aria-expanded="${a.pickerOpen}" title="Выбрать модель" ${cfg?'':'disabled'}><span>${esc(modelLabel)}</span>${icon('chevron')}</button><span class="agent-count">${a.draft.length?a.draft.length+'/'+agentLimit:''}</span>${send}</div></form></div></section></div>`;
}
export function renderExtra(id) {return ({tasks:renderTasks,focus:renderFocus,windows:renderWindows,paint:renderPaint,agent:renderAgent})[id]?.();}
async function bridge(path,options={}) {
  const res=await fetch('/bridge/'+path,{...options,headers:{'Content-Type':'application/json','X-Karrenta-Token':bridgeToken,...options.headers},signal:AbortSignal.timeout(10000)});
  const data=await res.json();if(!res.ok)throw new Error(data.error||'Не удалось подключиться');return data;
}
async function loadBridge() {ui.windows.status=await bridge('status');ui.windows.files=(await bridge('files?path='+encodeURIComponent(ui.windows.path||''))).files;}
const changed=()=>{api.persist();api.refresh('tasks');api.widgets?.();};
export async function extraClick(action,key,root) {
  if(action==='tasks-filter'){ui.tasks=key;api.refresh('tasks');}
  if(action.startsWith('task-')){
    const t=api.state.tasks.find(t=>t.id===key);if(!t)return;
    if(action==='task-toggle')t.done=!t.done;
    if(action==='task-priority')t.priority=!t.priority;
    if(action==='task-remove') {api.state.tasks=api.state.tasks.filter(t=>t.id!==key);const f=api.fs.importFile({name:t.title.replace(/[\/\\]/g,'_').slice(0,80)+'.txt',content:t.title+'\n'+(t.due||''),type:'text'},'docs');api.fs.trash(f.id);api.refresh('trash');}
    changed();
  }
  if(action.startsWith('focus-')) {
    const f=api.state.focus;
    if(action==='focus-preset'){f.mode=key;f.duration=(key==='long'?50:key==='break'?5:25)*60;f.remaining=f.duration;f.endAt=null;}
    if(action==='focus-toggle'){if(f.endAt){f.remaining=remaining();f.endAt=null;}else{if(!f.remaining)f.remaining=f.duration;f.endAt=Date.now()+f.remaining*1000;}}
    if(action==='focus-reset'){f.remaining=f.duration;f.endAt=null;}
    api.persist();api.refresh('focus');api.widgets?.();
  }
  if(action.startsWith('bridge-')) {
    const w=ui.windows;w.error='';
    try {
      if(action==='bridge-connect'){w.busy=true;api.refresh('windows');const session=await (await fetch('/bridge/session',{signal:AbortSignal.timeout(5000)})).json();bridgeToken=session.token;await loadBridge();w.connected=true;}
      if(action==='bridge-refresh')await loadBridge();
      if(action==='bridge-nav'){const old=w.path;w.path=key;try{await loadBridge();}catch(error){w.path=old;throw error;}}
      if(action==='bridge-native-folder')await bridge('open-folder',{method:'POST',body:JSON.stringify({path:w.path||''})});
      if(action==='bridge-native-file')await bridge('open-file',{method:'POST',body:JSON.stringify({path:key})});
      if(action==='bridge-disconnect'){bridgeToken='';Object.assign(w,{connected:false,status:null,files:[],clipboard:''});}
      if(action==='bridge-open'){await bridge('open',{method:'POST',body:JSON.stringify({app:key})});api.toast('Приложение открыто в Windows');}
      if(action==='bridge-paste')w.clipboard=(await bridge('clipboard')).text;
      if(action==='bridge-copy'){await bridge('clipboard',{method:'POST',body:JSON.stringify({text:w.clipboard})});api.toast('Текст скопирован в Windows');}
      if(action==='bridge-import'){
        const f=await bridge('file?name='+encodeURIComponent(key));
        api.fs.importFile({name:f.name,type:f.type.startsWith('image/')?'image':'text',...(f.type.startsWith('image/')?{src:`data:${f.type};base64,${f.content}`}:{content:f.content})},'downloads');api.refresh('files');api.refresh('gallery');api.toast('Файл добавлен в Загрузки KNFS');
      }
    }catch(error){w.error=error.name==='TimeoutError'?'Сервер не отвечает. Запустите Start-Karrenta.cmd.':error.message;}
    finally{w.busy=false;api.refresh('windows');}
  }
  if(action.startsWith('agent-'))agentAction(action,key);
  if(action==='paint-color'){ui.paint.color=key;api.refresh('paint');}
  if(action==='paint-undo'){if(ui.paint.history.length){paintImage=ui.paint.history.pop();api.refresh('paint');}}
  if(action==='paint-clear'){const canvas=root.querySelector('canvas');ui.paint.history.push(canvas.toDataURL());paintImage=null;api.refresh('paint');}
  if(action==='paint-save'){
    const src=paintImage||root.querySelector('canvas').toDataURL('image/png');const name='Эскиз '+new Date().toLocaleTimeString('ru-RU')+'.png';
    api.fs.importFile({name,type:'image',src},'pictures');api.refresh('gallery');api.refresh('files');api.toast('Эскиз сохранён в галерею');
  }
}
export async function extraSubmit(form,element) {
  const data=new FormData(element);
  if(form==='agent'){agentSend(String(data.get('message')||'').trim());return;}
  if(form==='task'){const title=String(data.get('title')).trim();if(!title)return;api.state.tasks.unshift({id:crypto.randomUUID(),title,due:String(data.get('due')||''),priority:data.has('priority'),done:false});changed();}
  if(form==='bridge-mkdir'){
    try{const name=String(data.get('name')||'').trim();if(/[\/\\]/.test(name)||!name)throw new Error('Укажите имя папки без разделителей');await bridge('folder',{method:'POST',body:JSON.stringify({path:[ui.windows.path,name].filter(Boolean).join('/')})});await loadBridge();api.refresh('windows');}catch(e){ui.windows.error=e.message;api.refresh('windows');}return;
  }
  if(form==='bridge-export'){
    try{
      const file=api.fs.get(String(data.get('file')));let content=file.content,encoding;
      if(file.type==='image'){
        let src=file.src;if(!src.startsWith('data:')){const blob=await(await fetch(src)).blob();src=await new Promise((yes,no)=>{const r=new FileReader();r.onload=()=>yes(r.result);r.onerror=no;r.readAsDataURL(blob);});}
        content=src.split(',')[1];encoding='base64';
      }
      let name=file.name.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,130);if(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name))name='Файл-'+name;
      const result=await bridge('export',{method:'POST',body:JSON.stringify({name:[ui.windows.path,name].filter(Boolean).join('/'),content,encoding})});await loadBridge();api.toast('Отправлено в Windows: '+result.name);
    }catch(e){ui.windows.error=e.message;}api.refresh('windows');
  }
}
export function extraInput(field,value) {if(field==='clipboard')ui.windows.clipboard=value;if(field==='paint-color')ui.paint.color=value;if(field==='paint-size')ui.paint.size=Number(value);if(field==='agent-draft')ui.agent.draft=value;}
export function bindExtra(id,root) {
  if(id==='agent'){
    const log=root.querySelector('.agent-log');if(log)log.scrollTop=agentChat().log.length?log.scrollHeight:0;
    const area=root.querySelector('.agent-composer textarea');
    if(area){agentGrow(area);area.oninput=()=>agentGrow(area);area.onkeydown=e=>{if(prefs().enterSend&&e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();area.form?.requestSubmit();}};if(!ui.agent.busy&&!ui.agent.pickerOpen&&!root.contains(document.activeElement))autoFocus(area);}
    const search=root.querySelector('.agent-picker .agent-model-search');
    if(search){
      if(document.activeElement!==search)autoFocus(search);
      search.oninput=()=>{const q=search.value.trim().toLowerCase();root.querySelectorAll('.agent-picker-item').forEach(item=>{item.hidden=Boolean(q)&&!item.dataset.search.includes(q);});root.querySelectorAll('.agent-picker-group').forEach(group=>{group.hidden=![...group.querySelectorAll('.agent-picker-item')].some(item=>!item.hidden);});};
      search.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();agentAction('agent-picker-close');}};
    }
    return;
  }
  if(id!=='paint')return;
  const canvas=root.querySelector('canvas'),ctx=canvas.getContext('2d');
  ctx.fillStyle='#fcfbf4';ctx.fillRect(0,0,canvas.width,canvas.height);
  if(paintImage){const image=new Image();image.onload=()=>{if(canvas.isConnected)ctx.drawImage(image,0,0);};image.src=paintImage;}
  const point=e=>{const r=canvas.getBoundingClientRect();return [(e.clientX-r.left)*canvas.width/r.width,(e.clientY-r.top)*canvas.height/r.height];};
  canvas.onpointerdown=e=>{if(e.button!==0)return;e.preventDefault();ui.paint.history.push(canvas.toDataURL());if(ui.paint.history.length>12)ui.paint.history.shift();ui.paint.drawing=true;canvas.setPointerCapture(e.pointerId);ctx.strokeStyle=ui.paint.color;ctx.lineWidth=ui.paint.size;ctx.lineCap='round';ctx.lineJoin='round';ctx.beginPath();const [x,y]=point(e);ctx.moveTo(x,y);ctx.lineTo(x+.01,y+.01);ctx.stroke();};
  canvas.onpointermove=e=>{if(!ui.paint.drawing)return;ctx.lineTo(...point(e));ctx.stroke();};
  const finish=()=>{if(ui.paint.drawing){ui.paint.drawing=false;paintImage=canvas.toDataURL();}};
  canvas.onpointerup=finish;canvas.onpointercancel=finish;canvas.onlostpointercapture=finish;
}
