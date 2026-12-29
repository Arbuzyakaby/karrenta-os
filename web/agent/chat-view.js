import { esc, icon } from '../ui/icons.js';
import { formatDateLocale } from '../core/i18n.js';
import { ui, api } from '../apps/extras-shared.js';
import { prefs, agentConfig, agentStore, agentChat, loadAgentConfig } from './chat.js';
import { agentMemory } from './system.js';
import { accessLabel } from './settings.js';
import { agentLimit } from './client-tools.js';
import { renderAgentModern } from './modern.js';

const agentSuggestions=[['checklist','Разбери мою неделю: задачи, события и что важнее всего'],['folder','Создай папку проекта с планом, заметками и задачами'],['moon','Включи тёмную тему, спокойную музыку и фокус на 25 минут'],['note','Найди всё о моих планах и собери сводку в заметку']];
export const agentLabels={window_focus:'Окно поверх',window_minimize:'Свернуть окно',window_maximize:'Развернуть окно',window_restore:'Обычный размер',window_snap:'Привязка окна',window_bounds:'Размер окна',window_arrange:'Раскладка окон',window_minimize_others:'Свернуть остальные',window_close:'Закрыть окно',show_desktop:'Рабочий стол',screen_read:'Чтение экрана',widget_list:'Виджеты',widget_add:'Новый виджет',widget_update:'Виджет',widget_remove:'Убрать виджет',dock_pin:'Dock',desktop_shortcut:'Значок на столе',shell_open:'Оболочка',settings_get:'Настройки',settings_reset:'Сброс настроек',style_preset_apply:'Настроение',schedule_add:'Расписание',schedule_list:'Расписание',schedule_cancel:'Отмена напоминания',file_list:'Список файлов',file_search:'Поиск файлов',file_read:'Чтение файла',file_write:'Запись файла',file_mkdir:'Создание папки',file_move:'Перенос файла',file_copy:'Копирование',file_trash:'В корзину',file_restore:'Восстановление',file_open:'Открытие файла',task_update:'Изменение задачи',calendar_update:'Изменение события',calendar_delete:'Удаление события',open_app:'Открыто',calc_type:'Калькулятор',calc_evaluate:'Калькулятор',note_list:'Заметки',note_search:'Поиск заметок',note_read:'Заметка прочитана',note_create:'Заметка создана',note_write:'Заметка обновлена',task_list:'Задачи',task_add:'Задача добавлена',task_complete:'Задача выполнена',focus_start:'Фокус',terminal_run:'Терминал',calendar_list:'Календарь',calendar_add:'Событие добавлено',system_status:'Система',plan_update:'План',memory_save:'Запомнил',memory_forget:'Забыл',browser_open:'Браузер',window_list:'Окна',app_close:'Закрыто',music_control:'Музыка',settings_set:'Настройка',notify:'Уведомление',task_remove:'Задача удалена'};
const agentToolIcons={widget:'layout',show:'desktop',screen:'search',dock:'grid',desktop:'desktop',shell:'grid',style:'sparkles',schedule:'clock',file:'file',note:'note',task:'checklist',calendar:'calendar',terminal:'terminal',focus:'timer',calc:'calc',open:'external',plan:'list',memory:'brain',browser:'globe',window:'layout',app:'close',music:'music',settings:'settings',notify:'bell',system:'info'};
const agentToolIcon=name=>agentToolIcons[name.split('_')[0]]||'spark';
export function agentGrow(el){el.style.height='auto';el.style.height=`${Math.min(el.scrollHeight,150)}px`;}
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
// Потоковый текст обновляет только пузырь ответа, без перерисовки всего окна.
let streamFrame=0;
export function paintStream(){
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
const agentContext=tokens=>!tokens?'—':tokens>=1e6?`${(tokens/1e6).toFixed(1)}М`:`${Math.round(tokens/1000)}K`;
function renderAgentPicker(selected) {
  const list=agentConfig?.models||[];
  const providers=[...new Set(list.map(m=>m.provider))];
  return `<div class="agent-picker" role="dialog" aria-label="Выбор модели"><div class="agent-picker-head"><input type="search" class="agent-model-search" placeholder="Найти модель: название или поставщик" aria-label="Поиск модели" autocomplete="off"><button type="button" class="icon-button" data-extra="agent-picker-close" aria-label="Закрыть список моделей">${icon('close')}</button></div><div class="agent-picker-list">${providers.map(provider=>`<section class="agent-picker-group"><h3>${esc(provider)}</h3>${list.filter(m=>m.provider===provider).map(m=>`<button type="button" class="agent-picker-item ${m.id===selected?'selected':''}" data-extra="agent-model-pick" data-id="${esc(m.id)}" data-search="${esc(`${m.label} ${m.id}`.toLowerCase())}"><span class="agent-picker-name">${esc(m.label)}</span><span class="agent-picker-meta">${m.price?`$${m.price.toFixed(2)} за 1М`:'бесплатно'} · ${agentContext(m.context)}</span></button>`).join('')}</section>`).join('')}</div></div>`;
}
export function renderAgent() {
  const a=ui.agent, s=agentStore(), chat=agentChat(), cfg=agentConfig, p=prefs();
  if(!cfg&&!a.loading)loadAgentConfig();
  const selected=s.model||p.model||cfg?.defaultModel;
  const current=cfg?.models?.find(m=>m.id===selected);
  const lastUser=chat.log.map(m=>m.role).lastIndexOf('user');
  const plural=n=>n%10===1&&n%100!==11?'действие':n%10>=2&&n%10<=4&&(n%100<10||n%100>=20)?'действия':'действий';
  const memory=agentMemory(api);
  const locked=a.busy||(cfg&&!cfg.configured);
  const modelLabel=current?.label||(cfg?'Выбрать модель':'Загрузка моделей…');
  return renderAgentModern('mosaic',{
    a,s,chat,cfg,prefs:p,selected,current,lastUser,memory,locked,modelLabel,
    pending:a.approval,plural,agentMarkdown,agentLabels,agentToolIcon,agentContext,
    accessLabel,agentLimit,suggestions:agentSuggestions,files:api.state.files,
    filePath:id=>api.fs.path(id),
  });
}
