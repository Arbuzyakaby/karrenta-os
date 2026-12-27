const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const num = (value, fallback) => Number.isFinite(value) ? value : fallback;
// Верхней панели нет с 4.0: окна начинаются в 8 px от верхнего края (и ниже выреза экрана телефона).
export function topInset(viewport) { return 8 + (viewport.safeTop || 0); }
export const dockHides = (settings, viewport) => !viewport.touch && (settings.dockAutoHide === 'always' || settings.dockAutoHide === 'smart' || settings.dockAutoHide === true);
export function workArea(viewport, settings = {}, dock = {}) {
  const side=viewport.width<700?'bottom':settings.dockPosition||'bottom';
  const hidden=dockHides(settings,viewport),horizontal=side==='bottom'||side==='top';
  // Парящий Dock стоит в «Отступе от края» (10 px), «Полоса» прилегает к краю; ещё 10 px отделяют окна от панели.
  const margin=Number.isFinite(Number(settings.dockMargin))?Number(settings.dockMargin):10;
  const offset=settings.dockStyle==='bar'&&viewport.width>=700?0:viewport.width<700?10:margin;
  const reserve=hidden?12:(horizontal?(dock.height||Number(settings.dockSize||48)+30):(dock.width||Number(settings.dockSize||48)+24))+offset+10;
  // Капля в углу (40 px + 12 px отступа) лежит поверх окон и закрывала бы их кнопки: освобождаем под неё полосу.
  const cornerBand=settings.shellMode==='corner'&&viewport.width>=700?58:0,corner=settings.cornerPosition||'tr';
  const left=side==='left'?reserve:8;
  const top=Math.max(topInset(viewport),side==='top'?reserve+(viewport.safeTop||0):0,cornerBand&&corner[0]==='t'?cornerBand+(viewport.safeTop||0):0);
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
  const rawWidth = num(rect?.width, Math.min(minimum.width, availableWidth));
  const rawHeight = num(rect?.height, Math.min(minimum.height, availableHeight));
  const width = clamp(rawWidth, Math.min(minimum.width, availableWidth), availableWidth);
  const height = clamp(rawHeight, Math.min(minimum.height, availableHeight), availableHeight);
  return {
    left: clamp(num(rect?.left, a.left),a.left,a.right-width),
    top: clamp(num(rect?.top, a.top),a.top,a.bottom-height),
    width,
    height,
  };
}

export function resizeBounds(rect, edge, dx, dy, viewport, minimum = { width: 320, height: 300 }) {
  const start = fitBounds(rect, viewport, minimum);
  let { left, top } = start;
  let right = left + start.width;
  let bottom = top + start.height;
  const sdx = num(dx, 0), sdy = num(dy, 0);
  const a=area(viewport),minWidth=Math.min(minimum.width,a.width),minHeight=Math.min(minimum.height,a.height);
  if (edge.includes('e')) right = clamp(right + sdx, left + minWidth,a.right);
  if (edge.includes('w')) left = clamp(left + sdx,a.left,right-minWidth);
  if (edge.includes('s')) bottom = clamp(bottom + sdy,top+minHeight,a.bottom);
  if (edge.includes('n')) top = clamp(top + sdy,a.top,bottom-minHeight);
  return { left, top, width: right - left, height: bottom - top };
}
