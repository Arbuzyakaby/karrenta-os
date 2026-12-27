// Системные элементы управления KarrentaOS 3.3: собственные выпадающие списки и заполненные ползунки.
// Настоящий <select> остаётся в разметке и хранит значение: приложения продолжают слушать его input и change.
import { icon, esc } from './icons.js';
import { viewWidth, viewHeight, rect as screenRect } from '../system/scale.js';

let menu = null;
let bubbleRoot = null;
let sliderBubble = null;
let activeRange = null;
let bubbleHideTimer = null;

function expressiveEnabled(root = bubbleRoot || document.querySelector('#desktop')) {
  return Boolean(root && root.dataset.design === 'material' && root.dataset.konturExpressive !== 'false');
}

function formatSliderValue(range) {
  if (range.dataset.field === 'music-seek') {
    const total = Math.max(0, Math.round(Number(range.value) || 0));
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
  }
  if (range.dataset.unit) return `${range.value}${range.dataset.unit}`;
  const out = range.nextElementSibling?.matches?.('output, [data-pa-out]')
    ? range.nextElementSibling
    : range.parentElement?.querySelector?.('output, [data-pa-out]');
  if (out) {
    const text = out.textContent?.trim() || '';
    const match = text.match(/(%|px|°|мс|ms|с|s)$/i);
    if (match) return `${range.value}${match[1]}`;
  }
  if (range.dataset.systemRange === 'brightness' || range.dataset.systemRange === 'volume') {
    return `${range.value}%`;
  }
  return String(range.value);
}

function ensureBubble() {
  const host = bubbleRoot || document.querySelector('#desktop');
  if (!host) return null;
  if (sliderBubble && sliderBubble.parentElement === host) return sliderBubble;
  sliderBubble?.remove();
  sliderBubble = document.createElement('div');
  sliderBubble.className = 'knt-slider-bubble';
  sliderBubble.setAttribute('aria-hidden', 'true');
  host.append(sliderBubble);
  return sliderBubble;
}

function positionBubble(range, bubble) {
  const r = screenRect(range);
  const rawFill = parseFloat(range.style.getPropertyValue('--fill-n'));
  const part = Number.isFinite(rawFill)
    ? Math.max(0, Math.min(1, rawFill))
    : (() => {
      const min = Number(range.min || 0), max = Number(range.max || 100), value = Number(range.value);
      return max > min ? Math.max(0, Math.min(1, (value - min) / (max - min))) : 0;
    })();
  const x = r.left + 2 + Math.max(0, r.width - 4) * part;
  const vw = viewWidth();
  const halfW = (bubble.offsetWidth || 40) / 2;
  const left = Math.max(halfW + 8, Math.min(vw - halfW - 8, x));
  const top = Math.max(8, r.top - (bubble.offsetHeight || 28) - 8);
  bubble.style.left = `${left}px`;
  bubble.style.top = `${top}px`;
}

export function showSliderBubble(range) {
  if (!range?.matches?.('input[type="range"]') || !range.isConnected) return;
  if (!expressiveEnabled()) { hideSliderBubble(); return; }
  clearTimeout(bubbleHideTimer);
  bubbleHideTimer = null;
  fill(range);
  const bubble = ensureBubble();
  if (!bubble) return;
  activeRange = range;
  bubble.textContent = formatSliderValue(range);
  positionBubble(range, bubble);
  bubble.classList.add('visible');
}

export function hideSliderBubble() {
  clearTimeout(bubbleHideTimer);
  bubbleHideTimer = null;
  if (activeRange) {
    activeRange.classList.remove('is-dragging');
    activeRange = null;
  }
  sliderBubble?.classList.remove('visible');
}

function fill(range) {
  const min = Number(range.min || 0), max = Number(range.max || 100), value = Number(range.value);
  const part = max > min ? (value - min) / (max - min) : 0;
  range.style.setProperty('--fill', `${part * 100}%`);
  // Доля: заливка заканчивается ровно под центром бегунка на любом значении.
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
  bubbleRoot = root;
  enhanceControls(root);
  // Приложения перерисовывают окна целиком, поэтому новые элементы подхватываются наблюдателем.
  new MutationObserver(records => {
    if (menu && !menu.button.isConnected) closeMenu();
    if (activeRange && !activeRange.isConnected) hideSliderBubble();
    for (const record of records) for (const node of record.addedNodes) if (node.nodeType === 1) {
      if (node.matches('select')) enhanceSelect(node);
      else if (node.matches('input[type="range"]')) fill(node);
      else if (node.firstElementChild) enhanceControls(node);
    }
  }).observe(root, { childList: true, subtree: true });
  root.addEventListener('pointerdown', event => {
    const range = event.target.closest?.('input[type="range"]');
    if (!range || !expressiveEnabled(root)) return;
    range.classList.add('is-dragging');
    showSliderBubble(range);
  }, true);
  root.addEventListener('input', event => {
    if (!event.target.matches?.('input[type="range"]')) return;
    fill(event.target);
    if (expressiveEnabled(root) && (event.target === activeRange || event.target.classList.contains('is-dragging') || document.activeElement === event.target)) {
      showSliderBubble(event.target);
    }
  }, true);
  root.addEventListener('keydown', event => {
    if (!event.target.matches?.('input[type="range"]')) return;
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) return;
    if (!expressiveEnabled(root)) return;
    const range = event.target;
    requestAnimationFrame(() => {
      if (!range.isConnected) return;
      showSliderBubble(range);
      clearTimeout(bubbleHideTimer);
      bubbleHideTimer = setTimeout(() => { if (!range.classList.contains('is-dragging')) hideSliderBubble(); }, 850);
    });
  }, true);
  root.addEventListener('blur', event => {
    if (event.target === activeRange) hideSliderBubble();
  }, true);
  document.addEventListener('pointerup', () => { if (activeRange) hideSliderBubble(); }, true);
  document.addEventListener('pointercancel', () => { if (activeRange) hideSliderBubble(); }, true);
  document.addEventListener('pointerdown', event => { if (menu && !menu.list.contains(event.target) && !menu.button.contains(event.target)) closeMenu(); }, true);
  addEventListener('resize', () => { closeMenu(); if (activeRange) hideSliderBubble(); });
  root.addEventListener('scroll', event => {
    if (menu && !menu.list.contains(event.target)) closeMenu();
    if (activeRange) hideSliderBubble();
  }, true);
}
