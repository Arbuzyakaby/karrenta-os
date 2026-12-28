import { runWorkspaceTool } from './actions.js';
import { api } from '../apps/extras-shared.js';
import { runSystemTool } from './system.js';
import { runDesktopTool } from './desktop-tools.js';
import { agentChat, agentOpen, agentText } from './chat.js';
import { apps } from '../ui/icons.js';
import { todayIso, eventsBetween, addEvent } from '../apps/calendar.js';
import { release } from '../core/release.js';
import { formatDateTimeLocale } from '../core/i18n.js';
import { NOTE_TEMPLATES } from '../apps/notes-engine.js';

const agentApps=['files','browser','notes','gallery','music','calendar','calculator','terminal','settings','trash','tasks','focus','paint','windows','about','games','ide'];
const agentTerminalCommands=['help','ls','cd','pwd','cat','head','tail','grep','find','tree','wc','nl','sort','uniq','rev','tr','base64','json','stat','du','touch','mkdir','write','cp','mv','run','echo','calc','date','whoami','neofetch','sysinfo','alias','env'];
const GAMES_LIST=['hub','snake','tetris','minesweeper','g2048'];
const NOTE_TEMPLATE_MAP={
  meeting:'meeting',
  plan:'dayplan',
  brief:'project',
  checklist:'checklist',
};
const JOURNAL_TEMPLATE={
  id:'journal',
  title:'Дневник дня',
  body:[
    '# Дневник дня',
    '',
    '## Как прошёл день',
    '• ',
    '',
    '## Что получилось хорошо',
    '• ',
    '',
    '## Мысли и наблюдения',
    '❝ ',
    '',
    '## На завтра',
    '☐ ',
    '',
    '#дневник #итоги',
  ].join('\n'),
};

async function rustFetchJson(url, options = {}, offlineMsg = 'Локальный Rust-сервер недоступен. Убедитесь, что KarrentaOS запущена через Rust-сервер.') {
  let res;
  try {
    res = await fetch(url, { cache: 'no-store', ...options });
  } catch {
    throw new Error(offlineMsg);
  }
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  if (!res.ok) {
    throw new Error(data?.error || `${offlineMsg} (HTTP ${res.status})`);
  }
  return data || {};
}

async function ideCall(apiMethod, fallbackFetch, errPrefix = 'Студия кода (IDE на Rust)') {
  try {
    if (typeof apiMethod === 'function') return await apiMethod();
    return await fallbackFetch();
  } catch (err) {
    const msg = err?.message || '';
    if (!msg || /fetch|network|failed/i.test(msg)) {
      throw new Error(`${errPrefix} недоступна. Убедитесь, что локальный Rust-сервер запущен.`);
    }
    throw err;
  }
}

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
  if(name==='note_pin'){
    const note=api.state.notes.find(n=>n.id===args.id&&!n.deleted);
    if(!note)throw new Error('Заметка не найдена');
    note.pinned=Boolean(args.pinned);
    note.updated=Date.now();
    api.persist();
    api.refresh?.('notes');
    return {label:`${note.title} (${note.pinned?'закреплена':'откреплена'})`,result:{id:note.id,title:note.title,pinned:note.pinned}};
  }
  if(name==='note_template'){
    const template=String(args.template||'').trim().toLowerCase();
    if(!['meeting','plan','brief','journal','checklist'].includes(template))throw new Error('Неизвестный шаблон заметки');
    const engineId=NOTE_TEMPLATE_MAP[template];
    const tpl=template==='journal'?JOURNAL_TEMPLATE:(NOTE_TEMPLATES.find(t=>t.id===engineId)||JOURNAL_TEMPLATE);
    const title=agentText(args.title,120).trim()||tpl.title||'Заметка';
    const note=api.fs.createNote(title,tpl.body||'');
    api.selectNote(note.id);
    agentOpen('notes');
    return {label:note.title,result:{id:note.id,template,title:note.title,path:api.fs.path(note.fileId)}};
  }
  if(name==='ide_list_files'){
    const data=await ideCall(api.ide?.listFiles?()=>api.ide.listFiles():null,()=>rustFetchJson('/ide/files',{},'Студия кода на Rust недоступна. Запустите локальный сервер KarrentaOS.'));
    const count=Array.isArray(data?.files)?data.files.length:(Array.isArray(data)?data.length:0);
    return {label:`${count} файлов`,result:data};
  }
  if(name==='ide_read_file'){
    const path=agentText(args.path,500).trim();
    if(!path)throw new Error('Не указан путь к файлу');
    const data=await ideCall(api.ide?.readFile?()=>api.ide.readFile(path):null,()=>rustFetchJson(`/ide/file?path=${encodeURIComponent(path)}`,{},'Студия кода на Rust недоступна. Запустите локальный сервер KarrentaOS.'));
    return {label:path.slice(0,60),result:data};
  }
  if(name==='ide_write_file'){
    const path=agentText(args.path,500).trim();
    if(!path)throw new Error('Не указан путь к файлу');
    const content=agentText(args.content,20000);
    const data=await ideCall(api.ide?.writeFile?()=>api.ide.writeFile(path,content):null,()=>rustFetchJson('/ide/file',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({path,content})},'Студия кода на Rust недоступна. Запустите локальный сервер KarrentaOS.'));
    agentOpen('ide',{path});
    return {label:path.slice(0,60),result:data};
  }
  if(name==='ide_search'){
    const query=agentText(args.query,200).trim();
    if(!query)throw new Error('Пустой поисковый запрос');
    const data=await ideCall(api.ide?.search?()=>api.ide.search(query):null,()=>rustFetchJson(`/ide/search?q=${encodeURIComponent(query)}`,{},'Студия кода на Rust недоступна. Запустите локальный сервер KarrentaOS.'));
    const count=Array.isArray(data?.matches)?data.matches.length:(Array.isArray(data?.results)?data.results.length:0);
    return {label:`найдено ${count}`,result:data};
  }
  if(name==='ide_diagnostics'){
    const path=agentText(args.path,500).trim();
    if(!path)throw new Error('Не указан путь к файлу');
    const data=await ideCall(api.ide?.diagnostics?()=>api.ide.diagnostics(path):null,()=>rustFetchJson(`/ide/diagnostics?path=${encodeURIComponent(path)}`,{},'Студия кода на Rust недоступна. Запустите локальный сервер KarrentaOS.'));
    return {label:path.slice(0,60),result:data};
  }
  if(name==='ide_run'){
    const path=agentText(args.path,500).trim();
    if(!path)throw new Error('Не указан путь к файлу');
    agentOpen('ide',{path});
    const data=await ideCall(api.ide?.run?()=>api.ide.run(path):null,()=>rustFetchJson('/ide/run',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({path})},'Студия кода на Rust недоступна. Запустите локальный сервер KarrentaOS.'));
    return {label:`▶ ${path.slice(0,55)}`,result:data};
  }
  if(name==='browser_search'){
    const query=agentText(args.query,300).trim();
    if(!query)throw new Error('Пустой поисковый запрос');
    const engine=args.engine==='wikipedia'?'wikipedia':'duckduckgo';
    const data=await rustFetchJson(`/browser/search?q=${encodeURIComponent(query)}&engine=${encodeURIComponent(engine)}`,{},'Поисковый движок Браузера на Rust недоступен.');
    const results=(Array.isArray(data.results)?data.results:[]).slice(0,8);
    return {label:`${data.source||engine}: ${results.length}`,result:{query:data.query||query,source:data.source||engine,results}};
  }
  if(name==='browser_read'){
    const url=agentText(args.url,2000).trim();
    if(!/^https?:\/\//i.test(url))throw new Error('Укажите корректный http(s) URL');
    const data=await rustFetchJson(`/browser/reader?url=${encodeURIComponent(url)}`,{},'Движок чтения Браузера на Rust недоступен.');
    const joined=(Array.isArray(data.blocks)?data.blocks:[]).map(b=>typeof b==='string'?b:(b?.text||'')).filter(Boolean).join('\n\n').slice(0,6000);
    return {label:(data.title||url).slice(0,60),result:{url:data.url||url,title:data.title||'',site:data.site||'',description:data.description||'',text:joined}};
  }
  if(name==='games_open'){
    const game=GAMES_LIST.includes(args.game)?args.game:'hub';
    api.open('games',{game});
    const best=api.state.games?.best||{};
    return {label:game,result:{opened:game,best}};
  }
  if(name==='telemetry_snapshot'){
    const data=await rustFetchJson('/system/telemetry',{},'Телеметрия Rust-сервера недоступна.');
    const cur=data.current||{};
    const http=data.http||{};
    const result={
      engine:data.engine||'rust',
      version:data.version||release.version,
      uptimeSeconds:data.uptimeSeconds??cur.uptimeSeconds??0,
      cpuPct:cur.cpuPct??0,
      cpuCores:data.cpuCores??0,
      memUsed:cur.memUsed??0,
      memTotal:cur.memTotal??0,
      memPct:cur.memPct??0,
      serverRssBytes:cur.serverRssBytes??0,
      serverCpuPct:cur.serverCpuPct??0,
      requestsTotal:http.total??cur.requestsTotal??0,
      errorsTotal:http.errors??cur.errorsTotal??0,
      avgLatencyMs:http.avgLatencyMs??cur.avgLatencyMs??0,
      bySubsystem:http.bySubsystem||{},
    };
    return {label:`CPU ${Number(result.cpuPct).toFixed(0)}% · RAM ${Number(result.memPct).toFixed(0)}%`,result};
  }
  if(name==='system_status'){
    const today=todayIso(api.state.settings.clockZone==='local'?Intl.DateTimeFormat().resolvedOptions().timeZone:api.state.settings.clockZone||'Europe/Minsk');
    return {label:'данные',result:{now:formatDateTimeLocale(new Date(), {}, api.state.settings.language),timezone:Intl.DateTimeFormat().resolvedOptions().timeZone,version:release.version,notes:api.state.notes.length,openTasks:api.state.tasks.filter(t=>!t.done).length,eventsToday:eventsBetween(api,today,today).length}};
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
