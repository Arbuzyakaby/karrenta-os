const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
// Высота верхней панели: на сенсорном экране кнопки крупнее, поэтому и панель выше.
export function barHeight(settings = {}, touch = false) {
  return (touch ? { compact: 36, regular: 40, large: 46 } : { compact: 28, regular: 34, large: 42 })[settings.barSize] || (touch ? 40 : 34);
}
// Нижняя граница верхней панели: «Во всю ширину» прилегает к краю, остальные стоят с отступом 8 px.
export function barBottom(viewport, settings = {}) {
  if (viewport.width < 700) return 44;
  if (settings.barAutoHide && !viewport.touch) return 8;
  return barHeight(settings, viewport.touch) + (settings.barStyle === 'full' ? 0 : 8) + 8;
}
export function workArea(viewport, settings = {}, dock = {}) {
  const side=viewport.width<700?'bottom':settings.dockPosition||'bottom';
  const hidden=settings.dockAutoHide&&!viewport.touch;
  // Парящий Dock стоит в 10 px от края, «Полоса» прилегает к нему; ещё 10 px отделяют окна от панели.
  const offset=settings.dockStyle==='bar'&&viewport.width>=700?0:10;
  const reserve=hidden?12:(side==='bottom'?(dock.height||Number(settings.dockSize||48)+30):(dock.width||Number(settings.dockSize||48)+24))+offset+10;
  const left=side==='left'?reserve:8,top=barBottom(viewport,settings);
  const right=Math.max(left+1,viewport.width-(side==='right'?reserve:8));
  const bottom=Math.max(top+1,viewport.height-(side==='bottom'?reserve:8));
  return {left,top,width:right-left,height:bottom-top,right,bottom};
}
const area = viewport => viewport.area || {left:8,top:48,right:viewport.width-8,bottom:viewport.height-100,width:Math.max(1,viewport.width-16),height:Math.max(1,viewport.height-148)};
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
