import { focusRemaining } from './clock.js';
import { api } from '../extras-shared.js';
import { icon } from '../../ui/icons.js';

export const clock = seconds => `${String(Math.floor(Math.max(0,seconds)/60)).padStart(2,'0')}:${String(Math.max(0,seconds)%60).padStart(2,'0')}`;
export function remaining() {return focusRemaining(api.state.focus);}
export function renderFocus() {
  const f=api.state.focus, left=remaining(), done=1-left/f.duration;
  const presets=[['focus',25,'Фокус','timer'],['long',50,'Глубокая работа','brain'],['break',5,'Перерыв','sun']];
  return `<div class="as-focus mode-${f.mode} ${f.endAt?'running':''}"><div class="as-focus-sky" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
    <header class="as-focus-head"><span class="as-focus-kicker">${icon('sparkles')}${f.mode==='break'?'Передышка':'Под ясным небом'}</span><h1>${f.mode==='break'?'Время отдохнуть':'Одна задача за раз'}</h1></header>
    <div class="as-focus-presets as-seg" role="radiogroup">${presets.map(([id,minutes,name,ico])=>`<button role="radio" aria-checked="${f.mode===id}" data-extra="focus-preset" data-id="${id}" class="${f.mode===id?'selected':''}">${icon(ico)}${name}<small>${minutes} мин</small></button>`).join('')}</div>
    <div class="as-focus-dial focus-dial" data-focus-progress style="--progress:${done*360}deg"><svg viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="88" class="track"/><circle cx="100" cy="100" r="88" class="bar" pathLength="100" style="stroke-dasharray:${(done*100).toFixed(2)} 100"/></svg><div><span data-focus-clock>${clock(left)}</span><small>${f.endAt?'Можно просто продолжать':'Выберите одну важную вещь'}</small></div></div>
    <div class="as-focus-actions"><button class="icon-button" data-extra="focus-reset" aria-label="Сбросить">${icon('refresh')}</button><button class="as-focus-go primary-button" data-extra="focus-toggle">${icon(f.endAt?'pause':'play')}${f.endAt?'Пауза':left===0?'Ещё одна сессия':'Начать'}</button><button class="icon-button" data-open="tasks" aria-label="Мои планы">${icon('checklist')}</button></div>
    <div class="as-focus-stats"><div><b>${f.sessions}</b><small>сессий</small></div><div><b>${Math.round(f.sessions*25/60*10)/10}</b><small>часов фокуса</small></div><div><b>${f.duration/60}</b><small>минут в сессии</small></div></div>
    <p class="as-help">Таймер идёт, даже когда окно свёрнуто. Уведомление появится в KarrentaOS.</p></div>`;
}
export function focusClick(action, key) {
  if(action.startsWith('focus-')) {
    const f=api.state.focus;
    if(action==='focus-preset'){f.mode=key;f.duration=(key==='long'?50:key==='break'?5:25)*60;f.remaining=f.duration;f.endAt=null;}
    if(action==='focus-toggle'){if(f.endAt){f.remaining=remaining();f.endAt=null;}else{if(!f.remaining)f.remaining=f.duration;f.endAt=Date.now()+f.remaining*1000;}}
    if(action==='focus-reset'){f.remaining=f.duration;f.endAt=null;}
    api.persist();api.refresh('focus');api.widgets?.();
  }
}
