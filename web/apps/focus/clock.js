export function focusRemaining(focus,now=Date.now()) {
  return focus.endAt?Math.max(0,Math.ceil((focus.endAt-now)/1000)):focus.remaining;
}
export function completeFocus(focus,now=Date.now()) {
  if(!focus.endAt||focusRemaining(focus,now)>0)return null;
  const mode=focus.mode;
  focus.endAt=null;focus.remaining=0;
  if (mode !== 'break') {
    // Older versions only recorded the number of sessions.
    focus.totalSeconds = (focus.totalSeconds ?? focus.sessions * 1500) + focus.duration;
    focus.sessions++;
  }
  return mode;
}
