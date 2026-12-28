// KarrentaOS 6.1 — Настройки для «Мозаики» (mos-settings) и «Контура» (knt-settings).
// Сохраняет все хуки и обработчики: .as-settings, .show-page/.show-list, .as-settings-main,
// .settings-page, data-view, [data-field="settings-search"], [data-field="profile-name"],
// [data-backup-input], [data-design-choice], [data-custom*], settings-*, custom-*, release-*,
// storage-*, privacy-*, agent-settings-*.
import { icon, esc } from '../ui/icons.js';
import { designPicker, designs, valueLabel, themeChoices, group, looseGroup, quickPresetsGrid } from '../ui/customization.js';
import { getModifiedCountBySection } from '../core/settings-schema.js';
import { release } from '../core/release.js';
import { translateText } from '../core/i18n.js';
import { fileBytes, formatBytes } from './files/view.js';
import { ensureSystemInfo, getSystemInfo, formatSystemTelemetry } from './about-modern.js';

const RECOMMENDED = [
  ['personalization', 'Обои, тема и шрифты'],
  ['changed', 'Изменённые параметры'],
  ['keyboard', 'Горячие клавиши'],
  ['diagnostics', 'Экспорт JSON и диагностика'],
];

const QUICK_TOGGLES = [
  { id: 'wifi', ico: 'wifi', label: 'Wi-Fi', tone: 'teal', on: 'Karrenta Network', off: 'Выключен' },
  { id: 'bluetooth', ico: 'bluetooth', label: 'Bluetooth', tone: 'sky', on: 'Включён', off: 'Выключен' },
  { id: 'dnd', ico: 'bellOff', label: 'Не беспокоить', tone: 'rose', on: 'Включено', off: 'Выключено' },
  { id: 'nightLight', ico: 'moon', label: 'Ночной свет', tone: 'amber', on: 'Тёплый экран', off: 'Выключен' },
];

export function renderModernTelemetry(design, api) {
  ensureSystemInfo('settings', api);
  const telemetry = formatSystemTelemetry(getSystemInfo());
  if (!telemetry) return '';
  if (design === 'material') {
    return `<section class="knt-sys-telemetry" aria-label="Движок сервера">
      <div class="knt-sys-telemetry-head">
        <span class="knt-sys-telemetry-ico" aria-hidden="true">${icon('waveform')}</span>
        <div><b>Локальный сервер</b><small>${esc(telemetry.summary)}</small></div>
      </div>
      <div class="knt-sys-telemetry-chips">
        ${telemetry.items.map(([k, v]) => `<span class="knt-sys-chip"><small>${esc(k)}</small><b>${esc(v)}</b></span>`).join('')}
      </div>
    </section>`;
  }
  return `<section class="mos-sys-telemetry" aria-label="Движок сервера">
    <div class="mos-sys-telemetry-head">
      <span class="mos-sys-live" aria-hidden="true"></span>
      <b>Локальный сервер</b>
      <span>${esc(telemetry.engine)}</span>
    </div>
    <div class="mos-sys-telemetry-grid">
      ${telemetry.items.map(([k, v]) => `<div><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join('')}
    </div>
  </section>`;
}

export function renderModernHome(design, s, { all, navIcon, activeFilesList, notesCount }) {
  const used = activeFilesList.reduce((sum, f) => sum + fileBytes(f), 0);
  const quota = 5 * 1024 * 1024;
  const pct = Math.min(100, Math.max(used ? 1.5 : 0, (used / quota) * 100));
  const initial = esc(((s.name === 'Гость' ? translateText('Гость') : s.name) || 'Г')[0] || 'Г');
  const modCounts = getModifiedCountBySection(s);
  const totalMod = Object.values(modCounts).reduce((a, b) => a + b, 0);

  if (design === 'material') {
    const quick = QUICK_TOGGLES.map(t => `<button class="knt-quick-card ${s[t.id] ? 'is-on' : ''}" data-action="settings-toggle" data-id="${t.id}" aria-pressed="${Boolean(s[t.id])}">
      <span class="knt-quick-ico" aria-hidden="true">${icon(t.ico)}</span>
      <b>${esc(t.label)}</b>
      <small>${esc(s[t.id] ? t.on : t.off)}</small>
    </button>`).join('');
    const recs = RECOMMENDED.map(([key, text]) => {
      const nav = all.find(([k]) => k === key);
      if (!nav) return '';
      const badge = key === 'changed' && totalMod ? `<span class="as-nav-badge">${totalMod}</span>` : '';
      return `<button class="as-row as-link" data-action="settings-section" data-id="${key}">${navIcon(nav[1], nav[3])}<span class="as-row-text"><b>${esc(text)}</b><small>${esc(nav[4])}</small></span>${badge}${icon('chevron')}</button>`;
    }).join('');
    return `<div class="knt-home">
      <section class="knt-home-hero as-home-hero">
        <span class="avatar as-home-avatar knt-home-avatar">${initial}</span>
        <div class="knt-home-hero-copy">
          <h1>Здравствуйте, ${esc(s.name)}</h1>
          <p>KarrentaOS ${esc(release.label)} · ${esc(designs[s.design] || s.design)} · ${s.dark ? 'тёмная тема' : 'светлая тема'}${totalMod ? ` · изменено: ${totalMod}` : ''}</p>
        </div>
        <button class="soft-button knt-home-profile-btn" data-action="settings-section" data-id="personal">${icon('profile')}<span>Профиль</span></button>
      </section>
      ${looseGroup('Быстрые профили', quickPresetsGrid(s))}
      ${designPicker(s)}
      <section class="knt-quick-grid" aria-label="Быстрые переключатели">
        <button class="knt-quick-card is-wall" data-action="settings-section" data-id="personalization">
          <span class="as-wall as-wall-${esc(s.customWallpaper ? 'custom' : s.wallpaper)}"></span>
          <b>Персонализация</b>
          <small>${esc(valueLabel('theme', s.theme))} тема</small>
        </button>
        ${quick}
      </section>
      ${looseGroup('Быстрая тема', `<div class="as-seg as-theme-seg knt-theme-seg" role="radiogroup" aria-label="Тема">${themeChoices.map(([id, name, , ico]) => `<button role="radio" aria-checked="${s.theme === id}" class="${s.theme === id ? 'selected' : ''}" data-custom-theme="${id}">${icon(ico)}<span>${esc(name)}</span></button>`).join('')}</div>`)}
      ${looseGroup('Язык / Language', `<div class="as-seg as-theme-seg knt-theme-seg as-lang-seg" role="radiogroup" aria-label="Язык системы">${[['ru', 'Русский'], ['en', 'English'], ['be', 'Беларуская'], ['uk', 'Українська'], ['es', 'Español'], ['tt', 'Татарча']].map(([code, label]) => `<button type="button" data-no-i18n role="radio" aria-checked="${(s.language || 'ru') === code}" class="${(s.language || 'ru') === code ? 'selected' : ''}" data-action="settings-lang" data-id="${code}"><span>${label}</span></button>`).join('')}</div>`)}
      ${group('Рекомендуемые разделы', recs)}
      <button class="knt-storage-card" data-action="settings-section" data-id="storage">
        <div class="knt-storage-head">
          <span class="knt-storage-ico" aria-hidden="true">${icon('storage')}</span>
          <div><b>Память KNFS</b><small>${activeFilesList.length} объектов · ${notesCount} заметок</small></div>
          <strong>${esc(formatBytes(used))}</strong>
        </div>
        <div class="knt-storage-track" aria-hidden="true"><i style="width:${pct.toFixed(1)}%"></i></div>
      </button>
    </div>`;
  }

  // Мозаика (Metro Live Quick-Toggle Tiles)
  const quickTiles = QUICK_TOGGLES.map(t => `<button class="mos-quick-tile tone-${t.tone} ${s[t.id] ? 'is-on' : ''}" data-action="settings-toggle" data-id="${t.id}" aria-pressed="${Boolean(s[t.id])}">
    <span class="mos-quick-state">${s[t.id] ? 'ВКЛ' : 'ВЫКЛ'}</span>
    <span class="mos-quick-ico" aria-hidden="true">${icon(t.ico)}</span>
    <span class="mos-quick-text"><b>${esc(t.label)}</b><small>${esc(s[t.id] ? t.on : t.off)}</small></span>
  </button>`).join('');
  const recTiles = RECOMMENDED.map(([key, text], idx) => {
    const nav = all.find(([k]) => k === key);
    if (!nav) return '';
    return `<button class="mos-rec-tile tone-${idx}" data-action="settings-section" data-id="${key}">${icon(nav[1])}<span><b>${esc(text)}</b><small>${esc(nav[4])}</small></span>${icon('chevron')}</button>`;
  }).join('');

  return `<div class="mos-home">
    <section class="mos-home-hero as-home-hero">
      <span class="avatar as-home-avatar mos-home-avatar">${initial}</span>
      <div class="mos-home-hero-copy">
        <span class="mos-home-kicker">Панель управления · KarrentaOS ${esc(release.label)}</span>
        <h1>${esc(s.name)}</h1>
        <p>${esc(designs[s.design] || s.design)} · ${s.dark ? 'тёмная тема' : 'светлая тема'}${totalMod ? ` · изменено: ${totalMod}` : ''}</p>
      </div>
      <button class="soft-button mos-home-profile-btn" data-action="settings-section" data-id="personal">${icon('profile')}<span>Профиль</span></button>
    </section>
    ${looseGroup('Быстрые профили', quickPresetsGrid(s))}
    ${designPicker(s)}
    <section class="mos-quick-grid" aria-label="Живые плитки">
      <button class="mos-quick-tile is-wall tone-blue is-on" data-action="settings-section" data-id="personalization">
        <span class="as-wall as-wall-${esc(s.customWallpaper ? 'custom' : s.wallpaper)}"></span>
        <span class="mos-quick-text"><b>Персонализация</b><small>${esc(valueLabel('theme', s.theme))} тема</small></span>
      </button>
      ${quickTiles}
    </section>
    ${looseGroup('Быстрая тема', `<div class="as-seg as-theme-seg mos-theme-seg" role="radiogroup" aria-label="Тема">${themeChoices.map(([id, name, , ico]) => `<button role="radio" aria-checked="${s.theme === id}" class="${s.theme === id ? 'selected' : ''}" data-custom-theme="${id}">${icon(ico)}<span>${esc(name)}</span></button>`).join('')}</div>`)}
    ${looseGroup('Язык / Language', `<div class="as-seg as-theme-seg mos-theme-seg as-lang-seg" role="radiogroup" aria-label="Язык системы">${[['ru', 'Русский'], ['en', 'English'], ['be', 'Беларуская'], ['uk', 'Українська'], ['es', 'Español'], ['tt', 'Татарча']].map(([code, label]) => `<button type="button" data-no-i18n role="radio" aria-checked="${(s.language || 'ru') === code}" class="${(s.language || 'ru') === code ? 'selected' : ''}" data-action="settings-lang" data-id="${code}"><span>${label}</span></button>`).join('')}</div>`)}
    <section class="mos-rec-section" aria-label="Рекомендуемые разделы">
      <h2>Рекомендуемые разделы</h2>
      <div class="mos-rec-grid">${recTiles}</div>
    </section>
    <button class="mos-storage-tile" data-action="settings-section" data-id="storage">
      <div class="mos-storage-head">
        <span class="mos-storage-ico" aria-hidden="true">${icon('storage')}</span>
        <div class="mos-storage-copy"><b>${esc(formatBytes(used))} занято</b><small>${activeFilesList.length} объектов в KNFS · ${notesCount} заметок</small></div>
        <span class="mos-storage-pct">${pct.toFixed(0)}%</span>
      </div>
      <div class="mos-storage-meter" aria-hidden="true"><i style="width:${pct.toFixed(1)}%"></i></div>
    </button>
  </div>`;
}

export function renderSettingsModern(design, { api, s, section, query, rawQuery, title, content, listOpen, navGroups, navIcon, scrolled = false }) {
  ensureSystemInfo('settings', api);
  const isKontur = design === 'material';
  const rootCls = isKontur ? 'knt-settings' : 'mos-settings';
  const showCls = listOpen === false || query ? 'show-page' : 'show-list';
  const modCounts = getModifiedCountBySection(s);
  const totalMod = Object.values(modCounts).reduce((a, b) => a + b, 0);
  const nav = navGroups.map(([groupTitle, items]) => `
    <div class="as-nav-group">
      <span class="as-nav-label">${esc(groupTitle)}</span>
      ${items.map(([key, ico, text, tone]) => {
        const active = key === section && !query;
        const count = key === 'changed' ? totalMod : (modCounts[key] || 0);
        const badge = count > 0 ? `<span class="as-nav-badge" title="Изменено параметров: ${count}">${count}</span>` : '';
        return `<button class="as-nav-item ${active ? 'selected' : ''}" data-action="settings-section" data-id="${key}" ${active ? 'aria-current="page"' : ''}>${navIcon(ico, tone)}<span>${esc(text)}</span>${badge}</button>`;
      }).join('')}
    </div>`).join('');

  return `<div class="as-settings ${rootCls} ${showCls}">
    <aside class="as-settings-side">
      <button class="as-profile ${section === 'personal' ? 'selected' : ''}" data-action="settings-section" data-id="personal">
        <span class="avatar">${esc(((s.name === 'Гость' ? translateText('Гость') : s.name) || 'Г')[0] || 'Г')}</span>
        <span><b>${esc(s.name)}</b><small>Личная учётная запись</small></span>
      </button>
      <div class="as-side-sticky">
        <label class="as-settings-search settings-search">${icon('search')}<input type="search" data-field="settings-search" placeholder="Найти параметр" aria-label="Поиск настроек" value="${esc(rawQuery ?? query ?? '')}" autocomplete="off"></label>
        <div class="as-side-filters">
          <button type="button" class="as-filter-pill ${section === 'changed' && !query ? 'is-active' : ''}" data-action="settings-section" data-id="changed">${icon('sliders')}<span>Изменённые</span><b>${totalMod}</b></button>
          ${totalMod > 0 ? `<button type="button" class="as-filter-pill is-reset" data-action="settings-reset-all" title="Сбросить все настройки">${icon('restoreItem')}</button>` : ''}
        </div>
      </div>
      <nav class="as-nav" aria-label="Разделы настроек">
        <button class="as-nav-item ${section === 'home' && !query ? 'selected' : ''}" data-action="settings-section" data-id="home" ${section === 'home' && !query ? 'aria-current="page"' : ''}>${navIcon('home', 'azure')}<span>Главная</span></button>
        ${nav}
      </nav>
    </aside>
    <main class="as-settings-main settings-content${scrolled ? ' is-scrolled' : ''}" data-view="${esc(section)}">
      <header class="as-page-bar">
        <button type="button" class="as-back" data-action="settings-list" aria-label="Все разделы">${icon('back')}</button>
        <nav class="as-trail" aria-label="Расположение">
          ${title ? `<button type="button" class="as-trail-root" data-action="settings-section" data-id="home">Настройки</button>${icon('chevron')}<h1>${esc(title)}</h1>` : '<h1>Настройки</h1>'}
        </nav>
        ${totalMod > 0 && section !== 'changed' && !query ? `<button type="button" class="as-bar-mod-btn" data-action="settings-section" data-id="changed" title="Показать изменённые настройки">${icon('sliders')}<span>${totalMod}</span></button>` : ''}
      </header>
      <div class="as-settings-page settings-page">${content}</div>
    </main>
  </div>`;
}
