// Движение элементов внутри окна при перерисовке (FLIP).
// Окно обновляется на месте (morph.js), поэтому без этого слоя строки списков появляются, исчезают
// и переставляются рывком. Элементы с data-id узнаются до и после перерисовки:
// новые мягко проявляются, оставшиеся доезжают до нового места, удалённые растворяются призраком.
import { rect } from './scale.js';

const EASE_OUT = 'cubic-bezier(.23,1,.32,1)';
const EASE_MOVE = 'cubic-bezier(.65,0,.35,1)';
const MAX_TRACKED = 160;   // больше элементов — слишком дорого измерять при каждой перерисовке
const MAX_ENTER = 14, MAX_EXIT = 10, MAX_MOVE = 60, MAX_CLONES = 40;
const running = new WeakMap();

const sig = el => el.tagName + '.' + (el.classList[0] || '');
// Внутри холста, терминала и встроенных страниц движение только мешает.
// Лента ассистента обновляется на каждый кусок ответа и уже имеет своё появление сообщений.
const SKIP = '.terminal-output, .paint-stage, .agent-log, iframe, canvas, [data-no-motion], .k-ghost';
const ITEM = 'li, article, tr, a, [role="option"], [role="row"], [role="listitem"], [role="treeitem"], [role="gridcell"], [role="tab"]';

// data-id часто стоит на кнопках внутри строки. Двигать нужно саму строку: поднимаемся от кнопки,
// пока родитель не содержит чужих id, и берём верхний узел, который повторяется среди соседей
// (строка списка) или по смыслу является элементом списка.
const CONTROL = 'button, input, label, select, textarea, span, svg, b, i, small, img';
function itemOf(el, root, mixed) {
  const id = el.dataset.id;
  let node = el, semantic = el.matches(ITEM) ? el : null, repeated = null, outer = null;
  for (;;) {
    const parent = node.parentElement;
    if (!parent || parent === root) break;
    const s = sig(node);
    if ([...parent.children].some(sib => sib !== node && sig(sib) === s)) { if (!repeated && !node.matches(CONTROL)) repeated = node; outer = node; }
    if (mixed.has(parent)) break;
    node = parent;
    if (!semantic && node.matches(ITEM)) semantic = node;
  }
  // Ближайшая строка списка: элемент по смыслу, иначе повторяющийся блок. Кнопки внутри строки
  // тоже повторяются, а группа из одной строки — тоже, поэтому берём нижний подходящий узел.
  if (semantic && repeated) return semantic.contains(repeated) ? repeated : semantic;
  return semantic || repeated || outer || el;
}

function tracked(root) {
  const list = root.querySelectorAll('[data-id]');
  if (list.length > MAX_TRACKED) return null;
  // Узлы, внутри которых лежат строки с разными id (сами списки), — один проход вверх от каждой строки.
  const owner = new Map(), mixed = new Set();
  for (const el of list) {
    for (let p = el.parentElement; p && p !== root; p = p.parentElement) {
      if (mixed.has(p)) break;
      const id = owner.get(p);
      if (id === undefined) owner.set(p, el.dataset.id);
      else if (id !== el.dataset.id) mixed.add(p);
    }
  }
  const map = new Map(), dup = new Set(), seen = new Set();
  for (const el of list) {
    if (el.closest(SKIP)) continue;
    const item = itemOf(el, root, mixed);
    if (seen.has(item)) continue;
    seen.add(item);
    const key = el.dataset.id + '|' + sig(item);
    if (map.has(key)) dup.add(key); else map.set(key, item);
  }
  dup.forEach(key => map.delete(key));   // один и тот же id в двух местах — не угадываем, какой куда
  return map;
}
const visible = r => r.width > 0 && r.height > 0;

// Снимок до перерисовки: где стоял каждый элемент и его копия на случай, если он исчезнет.
export function snapshot(root) {
  // Призраки прошлой перерисовки убираем, иначе morph примет их за строки списка.
  root.querySelectorAll('.k-ghost').forEach(g => g.remove());
  const map = tracked(root);
  if (!map) return null;
  const items = new Map(), box = rect(root), area = box.width * box.height;
  let clones = 0;
  for (const [key, el] of map) {
    const r = rect(el);
    if (!visible(r)) continue;
    // Копия снимается сейчас: при перерисовке тот же узел может достаться соседней строке.
    const onScreen = r.bottom > box.top && r.top < box.bottom, small = r.width * r.height <= area * .35;
    const ghost = onScreen && small && clones < MAX_CLONES ? (clones++, el.cloneNode(true)) : null;
    const parents = [];
    for (let p = el.parentElement; p && parents.length < 4; p = p.parentElement) { parents.push(p); if (p === root) break; }
    items.set(key, { r, ghost, parents });
  }
  return { items, box };
}

function stop(el) { running.get(el)?.forEach(a => a.cancel()); running.delete(el); }
function play(el, frames, options) {
  const a = el.animate(frames, { fill: 'backwards', ...options });
  const list = running.get(el) || []; list.push(a); running.set(el, list);
  a.finished.then(() => { const l = running.get(el); if (l) { l.splice(l.indexOf(a), 1); if (!l.length) running.delete(el); } }, () => {});
  return a;
}
// Своя CSS-анимация появления (k-row, air-rise) уже идёт — вторая не нужна.
const ownEntrance = el => el.getAnimations().some(a => a instanceof CSSAnimation && a.playState === 'running');

export function settle(root, before, ms = v => v) {
  if (!before) return;
  const after = tracked(root);
  if (!after) return;
  const box = rect(root);
  // Окно сдвинулось или поменяло размер вместе с перерисовкой — сравнивать прямоугольники бессмысленно.
  if (Math.abs(box.width - before.box.width) > 1 || Math.abs(box.height - before.box.height) > 1) return;
  const ox = box.left - before.box.left, oy = box.top - before.box.top;

  let kept = 0;
  const entered = [], moved = [];
  for (const [key, el] of after) {
    const prev = before.items.get(key);
    if (!prev) { entered.push(el); continue; }
    kept++;
    stop(el);
    const r = rect(el);
    if (!visible(r)) continue;
    const dx = prev.r.left + ox - r.left, dy = prev.r.top + oy - r.top;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
    moved.push({ el, dx, dy, sx: prev.r.width / r.width, sy: prev.r.height / r.height });
  }
  const removed = [...before.items].filter(([key]) => !after.has(key)).map(([, v]) => v);

  // Список сменился целиком (другая папка, другой месяц): лёгкий каскад, без призраков.
  const swap = kept === 0 && before.items.size > 0 && entered.length > 0;
  if (moved.length <= MAX_MOVE) for (const { el, dx, dy, sx, sy } of moved) {
    const resize = Math.abs(sx - 1) > .02 || Math.abs(sy - 1) > .02;
    // Размер меняется — двигаем только положение: растянутый текст выглядит хуже, чем мгновенная смена высоты.
    play(el, [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }],
      { duration: ms(resize ? 220 : 280), easing: EASE_MOVE, composite: 'add' });
  }
  const area = box.width * box.height;
  let n = 0;
  for (const el of entered) {
    if (n >= MAX_ENTER) break;
    const r = rect(el);
    if (!visible(r) || r.bottom < box.top || r.top > box.bottom || ownEntrance(el)) continue;
    const big = r.width * r.height > area * .35;
    const delay = swap ? Math.min(n, 8) * 22 : (removed.length ? 60 : 0);
    play(el, big
      ? [{ opacity: 0 }, { opacity: 1 }]
      : [{ opacity: 0, transform: 'translateY(6px) scale(.98)' }, { opacity: 1, transform: 'none' }],
      { duration: ms(big ? 200 : 240), delay: ms(delay), easing: EASE_OUT });
    n++;
  }
  if (swap) return;
  // Призрак: копия удалённого элемента в его же списке, на старом месте, растворяется.
  let shown = 0;
  for (const { r, ghost, parents } of removed) {
    // Список мог исчезнуть вместе со строкой (последняя задача в группе) — тогда призрак встаёт выше.
    const parent = parents.find(p => p.isConnected && root.contains(p));
    if (!ghost || !parent || shown >= MAX_EXIT) continue;
    shown++;
    ghost.removeAttribute('data-id');
    ghost.removeAttribute('id');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.inert = true;
    ghost.classList.add('k-ghost');
    Object.assign(ghost.style, { position: 'absolute', margin: '0', left: '0', top: '0', width: r.width + 'px', height: r.height + 'px', pointerEvents: 'none', zIndex: '5', boxSizing: 'border-box', animation: 'none', transition: 'none' });
    parent.append(ghost);
    const at = rect(ghost);
    ghost.style.left = r.left + ox - at.left + 'px';
    ghost.style.top = r.top + oy - at.top + 'px';
    ghost.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.96)' }], { duration: ms(180), easing: EASE_OUT, fill: 'forwards' })
      .finished.finally(() => ghost.remove());
  }
}
