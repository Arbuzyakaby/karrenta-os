import { setExtrasApi, api, ui, changed } from './extras-shared.js';
import { loadAgentConfig, agentAbort, agentAction, agentSend, agentChat, prefs } from '../agent/chat.js';
import { loadBridge, renderWindows, windowsClick, windowsSubmit, bindWindows, autoConnect } from './windows/index.js';
import { completeFocus } from './focus/clock.js';
import { clock, remaining, renderFocus, focusClick } from './focus/index.js';
import { icon, esc } from '../ui/icons.js';
import { plansLabel, renderTasks, tasksClick } from './tasks.js';
import { renderPaint, paintClick, bindPaint, launchPaint } from './paint/index.js';
import { renderAgent, agentGrow } from '../agent/chat-view.js';
import { autoFocus } from '../ui/controls.js';

let ticker;
export function initExtras(value) {
  setExtrasApi(value);api.loadAgentConfig=loadAgentConfig;api.stopAgent=()=>agentAbort?.abort();
  api.state.tasks ||= [];
  api.state.focus ||= {duration:25*60,remaining:25*60,endAt:null,sessions:0,mode:'focus'};
  api.state.settings.motion ??= true;
  api.state.settings.widgets ??= true;
  if(!ticker){ticker=setInterval(tick,1000);window.addEventListener('focus',()=>{if(ui.windows.connected&&!ui.windows.reconnecting)loadBridge().then(()=>api.refresh('windows')).catch(()=>{});});setTimeout(autoConnect,600);}
}
export function launchExtra(id,params) { if(id==='paint') launchPaint(params); if(id==='windows' && params.noteId) ui.windows.noteId=params.noteId; if(id==='agent' && params.prompt) setTimeout(()=>agentSend(String(params.prompt).slice(0,8000)),0); }
function tick() {
  const f=api.state.focus;
  const completed=completeFocus(f);
  if(completed){api.persist();api.toast(completed!=='break'?'Сессия завершена. Время отдохнуть.':'Перерыв завершён. Можно продолжать.');api.refresh('focus');api.widgets?.();}
  document.querySelectorAll('[data-focus-clock]').forEach(el=>el.textContent=clock(remaining()));
  const progress = 1 - remaining() / Math.max(1, f.duration);
  document.querySelectorAll('[data-focus-progress]').forEach(el => {
    el.style.setProperty('--progress', progress * 360 + 'deg');
    el.style.setProperty('--elapsed', progress * 100 + '%');
  });
  document.querySelectorAll('[data-focus-progress] circle.bar').forEach(el=>el.style.strokeDasharray=`${((1-remaining()/Math.max(1,f.duration))*100).toFixed(2)} 100`);
}
export function renderWidgets() {
  if(!api?.state.settings.widgets)return '';
  const task=api.state.tasks.find(t=>!t.done);
  return `<button class="desktop-widget glass" data-open="focus"><span class="widget-icon">${icon('timer')}</span><span><b>${api.state.focus.endAt?'Сейчас в фокусе':'Время для важного'}</b><small>${api.state.focus.endAt?'<span data-focus-clock>'+clock(remaining())+'</span> до перерыва':Math.round(api.state.focus.duration/60)+' минут без суеты'}</small></span>${icon('chevron')}</button><button class="desktop-widget glass" data-open="tasks"><span class="widget-icon">${icon('checklist')}</span><span><b>${task?esc(task.title):'С чистого листа'}</b><small>${plansLabel(api.state.tasks.filter(t=>!t.done).length)}</small></span>${icon('chevron')}</button>`;
}
export function renderExtra(id) {return ({tasks:renderTasks,focus:renderFocus,windows:renderWindows,paint:renderPaint,agent:renderAgent})[id]?.();}
export async function extraClick(action,key,root) {
  tasksClick(action, key);
  focusClick(action, key);
  await windowsClick(action, key);
  if(action.startsWith('agent-'))agentAction(action,key);
  paintClick(action, key, root);
}
export async function extraSubmit(form,element) {
  const data=new FormData(element);
  if(form==='agent'){agentSend(String(data.get('message')||'').trim());return;}
  if(form==='task'){const title=String(data.get('title')||'').trim();if(!title)return;(api.state.tasks||=[]).unshift({id:crypto.randomUUID(),title,due:String(data.get('due')||''),priority:data.has('priority'),done:false});changed();}
  await windowsSubmit(form, data);
}
export function extraInput(field,value) {if(field==='clipboard')ui.windows.clipboard=value;if(field==='agent-draft')ui.agent.draft=value;}
export function bindExtra(id,root) {
  if(id==='windows'){bindWindows(root);return;}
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
  bindPaint(root);
}
