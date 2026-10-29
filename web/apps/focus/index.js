import { focusRemaining } from './clock.js';
import { api } from '../extras-shared.js';
import { icon } from '../../ui/icons.js';

export const clock = seconds => `${String(Math.floor(Math.max(0,seconds)/60)).padStart(2,'0')}:${String(Math.max(0,seconds)%60).padStart(2,'0')}`;
export function remaining() {return focusRemaining(api.state.focus);}
export function renderFocus() {
  const f=api.state.focus;
  return `<div class="focus-layout extra-page"><header class="extra-heading"><div><span class="section-kicker">В своём ритме</span><h1>${f.mode==='break'?'Время отдохнуть':'Одна задача за раз'}</h1><p>Оставьте немного пространства для внимания.</p></div>${icon('leaf')}</header><div class="segmented focus-presets">${[['focus',25,'Фокус'],['long',50,'Глубокая работа'],['break',5,'Перерыв']].map(([id,minutes,name])=>`<button data-extra="focus-preset" data-id="${id}" class="${f.mode===id?'selected':''}">${name}<small>${minutes} мин</small></button>`).join('')}</div><div class="focus-dial" data-focus-progress style="--progress:${(1-remaining()/f.duration)*360}deg"><div><span data-focus-clock>${clock(remaining())}</span><small>${f.endAt?'Можно просто продолжать.':'Выберите одну важную вещь.'}</small></div></div><div class="focus-actions"><button class="icon-button" data-extra="focus-reset" aria-label="Сбросить таймер">${icon('refresh')}</button><button class="primary-button" data-extra="focus-toggle">${icon(f.endAt?'pause':'play')}${f.endAt?'Пауза':remaining()===0?'Ещё одна сессия':'Начать'}</button></div><p class="focus-stats">${icon('sun')} ${f.sessions} сессий завершено</p><p class="settings-help">Таймер продолжает идти, когда окно свёрнуто. Уведомление появится в KarrentaOS.</p></div>`;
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
