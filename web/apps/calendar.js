import { icon, esc } from '../ui/icons.js';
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
  return renderCalendarModern('mosaic',view,api,{isoDate,dateOf,shift,zone,todayIso,eventsBetween,eventTone});
}
