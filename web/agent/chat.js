import { agentSettings, toolCapability, approvalRequired } from './settings.js';
import { api, ui } from '../apps/extras-shared.js';
import { trimAgentHistory } from './history.js';
import { agentSnapshot, agentMemory } from './system.js';
import { agentLabels, paintStream, agentGrow } from './chat-view.js';
import { agentTool } from './client-tools.js';

export const prefs=()=>agentSettings(api.state);
export const agentOpen=(...args)=>{if(prefs().autoOpen)api.open(...args);};
export let agentConfig=null, agentAbort=null;
export const agentText=(value,max)=>String(value??'').slice(0,max);
const agentSave=()=>api.persist();
const agentTrim=history=>trimAgentHistory(history,prefs().contextMessages);
function parseArgs(text){try{const value=JSON.parse(text||'{}');return value&&typeof value==='object'?value:{};}catch{return {};}}
export function agentStore(){api.state.agent||={chats:[],active:'',model:''};return api.state.agent;}
function newAgentChat(){const s=agentStore();const chat={id:crypto.randomUUID(),title:'Новый чат',updated:Date.now(),log:[],history:[]};s.chats.unshift(chat);s.chats=s.chats.slice(0,prefs().historyLimit);s.active=chat.id;return chat;}
export function agentChat(){const s=agentStore();return s.chats.find(chat=>chat.id===s.active)||s.chats[0]||newAgentChat();}
export async function loadAgentConfig(){
  if(agentConfig||ui.agent.loading)return;
  ui.agent.loading=true;
  try{agentConfig=await (await fetch('/agent/config',{signal:AbortSignal.timeout(5000)})).json();}
  catch{agentConfig={configured:false,models:[],defaultModel:''};ui.agent.error='Сервер агента не отвечает. Запустите Start-Karrenta.cmd.';}
  finally{ui.agent.loading=false;api.agentModels=agentConfig;api.refresh('agent');api.refresh('settings');}
}
// Ответ приходит потоком NDJSON: текст показывается по мере генерации. Если сервер ответил обычным JSON, работаем по-старому.
async function agentRequest(history,onEvent) {
  const s=agentStore();
  const signal=AbortSignal.any?AbortSignal.any([agentAbort.signal,AbortSignal.timeout(120000)]):agentAbort.signal;
  const res=await fetch('/agent/chat',{method:'POST',headers:{'Content-Type':'application/json',...(agentConfig?.requiresAuth ? {Authorization:'Bearer '+(sessionStorage.getItem('karrenta-agent-access')||'')} : {})},body:JSON.stringify({messages:history,model:s.model||prefs().model||agentConfig?.defaultModel,now:new Date().toISOString(),timeZone:api.state.settings.clockZone==='local'?Intl.DateTimeFormat().resolvedOptions().timeZone:api.state.settings.clockZone||'Europe/Minsk',settings:prefs(),stream:true,context:agentSnapshot(api),memory:agentMemory(api)}),signal});
  if(!String(res.headers.get('content-type')||'').includes('ndjson')||!res.body){const data=await res.json();if(!res.ok)throw Object.assign(new Error(data.error||'Агент не ответил'),{status:res.status});return data;}
  const reader=res.body.getReader(),decoder=new TextDecoder();let buffer='',final=null;
  const handle=line=>{if(!line.trim())return;let event;try{event=JSON.parse(line);}catch{return;}if(event.type==='error')throw new Error(event.error||'Агент не ответил');if(event.type==='done')final=event;else onEvent?.(event);};
  for(;;){const {done,value}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});let i;while((i=buffer.indexOf('\n'))>=0){handle(buffer.slice(0,i));buffer=buffer.slice(i+1);}}
  handle(buffer);
  if(!final)throw new Error('Ответ модели оборвался');
  return final;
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
export async function agentSend(text) {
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
    // «Продолжать длинные задачи»: после лимита шагов агент сам берёт ещё два захода.
    const maxRounds=prefs().maxRounds*(prefs().autoContinue?3:1);
    for(let round=0;round<maxRounds;round++){
      if(round&&round%prefs().maxRounds===0){chat.log.push({role:'note',text:`Выполнено ${round} шагов — продолжаю задачу.`});chat.history.push({role:'user',content:'Системная заметка: лимит шагов достигнут, продолжай задачу с того места, где остановился. Обнови план.'});}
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
    chat.log.push({role:'note',text:`Агент выполнил ${maxRounds} шагов подряд и остановился, чтобы не уйти в цикл. Прогресс сохранён.`,more:true});
  }catch(error){
    agentCloseOpenCalls(chat);
    if ([401,429,503].includes(error.status)) a.error=error.message;
    else if(error.name==='AbortError')chat.log.push({role:'note',text:'Остановлено. Прогресс сохранён: напишите «продолжай», чтобы вернуться к задаче.',more:true});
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
export function agentAction(action,key) {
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
