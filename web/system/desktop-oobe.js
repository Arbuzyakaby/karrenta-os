// KarrentaOS 7.8 «How Welcome is Your Love» — Первоначальная настройка (OOBE) для десктопного приложения Windows.
import { esc, icon } from '../ui/icons.js';
import { frogBadgeHtml } from '../core/soul.js';

const OOBE_LANGS = [
  ['ru', 'Русский'],
  ['en', 'English'],
  ['be', 'Беларуская'],
  ['be-latn', 'Łacinka'],
  ['uk', 'Українська'],
  ['pl', 'Polski'],
  ['es', 'Español'],
  ['fi', 'Suomi'],
  ['tt', 'Татарча'],
  ['la', 'Latina'],
  ['ru-old', 'Дореф. русскій'],
];

const OOBE_ACCENTS = ['#EF4444', '#E11D74', '#EA580C', '#0A0A0A', '#2563EB', '#16A34A', '#7C3AED'];

const OOBE_WALLS = [
  ['editorial', 'Бумажный лист'],
  ['grid', 'Швейцарская сетка'],
  ['zune', 'Zune Обсидиан'],
  ['monolith', 'Монолит'],
  ['love', 'How Welcome is Your Love'],
  ['frog', 'Лягушка-мастер'],
];

export function openDesktopOobe(osApi, { desktopState, saveDesktopProgress, updateDesktopConfig, setDesktopAutostart, completeOobe }) {
  if (typeof document === 'undefined') return;
  let el = document.getElementById('kos-oobe-overlay');
  if (el) el.remove();

  const s = osApi?.state?.settings || {};
  const draft = {
    step: 0,
    language: s.language || 'ru',
    name: s.name && s.name !== 'Гость' ? s.name : '',
    theme: s.theme || (s.dark ? 'dark' : 'light'),
    accent: (s.accent || '#EF4444').toUpperCase(),
    wallpaper: s.wallpaper || 'editorial',
    autoSaveProgress: desktopState.oobe?.autoSaveProgress !== false,
    clipboardWatch: desktopState.config?.clipboardWatch !== false,
    minimizeToTray: desktopState.config?.minimizeToTray !== false,
    autostart: Boolean(desktopState.config?.autostart),
  };

  el = document.createElement('div');
  el.id = 'kos-oobe-overlay';
  el.className = 'kos-oobe';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'Первоначальная настройка KarrentaOS 7.8 «How Welcome is Your Love»');
  document.getElementById('desktop')?.append(el);

  const steps = ['Приветствие', 'Профиль и облик', 'Безопасность', 'Готово'];

  function resolveDark(theme) {
    if (theme === 'dark') return true;
    if (theme === 'auto') {
      return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return false;
  }

  function applyPreview() {
    if (!osApi?.state?.settings) return;
    osApi.state.settings.language = draft.language;
    osApi.state.settings.theme = draft.theme;
    osApi.state.settings.dark = resolveDark(draft.theme);
    osApi.state.settings.accent = draft.accent;
    osApi.state.settings.wallpaper = draft.wallpaper;
    osApi.state.settings.customWallpaper = '';
    osApi.applySettings?.();
  }

  function render() {
    const progressPct = Math.round(((draft.step + 1) / steps.length) * 100);
    let body = '';
    if (draft.step === 0) {
      body = `
        <img class="koobe-banner" src="./assets/banner-7.8.svg" alt="KarrentaOS 7.8 — How Welcome is Your Love" decoding="async">
        <span class="koobe-kicker">KARRENTAOS 7.8 · KARRENTA NOVA STUDIOS</span>
        <h1>Добро пожаловать в KarrentaOS</h1>
        <p class="koobe-lead">Эту псевдо-ОС с душой разрабатывает небольшая команда разработчиков из Минска. Нативное ядро Rust, Блокнот 3.0, живые мелочи для настроения и Лягушка-мастер рядом.</p>
        <div class="koobe-field">
          <label>Выберите язык интерфейса</label>
          <div class="koobe-grid-pills">
            ${OOBE_LANGS.map(([code, label]) => `<button type="button" class="koobe-pill ${draft.language === code ? 'is-active' : ''}" data-oobe-lang="${code}">${esc(label)}</button>`).join('')}
          </div>
        </div>
      `;
    } else if (draft.step === 1) {
      body = `
        <span class="koobe-kicker">ШАГ 2 ИЗ 4 · ПЕРСОНАЛИЗАЦИЯ</span>
        <h1>Профиль и облик Мозаики</h1>
        <div class="koobe-field">
          <label for="koobe-name">Ваше имя</label>
          <input id="koobe-name" type="text" maxlength="40" placeholder="Например, Антон" value="${esc(draft.name)}" data-oobe-name autocomplete="off">
        </div>
        <div class="koobe-field">
          <label>Тема оформления</label>
          <div class="koobe-grid-pills">
            ${[['light', 'Светлая · Бумага'], ['dark', 'Тёмная · Zune'], ['auto', 'Как в Windows']].map(([id, label]) => `<button type="button" class="koobe-pill ${draft.theme === id ? 'is-active' : ''}" data-oobe-theme="${id}">${esc(label)}</button>`).join('')}
          </div>
        </div>
        <div class="koobe-field">
          <label>Цвет акцента</label>
          <div class="koobe-swatches">
            ${OOBE_ACCENTS.map(c => `<button type="button" class="koobe-swatch ${draft.accent === c ? 'is-active' : ''}" style="background:${c}" data-oobe-accent="${c}" aria-label="Акцент ${c}"></button>`).join('')}
          </div>
        </div>
        <div class="koobe-field">
          <label>Обои рабочего стола</label>
          <div class="koobe-grid-pills">
            ${OOBE_WALLS.map(([id, label]) => `<button type="button" class="koobe-pill ${draft.wallpaper === id ? 'is-active' : ''}" data-oobe-wall="${id}">${esc(label)}</button>`).join('')}
          </div>
        </div>
      `;
    } else if (draft.step === 2) {
      body = `
        <span class="koobe-kicker">ШАГ 3 ИЗ 4 · БЕЗОПАСНОСТЬ И ДЕСКТОП</span>
        <h1>Максимальная защита активна</h1>
        <div class="koobe-sec-grid">
          <div class="koobe-sec-item">${icon('shield')}<span><b>Токен 256-bit</b><small>Уникальный ключ на запуск</small></span></div>
          <div class="koobe-sec-item">${icon('lock')}<span><b>HMAC-SHA256</b><small>Контроль целостности прогресса</small></span></div>
          <div class="koobe-sec-item">${icon('check')}<span><b>Anti-CSRF + CSP</b><small>Изоляция десктопного контура и API</small></span></div>
          <div class="koobe-sec-item">${icon('folder')}<span><b>Защита ОС</b><small>Блокировка системных путей</small></span></div>
        </div>
        <div class="koobe-toggles">
          <label class="koobe-toggle">
            <input type="checkbox" data-oobe-toggle="autoSaveProgress" ${draft.autoSaveProgress ? 'checked' : ''}>
            <span><b>Автосохранение прогресса на диск</b><small>Сохраняет заметки, файлы, настройки и чаты с резервными копиями</small></span>
          </label>
          <label class="koobe-toggle">
            <input type="checkbox" data-oobe-toggle="clipboardWatch" ${draft.clipboardWatch ? 'checked' : ''}>
            <span><b>Живая Полка буфера Windows (Alt+S)</b><small>История скопированных текстов, ссылок, кода и цветов</small></span>
          </label>
          <label class="koobe-toggle">
            <input type="checkbox" data-oobe-toggle="minimizeToTray" ${draft.minimizeToTray ? 'checked' : ''}>
            <span><b>Сворачивать в системный трей</b><small>Быстрый вызов по Ctrl+Alt+K из любого окна Windows</small></span>
          </label>
          <label class="koobe-toggle">
            <input type="checkbox" data-oobe-toggle="autostart" ${draft.autostart ? 'checked' : ''}>
            <span><b>Запускать вместе с Windows</b><small>Добавляет KarrentaOS.exe в автозагрузку текущего пользователя</small></span>
          </label>
        </div>
      `;
    } else {
      const displayName = draft.name.trim() || 'Гость';
      body = `
        <div class="koobe-finish-head">
          ${frogBadgeHtml('kos-frog-oobe', 'Лягушка-мастер')}
          <div>
            <span class="koobe-kicker">ШАГ 4 ИЗ 4 · ГОТОВО К РАБОТЕ</span>
            <h1>Пространство настроено, ${esc(displayName)}</h1>
          </div>
        </div>
        <p class="koobe-lead">Рады видеть тебя дома! Начальная точка прогресса будет сохранена на диск с проверкой HMAC-SHA256, а Лягушка-мастер уже присматривает за уютом.</p>
        <dl class="koobe-summary">
          <div><dt>Профиль</dt><dd>${esc(displayName)}</dd></div>
          <div><dt>Тема и акцент</dt><dd>${esc(draft.theme === 'dark' ? 'Тёмная Zune' : draft.theme === 'auto' ? 'Как в Windows' : 'Светлая')} · ${esc(draft.accent)}</dd></div>
          <div><dt>Сохранение прогресса</dt><dd>${draft.autoSaveProgress ? 'Включено (HMAC-SHA256)' : 'Вручную'}</dd></div>
          <div><dt>Защита системы</dt><dd>Максимальная (100/100)</dd></div>
          <div><dt>Студия</dt><dd>Karrenta Nova Studios · Минск</dd></div>
        </dl>
      `;
    }

    el.innerHTML = `
      <div class="koobe-card">
        <div class="koobe-top">
          <div class="koobe-brand"><b>K.</b><span>KarrentaOS 7.8 · How Welcome is Your Love</span></div>
          <div class="koobe-steps">${steps.map((sLabel, idx) => `<span class="${idx === draft.step ? 'is-now' : idx < draft.step ? 'is-done' : ''}">${idx + 1}. ${esc(sLabel)}</span>`).join('')}</div>
        </div>
        <div class="koobe-progress"><i style="width:${progressPct}%"></i></div>
        <div class="koobe-body">${body}</div>
        <footer class="koobe-foot">
          ${draft.step > 0 ? '<button type="button" class="koobe-btn" data-oobe-nav="prev">Назад</button>' : '<button type="button" class="koobe-btn is-muted" data-oobe-nav="skip">Пропустить</button>'}
          ${draft.step < steps.length - 1
            ? '<button type="button" class="koobe-btn is-primary" data-oobe-nav="next">Далее</button>'
            : '<button type="button" class="koobe-btn is-primary" data-oobe-nav="finish">Начать работу</button>'}
        </footer>
      </div>
    `;
  }

  async function finishSetup() {
    const finalName = draft.name.trim() || osApi?.state?.settings?.name || 'Гость';
    const isDark = resolveDark(draft.theme);
    if (osApi?.state?.settings) {
      osApi.state.settings.name = finalName;
      osApi.state.settings.language = draft.language;
      osApi.state.settings.theme = draft.theme;
      osApi.state.settings.dark = isDark;
      osApi.state.settings.accent = draft.accent;
      osApi.state.settings.wallpaper = draft.wallpaper;
      osApi.persist?.();
      osApi.applySettings?.();
    }
    await updateDesktopConfig({
      clipboardWatch: draft.clipboardWatch,
      minimizeToTray: draft.minimizeToTray,
      dwmDark: isDark,
    });
    if (draft.autostart !== Boolean(desktopState.config?.autostart)) {
      await setDesktopAutostart(draft.autostart);
    }
    await completeOobe({
      completed: true,
      profileName: finalName,
      autoSaveProgress: draft.autoSaveProgress,
    });
    await saveDesktopProgress({ label: 'Начальная настройка 7.6', createSnapshot: true, silent: true });
    el.remove();
    osApi?.refresh?.('settings');
    osApi?.toast?.(`Добро пожаловать в KarrentaOS 7.6 «Град Греха», ${finalName}! Прогресс защищён и сохранён.`);
  }

  el.addEventListener('click', e => {
    const btn = e.target instanceof Element ? e.target.closest('button') : null;
    if (!btn) return;
    if (btn.dataset.oobeLang) { draft.language = btn.dataset.oobeLang; applyPreview(); render(); return; }
    if (btn.dataset.oobeTheme) { draft.theme = btn.dataset.oobeTheme; applyPreview(); render(); return; }
    if (btn.dataset.oobeAccent) { draft.accent = btn.dataset.oobeAccent; applyPreview(); render(); return; }
    if (btn.dataset.oobeWall) { draft.wallpaper = btn.dataset.oobeWall; applyPreview(); render(); return; }
    const nav = btn.dataset.oobeNav;
    if (nav === 'prev' && draft.step > 0) { draft.step--; render(); }
    else if (nav === 'next' && draft.step < steps.length - 1) { draft.step++; render(); }
    else if (nav === 'skip') { void finishSetup(); }
    else if (nav === 'finish') { void finishSetup(); }
  });

  el.addEventListener('input', e => {
    const target = e.target;
    if (target instanceof HTMLInputElement && target.matches('[data-oobe-name]')) {
      draft.name = target.value;
    }
  });

  el.addEventListener('change', e => {
    const target = e.target;
    if (target instanceof HTMLInputElement && target.dataset.oobeToggle) {
      draft[target.dataset.oobeToggle] = target.checked;
    }
  });

  render();
}
