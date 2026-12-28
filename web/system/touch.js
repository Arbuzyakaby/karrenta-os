// Сенсорный экран KarrentaOS 3.4 (отклик переработан в 4.1): клавиатура, жесты, шторки и тактильный отклик.
// Всё здесь срабатывает только от пальца (pointerType === 'touch') и не меняет работу мышью.
import { isTouch } from '../ui/controls.js';

const TEXT_FIELD = 'input:not([type="range"]):not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]):not([type="color"]):not([type="file"]), textarea, [contenteditable="true"]';
export const isTextField = el => Boolean(el?.matches?.(TEXT_FIELD));

export function haptic(ms = 8) {
  if (isTouch()) try { navigator.vibrate?.(ms); } catch { /* Вибрация недоступна. */ }
}

// Экранная клавиатура. Высота видимой области берётся из visualViewport: так её знают и iOS, и Android.
// Пока клавиатура открыта, окна не подгоняются под «уменьшившийся» экран, Dock прячется,
// а поле с курсором прокручивается внутри своего списка так, чтобы его было видно над клавиатурой.
function watchKeyboard(desktop) {
  const vv = window.visualViewport;
  let open = false;
  const update = () => {
    const height = vv ? vv.height : innerHeight;
    const covered = Math.max(0, (vv ? innerHeight - vv.height - vv.offsetTop : 0));
    const next = isTouch() && isTextField(document.activeElement) && (covered > 120 || innerHeight < screen.height * 0.62);
    desktop.style.setProperty('--vvh', `${Math.round(height)}px`);
    desktop.style.setProperty('--kb', `${Math.round(next ? covered : 0)}px`);
    if (next !== open) { open = next; desktop.classList.toggle('keyboard-open', open); }
  };
  vv?.addEventListener('resize', update);
  vv?.addEventListener('scroll', update);
  addEventListener('resize', update);
  document.addEventListener('focusin', event => {
    update();
    if (!isTouch() || !isTextField(event.target)) return;
    // Клавиатура выезжает около 300 мс; после неё поле аккуратно показывается, без прыжка всей страницы.
    setTimeout(() => { update(); if (document.activeElement === event.target) event.target.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, 320);
  });
  document.addEventListener('focusout', () => setTimeout(update, 60));
  update();
  return () => open;
}

// Отслеживание пальца: короткий жест без долгих удержаний. onEnd получает смещение и скорость.
function swipe(element, { start, move, end }) {
  if (!element) return;
  element.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch' || (start && start(event) === false)) return;
    const x0 = event.clientX, y0 = event.clientY, t0 = performance.now();
    const onMove = e => { if (e.pointerId === event.pointerId) move?.(e.clientX - x0, e.clientY - y0, e); };
    const onEnd = e => {
      if (e.pointerId !== event.pointerId) return;
      removeEventListener('pointermove', onMove); removeEventListener('pointerup', onEnd); removeEventListener('pointercancel', onEnd);
      const dt = Math.max(1, performance.now() - t0);
      end?.(e.clientX - x0, e.clientY - y0, { vx: (e.clientX - x0) / dt, vy: (e.clientY - y0) / dt, cancelled: e.type === 'pointercancel' });
    };
    addEventListener('pointermove', onMove, { passive: true }); addEventListener('pointerup', onEnd); addEventListener('pointercancel', onEnd);
  });
}

export function initTouch(os) {
  const { desktop } = os;
  const keyboardOpen = watchKeyboard(desktop);
  os.keyboardOpen = keyboardOpen;

  // Полоска «Домой» внизу экрана телефона: свайп вверх сворачивает окно, длинный свайп показывает все окна.
  const home = document.createElement('div');
  home.className = 'home-indicator';
  home.setAttribute('aria-hidden', 'true');
  home.innerHTML = '<i></i>';
  desktop.append(home);
  let lifted = null;
  swipe(home, {
    start: () => { lifted = os.focused(); if (!lifted) return false; },
    move: (dx, dy) => {
      const win = lifted && document.querySelector(`.window[data-win="${lifted}"]`);
      if (!win || dy > 0) return;
      const k = Math.min(1, -dy / 320);
      win.style.transition = 'none';
      win.style.transform = `translateY(${dy * 0.6}px) scale(${1 - k * 0.12})`;
      win.style.borderRadius = `${16 + k * 20}px`;
    },
    end: (dx, dy, { vy }) => {
      const win = lifted && document.querySelector(`.window[data-win="${lifted}"]`);
      if (win) { win.style.transition = ''; win.style.transform = ''; win.style.borderRadius = ''; }
      if (!lifted) return;
      if (dy < -innerHeight * 0.35) { haptic(10); os.overview(); }
      else if (dy < -60 || vy < -0.6) { haptic(8); os.minimize(lifted); }
      lifted = null;
    },
  });

  // Свайп вниз от правой части верхнего края открывает Центр управления, как на телефоне.
  swipe(document.querySelector('#edge-top'), {
    start: e => e.clientX > innerWidth * 0.55,
    end: (dx, dy) => { if (dy > 40 && Math.abs(dx) < dy) { haptic(6); os.controls(); } },
  });

  // Шторки снизу (на узком экране всплывающие окна выезжают снизу): тянуть вниз, чтобы закрыть.
  const overlays = document.querySelector('#overlays');
  let sheet = null;
  swipe(overlays, {
    start: e => {
      sheet = e.target.closest('.popup');
      if (!sheet || innerWidth >= 700) return false;
      // Тянем только за верхнюю часть или когда содержимое прокручено до начала.
      const scroller = e.target.closest('.launcher-grid, .notification-history, .overview-grid, .popup');
      if (e.clientY - sheet.getBoundingClientRect().top > 64 && scroller && scroller.scrollTop > 0) { sheet = null; return false; }
    },
    move: (dx, dy) => { if (!sheet || dy <= 0) return; sheet.style.transition = 'none'; sheet.style.translate = `0 ${dy}px`; },
    end: (dx, dy, { vy }) => {
      if (!sheet) return;
      const target = sheet; sheet = null;
      if (dy > 110 || vy > 0.7) { haptic(6); target.style.transition = 'translate .2s ease-in'; target.style.translate = '0 100%'; setTimeout(os.closeOverlay, 180); }
      else { target.style.transition = 'translate .3s cubic-bezier(.22,1,.36,1)'; target.style.translate = ''; }
    },
  });

  // 4.1: мгновенный отклик на касание. Браузер включает :active с задержкой (ждёт, не прокрутка ли это),
  // поэтому нажатую кнопку отмечаем сами в тот же кадр, а при сдвиге пальца или отпускании снимаем отметку.
  const PRESSABLE = 'button:not(:disabled), [role="button"], [role="switch"], a[href], .kd-item, .launcher-app, .desktop-shortcut, .file-main, .nw-tile, label.toggle, .segmented button';
  let pressed = null, px0 = 0, py0 = 0, releaseTimer = 0;
  const release = () => { clearTimeout(releaseTimer); if (pressed) { const el = pressed; pressed = null; releaseTimer = setTimeout(() => el.classList.remove('is-pressed'), 70); } };
  document.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch') return;
    release();
    const el = e.target.closest?.(PRESSABLE);
    if (!el || el.closest('.resize-edge, .window-titlebar > :not(button), input, textarea, [contenteditable]')) return;
    clearTimeout(releaseTimer);
    pressed = el; px0 = e.clientX; py0 = e.clientY;
    el.classList.add('is-pressed');
  }, { passive: true, capture: true });
  document.addEventListener('pointermove', e => { if (pressed && e.pointerType === 'touch' && Math.hypot(e.clientX - px0, e.clientY - py0) > 10) { pressed.classList.remove('is-pressed'); pressed = null; } }, { passive: true });
  document.addEventListener('pointerup', release, { passive: true });
  document.addEventListener('pointercancel', release, { passive: true });

  // Тактильный отклик на переключателях и удержании.
  document.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch' && e.target.closest('[role="switch"], .segmented button, .kd-item, .kp-btn, .kp-space, .calc-keys button')) haptic(6);
  }, { passive: true });
  document.addEventListener('contextmenu', e => { if (isTouch() && !isTextField(e.target)) haptic(12); });

  // Подсказки для экранной клавиатуры: кнопка «Отправить», «Найти», без автозамены в терминале.
  const hints = root => {
    root.querySelectorAll('.agent-composer textarea').forEach(el => { el.enterKeyHint = 'send'; });
    root.querySelectorAll('input[type="search"], [data-field$="search"], #launcher-search').forEach(el => { el.enterKeyHint = 'search'; });
    root.querySelectorAll('.terminal-layout input, input[name="command"]').forEach(el => { el.enterKeyHint = 'go'; el.autocapitalize = 'off'; el.spellcheck = false; el.setAttribute('autocorrect', 'off'); });
    root.querySelectorAll('.task-create input[name="title"]').forEach(el => { el.enterKeyHint = 'done'; });
    root.querySelectorAll('.address-bar input').forEach(el => { el.enterKeyHint = 'go'; el.autocapitalize = 'off'; el.spellcheck = false; el.inputMode = 'url'; });
  };
  hints(desktop);
  new MutationObserver(records => { for (const r of records) for (const n of r.addedNodes) if (n.nodeType === 1) hints(n.parentElement || n); }).observe(desktop, { childList: true, subtree: true });

  // Касание снаружи поля закрывает клавиатуру, как в приложениях: фокус снимается с поля.
  document.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch' || !keyboardOpen()) return;
    const active = document.activeElement;
    if (isTextField(active) && !e.target.closest('input, textarea, [contenteditable], button, label, select, .k-select-menu')) active.blur();
  }, { passive: true });
}
