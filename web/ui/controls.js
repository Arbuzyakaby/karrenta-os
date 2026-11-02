// Системные элементы управления KarrentaOS 3.3: собственные выпадающие списки и заполненные ползунки.
// Настоящий <select> остаётся в разметке и хранит значение: приложения продолжают слушать его input и change.
import { icon, esc } from './icons.js';
import { viewWidth, viewHeight, rect as screenRect } from '../system/scale.js';

let menu = null;

function fill(range) {
  const min = Number(range.min || 0), max = Number(range.max || 100), value = Number(range.value);
  const part = max > min ? (value - min) / (max - min) : 0;
  range.style.setProperty('--fill', `${part * 100}%`);
  // Доля для SkeuoMint: заливка заканчивается ровно под центром бегунка на любом значении.
  range.style.setProperty('--fill-n', String(part));
}

function label(select) {
  const option = select.options[select.selectedIndex];
  return option ? option.textContent : '';
}

// Сенсорный экран: включённый в Настройках режим или палец как основной указатель.
export function isTouch() {
  const mode = document.querySelector('#desktop')?.dataset.touch;
  if (mode === 'true') return true;
  if (mode === 'false') return false;
  try { return matchMedia('(pointer: coarse)').matches; } catch { return false; }
}

// Фокус, который система ставит сама (не по нажатию пользователя). На сенсорном экране он открыл бы
// клавиатуру без спроса, поэтому там поле только подсвечивается, а клавиатура появляется по касанию.
export function autoFocus(element) {
  if (!element || isTouch()) return false;
  element.focus({ preventScroll: true });
  return true;
}

function enhanceSelect(select) {
  if (select.dataset.kSelect || select.nextElementSibling?.classList.contains('k-select')) {
    // Список уже улучшен, а разметка обновилась на месте: подпись и доступность берём из нового состояния.
    // Перерисовка могла снять с родного списка служебные атрибуты — без них он снова виден рядом с нашим.
    const button = select.nextElementSibling;
    if (button?.classList.contains('k-select')) {
      select.dataset.kSelect = '1';
      select.classList.add('k-select-native');
      select.tabIndex = -1;
      select.setAttribute('aria-hidden', 'true');
      const value = button.querySelector('.k-select-value');
      if (value && value.textContent !== label(select)) value.textContent = label(select);
      button.disabled = select.disabled;
    } else { delete select.dataset.kSelect; enhanceSelect(select); }
    return;
  }
  if (select.multiple || select.closest('[data-native-select]')) return;
  select.dataset.kSelect = '1';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'k-select';
  button.setAttribute('aria-haspopup', 'listbox');
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-label', select.getAttribute('aria-label') || label(select));
  button.innerHTML = `<span class="k-select-value">${esc(label(select))}</span>${icon('chevron')}`;
  button.disabled = select.disabled;
  select.classList.add('k-select-native');
  select.tabIndex = -1;
  select.setAttribute('aria-hidden', 'true');
  select.after(button);
  button.addEventListener('click', () => (menu?.select === select ? closeMenu() : openMenu(select, button)));
  button.addEventListener('keydown', event => {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) { event.preventDefault(); openMenu(select, button); }
  });
  select.addEventListener('change', () => { button.querySelector('.k-select-value').textContent = label(select); });
}

function choose(select, index) {
  if (index < 0 || select.selectedIndex === index) { closeMenu(true); return; }
  select.selectedIndex = index;
  closeMenu(true);
  select.dispatchEvent(new Event('input', { bubbles: true }));
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

function openMenu(select, button) {
  closeMenu();
  const list = document.createElement('div');
  list.className = 'k-select-menu';
  list.setAttribute('role', 'listbox');
  list.tabIndex = -1;
  const options = [...select.options];
  list.innerHTML = options.map((option, i) => `<button type="button" role="option" class="k-option ${i === select.selectedIndex ? 'selected' : ''}" aria-selected="${i === select.selectedIndex}" data-index="${i}" ${option.disabled ? 'disabled' : ''}><span>${esc(option.textContent)}</span>${i === select.selectedIndex ? icon('check') : ''}</button>`).join('');
  (document.querySelector('#desktop') || document.body).append(list);
  // Меню ставится под кнопкой, а если внизу мало места — над ней.
  const r = screenRect(button), height = Math.min(list.scrollHeight, 320), vw = viewWidth(), vh = viewHeight();
  const below = vh - r.bottom - 12, above = r.top - 12;
  const up = below < Math.min(height, 200) && above > below;
  list.style.minWidth = `${Math.max(r.width, 160)}px`;
  list.style.left = `${Math.max(8, Math.min(r.left, vw - Math.max(r.width, 160) - 8))}px`;
  list.style.maxHeight = `${Math.max(120, Math.min(320, up ? above : below))}px`;
  if (up) { list.style.bottom = `${vh - r.top + 6}px`; list.classList.add('up'); }
  else list.style.top = `${r.bottom + 6}px`;
  button.setAttribute('aria-expanded', 'true');
  button.classList.add('open');
  menu = { select, button, list, active: Math.max(0, select.selectedIndex), typed: '', typedAt: 0 };
  const current = list.querySelector('.selected');
  if (current) list.scrollTop = current.offsetTop - list.clientHeight / 2 + current.offsetHeight / 2;
  highlight(menu.active);
  list.addEventListener('click', event => { const item = event.target.closest('[data-index]'); if (item && !item.disabled) choose(select, Number(item.dataset.index)); });
  list.addEventListener('pointermove', event => { const item = event.target.closest('[data-index]'); if (item) highlight(Number(item.dataset.index), false); });
  list.addEventListener('keydown', onMenuKey);
  list.focus({ preventScroll: true });
}

function highlight(index, scroll = true) {
  if (!menu) return;
  const items = [...menu.list.querySelectorAll('[data-index]')];
  menu.active = Math.max(0, Math.min(items.length - 1, index));
  items.forEach((item, i) => item.classList.toggle('active', i === menu.active));
  if (scroll) items[menu.active]?.scrollIntoView({ block: 'nearest' });
}

function onMenuKey(event) {
  if (!menu) return;
  const count = menu.select.options.length;
  if (event.key === 'ArrowDown') { event.preventDefault(); highlight(menu.active + 1); }
  else if (event.key === 'ArrowUp') { event.preventDefault(); highlight(menu.active - 1); }
  else if (event.key === 'Home') { event.preventDefault(); highlight(0); }
  else if (event.key === 'End') { event.preventDefault(); highlight(count - 1); }
  else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(menu.select, menu.active); }
  else if (event.key === 'Escape' || event.key === 'Tab') { event.preventDefault(); event.stopPropagation(); closeMenu(true); }
  else if (event.key.length === 1) {
    // Быстрый переход по первым буквам, как в системных списках.
    const now = Date.now();
    menu.typed = (now - menu.typedAt < 700 ? menu.typed : '') + event.key.toLowerCase();
    menu.typedAt = now;
    const index = [...menu.select.options].findIndex(option => option.textContent.trim().toLowerCase().startsWith(menu.typed));
    if (index >= 0) highlight(index);
  }
}

export function closeMenu(refocus = false) {
  if (!menu) return;
  const { button, list } = menu;
  menu = null;
  list.remove();
  button.setAttribute('aria-expanded', 'false');
  button.classList.remove('open');
  if (refocus && button.isConnected) button.focus({ preventScroll: true });
}

export function enhanceControls(root) {
  root.querySelectorAll('select').forEach(enhanceSelect);
  root.querySelectorAll('input[type="range"]').forEach(fill);
}

export function initControls(root = document.querySelector('#desktop')) {
  enhanceControls(root);
  // Приложения перерисовывают окна целиком, поэтому новые элементы подхватываются наблюдателем.
  new MutationObserver(records => {
    if (menu && !menu.button.isConnected) closeMenu();
    for (const record of records) for (const node of record.addedNodes) if (node.nodeType === 1) {
      if (node.matches('select')) enhanceSelect(node);
      else if (node.matches('input[type="range"]')) fill(node);
      else if (node.firstElementChild) enhanceControls(node);
    }
  }).observe(root, { childList: true, subtree: true });
  root.addEventListener('input', event => { if (event.target.matches?.('input[type="range"]')) fill(event.target); }, true);
  document.addEventListener('pointerdown', event => { if (menu && !menu.list.contains(event.target) && !menu.button.contains(event.target)) closeMenu(); }, true);
  addEventListener('resize', () => closeMenu());
  root.addEventListener('scroll', event => { if (menu && !menu.list.contains(event.target)) closeMenu(); }, true);
}
