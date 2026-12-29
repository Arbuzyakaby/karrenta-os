// Обновление окна на месте: новая разметка сравнивается с текущей, и меняется только то, что отличается.
// Элементы, которые остались на своих местах, не пересоздаются. Поэтому поле ввода сохраняет фокус
// (экранная клавиатура не закрывается), списки — прокрутку, холст — рисунок, а встроенная страница не перезагружается.

// Свойства, которые пользователь меняет сам: их не перезаписываем у элемента в фокусе.
function syncFormState(from, to) {
  const tag = from.tagName;
  if (tag === 'INPUT') {
    if (from.type === 'checkbox' || from.type === 'radio') from.checked = to.hasAttribute('checked');
    else if (from !== document.activeElement && from.type !== 'file') {
      const value = to.getAttribute('value') ?? '';
      if (from.value !== value) from.value = value;
    }
  } else if (tag === 'TEXTAREA') {
    if (from !== document.activeElement && from.value !== to.value) from.value = to.value;
  } else if (tag === 'SELECT') {
    const selected = [...to.options].findIndex(option => option.hasAttribute('selected'));
    const index = selected >= 0 ? selected : 0;
    if (from.selectedIndex !== index) from.selectedIndex = index;
  }
}

// Атрибуты, которые добавляют системные улучшения (свои выпадающие списки), разметка о них не знает.
const ENHANCED = new Set(['data-k-select', 'tabindex', 'aria-hidden']);
// Подсказки для экранной клавиатуры ставит touch.js; если разметка их не задаёт, они сохраняются.
const KEEP = new Set(['enterkeyhint', 'autocapitalize', 'autocorrect', 'spellcheck', 'inputmode']);

function syncAttributes(from, to) {
  const enhanced = from.hasAttribute('data-k-select');
  for (const { name } of [...from.attributes]) {
    if (to.hasAttribute(name)) continue;
    if (enhanced && ENHANCED.has(name)) continue;
    if (KEEP.has(name)) continue;
    // Раскрытый пользователем блок остаётся раскрытым, пока разметка явно не раскрывает его сама.
    if (name === 'open' && from.tagName === 'DETAILS') continue;
    from.removeAttribute(name);
  }
  for (const { name, value } of [...to.attributes]) {
    if (enhanced && name === 'class') {
      const next = value.split(/\s+/).includes('k-select-native') ? value : `${value} k-select-native`.trim();
      if (from.getAttribute('class') !== next) from.setAttribute('class', next);
      continue;
    }
    if (from.getAttribute(name) !== value) from.setAttribute(name, value);
  }
}

function same(a, b) {
  return a.nodeType === b.nodeType && a.nodeName === b.nodeName;
}

function morphNode(from, to) {
  if (from.nodeType === Node.TEXT_NODE || from.nodeType === Node.COMMENT_NODE) {
    if (from.nodeValue !== to.nodeValue) from.nodeValue = to.nodeValue;
    return;
  }
  // Static icon subtrees have no live form values to synchronize.
  if (from.localName === 'svg' && from.isEqualNode(to)) return;
  syncAttributes(from, to);
  // Содержимое textarea задаётся через value, а дочерний текст только мешает.
  if (from.tagName === 'TEXTAREA') { syncFormState(from, to); return; }
  if (from.tagName === 'SELECT') { morphChildren(from, to); syncFormState(from, to); return; }
  syncFormState(from, to);
  morphChildren(from, to);
}

// Узлы считаются «тем же блоком», если совпадают тег и первый класс: так панель, появившаяся сверху,
// вставляется перед остальными, а не сдвигает и не пересоздаёт всё, что ниже (вместе с полем ввода).
function signature(node) {
  if (node.nodeType !== 1) return node.nodeName;
  return node.nodeName + '.' + (node.getAttribute('class') || '').trim().split(/\s+/)[0];
}

function removeNode(node) {
  if (node.nodeType === 1 && node.hasAttribute('data-k-select') && node.nextElementSibling?.classList.contains('k-select')) node.nextElementSibling.remove();
  node.remove();
}

const LOOKAHEAD = 8;

export function morphChildren(from, to) {
  // Кнопки своих выпадающих списков живут только в текущем DOM, их пропускаем при сравнении.
  const current = [...from.childNodes].filter(node => !(node.nodeType === 1 && node.classList.contains('k-select')));
  const next = [...to.childNodes];
  let ci = 0;
  for (let ni = 0; ni < next.length; ni++) {
    const b = next[ni], a = current[ci];
    if (!a) { from.append(b.cloneNode(true)); continue; }
    if (signature(a) === signature(b)) { morphNode(a, b); ci++; continue; }
    // Вставка: текущий узел встретится в новой разметке чуть дальше — значит, перед ним появился новый.
    let inserted = false;
    for (let j = ni + 1; j < Math.min(next.length, ni + LOOKAHEAD); j++) if (signature(next[j]) === signature(a)) { inserted = true; break; }
    if (inserted) { from.insertBefore(b.cloneNode(true), a); continue; }
    // Удаление: нужный узел есть чуть дальше в текущем DOM — значит, узлы перед ним исчезли.
    let found = -1;
    for (let j = ci + 1; j < Math.min(current.length, ci + LOOKAHEAD); j++) if (signature(current[j]) === signature(b)) { found = j; break; }
    if (found >= 0) {
      while (ci < found) removeNode(current[ci++]);
      morphNode(current[ci++], b);
      continue;
    }
    if (same(a, b)) morphNode(a, b);
    else { from.insertBefore(b.cloneNode(true), a); removeNode(a); }
    ci++;
  }
  while (ci < current.length) removeNode(current[ci++]);
}

export function morph(root, html) {
  const template = document.createElement('template');
  template.innerHTML = html;
  morphChildren(root, template.content);
}
