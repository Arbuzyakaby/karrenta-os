import { icon, esc, apps } from './icons.js';
import { focusRemaining, completeFocus } from './focus-clock.js';
import { addEvent, eventsBetween, todayIso } from './calendar.js';
import { release } from './release.js';

let api, ticker;
const ui = {tasks:'all', windows:{connected:false,busy:false,status:null,files:[],error:'',clipboard:'',noteId:null}, paint:{color:'#42684b',size:6,history:[],drawing:false}, agent:{busy:false,error:'',draft:'',showChats:false,loading:false,pickerOpen:false,step:0}};
let bridgeToken = '';
const taskGroups = {all:'Все задачи',today:'На сегодня',done:'Выполненные'};
const clock = seconds => `${String(Math.floor(Math.max(0,seconds)/60)).padStart(2,'0')}:${String(Math.max(0,seconds)%60).padStart(2,'0')}`;
const plansLabel=n=>`${n} ${n%100>=11&&n%100<=14?'задач':n%10===1?'задача':n%10>=2&&n%10<=4?'задачи':'задач'} в планах`;
export function initExtras(value) {
  api=value;
  api.state.tasks ||= [];
  api.state.focus ||= {duration:25*60,remaining:25*60,endAt:null,sessions:0,mode:'focus'};
  api.state.settings.motion ??= true;
  api.state.settings.widgets ??= true;
  if(!ticker) ticker=setInterval(tick,1000);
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
  const today=new Date().toLocaleDateString('en-CA');
  const list=all.filter(t=>ui.tasks==='done'?t.done:!t.done&&(ui.tasks!=='today'||t.due===today)).sort((a,b)=>Number(b.priority)-Number(a.priority));
  const done=all.filter(t=>t.done).length;
  return `<div class="tasks-layout extra-page"><header class="extra-heading"><div><span class="section-kicker">Маленькие шаги</span><h1>Мои планы</h1><p>${all.length?`${done} из ${all.length} выполнено`:'Освободите голову для новых идей.'}</p></div><span class="task-completion">${all.length?Math.round(done/all.length*100):0}<small>%</small></span></header><div class="segmented" aria-label="Фильтр задач">${Object.entries(taskGroups).map(([key,label])=>`<button data-extra="tasks-filter" data-id="${key}" class="${ui.tasks===key?'selected':''}">${label}</button>`).join('')}</div><form class="task-create" data-extra-form="task"><input name="title" placeholder="Что хочется сделать?" aria-label="Новая задача" maxlength="180" required><div><input type="date" name="due" aria-label="Дата задачи"><label><input type="checkbox" name="priority"> Важное</label><button class="primary-button" aria-label="Добавить задачу">${icon('plus')}</button></div></form><div class="task-list">${list.length?list.map(t=>`<article class="task-row ${t.done?'done':''}"><button data-extra="task-toggle" data-id="${esc(t.id)}" role="checkbox" aria-checked="${t.done}" aria-label="${t.done?'Вернуть в планы':'Завершить'} ${esc(t.title)}" class="task-check">${t.done?icon('check'):''}</button><div><b>${esc(t.title)}</b><small>${t.priority?'Важное':''}${t.priority&&t.due?' · ':''}${t.due?esc(new Date(t.due+'T12:00:00').toLocaleDateString('ru-RU',{day:'numeric',month:'long'})):''}</small></div><button class="icon-button ${t.priority?'starred':''}" data-extra="task-priority" data-id="${esc(t.id)}" aria-label="Важность ${esc(t.title)}">${icon('star')}</button><button class="icon-button" data-extra="task-remove" data-id="${esc(t.id)}" aria-label="Удалить задачу ${esc(t.title)}">${icon('close')}</button></article>`).join(''):`<div class="app-empty">${icon('checklist')}<h2>${ui.tasks==='done'?'Пока без галочек':'Немного свободного места'}</h2><p>${ui.tasks==='done'?'Завершённые задачи появятся здесь.':'Запишите одну задачу. Дальше будет легче.'}</p></div>`}</div><footer class="extra-footer">${icon('save')} Планы сохраняются на этом устройстве</footer></div>`;
}
function renderFocus() {
  const f=api.state.focus;
  return `<div class="focus-layout extra-page"><header class="extra-heading"><div><span class="section-kicker">В своём ритме</span><h1>${f.mode==='break'?'Время отдохнуть':'Одна задача за раз'}</h1><p>Оставьте немного пространства для внимания.</p></div>${icon('leaf')}</header><div class="segmented focus-presets">${[['focus',25,'Фокус'],['long',50,'Глубокая работа'],['break',5,'Перерыв']].map(([id,minutes,name])=>`<button data-extra="focus-preset" data-id="${id}" class="${f.mode===id?'selected':''}">${name}<small>${minutes} мин</small></button>`).join('')}</div><div class="focus-dial" data-focus-progress style="--progress:${(1-remaining()/f.duration)*360}deg"><div><span data-focus-clock>${clock(remaining())}</span><small>${f.endAt?'Можно просто продолжать.':'Выберите одну важную вещь.'}</small></div></div><div class="focus-actions"><button class="icon-button" data-extra="focus-reset" aria-label="Сбросить таймер">${icon('refresh')}</button><button class="primary-button" data-extra="focus-toggle">${icon(f.endAt?'pause':'play')}${f.endAt?'Пауза':remaining()===0?'Ещё одна сессия':'Начать'}</button></div><p class="focus-stats">${icon('sun')} ${f.sessions} сессий завершено</p><p class="settings-help">Таймер продолжает идти, когда окно свёрнуто. Уведомление появится в KarrentaOS.</p></div>`;
}
function renderWindows() {
  const w=ui.windows, local=location.hostname==='127.0.0.1'||location.hostname==='localhost';
  if(!local)return `<div class="extra-page windows-layout"><div class="bridge-hero"><span class="windows-mark">${icon('windows')}</span><h1>Два мира. Один рабочий стол.</h1><p>Открывайте приложения Windows, переносите заметки в настоящую папку и работайте с буфером обмена.</p></div><div class="bridge-setup"><h2>Запустите локальную KarrentaOS</h2><ol><li>Скачайте пакет и распакуйте его.</li><li>Установите Node.js с официального сайта, если его ещё нет.</li><li>Запустите Start-Karrenta.cmd и нажмите «Подключить Windows».</li></ol><div class="bridge-buttons"><a class="primary-button" href="./karrenta-windows.zip" download>${icon('download')}Скачать для Windows</a><a class="soft-button" href="http://127.0.0.1:4173/" target="_blank" rel="noopener">${icon('external')}Открыть локальную ОС</a></div><p class="settings-help">Подключение работает на вашем компьютере. Общая папка создаётся рядом с локальной KarrentaOS.</p></div></div>`;
  if(!w.connected)return `<div class="extra-page windows-layout"><div class="bridge-hero"><span class="windows-mark">${icon('windows')}</span><span class="bridge-badge">Локальное подключение</span><h1>Ваш компьютер.<br>В вашем пространстве.</h1><p>Запуск приложений Windows, обмен текстом и общая папка для настоящих файлов.</p><button class="primary-button" data-extra="bridge-connect" ${w.busy?'disabled':''}>${icon('link')}${w.busy?'Подключение…':'Подключить Windows'}</button>${w.error?`<p class="inline-error" role="alert">${esc(w.error)}</p>`:''}</div><div class="bridge-features"><span>${icon('folder')}Общая папка</span><span>${icon('clipboard')}Буфер обмена</span><span>${icon('desktop')}Приложения</span></div><p class="settings-help">После подключения действия выполняются только по нажатию. Файлы доступны в папке Karrenta Shared.</p></div>`;
  const s=w.status;
  return `<div class="extra-page windows-layout connected"><header class="extra-heading"><div><span class="bridge-badge">${icon('check')} Windows подключена</span><h1>Рядом с Windows</h1><p>Всё нужное — по одному нажатию.</p></div><button class="icon-button" data-extra="bridge-refresh" aria-label="Обновить данные Windows">${icon('refresh')}</button></header><div class="native-apps">${[['notepad','note','Блокнот'],['calculator','calc','Калькулятор'],['explorer','folder','Общая папка'],['settings','settings','Параметры']].map(([id,ico,name])=>`<button data-extra="bridge-open" data-id="${id}" ${s.platform!=='win32'?'disabled':''}><span>${icon(ico)}</span>${name}${icon('external')}</button>`).join('')}</div><section class="bridge-section"><h2>${icon('folder')} Общая папка</h2><p class="bridge-path">${esc(s.sharedFolder)}</p><form class="bridge-export" data-extra-form="bridge-export"><label>Отправить заметку<select name="note" aria-label="Заметка для Windows">${api.state.notes.map(n=>`<option value="${esc(n.id)}" ${n.id===w.noteId?'selected':''}>${esc(n.title||'Без названия')}</option>`).join('')}</select></label><button class="soft-button" ${!api.state.notes.length?'disabled':''}>${icon('upload')}В Windows</button></form><div class="shared-files">${w.files.length?w.files.map(f=>`<div>${icon(f.type.startsWith('image/')?'photo':'file')}<span>${esc(f.name)}<small>${Math.ceil(f.size/1024)} КБ</small></span><button class="soft-button" data-extra="bridge-import" data-id="${esc(f.name)}">В KarrentaOS</button></div>`).join(''):'<p class="settings-help">Папка пока пуста. Отправьте заметку или положите сюда текст и изображения через Проводник.</p>'}</div></section><section class="bridge-section"><h2>${icon('clipboard')} Буфер обмена Windows</h2><textarea data-extra-field="clipboard" aria-label="Текст буфера обмена Windows" placeholder="Введите текст или вставьте его из Windows" maxlength="100000">${esc(w.clipboard)}</textarea><div class="bridge-buttons"><button class="soft-button" data-extra="bridge-paste">${icon('download')}Прочитать из Windows</button><button class="soft-button" data-extra="bridge-copy">${icon('upload')}Скопировать в Windows</button></div></section><div class="system-readout"><span>${s.cpus} потоков CPU</span><span>${(s.freeMemory/2**30).toFixed(1)} / ${(s.totalMemory/2**30).toFixed(1)} ГБ свободно</span><span>Windows ${esc(s.release)}</span></div>${w.error?`<p class="inline-error" role="alert">${esc(w.error)}</p>`:''}<button class="text-button" data-extra="bridge-disconnect">Отключиться</button></div>`;
}
let paintImage=null;
function renderPaint() {
  const p=ui.paint;
  return `<div class="paint-layout"><div class="paint-toolbar"><div class="paint-colors">${['#42684b','#9ab08b','#d2b079','#c67f6a','#788ba5','#393d3a','#ffffff'].map(color=>`<button data-extra="paint-color" data-id="${color}" style="--swatch:${color}" class="${p.color===color?'selected':''}" aria-label="Цвет ${color}"></button>`).join('')}<input type="color" aria-label="Свой цвет" value="${p.color}" data-extra-field="paint-color"></div><label class="brush-size">Кисть <input type="range" min="1" max="36" value="${p.size}" data-extra-field="paint-size" aria-label="Размер кисти"></label></div><div class="paint-stage"><canvas width="1200" height="800" aria-label="Холст для рисования" tabindex="0"></canvas></div><footer class="paint-footer"><span>Альбом <small>1200 × 800</small></span><div><button class="icon-button" data-extra="paint-undo" aria-label="Отменить штрих">${icon('back')}</button><button class="icon-button" data-extra="paint-clear" aria-label="Очистить холст">${icon('trash')}</button><button class="soft-button" data-extra="paint-save">${icon('save')}В галерею</button></div></footer></div>`;
}
const agentApps=['files','browser','notes','gallery','music','calendar','calculator','terminal','settings','trash','tasks','focus','paint','windows','about'];
const agentSuggestions=['Какое сегодня число?','Посчитай 12 × (3 + 4)','Создай заметку «Идеи на неделю»','Добавь задачу: позвонить маме','Запусти фокус на 25 минут'];
const agentLabels={open_app:'Открыто',calc_type:'Калькулятор',calc_evaluate:'Калькулятор',note_list:'Заметки',note_search:'Поиск заметок',note_read:'Заметка прочитана',note_create:'Заметка создана',note_write:'Заметка обновлена',task_list:'Задачи',task_add:'Задача добавлена',task_complete:'Задача выполнена',focus_start:'Фокус',terminal_run:'Терминал',calendar_list:'Календарь',calendar_add:'Событие добавлено',system_status:'Система'};
const agentTerminalCommands=['help','ls','cd','pwd','cat','head','grep','wc','touch','mkdir','write','cp','mv','run','echo','calc','date','whoami'];
const agentLimit=8000;
const agentMaxRounds=25;
let agentConfig=null, agentAbort=null;
const agentText=(value,max)=>String(value??'').slice(0,max);
const agentSave=()=>api.persist();
const agentTrim=history=>{while(history.length>30||(history.length&&history[0].role!=='user'))history.shift();return history;};
function parseArgs(text){try{const value=JSON.parse(text||'{}');return value&&typeof value==='object'?value:{};}catch{return {};}}
function agentStore(){api.state.agent||={chats:[],active:'',model:''};return api.state.agent;}
function newAgentChat(){const s=agentStore();const chat={id:crypto.randomUUID(),title:'Новый чат',updated:Date.now(),log:[],history:[]};s.chats.unshift(chat);s.chats=s.chats.slice(0,30);s.active=chat.id;return chat;}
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
  finally{ui.agent.loading=false;api.refresh('agent');}
}
async function agentTool(name,args) {
  if(name==='open_app'){if(!agentApps.includes(args.app))throw new Error('Нет такого приложения');api.open(args.app);return {label:apps[args.app].title,result:{opened:args.app}};}
  if(name==='calc_type'){api.open('calculator');api.calculator.type(agentText(args.expression,80));api.refresh('calculator');const state=api.calculator.state();return {label:state.expression||'пусто',result:state};}
  if(name==='calc_evaluate'){api.open('calculator');api.calculator.evaluate();api.refresh('calculator');const state=api.calculator.state();return {label:state.result,result:state};}
  if(name==='note_list')return {label:`${api.state.notes.length} шт.`,result:api.state.notes.slice(0,30).map(n=>({id:n.id,title:n.title,preview:(n.body||'').slice(0,120)}))};
  if(name==='note_search'){const query=agentText(args.query,120).trim().toLowerCase();if(!query)throw new Error('Пустой запрос');const found=api.state.notes.filter(n=>`${n.title} ${n.body||''}`.toLowerCase().includes(query)).slice(0,10);return {label:`найдено ${found.length}`,result:found.map(n=>({id:n.id,title:n.title,preview:(n.body||'').slice(0,120)}))};}
  if(name==='note_read'){const note=api.state.notes.find(n=>n.id===args.id);if(!note)throw new Error('Заметка не найдена');return {label:note.title,result:{id:note.id,title:note.title,body:(note.body||'').slice(0,6000)}};}
  if(name==='note_create'){const note={id:crypto.randomUUID(),title:agentText(args.title,120).trim()||'Заметка',body:agentText(args.body,4000),updated:Date.now()};api.state.notes.unshift(note);api.selectNote(note.id);api.persist();api.open('notes');api.refresh('notes');return {label:note.title,result:{id:note.id,title:note.title}};}
  if(name==='note_write'){const note=api.state.notes.find(n=>n.id===args.id);if(!note)throw new Error('Заметка не найдена');const text=agentText(args.text,4000);const body=args.mode==='append'&&note.body?`${note.body}\n${text}`:text;note.body=body.slice(0,20000);note.updated=Date.now();const file=note.fileId&&api.state.files.find(f=>f.id===note.fileId);if(file)file.content=note.body;api.selectNote(note.id);api.persist();api.open('notes');api.refresh('notes');return {label:note.title,result:{id:note.id,length:note.body.length}};}
  if(name==='task_list')return {label:'невыполненные',result:api.state.tasks.filter(t=>!t.done).slice(0,30).map(t=>({id:t.id,title:t.title,due:t.due,priority:t.priority}))};
  if(name==='task_add'){const title=agentText(args.title,200).trim();if(!title)throw new Error('Пустая задача');const due=/^\d{4}-\d{2}-\d{2}$/.test(args.due||'')?args.due:'';const task={id:crypto.randomUUID(),title,due,priority:args.priority===true,done:false};api.state.tasks.unshift(task);api.persist();api.open('tasks');api.refresh('tasks');api.widgets?.();return {label:title,result:{id:task.id,title}};}
  if(name==='task_complete'){const task=api.state.tasks.find(t=>t.id===args.id);if(!task)throw new Error('Задача не найдена');task.done=true;api.persist();api.open('tasks');api.refresh('tasks');api.widgets?.();return {label:task.title,result:{id:task.id,done:true}};}
  if(name==='focus_start'){const minutes=Number(args.minutes);if(![5,25,50].includes(minutes))throw new Error('Фокус бывает на 5, 25 или 50 минут');const f=api.state.focus;f.mode=minutes===5?'break':minutes===50?'long':'focus';f.duration=minutes*60;f.remaining=f.duration;f.endAt=Date.now()+f.duration*1000;api.persist();api.open('focus');api.refresh('focus');api.widgets?.();return {label:`${minutes} мин`,result:{started:true,minutes}};}
  if(name==='calendar_list'){
    const day=/^\d{4}-\d{2}-\d{2}$/;
    const from=day.test(args.from||'')?args.from:todayIso(), to=day.test(args.to||'')?args.to:from;
    const events=eventsBetween(api,from,to).slice(0,50).map(e=>({id:e.id,date:e.date,time:e.time,title:e.title}));
    return {label:`${events.length} шт.`,result:events};
  }
  if(name==='calendar_add'){
    const event=addEvent(api,{date:args.date,time:args.time||'',title:agentText(args.title,200)});
    api.open('calendar');
    return {label:`${event.date} ${event.time} ${event.title}`.trim(),result:{id:event.id}};
  }
  if(name==='system_status'){
    const today=todayIso();
    return {label:'данные',result:{now:new Date().toLocaleString('ru-RU'),timezone:Intl.DateTimeFormat().resolvedOptions().timeZone,version:release.version,notes:api.state.notes.length,openTasks:api.state.tasks.filter(t=>!t.done).length,eventsToday:eventsBetween(api,today,today).length}};
  }
  if(name==='terminal_run'){
    const command=agentText(args.command,300).trim();
    const word=command.split(/\s+/)[0]?.toLowerCase()||'';
    if(!agentTerminalCommands.includes(word))throw new Error(word?`Команда «${word}» агенту недоступна`:'Пустая команда');
    api.open('terminal');
    const output=(await api.terminal.run(command))||'';
    return {label:command.slice(0,60),result:{command,output:output.slice(0,4000)}};
  }
  throw new Error('Неизвестный инструмент');
}
async function agentRequest(history) {
  const s=agentStore();
  const signal=AbortSignal.any?AbortSignal.any([agentAbort.signal,AbortSignal.timeout(65000)]):agentAbort.signal;
  const res=await fetch('/agent/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({messages:history,model:s.model||agentConfig?.defaultModel,now:new Date().toISOString(),timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone}),signal});
  const data=await res.json();if(!res.ok)throw new Error(data.error||'Агент не ответил');return data;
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
async function agentSend(text) {
  const a=ui.agent, chat=agentChat();
  if(!text||a.busy)return;
  if(!agentConfig?.configured){a.error='Ключ OpenRouter не задан: добавьте OPENROUTER_API_KEY в .env и перезапустите сервер.';api.refresh('agent');return;}
  chat.log.push({role:'user',text,at:Date.now()});chat.history.push({role:'user',content:text});
  if(chat.title==='Новый чат')chat.title=text.slice(0,48);
  chat.updated=Date.now();
  a.busy=true;a.error='';a.draft='';a.step=0;agentAbort=new AbortController();api.refresh('agent');
  try{
    for(let round=0;round<agentMaxRounds;round++){
      a.step=round+1;
      const reply=await agentRequest(agentTrim(chat.history));
      const said=reply.reply||'';
      if(said)chat.log.push({role:'assistant',text:said,at:Date.now()});
      if(!reply.tool_calls?.length){chat.history.push({role:'assistant',content:said||'(пустой ответ)'});return;}
      chat.history.push({role:'assistant',content:said,tool_calls:reply.tool_calls});
      for(const call of reply.tool_calls){
        let outcome;
        try{
          const {label,result}=await agentTool(call.function.name,parseArgs(call.function.arguments));
          outcome={ok:true,result};
          chat.log.push({role:'action',ok:true,text:`${agentLabels[call.function.name]}: ${label}`});
        }catch(error){outcome={ok:false,error:error.message};chat.log.push({role:'action',ok:false,text:`Не получилось: ${error.message}`});}
        chat.history.push({role:'tool',tool_call_id:call.id,content:JSON.stringify(outcome)});
      }
      if(reply.dropped){
        chat.log.push({role:'note',text:`Модель запросила больше ${agentMaxCalls} действий за раз: ${reply.dropped} пропущено.`});
        chat.history.push({role:'user',content:`Системная заметка: ${reply.dropped} вызовов инструментов не выполнены из-за лимита. Повтори их, если они ещё нужны.`});
      }
      api.refresh('agent');
    }
    chat.log.push({role:'note',text:`Агент выполнил ${agentMaxRounds} шагов подряд и остановился, чтобы не уйти в цикл. Прогресс сохранён.`,more:true});
  }catch(error){
    agentCloseOpenCalls(chat);
    if(error.name==='AbortError')chat.log.push({role:'note',text:'Остановлено. Прогресс сохранён: напишите «продолжай», чтобы вернуться к задаче.',more:true});
    else chat.log.push({role:'note',text:`Ошибка: ${error.name==='TimeoutError'?'агент отвечает слишком долго':error.message}. Прогресс сохранён.`,more:true});
  }
  finally{a.busy=false;a.step=0;agentAbort=null;chat.updated=Date.now();agentSave();api.refresh('agent');}
}
function agentRetry() {
  const chat=agentChat(), i=chat.log.map(m=>m.role).lastIndexOf('user');
  if(i<0||ui.agent.busy)return;
  const text=chat.log[i].text, j=chat.history.map(m=>m.role).lastIndexOf('user');
  chat.log=chat.log.slice(0,i);chat.history=j>=0?chat.history.slice(0,j):[];
  agentSend(text);
}
function agentAction(action,key) {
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
  if(action==='agent-clear'){const chat=agentChat();Object.assign(chat,{title:'Новый чат',log:[],history:[]});}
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
  const a=ui.agent, s=agentStore(), chat=agentChat(), cfg=agentConfig;
  if(!cfg&&!a.loading)loadAgentConfig();
  const selected=s.model||cfg?.defaultModel;
  const current=cfg?.models?.find(m=>m.id===selected);
  const chats=s.chats.map(c=>`<div class="agent-chat-row ${c.id===chat.id?'selected':''}"><button type="button" data-extra="agent-open-chat" data-id="${esc(c.id)}"><b>${esc(c.title)}</b><small>${esc(new Date(c.updated).toLocaleDateString('ru-RU',{day:'numeric',month:'short'}))}</small></button><button type="button" class="agent-chat-delete" data-extra="agent-delete-chat" data-id="${esc(c.id)}" aria-label="Удалить чат">×</button></div>`).join('');
  const lastUser=chat.log.map(m=>m.role).lastIndexOf('user');
  const items=chat.log.map((m,i)=>{
    if(m.role==='action')return `<div class="agent-action ${m.ok?'':'failed'}">${esc(m.text)}</div>`;
    if(m.role==='note')return `<p class="agent-note">${esc(m.text)}</p>${m.more&&i===chat.log.length-1&&!a.busy?'<button type="button" class="agent-tool agent-continue" data-extra="agent-suggest" data-id="Продолжай с того места, где остановился.">Продолжить</button>':''}`;
    if(m.role==='user')return `<div class="agent-message user"><span class="agent-who">Вы</span><div class="agent-body"><p>${esc(m.text)}</p></div></div>`;
    const retry=i===chat.log.length-1&&i>lastUser&&!a.busy?`<button type="button" class="agent-tool" data-extra="agent-retry">Ответить заново</button>`:'';
    return `<div class="agent-message assistant"><span class="agent-who">Агент</span><div class="agent-body">${agentMarkdown(m.text)}</div><div class="agent-tools"><button type="button" class="agent-tool" data-extra="agent-copy" data-id="${i}">Копировать</button>${retry}</div></div>`;
  }).join('');
  const empty=`<div class="agent-empty"><p>Спросите что-нибудь или попросите сделать: посчитать, написать заметку, добавить задачу, запустить фокус.</p><div class="agent-suggestions">${agentSuggestions.map(text=>`<button class="agent-chip" type="button" data-extra="agent-suggest" data-id="${esc(text)}">${esc(text)}</button>`).join('')}</div></div>`;
  const banner=cfg&&!cfg.configured?'<div class="agent-banner">Ключ OpenRouter не задан. Добавьте OPENROUTER_API_KEY в файл .env в папке проекта и перезапустите сервер.</div>':'';
  const thinking=a.busy?`<div class="agent-thinking"><i></i><i></i><i></i><span>Агент работает${a.step?` · шаг ${a.step} из ${agentMaxRounds}`:''}</span></div>`:'';
  const locked=a.busy||(cfg&&!cfg.configured);
  const send=a.busy?'<button class="agent-send stop" type="button" data-extra="agent-stop">Стоп</button>':`<button class="agent-send" type="submit" ${locked?'disabled':''}>Отправить</button>`;
  const picker=a.pickerOpen&&cfg?.models?.length?renderAgentPicker(selected):'';
  const modelLabel=current?.label||(cfg?'Выбрать модель':'Загрузка моделей…');
  return `<div class="agent-app ${a.showChats?'with-chats':''}">${a.showChats?`<aside class="agent-sidebar"><button class="agent-new" type="button" data-extra="agent-new">+ Новый чат</button><div class="agent-chat-list">${chats}</div></aside>`:''}<section class="agent-main"><header class="agent-top"><button class="icon-button" type="button" data-extra="agent-toggle-chats" aria-label="Список чатов">${icon('list')}</button><div class="agent-title"><b>${esc(chat.title)}</b><small>${a.busy?'Выполняю…':'Агент KarrentaOS'}</small></div><button class="icon-button" type="button" data-extra="agent-clear" aria-label="Очистить чат">${icon('refresh')}</button></header>${banner}<div class="agent-log" aria-live="polite">${chat.log.length?items:empty}${thinking}</div>${a.error?`<p class="agent-error" role="alert">${esc(a.error)}</p>`:''}<div class="agent-composer-wrap">${picker}<form class="agent-composer" data-extra-form="agent"><textarea name="message" rows="1" data-extra-field="agent-draft" aria-label="Сообщение агенту" placeholder="Напишите сообщение… Enter — отправить, Shift+Enter — новая строка" maxlength="${agentLimit}" ${locked?'disabled':''}>${esc(a.draft)}</textarea><div class="agent-composer-bar"><button type="button" class="agent-model-button ${a.pickerOpen?'open':''}" data-extra="agent-picker-toggle" aria-expanded="${a.pickerOpen}" title="Выбрать модель" ${cfg?'':'disabled'}><span>${esc(modelLabel)}</span>${icon('chevron')}</button><span class="agent-count">${a.draft.length}/${agentLimit}</span>${send}</div></form></div></section></div>`;
}
export function renderExtra(id) {return ({tasks:renderTasks,focus:renderFocus,windows:renderWindows,paint:renderPaint,agent:renderAgent})[id]?.();}
async function bridge(path,options={}) {
  const res=await fetch('/bridge/'+path,{...options,headers:{'Content-Type':'application/json','X-Karrenta-Token':bridgeToken,...options.headers},signal:AbortSignal.timeout(10000)});
  const data=await res.json();if(!res.ok)throw new Error(data.error||'Не удалось подключиться');return data;
}
async function loadBridge() {ui.windows.status=await bridge('status');ui.windows.files=(await bridge('files')).files;}
const changed=()=>{api.persist();api.refresh('tasks');api.widgets?.();};
export async function extraClick(action,key,root) {
  if(action==='tasks-filter'){ui.tasks=key;api.refresh('tasks');}
  if(action.startsWith('task-')){
    const t=api.state.tasks.find(t=>t.id===key);if(!t)return;
    if(action==='task-toggle')t.done=!t.done;
    if(action==='task-priority')t.priority=!t.priority;
    if(action==='task-remove') {api.state.tasks=api.state.tasks.filter(t=>t.id!==key);api.state.files.push({id:crypto.randomUUID(),name:t.title.slice(0,80)+'.txt',content:t.title+'\n'+(t.due||''),parent:'docs',type:'text',deleted:true});api.refresh('trash');}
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
      if(action==='bridge-disconnect'){bridgeToken='';Object.assign(w,{connected:false,status:null,files:[],clipboard:''});}
      if(action==='bridge-open'){await bridge('open',{method:'POST',body:JSON.stringify({app:key})});api.toast('Приложение открыто в Windows');}
      if(action==='bridge-paste')w.clipboard=(await bridge('clipboard')).text;
      if(action==='bridge-copy'){await bridge('clipboard',{method:'POST',body:JSON.stringify({text:w.clipboard})});api.toast('Текст скопирован в Windows');}
      if(action==='bridge-import'){
        const f=await bridge('file?name='+encodeURIComponent(key));
        api.state.files.push({id:crypto.randomUUID(),name:f.name,parent:'downloads',type:f.type.startsWith('image/')?'image':'text',...(f.type.startsWith('image/')?{src:`data:${f.type};base64,${f.content}`}:{content:f.content})});api.persist();api.refresh('files');api.refresh('gallery');api.toast('Файл добавлен в Загрузки KarrentaOS');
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
    api.state.files.push({id:crypto.randomUUID(),name,parent:'pictures',type:'image',src});api.persist();api.refresh('gallery');api.refresh('files');api.toast('Эскиз сохранён в галерею');
  }
}
export async function extraSubmit(form,element) {
  const data=new FormData(element);
  if(form==='agent'){agentSend(String(data.get('message')||'').trim());return;}
  if(form==='task'){const title=String(data.get('title')).trim();if(!title)return;api.state.tasks.unshift({id:crypto.randomUUID(),title,due:String(data.get('due')||''),priority:data.has('priority'),done:false});changed();}
  if(form==='bridge-export'){
    const note=api.state.notes.find(n=>n.id===data.get('note'));if(!note)return;
    try{let name=(note.title||'Заметка').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,90)+'.txt';if(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])\./i.test(name))name='Заметка-'+name;await bridge('export',{method:'POST',body:JSON.stringify({name,content:note.body})});await loadBridge();api.toast('Заметка сохранена в общей папке Windows');}catch(e){ui.windows.error=e.message;}api.refresh('windows');
  }
}
export function extraInput(field,value) {if(field==='clipboard')ui.windows.clipboard=value;if(field==='paint-color')ui.paint.color=value;if(field==='paint-size')ui.paint.size=Number(value);if(field==='agent-draft')ui.agent.draft=value;}
export function bindExtra(id,root) {
  if(id==='agent'){
    const log=root.querySelector('.agent-log');if(log)log.scrollTop=log.scrollHeight;
    const area=root.querySelector('.agent-composer textarea');
    if(area){agentGrow(area);area.addEventListener('input',()=>agentGrow(area));area.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();area.form?.requestSubmit();}});if(!ui.agent.busy&&!ui.agent.pickerOpen)area.focus();}
    const search=root.querySelector('.agent-picker .agent-model-search');
    if(search){
      search.focus();
      search.addEventListener('input',()=>{const q=search.value.trim().toLowerCase();root.querySelectorAll('.agent-picker-item').forEach(item=>{item.hidden=Boolean(q)&&!item.dataset.search.includes(q);});root.querySelectorAll('.agent-picker-group').forEach(group=>{group.hidden=![...group.querySelectorAll('.agent-picker-item')].some(item=>!item.hidden);});});
      search.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();agentAction('agent-picker-close');}});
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
