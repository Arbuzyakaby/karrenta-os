import { fileSummary } from './tools.js';
import { updateEvent, deleteEvent, validDate } from '../apps/calendar.js';
import { agentSettings } from './settings.js';
import { pathRef } from '../core/knfs.js';
export function runWorkspaceTool(api,name,args){
  args={...args};if(args.path!==undefined)args.path=pathRef(args.path);if(args.destination!==undefined)args.destination=pathRef(args.destination);
  const fs=api.fs,summary=f=>fileSummary(fs,f);
  const text=(value,max)=>{if(typeof value!=='string'||value.length>max)throw new Error('Некорректный текст');return value;};
  if(name.startsWith('file_')){
    let result;
    if(name==='file_list')result=fs.list(args.path||'home').map(summary);
    else if(name==='file_search')result=fs.search(text(args.query,200)).slice(0,80).map(summary);
    else if(name==='file_read'){const f=fs.get(args.path),body=fs.read(f.id);const offset=Math.max(0,Math.trunc(Number(args.offset)||0)),limit=Math.max(1,Math.min(6000,Math.trunc(Number(args.limit)||agentSettings(api.state).readChunk)));result={...summary(f),text:body.slice(offset,offset+limit),offset,total:body.length,next:offset+limit<body.length?offset+limit:null};}
    else if(name==='file_write')result=summary(fs.write(args.path,text(args.text,20000),{append:args.append===true}));
    else if(name==='file_mkdir')result=summary(fs.create(args.path,{type:'folder'}));
    else if(name==='file_move')result=summary(fs.move(args.path,args.destination));
    else if(name==='file_copy')result=summary(fs.copy(args.path,args.destination));
    else if(name==='file_trash'){const f=fs.trash(args.path);result={id:f.id,name:f.name,deleted:true};}
    else if(name==='file_restore')result=summary(fs.restore(args.id));
    else if(name==='file_open'){const f=fs.get(args.path);api.openFile(f.id);result=summary(f);}
    else throw new Error('Неизвестный файловый инструмент');
    return {label:Array.isArray(result)?`${result.length} объектов`:result.path||result.name,result};
  }
  if(name==='task_update'){
    const task=api.state.tasks.find(t=>t.id===args.id);if(!task)throw new Error('Задача не найдена');const patch={};
    if(args.title!==undefined){patch.title=text(args.title,200).trim();if(!patch.title)throw new Error('Укажите название');}
    if(args.due!==undefined){if(args.due!==''&&!validDate(args.due))throw new Error('Некорректная дата');patch.due=args.due;}
    for(const key of ['priority','done'])if(args[key]!==undefined){if(typeof args[key]!=='boolean')throw new Error('Некорректное значение');patch[key]=args[key];}
    const before={...task};Object.assign(task,patch);if(api.persist()===false){Object.assign(task,before);throw new Error('Не удалось сохранить задачу');}api.refresh('tasks');api.widgets?.();return {label:task.title,result:{...task}};
  }
  if(name==='calendar_update'){const e=updateEvent(api,args.id,args);return {label:e.title,result:e};}
  if(name==='calendar_delete'){deleteEvent(api,args.id);return {label:'Событие удалено',result:{id:args.id,deleted:true}};}
  return null;
}
