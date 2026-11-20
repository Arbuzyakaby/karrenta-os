import { icon, esc } from '../ui/icons.js';
const pad=n=>String(n).padStart(2,'0');
export const isoDate=(y,m,d)=>`${y}-${pad(m+1)}-${pad(d)}`;
export const validDate=value=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(value||''))return false;const date=new Date(value+'T12:00:00Z');return !Number.isNaN(+date)&&date.toISOString().slice(0,10)===value;};
const clock=/^([01]\d|2[0-3]):[0-5]\d$/;
const dateOf=iso=>new Date(iso+'T12:00:00Z');
const shift=(iso,days)=>{const d=dateOf(iso);d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);};
const zone=api=>api?.state?.settings?.clockZone==='local'?Intl.DateTimeFormat().resolvedOptions().timeZone:api?.state?.settings?.clockZone||'Europe/Minsk';
export function todayIso(timeZone='Europe/Minsk',now=new Date()) {
  const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(x=>[x.type,x.value]));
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
  if(action==='calendar-event-edit')view.edit=key;
  if(action==='calendar-cancel')view.edit=null;
  if(action==='calendar-event-delete'&&confirm('Удалить событие?')){view.edit=null;deleteEvent(api,key);}
  api.refresh('calendar');return true;
}
export function calendarFormSubmit(api,data,view){try{const values={date:String(data.get('date')||isoDate(view.year,view.month,view.day)),time:String(data.get('time')||''),title:data.get('title')};if(view.edit)updateEvent(api,view.edit,values);else addEvent(api,values);view.edit=null;pick(view,values.date);api.refresh('calendar');}catch(error){api.toast(error.message);}}
export function renderCalendarView(view,api){
  const mode=view.mode||'month',today=todayIso(zone(api)),selected=isoDate(view.year,view.month,view.day),editing=(api.state.events||[]).find(e=>e.id===view.edit);
  const label=iso=>dateOf(iso).toLocaleDateString('ru-RU',{timeZone:'UTC',day:'numeric',month:'long',weekday:'long'});
  const month=dateOf(selected).toLocaleDateString('ru-RU',{timeZone:'UTC',month:'long',year:'numeric'});
  const row=e=>`<article class="calendar-event"><time class="calendar-event-time">${esc(e.time||'весь день')}</time><button class="calendar-event-title" data-action="calendar-event-edit" data-id="${esc(e.id)}">${esc(e.title)}</button><button class="icon-button" data-action="calendar-event-delete" data-id="${esc(e.id)}" aria-label="Удалить событие ${esc(e.title)}">${icon('close')}</button></article>`;
  const dayEvents=eventsBetween(api,selected,selected);
  const sun=api.state.settings?.weekStart==='sun',back=iso=>sun?dateOf(iso).getUTCDay():(dateOf(iso).getUTCDay()+6)%7,first=isoDate(view.year,view.month,1),monday=shift(selected,-back(selected)),start=mode==='week'?monday:shift(first,-back(first));
  const dates=Array.from({length:mode==='week'?7:42},(_,i)=>shift(start,i));
  const cells=dates.map(iso=>{const events=eventsBetween(api,iso,iso);return `<button class="calendar-day ${iso===today?'today':''} ${iso===selected?'picked':''} ${Number(iso.slice(5,7))-1!==view.month?'outside':''}" data-action="calendar-pick" data-id="${iso}" aria-label="${esc(label(iso))}, событий: ${events.length}" aria-pressed="${iso===selected}"><span>${Number(iso.slice(8))}</span>${events.length?'<i class="calendar-dot"></i>':''}<span class="calendar-cell-events">${events.slice(0,mode==='week'?5:2).map(e=>`<small>${esc(e.time)} ${esc(e.title)}</small>`).join('')}${events.length>(mode==='week'?5:2)?`<small>Ещё ${events.length-(mode==='week'?5:2)}</small>`:''}</span></button>`;}).join('');
  const main=mode==='day'?`<div class="calendar-day-view"><h2>${esc(label(selected))}</h2>${dayEvents.length?dayEvents.map(row).join(''):'<div class="app-empty">'+icon('calendar')+'<h2>День свободен</h2><p>Добавьте событие в повестку.</p></div>'}</div>`:`<div class="calendar-grid ${mode}">${(api.state.settings?.weekStart==='sun'?['Вс','Пн','Вт','Ср','Чт','Пт','Сб']:['Пн','Вт','Ср','Чт','Пт','Сб','Вс']).map(d=>`<span class="weekday">${d}</span>`).join('')}${cells}</div>`;
  const upcoming=eventsBetween(api,today,'9999-12-31').slice(0,4);
  return `<div class="calendar-layout calendar-v3"><header class="calendar-heading"><div><span class="small-muted">${esc(zone(api))}</span><h1>${esc(month)}</h1></div><div class="calendar-nav"><button class="icon-button" data-action="calendar-prev" aria-label="Предыдущий период">${icon('back')}</button><button class="soft-button" data-action="calendar-today">Сегодня</button><button class="icon-button" data-action="calendar-next" aria-label="Следующий период">${icon('chevron')}</button></div></header><nav class="calendar-modes" aria-label="Вид календаря">${[['month','Месяц'],['week','Неделя'],['day','День']].map(([id,text])=>`<button class="${id===mode?'selected':''}" data-action="calendar-mode" data-id="${id}" aria-pressed="${id===mode}">${text}</button>`).join('')}</nav><div class="calendar-workspace"><section class="calendar-board">${main}</section><aside class="calendar-agenda"><div class="calendar-agenda-head"><h2 class="agenda-date">${esc(label(selected))}</h2><button class="icon-button" data-action="calendar-note" aria-label="Записать план в заметку">${icon('note')}</button></div>${mode!=='day'?(dayEvents.length?dayEvents.map(row).join(''):'<p class="calendar-empty">Пока никаких планов.</p>'):''}<form class="calendar-form" data-form="calendar-event"><h3>${editing?'Изменить событие':'Новое событие'}</h3><label>Название<input name="title" maxlength="200" placeholder="Что запланировать" aria-label="Название события" value="${esc(editing?.title||'')}" required></label><div class="calendar-form-dates"><label>Дата<input name="date" type="date" aria-label="Дата события" value="${editing?.date||selected}" required></label><label>Время<input name="time" type="time" aria-label="Время события" value="${esc(editing?.time||'')}"></label></div><p class="settings-help">Без времени — событие на весь день.</p><div><button class="primary-button" type="submit">${editing?'Сохранить':'Добавить событие'}</button>${editing?'<button class="soft-button" type="button" data-action="calendar-cancel">Отмена</button>':''}</div></form>${upcoming.length?`<section class="calendar-upcoming"><h3>Ближайшее</h3>${upcoming.map(e=>`<button data-action="calendar-pick" data-id="${e.date}"><time>${esc(e.date.slice(5).split('-').reverse().join('.'))} ${esc(e.time)}</time><span>${esc(e.title)}</span></button>`).join('')}</section>`:''}</aside></div></div>`;
}
