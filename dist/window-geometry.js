const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
export function elementBounds(el) {
  if(el.offsetWidth&&el.offsetHeight)return {left:el.offsetLeft,top:el.offsetTop,width:el.offsetWidth,height:el.offsetHeight};
  return Object.fromEntries(['left','top','width','height'].map(key=>[key,Number.parseFloat(el.style[key])||0]));
}

export function fitBounds(rect, viewport, minimum = { width: 320, height: 300 }) {
  const availableWidth = Math.max(1, viewport.width - 16);
  const availableHeight = Math.max(1, viewport.height - 148);
  const width = clamp(rect.width, Math.min(minimum.width, availableWidth), availableWidth);
  const height = clamp(rect.height, Math.min(minimum.height, availableHeight), availableHeight);
  return {
    left: clamp(rect.left, 8, viewport.width - width - 8),
    top: clamp(rect.top, 48, viewport.height - height - 100),
    width,
    height,
  };
}

export function resizeBounds(rect, edge, dx, dy, viewport, minimum = { width: 320, height: 300 }) {
  const start = fitBounds(rect, viewport, minimum);
  let { left, top } = start;
  let right = left + start.width;
  let bottom = top + start.height;
  const minWidth = Math.min(minimum.width, viewport.width - 16);
  const minHeight = Math.min(minimum.height, viewport.height - 148);
  if (edge.includes('e')) right = clamp(right + dx, left + minWidth, viewport.width - 8);
  if (edge.includes('w')) left = clamp(left + dx, 8, right - minWidth);
  if (edge.includes('s')) bottom = clamp(bottom + dy, top + minHeight, viewport.height - 100);
  if (edge.includes('n')) top = clamp(top + dy, 48, bottom - minHeight);
  return { left, top, width: right - left, height: bottom - top };
}
