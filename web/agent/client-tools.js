import { runWorkspaceTool } from './actions.js';
import { api } from '../apps/extras-shared.js';
import { runSystemTool } from './system.js';
import { runDesktopTool } from './desktop-tools.js';
import { agentChat, agentOpen, agentText } from './chat.js';
import { apps } from '../ui/icons.js';
import { todayIso, eventsBetween, addEvent } from '../apps/calendar.js';
import { release } from '../core/release.js';

const agentApps=['files','browser','notes','gallery','music','calendar','calculator','terminal','settings','trash','tasks','focus','paint','windows','about'];
const agentTerminalCommands=['help','ls','cd','pwd','cat','head','grep','wc','touch','mkdir','write','cp','mv','run','echo','calc','date','whoami'];
export const agentLimit=8000;
export async function agentTool(name,args) {
  const workspace=runWorkspaceTool(api,name,args);if(workspace)return workspace;
  const desktop=await runDesktopTool(api,name,args);if(desktop)return desktop;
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
