import { icon, esc } from '../ui/icons.js';
import { skyEmpty } from '../ui/empty.js';
import { formatDateLocale, translateText } from '../core/i18n.js';
import { renderCalendarModern } from './calendar-modern.js';
const pad=n=>String(n).padStart(2,'0');
export const isoDate=(y,m,d)=>`${y}-${pad(m+1)}-${pad(d)}`;
export const validDate=value=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(value||''))return false;const date=new Date(value+'T12:00:00Z');return !Number.isNaN(+date)&&date.toISOString().slice(0,10)===value;};
const clock=/^([01]\d|2[0-3]):[0-5]\d$/;
const dateOf=iso=>new Date(iso+'T12:00:00Z');
const shift=(iso,days)=>{const d=dateOf(iso);d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);};
const zone=api=>api?.state?.settings?.clockZone==='local'?Intl.DateTimeFormat().resolvedOptions().timeZone:api?.state?.settings?.clockZone||'Europe/Minsk';
export function todayIso(timeZone='Europe/Minsk',now=new Date()) {
  let fmt;
  try { fmt = new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}); }
  catch { fmt = new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Minsk',year:'numeric',month:'2-digit',day:'2-digit'}); }
  const p=Object.fromEntries(fmt.formatToParts(now).map(x=>[x.type,x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
export function eventsBetween(api,from,to){return (api.state.events||[]).filter(e=>e.date>=from&&e.date<=to).sort((a,b)=>(a.date+' '+(a.time||'00:00')).localeCompare(b.date+' '+(b.time||'00:00')));}
function normalized({date,time='',title}){if(!validDate(date))throw new Error('Дата должна быть в формате ГГГГ-ММ-ДД и существовать');if(time&&!clock.test(time))throw new Error('Время должно быть в формате ЧЧ:ММ');const text=String(title??'').trim().slice(0,200);if(!text)throw new Error('Укажите название события');return {date,time,title:text};}
function save(api,before){if(api.persist()===false){api.state.events=before;throw new Error('Не удалось сохранить календарь');}api.refresh('calendar');}
export function addEvent(api,values){const event={id:crypto.randomUUID(),...normalized(values)};const before=[...(api.state.events||[])];api.state.events=[...before,event];save(api,before);return event;}
export function updateEvent(api,id,patch){const before=api.state.events||[],old=before.find(e=>e.id===id);if(!old)throw new Error('Событие не найдено');const event={...old,id,...normalized({...old,...patch})};api.state.events=before.map(e=>e.id===id?event:e);save(api,before);return event;}
export function deleteEvent(api,id){const before=api.state.events||[];if(!before.some(e=>e.id===id))throw new Error('Событие не найдено');api.state.events=before.filter(e=>e.id!==id);save(api,before);}
function pick(view,iso){const [year,month,day]=iso.split('-').map(Number);Object.assign(view,{year,month:month-1,day});}
export function calendarAction(api,view,action,key){
  if(!action.startsWith('calendar-')||action==='calendar-note')return false;
  const selected=isoDate(view.year,view.month,view.day);
  if(action==='calendar-mode')view.mode=['month','week','day'].includes(key)?key:'month';
  if(action==='calendar-pick'){if(validDate(key))pick(view,key);view.edit=null;}
  if(action==='calendar-today')pick(view,todayIso(zone(api)));
  if(action==='calendar-prev'||action==='calendar-next'){
    const dir=action.endsWith('next')?1:-1;
    if((view.mode||'month')==='month'){const d=new Date(Date.UTC(view.year,view.month+dir,1));Object.assign(view,{year:d.getUTCFullYear(),month:d.getUTCMonth(),day:1});}
    else pick(view,shift(selected,dir*(view.mode==='week'?7:1)));
  }
  if(action==='calendar-event-edit'){view.edit=key;view.compose=true;}
  if(action==='calendar-compose'){view.compose=!view.compose;view.edit=null;}
  if(action==='calendar-cancel'){view.edit=null;view.compose=false;}
  if(action==='calendar-event-delete'&&confirm(translateText('Удалить событие?'))){view.edit=null;deleteEvent(api,key);}
  api.refresh('calendar');return true;
}
export function calendarFormSubmit(api,data,view){try{const values={date:String(data.get('date')||isoDate(view.year,view.month,view.day)),time:String(data.get('time')||''),title:data.get('title')};if(view.edit)updateEvent(api,view.edit,values);else addEvent(api,values);view.edit=null;view.compose=false;pick(view,values.date);api.refresh('calendar');}catch(error){api.toast(error.message);}}
// 5.4 «Простор»: крупный месяц, плашки событий в ячейках, справа — выбранный день и «Ближайшее».
// Форма события больше не висит постоянно: она раскрывается по «+» или при правке события.
const TONES=['azure','violet','rose','mint','sun'];
export const eventTone=title=>{let h=0;for(const ch of String(title))h=(h*31+ch.codePointAt(0))>>>0;return TONES[h%TONES.length];};
export function renderCalendarView(view,api){
  const design=api?.state?.settings?.design;
  if(design==='mosaic'||design==='material'){
    return renderCalendarModern(design,view,api,{isoDate,dateOf,shift,zone,todayIso,eventsBetween,eventTone});
  }
  const mode=view.mode||'month',today=todayIso(zone(api)),selected=isoDate(view.year,view.month,view.day),editing=(api.state.events||[]).find(e=>e.id===view.edit);
  const label=iso=>formatDateLocale(dateOf(iso),{timeZone:'UTC',day:'numeric',month:'long',weekday:'long'});
  const monthName=formatDateLocale(dateOf(selected),{timeZone:'UTC',month:'long'}),year=view.year;
  const sel=dateOf(selected),weekday=formatDateLocale(sel,{timeZone:'UTC',weekday:'long'}),dayMonth=formatDateLocale(sel,{timeZone:'UTC',month:'long'});
  const dayEvents=eventsBetween(api,selected,selected);
  const card=e=>`<article class="air-cal-event tone-${eventTone(e.title)}"><time>${esc(e.time||'весь день')}</time><button class="air-cal-event-title" data-action="calendar-event-edit" data-id="${esc(e.id)}" title="Изменить">${esc(e.title)}</button><button class="icon-button" data-action="calendar-event-delete" data-id="${esc(e.id)}" aria-label="Удалить событие ${esc(e.title)}">${icon('close')}</button></article>`;
  const sun=api.state.settings?.weekStart==='sun',back=iso=>sun?dateOf(iso).getUTCDay():(dateOf(iso).getUTCDay()+6)%7,first=isoDate(view.year,view.month,1),monday=shift(selected,-back(selected)),start=mode==='week'?monday:shift(first,-back(first));
  const dates=Array.from({length:mode==='week'?7:42},(_,i)=>shift(start,i)),limit=mode==='week'?6:2;
  const cells=dates.map(iso=>{const events=eventsBetween(api,iso,iso);return `<button class="air-cal-cell ${iso===today?'today':''} ${iso===selected?'picked':''} ${Number(iso.slice(5,7))-1!==view.month&&mode==='month'?'outside':''}" data-action="calendar-pick" data-id="${iso}" aria-label="${esc(label(iso))}, событий: ${events.length}" aria-pressed="${iso===selected}"><span class="air-cal-num">${Number(iso.slice(8))}</span>${events.length?'<i class="calendar-dot"></i>':''}<span class="air-cal-chips">${events.slice(0,limit).map(e=>`<small class="tone-${eventTone(e.title)}">${e.time?`<b>${esc(e.time)}</b>`:''}${esc(e.title)}</small>`).join('')}${events.length>limit?`<small class="more">ещё ${events.length-limit}</small>`:''}</span></button>`;}).join('');
  const names=sun?['Вс','Пн','Вт','Ср','Чт','Пт','Сб']:['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
  const board=mode==='day'
    ?`<div class="air-cal-dayview">${dayEvents.length?`<ol class="air-cal-timeline">${dayEvents.map(e=>`<li>${card(e)}</li>`).join('')}</ol>`:skyEmpty({glyph:'calendar',title:'День свободен',text:'Добавьте событие или просто оставьте день для себя.',tone:'mint',actions:`<button class="soft-button" data-action="calendar-compose">${icon('plus')}Новое событие</button>`})}</div>`
    :`<div class="air-cal-grid ${mode}" role="grid">${names.map(d=>`<span class="air-cal-weekday">${d}</span>`).join('')}${cells}</div>`;
  const compose=view.compose||Boolean(editing);
  const form=`<form class="air-cal-form air-card" data-form="calendar-event"><header><h3>${editing?'Изменить событие':'Новое событие'}</h3><button class="icon-button" type="button" data-action="calendar-cancel" aria-label="Закрыть форму">${icon('close')}</button></header><label>Название<input name="title" maxlength="200" placeholder="Что запланировать" aria-label="Название события" value="${esc(editing?.title||'')}" required></label><div class="air-cal-form-row"><label>Дата<input name="date" type="date" aria-label="Дата события" value="${editing?.date||selected}" required></label><label>Время<input name="time" type="time" aria-label="Время события" value="${esc(editing?.time||'')}"></label></div><p class="air-hint">Без времени — событие на весь день.</p><div class="air-actions"><button class="soft-button" type="button" data-action="calendar-cancel">Отмена</button><button class="primary-button" type="submit">${editing?'Сохранить':'Добавить'}</button></div></form>`;
  const upcoming=eventsBetween(api,today,'9999-12-31').filter(e=>e.date!==selected).slice(0,5);
  const side=`<aside class="air-cal-side"><section class="air-cal-today air-rise"><div class="air-cal-big">${sel.getUTCDate()}</div><div><b>${esc(weekday)}</b><small>${esc(dayMonth)} ${sel.getUTCFullYear()}${selected===today?' · сегодня':''}</small></div><button class="icon-button" data-action="calendar-note" aria-label="Записать план в заметку" title="В заметку">${icon('note')}</button></section>
    ${mode!=='day'?(dayEvents.length?`<div class="air-cal-list">${dayEvents.map(card).join('')}</div>`:'<p class="air-cal-free">Пока никаких планов. Хороший день, чтобы ничего не планировать.</p>'):''}
    ${compose?form:`<button class="air-cal-add" data-action="calendar-compose">${icon('plus')}<span>Новое событие<small>на ${esc(formatDateLocale(sel,{timeZone:'UTC',day:'numeric',month:'long'}))}</small></span></button>`}
    ${upcoming.length?`<section class="air-cal-upcoming calendar-upcoming"><h3>Ближайшее</h3>${upcoming.map(e=>`<button data-action="calendar-pick" data-id="${e.date}"><span class="air-dot tone-${eventTone(e.title)}"></span><span>${esc(e.title)}</span><time>${esc(formatDateLocale(dateOf(e.date),{timeZone:'UTC',day:'numeric',month:'short'}))}${e.time?' · '+esc(e.time):''}</time></button>`).join('')}</section>`:''}</aside>`;
  const period=mode==='month'?'Предыдущий месяц':mode==='week'?'Предыдущая неделя':'Предыдущий день',next=period.replace('Предыдущ','Следующ');
  return `<div class="air-cal mode-${mode}"><header class="air-cal-head"><div class="air-cal-title"><span class="air-kicker">${esc(zone(api))}</span><h1>${esc(monthName)} <span>${year}</span></h1></div><div class="air-cal-tools"><nav class="air-seg" aria-label="Вид календаря">${[['month','Месяц'],['week','Неделя'],['day','День']].map(([id,text])=>`<button class="${id===mode?'selected':''}" data-action="calendar-mode" data-id="${id}" aria-pressed="${id===mode}">${text}</button>`).join('')}</nav><div class="air-island"><button class="icon-button" data-action="calendar-prev" aria-label="${period}" title="${period}">${icon('back')}</button><button class="air-pill" data-action="calendar-today">Сегодня</button><button class="icon-button" data-action="calendar-next" aria-label="${next}" title="${next}">${icon('chevron')}</button></div><button class="icon-button air-round air-accent" data-action="calendar-compose" aria-label="Новое событие" title="Новое событие">${icon('plus')}</button></div></header><div class="air-cal-body"><section class="air-cal-board">${board}</section>${side}</div></div>`;
}
