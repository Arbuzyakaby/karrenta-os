const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
// Верхней панели нет с 4.0: окна начинаются в 8 px от верхнего края (и ниже выреза экрана телефона).
export function topInset(viewport) { return 8 + (viewport.safeTop || 0); }
export const dockHides = (settings, viewport) => !viewport.touch && (settings.dockAutoHide === 'always' || settings.dockAutoHide === 'smart' || settings.dockAutoHide === true);
export function workArea(viewport, settings = {}, dock = {}) {
  const side=viewport.width<700?'bottom':settings.dockPosition||'bottom';
  const hidden=dockHides(settings,viewport);
  // Парящий Dock стоит в 10 px от края, «Полоса» прилегает к нему; ещё 10 px отделяют окна от панели.
  const offset=settings.dockStyle==='bar'&&viewport.width>=700?0:10;
  const reserve=hidden?12:(side==='bottom'?(dock.height||Number(settings.dockSize||48)+30):(dock.width||Number(settings.dockSize||48)+24))+offset+10;
  // Капля в углу (40 px + 12 px отступа) лежит поверх окон и закрывала бы их кнопки: освобождаем под неё полосу.
  const cornerBand=settings.shellMode==='corner'&&viewport.width>=700?58:0,corner=settings.cornerPosition||'tr';
  const left=side==='left'?reserve:8,top=Math.max(topInset(viewport),cornerBand&&corner[0]==='t'?cornerBand+(viewport.safeTop||0):0);
  const right=Math.max(left+1,viewport.width-(side==='right'?reserve:8));
  const bottom=Math.max(top+1,viewport.height-Math.max(side==='bottom'?reserve:8,cornerBand&&corner[0]==='b'?cornerBand:0));
  return {left,top,width:right-left,height:bottom-top,right,bottom};
}
const area = viewport => viewport.area || workArea(viewport);
export function elementBounds(el) {
  if(el.offsetWidth&&el.offsetHeight)return {left:el.offsetLeft,top:el.offsetTop,width:el.offsetWidth,height:el.offsetHeight};
  return Object.fromEntries(['left','top','width','height'].map(key=>[key,Number.parseFloat(el.style[key])||0]));
}

export function fitBounds(rect, viewport, minimum = { width: 320, height: 300 }) {
  const a=area(viewport);
  const availableWidth = Math.max(1,a.width);
  const availableHeight = Math.max(1,a.height);
  const width = clamp(rect.width, Math.min(minimum.width, availableWidth), availableWidth);
  const height = clamp(rect.height, Math.min(minimum.height, availableHeight), availableHeight);
  return {
    left: clamp(rect.left,a.left,a.right-width),
    top: clamp(rect.top,a.top,a.bottom-height),
    width,
    height,
  };
}

export function resizeBounds(rect, edge, dx, dy, viewport, minimum = { width: 320, height: 300 }) {
  const start = fitBounds(rect, viewport, minimum);
  let { left, top } = start;
  let right = left + start.width;
  let bottom = top + start.height;
  const a=area(viewport),minWidth=Math.min(minimum.width,a.width),minHeight=Math.min(minimum.height,a.height);
  if (edge.includes('e')) right = clamp(right + dx, left + minWidth,a.right);
  if (edge.includes('w')) left = clamp(left + dx,a.left,right-minWidth);
  if (edge.includes('s')) bottom = clamp(bottom + dy,top+minHeight,a.bottom);
  if (edge.includes('n')) top = clamp(top + dy,a.top,bottom-minHeight);
  return { left, top, width: right - left, height: bottom - top };
}
