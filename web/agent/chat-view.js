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
  const design=api?.state?.settings?.design;
  if(['mosaic','material'].includes(design)){
    const lastUser=chat.log.map(m=>m.role).lastIndexOf('user');
    const plural=n=>n%10===1&&n%100!==11?'действие':n%10>=2&&n%10<=4&&(n%100<10||n%100>=20)?'действия':'действий';
    const memory=agentMemory(api);
    const locked=a.busy||(cfg&&!cfg.configured);
    const modelLabel=current?.label||(cfg?'Выбрать модель':'Загрузка моделей…');
    return renderAgentModern(design,{
      a,s,chat,cfg,prefs:p,selected,current,lastUser,memory,locked,modelLabel,
      pending:a.approval,plural,agentMarkdown,agentLabels,agentToolIcon,agentContext,
      accessLabel,agentLimit,suggestions:agentSuggestions,files:api.state.files,
      filePath:id=>api.fs.path(id),
    });
  }
  const chats=s.chats.map(c=>`<div class="agent-chat-row ${c.id===chat.id?'selected':''}"><button type="button" data-extra="agent-open-chat" data-id="${esc(c.id)}"><b>${esc(c.title)}</b><small>${esc(formatDateLocale(new Date(c.updated),{day:'numeric',month:'short'}))}</small></button><button type="button" class="agent-chat-delete" data-extra="agent-delete-chat" data-id="${esc(c.id)}" aria-label="Удалить чат">×</button></div>`).join('');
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
  const plan=chat.plan?.length?`<section class="agent-plan ${a.planCollapsed?'collapsed':''}" aria-label="План задачи"><button type="button" class="agent-plan-head" data-extra="agent-plan-toggle" aria-expanded="${!a.planCollapsed}"><span class="agent-plan-ring" style="--p:${planDone/chat.plan.length*360}deg"></span><b>План</b><span>${planDone} из ${chat.plan.length}</span>${icon('chevron')}</button>${a.planCollapsed?'':`<ol>${chat.plan.map(x=>`<li class="${esc(x.status)}"><span class="agent-plan-mark">${x.status==='done'?icon('check'):x.status==='active'?'<i class="agent-spinner"></i>':x.status==='failed'?icon('close'):''}</span><span>${esc(x.title)}${x.substeps?.length?`<ul class="agent-sub">${x.substeps.map(y=>`<li class="${esc(y.status)}">${y.status==='done'?'✓ ':y.status==='failed'?'✕ ':y.status==='active'?'› ':'· '}${esc(y.title)}</li>`).join('')}</ul>`:''}</span></li>`).join('')}</ol>`}</section>`:'';
  const memory=agentMemory(api);
  const memoryPanel=a.memoryOpen?`<section class="agent-memory" aria-label="Память агента"><header><b>${icon('brain')}Память</b><span>${memory.length} из 40</span><button type="button" class="icon-button" data-extra="agent-memory-toggle" aria-label="Закрыть память">${icon('close')}</button></header>${memory.length?`<ul>${memory.map(m=>`<li><span>${esc(m.text)}</span><button type="button" class="icon-button" data-extra="agent-memory-forget" data-id="${esc(m.id)}" aria-label="Забыть">${icon('trash')}</button></li>`).join('')}</ul>`:'<p>Пока пусто. Скажите агенту «запомни, что…» — и он будет помнить это во всех чатах.</p>'}</section>`:'';
  const empty=`<div class="agent-empty"><span class="agent-emblem">k.</span><h1>Чем помочь?</h1><p>Агент видит, что происходит в системе, работает с файлами, заметками, задачами, календарём, браузером, музыкой и настройками — и доводит дело до конца.</p><div class="agent-suggestions">${agentSuggestions.map(([ico,text])=>`<button class="agent-chip" type="button" data-extra="agent-suggest" data-id="${esc(text)}">${icon(ico)}<span>${esc(text)}</span></button>`).join('')}</div><p class="agent-hint">Команды: <code>/new</code> <code>/clear</code> <code>/memory</code> <code>/help</code></p></div>`;
  const banner = cfg?.requiresAuth
    ? cfg.configured ? '<label class="agent-banner">Личный код доступа <input type="password" autocomplete="off" data-agent-access placeholder="Введите или замените код"></label>'
      : '<div class="agent-banner">Публичный агент ожидает настройки доступа и бюджета.</div>'
    : cfg && !cfg.configured ? '<div class="agent-banner">Задайте OPENROUTER_API_KEY в файле .env и перезапустите сервер.</div>' : '';
  const attached=a.attachments.map(id=>{const f=api.state.files.find(f=>f.id===id);return f?`<button type="button" class="agent-attachment" data-extra="agent-attach" data-id="${esc(id)}">${icon('file')}${esc(f.name)} ×</button>`:'';}).join('');
  const attachPicker=a.attachOpen?`<div class="agent-attach-picker"><h3>Файлы KNFS · до 8 вложений</h3>${api.state.files.filter(f=>!f.deleted&&f.type!=='folder').slice(0,200).map(f=>`<button type="button" class="${a.attachments.includes(f.id)?'selected':''}" data-extra="agent-attach" data-id="${esc(f.id)}">${icon('file')}<span>${esc(f.name)}<small>${esc(api.fs.path(f.id))}</small></span>${a.attachments.includes(f.id)?icon('check'):''}</button>`).join('')}</div>`:'';
  const pending=a.approval;
  const approval=pending?`<section class="agent-approval" role="region" aria-label="Подтверждение действия"><h3>Разрешить действие?</h3><p>${esc(agentLabels[pending.name]||pending.name)} · ${esc(pending.args.path||pending.args.id||pending.args.command||pending.args.title||'')}</p>${pending.previous?`<details><summary>Текущее содержимое</summary><pre>${esc(pending.previous)}</pre></details>`:''}${pending.args.text?`<details open><summary>Новый текст</summary><pre>${esc(pending.args.text.slice(0,1600))}</pre></details>`:''}<div><button class="primary-button" data-extra="agent-approve">Разрешить один раз</button><button class="soft-button" data-extra="agent-deny">Отказать</button></div></section>`:'';
  const locked=a.busy||(cfg&&!cfg.configured);
  const send=a.busy?'<button class="agent-send stop" type="button" data-extra="agent-stop" aria-label="Остановить" title="Остановить"><i class="agent-stop-glyph"></i></button>':`<button class="agent-send" type="submit" aria-label="Отправить" title="Отправить (Enter)" ${locked?'disabled':''}>${icon('next')}</button>`;
  const picker=a.pickerOpen&&cfg?.models?.length?renderAgentPicker(selected):'';
  const modelLabel=current?.label||(cfg?'Выбрать модель':'Загрузка моделей…');
  const status=a.busy?`<i class="agent-live-dot"></i>${a.step?`Шаг ${a.step}`:'Работает'}${a.operation?' · '+esc(agentLabels[a.operation]||a.operation):''}`:`${esc(accessLabel(p.access))} · ${esc(current?.label||'модель по умолчанию')}`;
  const newChat=`<button class="icon-button" type="button" data-extra="agent-new" aria-label="Новый чат" title="Новый чат">${icon('plus')}</button>`;
  return `<div class="agent-app agent-v33 ${a.showChats?'with-chats':''}">${a.showChats?`<aside class="agent-sidebar app-sidebar"><div class="app-sidebar-head"><b>Чаты</b>${newChat}</div><div class="agent-chat-list">${chats}</div></aside>`:''}<section class="agent-main"><header class="app-toolbar agent-top"><button class="icon-button sidebar-toggle" type="button" data-extra="agent-toggle-chats" aria-label="${a.showChats?'Скрыть':'Показать'} список чатов" aria-pressed="${a.showChats}" title="Боковая панель">${icon('sidebar')}</button><div class="agent-title app-toolbar-title"><b>${esc(chat.title)}</b><small>${status}</small></div><div class="app-toolbar-actions">${a.showChats?'':newChat}<button class="icon-button ${a.memoryOpen?'active':''}" type="button" data-extra="agent-memory-toggle" aria-label="Память агента" title="Память">${icon('brain')}${memory.length?`<span class="badge">${memory.length}</span>`:''}</button><button class="icon-button" data-open="settings" data-agent-settings-link aria-label="Настройки агента" title="Настройки агента">${icon('settings')}</button></div></header>${banner}${memoryPanel}<div class="agent-log" aria-live="polite">${plan}${chat.log.length||a.stream?html:empty}${stream}${approval}</div>${a.error?`<p class="agent-error" role="alert">${esc(a.error)}</p>`:''}<div class="agent-composer-wrap">${picker}${attachPicker}<div class="agent-attachments">${attached}</div><form class="agent-composer" data-extra-form="agent"><textarea name="message" rows="1" data-extra-field="agent-draft" aria-label="Сообщение агенту" placeholder="Спросите или поручите что-нибудь…  «/» — команды" maxlength="${agentLimit}" ${locked?'disabled':''}>${esc(a.draft)}</textarea><div class="agent-composer-bar"><button class="icon-button" type="button" data-extra="agent-attach-toggle" aria-label="Прикрепить файлы KNFS" title="Прикрепить файлы" aria-expanded="${a.attachOpen}" ${a.busy?'disabled':''}>${icon('plus')}</button><button type="button" class="agent-model-button ${a.pickerOpen?'open':''}" data-extra="agent-picker-toggle" aria-expanded="${a.pickerOpen}" title="Выбрать модель" ${cfg?'':'disabled'}><span>${esc(modelLabel)}</span>${icon('chevron')}</button><span class="agent-count">${a.draft.length?a.draft.length+'/'+agentLimit:'<span class="agent-keys"><kbd>Enter</kbd> отправить · <kbd>Shift</kbd>+<kbd>Enter</kbd> перенос</span>'}</span>${send}</div></form></div></section></div>`;
}
