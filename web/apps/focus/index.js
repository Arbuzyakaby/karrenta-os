import { focusRemaining } from './clock.js';
import { api } from '../extras-shared.js';
import { icon } from '../../ui/icons.js';
import { renderFocusModern } from './modern.js';

export const clock = seconds => `${String(Math.floor(Math.max(0,seconds)/60)).padStart(2,'0')}:${String(Math.max(0,seconds)%60).padStart(2,'0')}`;
export function remaining() {return focusRemaining(api.state.focus);}
// 5.4 «Простор»: таймер на всё окно — тонкое кольцо и крупные светлые цифры, режимы пилюлями, статистика карточками.
export function renderFocus() {
  const f=api.state.focus, left=remaining(), done=1-left/Math.max(1,f.duration);
  const hours=Math.round((f.totalSeconds ?? f.sessions * 1500) / 360) / 10;
  return renderFocusModern('mosaic',{f,left,done,hours,clockStr:clock(left)});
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
