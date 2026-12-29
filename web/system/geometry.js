const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const num = (value, fallback) => Number.isFinite(value) ? value : fallback;

export function topInset(viewport) { return 8 + (viewport.safeTop || 0); }
export const dockHides = () => false;

// Dock 7.0: фиксированная архитектурная полоса у края экрана — детерминированный резерв без скачков и вылезаний.
export function workArea(viewport, settings = {}, dock = {}) {
  const side = viewport.width < 700 ? 'bottom' : settings.dockPosition || 'bottom';
  const horizontal = side === 'bottom' || side === 'top';
  const iconSize = Number(settings.dockSize) || 44;
  const rail = horizontal ? (dock.height || Math.max(52, iconSize + 10)) : (dock.width || Math.max(56, iconSize + 14));
  const reserve = rail + 4;
  const cornerBand = settings.shellMode === 'corner' && viewport.width >= 700 ? 52 : 0;
  const corner = settings.cornerPosition || 'tr';
  const left = side === 'left' ? reserve : 6;
  const top = Math.max(topInset(viewport), side === 'top' ? reserve + (viewport.safeTop || 0) : 0, cornerBand && corner[0] === 't' ? cornerBand + (viewport.safeTop || 0) : 0);
  const right = Math.max(left + 1, viewport.width - (side === 'right' ? reserve : 6));
  const bottom = Math.max(top + 1, viewport.height - Math.max(side === 'bottom' ? reserve : 6, cornerBand && corner[0] === 'b' ? cornerBand : 0));
  return { left, top, width: right - left, height: bottom - top, right, bottom };
}

const area = viewport => viewport.area || workArea(viewport);

export function elementBounds(el) {
  if (el._bounds) return { ...el._bounds };
  if (el.offsetWidth && el.offsetHeight) return { left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight };
  return Object.fromEntries(['left', 'top', 'width', 'height'].map(key => [key, Number.parseFloat(el.style[key]) || 0]));
}

export function fitBounds(rect, viewport, minimum = { width: 320, height: 300 }) {
  const a = area(viewport);
  const availableWidth = Math.max(1, a.width);
  const availableHeight = Math.max(1, a.height);
  const rawWidth = num(rect?.width, Math.min(minimum.width, availableWidth));
  const rawHeight = num(rect?.height, Math.min(minimum.height, availableHeight));
  const width = clamp(rawWidth, Math.min(minimum.width, availableWidth), availableWidth);
  const height = clamp(rawHeight, Math.min(minimum.height, availableHeight), availableHeight);
  return {
    left: clamp(num(rect?.left, a.left), a.left, a.right - width),
    top: clamp(num(rect?.top, a.top), a.top, a.bottom - height),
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
  const a = area(viewport), minWidth = Math.min(minimum.width, a.width), minHeight = Math.min(minimum.height, a.height);
  if (edge.includes('e')) right = clamp(right + sdx, left + minWidth, a.right);
  if (edge.includes('w')) left = clamp(left + sdx, a.left, right - minWidth);
  if (edge.includes('s')) bottom = clamp(bottom + sdy, top + minHeight, a.bottom);
  if (edge.includes('n')) top = clamp(top + sdy, a.top, bottom - minHeight);
  return { left, top, width: right - left, height: bottom - top };
}
