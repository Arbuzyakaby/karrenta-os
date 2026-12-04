import { windows, animate, reducedMotion, duration } from './window-manager.js';
import { snapshot, settle } from './list-motion.js';
import { state } from './state.js';
import { agentSettings } from '../agent/settings.js';
import { morph as patchContent } from './morph.js';
import { renderApp, bindApp } from '../apps/index.js';
import { withWindow } from '../apps/shared.js';
import { appOf } from './instances.js';
import { enhanceControls } from '../ui/controls.js';

// Ключ элемента внутри окна: путь по тегам, постоянным классам и номеру среди соседей того же тега.
// По нему после перерисовки находятся те же списки и панели, чтобы вернуть прокрутку, раскрытые блоки и фокус.
const VOLATILE_CLASS=/^(selected|active|open|busy|done|running|focused|current|on|checked|dragging|drop-target|is-.*)$/;
function nodeKey(node,root){
  const parts=[];
  for(let n=node;n&&n!==root;n=n.parentElement){
    let i=0;for(let s=n.previousElementSibling;s;s=s.previousElementSibling)if(s.tagName===n.tagName)i++;
    parts.push(n.tagName+'.'+[...n.classList].filter(c=>!VOLATILE_CLASS.test(c)).join('.')+(n.dataset.view?'@'+n.dataset.view:'')+':'+i);
  }
  return parts.reverse().join('>');
}
function captureView(el){
  const scrolls=[],opened=[];
  for(const node of el.querySelectorAll('*')){
    if(node.scrollTop||node.scrollLeft)scrolls.push({key:nodeKey(node,el),top:node.scrollTop,left:node.scrollLeft,bottom:node.scrollHeight-node.clientHeight-node.scrollTop<4});
    if(node.tagName==='DETAILS'&&node.open)opened.push(nodeKey(node,el));
  }
  const active=document.activeElement,focus=el.contains(active)&&active!==el?{key:nodeKey(active,el),start:active.selectionStart,end:active.selectionEnd,field:active.matches('textarea,input')}:null;
  return {top:el.scrollTop,left:el.scrollLeft,scrolls,opened,focus};
}
function restoreView(el,view){
  el.scrollTop=view.top;el.scrollLeft=view.left;
  if(view.scrolls.length||view.opened.length||view.focus){
    const byKey=new Map();for(const node of el.querySelectorAll('*'))byKey.set(nodeKey(node,el),node);
    for(const key of view.opened){const node=byKey.get(key);if(node?.tagName==='DETAILS')node.open=true;}
    for(const s of view.scrolls){const node=byKey.get(s.key);if(node){node.scrollTop=s.bottom&&s.top>0?node.scrollHeight:s.top;node.scrollLeft=s.left;}}
    const f=view.focus&&byKey.get(view.focus.key);
    if(f&&!f.disabled&&document.activeElement!==f&&(view.focus.field||!document.activeElement||document.activeElement===document.body||!el.contains(document.activeElement))){f.focus({preventScroll:true});if(view.focus.field)try{f.setSelectionRange(view.focus.start,view.focus.end);}catch{}}
  }
}
// refresh('notes') перерисовывает все окна Блокнота, refresh('notes~2') — только это окно.
export function refresh(id) {
  if(!String(id).includes('~')){const all=[...windows.keys()].filter(k=>k===id||k.startsWith(id+'~'));if(all.length>1||!windows.has(id)){all.forEach(refreshWindow);return;}}
  refreshWindow(id);
}
function refreshWindow(id) {
  const win=windows.get(id),el = win?.el.querySelector('.app-content');
  if (!el) return;
  // Скрытые окна не перерисовываются впустую: они обновятся, когда снова станут видимыми.
  if((win.minimized&&!win.el.classList.contains('minimizing'))){win.dirty=true;return;}
  win.dirty=false;
  const view=captureView(el),log=el.querySelector('.agent-log');
  const logState=log?{top:log.scrollTop,follow:agentSettings(state).autoScroll&&log.scrollHeight-log.clientHeight-log.scrollTop<80}:null;
  const viewName=el.querySelector('[data-view]')?.dataset.view;
  // Окно перетаскивают, тянут или оно перелетает — строки внутри не анимируем.
  const still=reducedMotion()||win.el.matches('.dragging,.resizing,.morphing,.minimizing,.closing');
  const before=still?null:snapshot(el);
  // Обновление на месте: поле в фокусе остаётся тем же элементом, и экранная клавиатура не закрывается.
  withWindow(id,()=>{
    const app=appOf(id),html=renderApp(app);
    try { patchContent(el, html); } catch { el.innerHTML = html; }
    bindApp(app, el, id);
  });
  enhanceControls(el);
  restoreView(el,view);
  const nextLog=el.querySelector('.agent-log');if(nextLog&&logState)nextLog.scrollTop=logState.follow?nextLog.scrollHeight:logState.top;
  // Смена раздела внутри приложения получает короткий мягкий переход.
  const pane=el.querySelector('[data-view]');
  if(viewName&&pane&&viewName!==pane.dataset.view){pane.scrollTop=0;animate(pane,[{opacity:0,transform:'translateY(6px)'},{opacity:1,transform:'none'}],220);}
  else settle(el,before,duration);
}
export function flushDirty(){windows.forEach((w,id)=>{if(w.dirty&&!w.minimized)refresh(id);});}
