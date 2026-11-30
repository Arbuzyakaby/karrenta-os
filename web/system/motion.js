export function genieFrames(rect,target,side='bottom',restoring=false){
  const dx=target.x-(rect.left+rect.width/2),dy=target.y-(rect.top+rect.height/2);
  const full='polygon(0% 0%, 50% 0%, 100% 0%, 100% 50%, 100% 100%, 50% 100%, 0% 100%, 0% 50%)';
  const shapes={bottom:'polygon(0% 0%, 50% 0%, 100% 0%, 84% 48%, 56% 100%, 50% 100%, 44% 100%, 16% 48%)',left:'polygon(0% 44%, 52% 16%, 100% 0%, 100% 50%, 100% 100%, 52% 84%, 0% 56%, 0% 50%)',right:'polygon(0% 0%, 48% 16%, 100% 44%, 100% 50%, 100% 56%, 48% 84%, 0% 100%, 0% 50%)',top:'polygon(44% 0%, 50% 0%, 56% 0%, 84% 52%, 100% 100%, 50% 100%, 0% 100%, 16% 52%)'};
  const horizontal=side==='left'||side==='right';
  const frames=[
    {offset:0,transform:'translate(0px,0px) scale(1,1)',clipPath:full,opacity:1},
    {offset:.3,transform:`translate(${dx*.04}px,${dy*.04}px) scale(${horizontal?'1,.96':'.96,1'})`,clipPath:shapes[side]||shapes.bottom,opacity:1},
    {offset:.64,transform:`translate(${dx*.48}px,${dy*.48}px) scale(${horizontal?'.48,.24':'.24,.48'})`,clipPath:shapes[side]||shapes.bottom,opacity:.95},
    {offset:1,transform:`translate(${dx}px,${dy}px) scale(.025,.025)`,clipPath:shapes[side]||shapes.bottom,opacity:0},
  ];
  return restoring?frames.slice().reverse().map(f=>({...f,offset:1-f.offset})):frames;
}

// Встряска окна (Aero Shake): за последние 700 мс указатель несколько раз резко сменил направление.
// Считаются развороты по горизонтали или по вертикали, каждый с размахом не меньше amp пикселей.
export const SHAKE = { low: { turns: 5, amp: 40 }, normal: { turns: 4, amp: 26 }, high: { turns: 3, amp: 16 } };
export function detectShake(samples, sensitivity = 'normal', windowMs = 700) {
  const { turns, amp } = SHAKE[sensitivity] || SHAKE.normal;
  const last = samples.at(-1);
  if (!last) return false;
  const recent = samples.filter(p => last.t - p.t <= windowMs);
  const count = axis => {
    let dir = 0, extreme = recent[0]?.[axis], n = 0;
    for (const p of recent) {
      const d = p[axis] - extreme;
      if (dir >= 0 && d > 0) { extreme = p[axis]; dir = 1; continue; }
      if (dir <= 0 && d < 0) { extreme = p[axis]; dir = -1; continue; }
      // Разворот засчитывается, когда указатель ушёл от крайней точки на amp в обратную сторону.
      if (Math.abs(d) >= amp) { n++; dir = -dir; extreme = p[axis]; }
    }
    return n;
  };
  return count('x') >= turns || count('y') >= turns;
}

// Класс ширины окна: приложения перестраиваются по нему (шторка вместо боковой панели, меню «⋯» вместо кнопок).
export function spanOf(width) { return width < 440 ? 'xs' : width < 640 ? 's' : width < 900 ? 'm' : width < 1240 ? 'l' : 'xl'; }

// Новое окно встаёт в рабочей области: Файлы слева, Блокнот справа, остальные каскадом от центра.
export function placeWindow(app, area, width, height, index = 0) {
  const w = Math.min(width, area.width), h = Math.min(height, area.height);
  const step = (index % 6) * 28;
  const center = { left: area.left + (area.width - w) / 2, top: area.top + Math.max(0, (area.height - h) / 2 - 12) };
  if (app === 'files') return { left: area.left + Math.max(16, area.width * .08) + step, top: area.top + Math.max(12, area.height * .06) + step, width: w, height: h };
  if (app === 'notes') return { left: area.right - w - Math.max(16, area.width * .06) - step, top: area.top + Math.max(40, area.height * .2) + step, width: w, height: h };
  return { left: center.left + step, top: center.top + step, width: w, height: h };
}

// Окно появляется из капли или всплывает; закрывается, испаряясь.
export function openFrames(style, radius = 18) {
  if (style === 'rise') return [{ opacity: 0, transform: 'translateY(16px) scale(.985)' }, { opacity: 1, transform: 'none' }];
  return [
    { opacity: 0, transform: 'scale(.86)', borderRadius: '44%', filter: 'blur(8px)' },
    { offset: .45, opacity: 1, filter: 'blur(0px)', borderRadius: radius * 2.4 + 'px' },
    { opacity: 1, transform: 'none', borderRadius: radius + 'px', filter: 'blur(0px)' },
  ];
}
export const closeFrames = [{ opacity: 1, transform: 'none', filter: 'blur(0px)' }, { opacity: 0, transform: 'translateY(-8px) scale(.94)', filter: 'blur(6px)' }];
// FLIP: окно перелетает из старого прямоугольника в новый (разворачивание, привязка, четверти).
export function flipFrames(from, to) {
  const sx = from.width / Math.max(1, to.width), sy = from.height / Math.max(1, to.height);
  const dx = from.left - to.left, dy = from.top - to.top;
  return [{ transformOrigin: '0 0', transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` }, { transformOrigin: '0 0', transform: 'none' }];
}
