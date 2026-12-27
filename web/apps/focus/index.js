import { focusRemaining } from './clock.js';
import { api } from '../extras-shared.js';
import { icon } from '../../ui/icons.js';
import { renderFocusModern } from './modern.js';

export const clock = seconds => `${String(Math.floor(Math.max(0,seconds)/60)).padStart(2,'0')}:${String(Math.max(0,seconds)%60).padStart(2,'0')}`;
export function remaining() {return focusRemaining(api.state.focus);}
// 5.4 «Простор»: таймер на всё окно — тонкое кольцо и крупные светлые цифры, режимы пилюлями, статистика карточками.
export function renderFocus() {
  const f=api.state.focus, left=remaining(), done=1-left/Math.max(1,f.duration);
  const presets=[['focus',25,'Фокус','timer'],['long',50,'Глубокая работа','brain'],['break',5,'Перерыв','sun']];
  const hours=Math.round((f.totalSeconds ?? f.sessions * 1500) / 360) / 10;
  const design=api.state.settings?.design;
  if(design==='mosaic'||design==='material'){
    return renderFocusModern(design,{f,left,done,hours,clockStr:clock(left)});
  }
  return `<div class="air-focus mode-${f.mode} ${f.endAt?'running':''}"><div class="air-focus-sky" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>
    <header class="air-focus-head"><span class="air-kicker">${icon(f.mode==='break'?'sun':'sparkles')}${f.mode==='break'?'Передышка':'Под ясным небом'}</span><h1>${f.mode==='break'?'Время отдохнуть':'Одна задача за раз'}</h1></header>
    <nav class="air-focus-modes" aria-label="Режим таймера">${presets.map(([id,minutes,name,ico])=>`<button aria-pressed="${f.mode===id}" data-extra="focus-preset" data-id="${id}" class="${f.mode===id?'selected':''}">${icon(ico)}<span>${name}<small>${minutes} мин</small></span></button>`).join('')}</nav>
    <div class="air-focus-dial" data-focus-progress style="--progress:${done*360}deg;--elapsed:${done*100}%"><svg viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="92" class="track"/><circle cx="100" cy="100" r="92" class="bar" pathLength="100" style="stroke-dasharray:${(done*100).toFixed(2)} 100"/></svg><div><span data-focus-clock>${clock(left)}</span><small>${f.endAt?'Идёт, даже если свернуть окно':left===0?'Сессия завершена':'Выберите одну важную вещь'}</small></div></div>
    <div class="air-focus-actions"><button class="icon-button air-round" data-extra="focus-reset" aria-label="Сбросить" title="Сбросить">${icon('refresh')}</button><button class="air-focus-go primary-button" data-extra="focus-toggle">${icon(f.endAt?'pause':'play')}${f.endAt?'Пауза':left===0?'Ещё одна сессия':'Начать'}</button><button class="icon-button air-round" data-open="tasks" aria-label="Мои планы" title="Мои планы">${icon('checklist')}</button></div>
    <div class="air-focus-stats"><div class="air-card"><b>${f.sessions}</b><small>сессий</small></div><div class="air-card"><b>${hours}</b><small>часов фокуса</small></div><div class="air-card"><b>${f.duration/60}</b><small>минут в сессии</small></div></div></div>`;
}
export function focusClick(action, key) {
  if(action.startsWith('focus-')) {
    const f=api.state.focus;
    if(action==='focus-preset'&&['focus','long','break'].includes(key)){f.mode=key;f.duration=(key==='long'?50:key==='break'?5:25)*60;f.remaining=f.duration;f.endAt=null;}
    if(action==='focus-toggle'){if(f.endAt){f.remaining=remaining();f.endAt=null;}else{if(!Number.isFinite(f.remaining)||f.remaining<=0)f.remaining=f.duration;f.endAt=Date.now()+f.remaining*1000;}}
    if(action==='focus-reset'){f.remaining=f.duration;f.endAt=null;}
    api.persist();api.refresh('focus');api.widgets?.();
  }
}
