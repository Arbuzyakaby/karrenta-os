// Настройки KarrentaOS 6.1. Слева — профиль, поиск, фильтр «Изменённые» и разделы по группам, справа — страница раздела.
// Поиск находит не только разделы, но и отдельные параметры: их можно менять прямо в результатах.
import { api, local, activeFiles, ask, download, customChanged } from './shared.js';
import { icon, esc, appIcon, apps, fileKind } from '../ui/icons.js';
import { customizationPage, designPicker, designs, styleSnapshot, importStyle, appearanceDefaults, row, group, looseGroup, intro, valueLabel, themeChoices, quickPresetsGrid } from '../ui/customization.js';
import { SCHEMA, SECTIONS, DEFAULTS, SETTING, QUICK_PRESETS, sectionWords, getModifiedSettings, getModifiedCountBySection, detectActivePreset, applyPresetBundle, exportSettingsJson, importSettingsJson, getSettingsDiagnostics } from '../core/settings-schema.js';
import { release } from '../core/release.js';
import { translateText } from '../core/i18n.js';
import { renderAgentSettings } from '../agent/settings.js';
import { updateAvailable, compareVersions } from '../core/versioning.js';
import { mergeBackup, prepareRestore, backupSummary } from '../core/backup.js';
import { fileBytes, formatBytes } from './files/view.js';
import { renderSettingsModern, renderModernHome, renderModernTelemetry } from './settings-modern.js';
import { renderTelemetryView, telemetryClick } from './telemetry-view.js';

// [раздел, значок, название, тон, подпись]
const NAV = [
  ['Внешний вид', [
    ['personalization', 'palette', 'Персонализация', 'aurora', 'Профили, тема, обои, акцент, шрифты'],
    ['shellTheme', 'grid', 'Мозаика и Контур', 'aurora', 'Палитры плиток, Material 3 Expressive'],
    ['sky', 'cloud', 'Небо и материал', 'sky', 'Облака, звёзды, прозрачность стекла'],
    ['desktop', 'wall', 'Рабочий стол', 'azure', 'Часы, виньетка, подпись, значки, виджеты'],
  ]],
  ['Рабочее пространство', [
    ['shell', 'tray', 'Трей и уголок', 'indigo', 'Часы, статус, горячие углы'],
    ['dock', 'dockbar', 'Dock', 'slate', 'Значки, край, размытие, поведение'],
    ['windows', 'pane', 'Окна и многозадачность', 'violet', 'Кнопки, привязка, тени, шапки'],
    ['explorer', 'explorer', 'Проводник', 'sun', 'Вид, области, вкладки, безопасность'],
  ]],
  ['Система и поведение', [
    ['display', 'display', 'Экран', 'azure', 'Яркость, тепло, ночной свет, масштаб'],
    ['sound', 'volume', 'Звук', 'violet', 'Громкость, звуки интерфейса, вибрация'],
    ['notifications', 'bell', 'Уведомления', 'rose', 'Не беспокоить, подсказки, счётчики'],
    ['power', 'power', 'Питание', 'mint', 'Экономия ресурсов и плавность'],
    ['motion', 'sparkles', 'Анимации и эффекты', 'rose', 'Скорость, пружины, эко-режим, свечение'],
    ['accessibility', 'access', 'Специальные возможности', 'azure', 'Контраст, фокус, выделение, сенсор'],
    ['time', 'clock', 'Время и язык', 'cyan', 'Язык, часовой пояс, формат даты'],
    ['privacy', 'shield', 'Конфиденциальность', 'mint', 'Автоблокировка, защита окон, буфер'],
    ['apps', 'apps', 'Приложения', 'mint', 'Запуск, автозапуск, поведение окон'],
    ['system', 'wifi', 'Сеть и устройства', 'cyan', 'Wi-Fi, Bluetooth, мост Windows'],
  ]],
  ['Инструменты', [
    ['changed', 'sliders', 'Изменённые', 'sun', 'Параметры, отличающиеся от стандарта'],
    ['keyboard', 'keys', 'Горячие клавиши', 'slate', 'Справочник сочетаний и жестов'],
    ['diagnostics', 'data', 'Экспорт и диагностика', 'indigo', 'JSON-профиль настроек и хранилище'],
    ['storage', 'storage', 'Память', 'slate', 'Место KNFS, корзина, очистка'],
    ['telemetry', 'waveform', 'Телеметрия', 'cyan', 'CPU, RAM, FPS, сервер Rust и графики'],
    ['agent', 'spark', 'Агент', 'aurora', 'Модель, доступ, история'],
    ['personal', 'profile', 'Личное пространство', 'rose', 'Имя, резервные копии'],
    ['updates', 'update', 'Обновления', 'azure', 'Версия, история выпусков'],
    ['developer', 'code', 'Для разработчиков', 'slate', 'Отладка интерфейса'],
    ['about', 'info', 'О системе', 'aurora', 'Сборка и характеристики'],
  ]],
];
const ALL = NAV.flatMap(([, items]) => items);
const ALIASES = { appearance: 'personalization', material: 'sky' };
const navIcon = (ico, tone) => `<span class="as-nav-tile tone-${tone}">${icon(ico)}</span>`;
const EXTRA_WORDS = {
  shellTheme: 'мозаика контур плитки material expressive палитра ползунки кнопки ripple',
  telemetry: 'телеметрия мониторинг cpu ram fps графики сервер rust rps нагрузка ядра',
  storage: 'место память диск очистка корзина',
  system: 'wifi bluetooth сеть мост windows',
  personal: 'имя профиль резервная копия данные импорт экспорт',
  updates: 'версия выпуск история обновить',
  about: 'сборка версия karrentaos astrasky',
  agent: 'модель ключ инструменты доступ чат история openrouter',
  keyboard: 'клавиши сочетания горячие клавиши kbd ярлыки команды',
  changed: 'изменённые изменено сброс diff отличия по умолчанию',
  diagnostics: 'экспорт импорт json диагностика localstorage память статистика копия',
  home: 'главная',
};

function formatVal(key, val) {
  if (typeof val === 'boolean') return val ? 'Вкл' : 'Выкл';
  if (Array.isArray(val)) return val.length ? `${val.length} эл.` : 'Пусто';
  const item = SETTING[key];
  if (item?.type === 'range') return `${val}${item.unit || ''}`;
  if (item?.type === 'color') return String(val).toUpperCase();
  if (item?.type === 'enum') return valueLabel(key, val);
  return String(val ?? '—');
}

function measureLocalStorage() {
  const entries = [];
  let total = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      const v = localStorage.getItem(k) || '';
      const bytes = (k.length + v.length) * 2;
      total += bytes;
      entries.push({ key: k, bytes });
    }
  } catch {}
  entries.sort((a, b) => b.bytes - a.bytes);
  return { total, entries };
}

const avatarInitial = name => esc(((name === 'Гость' ? translateText('Гость') : name) || 'Г')[0] || 'Г');

function homePage(s) {
  const recommended = [['personalization', 'Обои, тема и профили'], ['changed', 'Изменённые параметры'], ['keyboard', 'Горячие клавиши'], ['diagnostics', 'Экспорт JSON и диагностика']];
  const used = activeFiles().reduce((sum, f) => sum + fileBytes(f), 0);
  const modCount = getModifiedSettings(s).length;
  return `<div class="as-home-hero"><span class="avatar as-home-avatar">${avatarInitial(s.name)}</span><div><h1>Здравствуйте, ${esc(s.name)}</h1><p>KarrentaOS ${esc(release.label)} · ${designs[s.design]} · ${s.dark ? 'тёмная тема' : 'светлая тема'}${modCount ? ` · изменено: ${modCount}` : ''}</p></div><button class="soft-button" data-action="settings-section" data-id="personal">${icon('profile')}Профиль</button></div>
  ${looseGroup('Быстрые профили', quickPresetsGrid(s))}
  ${designPicker(s)}
  <div class="as-home-cards">
    <button class="as-home-card" data-action="settings-section" data-id="personalization"><span class="as-wall as-wall-${s.customWallpaper ? 'custom' : s.wallpaper}"></span><b>Персонализация</b><small>${esc(valueLabel('theme', s.theme))} тема</small></button>
    <button class="as-home-card ${s.wifi ? 'on' : ''}" data-action="settings-toggle" data-id="wifi">${icon('wifi')}<b>Wi-Fi</b><small>${s.wifi ? 'Karrenta Network' : 'Выключен'}</small></button>
    <button class="as-home-card ${s.bluetooth ? 'on' : ''}" data-action="settings-toggle" data-id="bluetooth">${icon('bluetooth')}<b>Bluetooth</b><small>${s.bluetooth ? 'Включён' : 'Выключен'}</small></button>
    <button class="as-home-card ${s.dnd ? 'on' : ''}" data-action="settings-toggle" data-id="dnd">${icon('bellOff')}<b>Не беспокоить</b><small>${s.dnd ? 'Включено' : 'Выключено'}</small></button>
    <button class="as-home-card ${s.nightLight ? 'on' : ''}" data-action="settings-toggle" data-id="nightLight">${icon('moon')}<b>Ночной свет</b><small>${s.nightLight ? 'Тёплый экран' : 'Выключен'}</small></button>
  </div>
  ${looseGroup('Быстрая тема', `<div class="as-seg as-theme-seg" role="radiogroup">${themeChoices.map(([id, name, , ico]) => `<button role="radio" aria-checked="${s.theme === id}" class="${s.theme === id ? 'selected' : ''}" data-custom-theme="${id}">${icon(ico)}${name}</button>`).join('')}</div>`)}
  ${looseGroup('Язык / Language', `<div class="as-seg as-theme-seg as-lang-seg" role="radiogroup" aria-label="Язык системы">${[['ru', 'Русский'], ['en', 'English'], ['be', 'Беларуская'], ['uk', 'Українська'], ['es', 'Español'], ['tt', 'Татарча']].map(([code, label]) => `<button type="button" data-no-i18n role="radio" aria-checked="${(s.language || 'ru') === code}" class="${(s.language || 'ru') === code ? 'selected' : ''}" data-action="settings-lang" data-id="${code}">${label}</button>`).join('')}</div>`)}
  ${group('Рекомендуемые разделы', recommended.map(([key, text]) => { const nav = ALL.find(([k]) => k === key); const badge = key === 'changed' && modCount ? `<span class="as-nav-badge">${modCount}</span>` : ''; return `<button class="as-row as-link" data-action="settings-section" data-id="${key}">${navIcon(nav[1], nav[3])}<span class="as-row-text"><b>${text}</b><small>${nav[4]}</small></span>${badge}${icon('chevron')}</button>`; }).join(''))}
  ${group('Память', `<button class="as-row as-link" data-action="settings-section" data-id="storage">${navIcon('storage', 'slate')}<span class="as-row-text"><b>${formatBytes(used)} занято</b><small>${activeFiles().length} объектов в KNFS · ${api.state.notes.length} заметок</small></span>${icon('chevron')}</button>`)}`;
}

function changedPage(s) {
  const modified = getModifiedSettings(s);
  if (!modified.length) {
    return `${intro('Изменённые настройки', 'Здесь появляются параметры, которые отличаются от значений по умолчанию.')}
    <div class="as-empty-card">${icon('check')}<h3>Всё по умолчанию</h3><p>Все ${SCHEMA.length} параметров KarrentaOS используют исходные значения. Попробуйте выбрать быстрый профиль или изменить тему.</p><button class="primary-button" data-action="settings-section" data-id="personalization">${icon('palette')}Перейти к персонализации</button></div>`;
  }
  const bySection = new Map();
  for (const entry of modified) {
    if (!bySection.has(entry.section)) bySection.set(entry.section, []);
    bySection.get(entry.section).push(entry);
  }
  const blocks = [...bySection.entries()].map(([secKey, list]) => {
    const body = list.map(entry => `<div class="as-row as-diff-row" data-setting="${esc(entry.key)}">
      <span class="as-row-icon">${icon('sliders')}</span>
      <span class="as-row-text">
        <b>${esc(entry.item.label)}</b>
        <small class="as-diff-vals"><span class="as-diff-old">${esc(formatVal(entry.key, entry.def))}</span><span class="as-diff-arrow">→</span><span class="as-diff-new">${esc(formatVal(entry.key, entry.value))}</span></small>
      </span>
      <span class="as-row-control as-actions">
        <button type="button" class="soft-button" data-action="settings-section" data-id="${esc(secKey)}">Открыть</button>
        <button type="button" class="soft-button" data-action="settings-reset-key" data-id="${esc(entry.key)}" title="Сбросить">${icon('restoreItem')}Сбросить</button>
      </span>
    </div>`).join('');
    return group(`${esc(SECTIONS[secKey] || secKey)} (${list.length})`, body);
  }).join('');
  return `${intro('Изменённые настройки', `Отличается от стандарта: ${modified.length} из ${SCHEMA.length} параметров.`)}
  <div class="as-changed-bar">
    <div class="as-changed-stat"><b>${modified.length}</b><span>изменено из ${SCHEMA.length}</span></div>
    <div class="as-actions">
      <button type="button" class="soft-button" data-action="settings-json-export">${icon('download')}Экспорт JSON</button>
      <button type="button" class="primary-button as-danger-btn" data-action="settings-reset-all">${icon('restoreItem')}Сбросить все настройки</button>
    </div>
  </div>
  ${blocks}`;
}

function diagnosticsPage(s) {
  const ls = measureLocalStorage();
  const diag = getSettingsDiagnostics(s, ls.total);
  const presetObj = QUICK_PRESETS.find(p => p.id === diag.activePreset);
  const quota = 5 * 1024 * 1024;
  const pct = Math.min(100, Math.max(ls.total ? 1.2 : 0, (ls.total / quota) * 100));
  const topKeys = ls.entries.slice(0, 6);
  const jsonText = JSON.stringify(exportSettingsJson(s), null, 2);
  return `${intro('Экспорт и диагностика', 'Статистика хранилища, состояние реестра настроек и обмен конфигурацией через JSON.')}
  <div class="as-diag-grid">
    <div class="as-diag-card"><span>Всего настроек</span><b>${diag.totalKeys}</b><small>в реестре KOS 6.2</small></div>
    <div class="as-diag-card is-accent"><span>Изменено</span><b>${diag.modifiedCount}</b><small>отличается от стандарта</small></div>
    <div class="as-diag-card"><span>По умолчанию</span><b>${diag.defaultCount}</b><small>исходные значения</small></div>
    <div class="as-diag-card"><span>Профиль</span><b>${esc(presetObj ? presetObj.name : 'Свой')}</b><small>${esc(designs[diag.design] || diag.design)} · ${esc(valueLabel('theme', diag.theme))}</small></div>
  </div>
  <div class="as-storage">
    <div class="as-storage-head"><b>${esc(formatBytes(ls.total))}</b><span>из ~5 МБ localStorage (${pct.toFixed(1)}%) · ${ls.entries.length} ключей</span></div>
    <div class="as-storage-bar"><i class="seg-text" style="width:${pct.toFixed(2)}%"></i></div>
  </div>
  ${topKeys.length ? group('Крупные ключи localStorage', topKeys.map(k => `<div class="as-row"><span class="as-row-icon">${icon('data')}</span><span class="as-row-text"><b>${esc(k.key)}</b></span><span class="as-row-control"><span class="as-pill">${esc(formatBytes(k.bytes))}</span></span></div>`).join('')) : ''}
  ${group('Экспорт и импорт настроек (JSON)', `
    <div class="as-row"><span class="as-row-icon">${icon('copy')}</span><span class="as-row-text"><b>Копировать JSON</b><small>Скопировать все ${diag.totalKeys} параметров в буфер обмена</small></span><span class="as-row-control"><button type="button" class="soft-button" data-action="settings-json-copy">${icon('copy')}Копировать</button></span></div>
    <div class="as-row"><span class="as-row-icon">${icon('download')}</span><span class="as-row-text"><b>Скачать JSON-файл</b><small>Сохранить karrenta-settings.json на компьютер</small></span><span class="as-row-control"><button type="button" class="soft-button" data-action="settings-json-export">${icon('download')}Скачать</button></span></div>
    <div class="as-row"><span class="as-row-icon">${icon('upload')}</span><span class="as-row-text"><b>Импортировать из файла</b><small>Загрузить karrenta-settings.json или karrenta-style.json</small></span><span class="as-row-control"><button type="button" class="soft-button" data-action="settings-json-import">${icon('upload')}Выбрать…</button></span></div>
    <div class="as-row"><span class="as-row-icon">${icon('restoreItem')}</span><span class="as-row-text"><b>Сбросить все настройки</b><small>Вернуть все параметры к значениям по умолчанию</small></span><span class="as-row-control"><button type="button" class="soft-button as-danger-soft" data-action="settings-reset-all">${icon('restoreItem')}Сбросить…</button></span></div>
  `)}
  <input type="file" accept="application/json,.json" data-settings-json-input hidden>
  ${looseGroup('Предпросмотр и вставка JSON', `<div class="as-json-box"><textarea class="as-json-area" data-field="settings-json-text" spellcheck="false" aria-label="JSON настроек">${esc(jsonText)}</textarea><div class="as-actions"><button type="button" class="primary-button" data-action="settings-json-paste">${icon('check')}Применить JSON</button><button type="button" class="soft-button" data-action="settings-json-copy">${icon('copy')}Копировать</button></div></div>`)}`;
}
function storagePage() {
  const files = activeFiles(), kinds = { folder: ['Папки', 'folder', 0, 0], text: ['Документы', 'file', 0, 0], code: ['Код и данные', 'code', 0, 0], image: ['Изображения', 'photo', 0, 0] };
  for (const f of files) { const k = fileKind(f), key = k === 'folder' ? 'folder' : k === 'image' ? 'image' : ['code', 'data', 'markdown'].includes(k) ? 'code' : 'text'; kinds[key][2]++; kinds[key][3] += fileBytes(f); }
  const trash = api.state.files.filter(f => f.deleted), trashBytes = trash.reduce((n, f) => n + fileBytes(f), 0);
  const total = Object.values(kinds).reduce((n, k) => n + k[3], 0) + trashBytes, quota = 5 * 1024 * 1024;
  const bar = Object.entries(kinds).map(([key, k]) => `<i class="seg-${key}" style="width:${Math.max(k[3] ? .6 : 0, k[3] / quota * 100).toFixed(2)}%"></i>`).join('') + `<i class="seg-trash" style="width:${(trashBytes / quota * 100).toFixed(2)}%"></i>`;
  return `${intro('Память', 'KNFS хранит файлы, заметки и настройки в этом браузере.')}
  <div class="as-storage"><div class="as-storage-head"><b>${formatBytes(total)}</b><span>из ~5 МБ локального хранилища</span></div><div class="as-storage-bar">${bar}</div></div>
  ${group('Что занимает место', Object.entries(kinds).map(([key, [label, ico, count, bytes]]) => `<div class="as-row"><span class="as-row-icon seg-${key}">${icon(ico)}</span><span class="as-row-text"><b>${label}</b><small>${count} шт.</small></span><span class="as-row-control"><span class="as-pill">${formatBytes(bytes)}</span></span></div>`).join('') + `<div class="as-row"><span class="as-row-icon seg-trash">${icon('trash')}</span><span class="as-row-text"><b>Корзина</b><small>${trash.length} шт.</small></span><span class="as-row-control"><button class="soft-button" data-action="storage-empty-trash" ${trash.length ? '' : 'disabled'}>Очистить</button></span></div>`)}
  ${group('Управление', `<button class="as-row as-link" data-open="files">${navIcon('explorer', 'sun')}<span class="as-row-text"><b>Открыть Проводник</b><small>Этот компьютер и диски</small></span>${icon('chevron')}</button><button class="as-row as-link" data-action="settings-export">${navIcon('download', 'azure')}<span class="as-row-text"><b>Скачать резервную копию</b><small>Файлы, заметки, задачи и настройки в одном JSON</small></span>${icon('chevron')}</button>`)}`;
}
function systemPage(s) {
  return `${intro('Сеть и устройства', 'Подключения KarrentaOS внутри браузера и мост с Windows.')}
  ${group('Подключения', row('wifi', s, { hint: s.wifi ? 'Подключено к Karrenta Network' : 'Выключено' }) + row('bluetooth', s, { hint: s.bluetooth ? 'Видимо для устройств рядом' : 'Выключено' }))}
  ${group('Windows', `<button class="as-row as-link" data-open="windows"><span class="as-row-app">${appIcon('windows')}</span><span class="as-row-text"><b>Мост Windows</b><small>Файлы, текст и флешки между KarrentaOS и компьютером</small></span>${icon('chevron')}</button>`)}
  ${group('Устройство', `<div class="as-row"><span class="as-row-icon">${icon('pc')}</span><span class="as-row-text"><b>Экран</b><small>${typeof innerWidth === 'number' ? innerWidth + ' × ' + innerHeight : '—'} · ${typeof devicePixelRatio === 'number' ? devicePixelRatio : 1}×</small></span></div><div class="as-row"><span class="as-row-icon">${icon('globe')}</span><span class="as-row-text"><b>Браузер</b><small>${esc(typeof navigator === 'object' ? navigator.userAgent.match(/(Edg|Chrome|Firefox|Safari)\/[\d.]+/)?.[0] || 'Веб-браузер' : 'Веб-браузер')}</small></span></div>`)}`;
}
function personalPage(s) {
  return `${intro('Личное пространство', 'Ваше имя и ваши данные.')}
  <div class="as-profile-card"><span class="avatar">${avatarInitial(s.name)}</span><label>Как к вам обращаться?<input data-field="profile-name" value="${esc(s.name)}" maxlength="30" placeholder="Ваше имя"></label></div>
  ${group('Данные', `<div class="as-row"><span class="as-row-icon">${icon('note')}</span><span class="as-row-text"><b>Заметки</b><small>Сохраняются автоматически</small></span><span class="as-row-control"><span class="as-pill">${api.state.notes.length}</span></span></div><div class="as-row"><span class="as-row-icon">${icon('folder')}</span><span class="as-row-text"><b>Файлы</b><small>В локальном хранилище браузера</small></span><span class="as-row-control"><span class="as-pill">${activeFiles().length}</span></span></div>`)}
  ${group('Резервная копия', `<div class="as-row"><span class="as-row-icon">${icon('download')}</span><span class="as-row-text"><b>Скачать копию</b><small>Заметки, файлы и настройки вне браузера</small></span><span class="as-row-control"><button class="soft-button export-space" data-action="settings-export">Скачать</button></span></div><div class="as-row"><span class="as-row-icon">${icon('upload')}</span><span class="as-row-text"><b>Объединить с копией</b><small>Заметки, файлы и задачи из копии добавятся к вашим</small></span><span class="as-row-control"><button class="soft-button" data-action="settings-import">Выбрать</button></span></div><div class="as-row"><span class="as-row-icon">${icon('restoreItem')}</span><span class="as-row-text"><b>Восстановить пространство</b><small>Заменить всё содержимым копии</small></span><span class="as-row-control"><button class="soft-button" data-action="settings-restore">Восстановить…</button></span></div>`)}<input type="file" accept="application/json,.json" data-backup-input hidden>`;
}
function aboutPage() {
  return `<div class="as-about"><div class="as-about-mark" aria-hidden="true">${appIcon('about')}</div><h1>KarrentaOS</h1><span class="as-about-version">${esc(release.label)} · ${esc(release.codename)}</span><p>Ваши приложения и файлы в одном окне браузера.</p></div>
  ${group('Характеристики', [['Оформление', designs[api.state.settings.design]], ['Версия', release.version], ['Сборка', release.build], ['Канал', release.channel], ['Выпуск', release.releasedAt], ['Среда', 'Веб-браузер'], ['Хранение', 'KNFS, локально на устройстве']].map(([k, v]) => `<div class="as-row as-spec"><span class="as-row-text"><b>${esc(k)}</b></span><span class="as-row-control"><span>${esc(v)}</span></span></div>`).join(''))}
  <p class="as-help">© 2026 Karrenta. Выдуманная система, настоящее настроение.</p>`;
}
function updatesPage() {
  return `${intro('Обновления', `KarrentaOS ${release.version} · ${release.channel}`)}
  <div class="as-update-card"><span class="as-update-glyph">${icon('update')}</span><div><b>${local.update.available ? 'Доступно обновление' : 'У вас актуальная версия'}</b><small>${esc(local.update.message || 'Последняя проверка — при запуске')}</small></div><div class="as-actions"><button class="primary-button" data-action="open-whats-new">${icon('spark')}Обзор 6.2</button><button class="soft-button" data-action="release-check" ${local.update.checking ? 'disabled' : ''}>${icon('refresh')}${local.update.checking ? 'Проверка…' : 'Проверить'}</button>${local.update.available ? '<button class="primary-button" data-action="release-reload">Обновить</button>' : ''}</div></div>
  <section class="as-group loose"><h2>История выпусков</h2><div class="release-history as-release-history">${release.history.map((r, i) => `<details ${i < 2 ? 'open' : ''}><summary><b>${esc(r.version)}</b><time>${esc(r.date)}</time></summary><ul>${r.changes.map(change => '<li>' + esc(change) + '</li>').join('')}</ul></details>`).join('')}</div></section>`;
}
function searchPage(query) {
  const q = query.toLowerCase();
  const matches = (...parts) => parts.some(part => {
    if (!part) return false;
    const raw = String(part);
    if (raw.toLowerCase().includes(q)) return true;
    const tr = translateText(raw);
    return tr !== raw && tr.toLowerCase().includes(q);
  });
  const hits = SCHEMA.filter(item => !item.hidden && matches(item.label, item.words, item.hint, SECTIONS[item.section]));
  const sections = ALL.filter(([key, , text, , sub]) => matches(text, sub, EXTRA_WORDS[key]));
  const s = api.state.settings;
  if (!hits.length && !sections.length) return `${intro('Поиск', `По запросу «${esc(query)}» ничего не нашлось.`)}<div class="as-empty">${icon('search')}<p>Попробуйте другое слово: «обои», «звёзды», «Dock», «расширения».</p></div>`;
  return `${intro('Поиск', `Найдено: ${hits.length + sections.length}`)}${sections.length ? group('Разделы', sections.map(([key, ico, text, tone, sub]) => `<button class="as-row as-link" data-action="settings-section" data-id="${key}">${navIcon(ico, tone)}<span class="as-row-text"><b>${text}</b><small>${sub}</small></span>${icon('chevron')}</button>`).join('')) : ''}${hits.length ? group('Параметры', hits.slice(0, 40).map(item => row(item.key, s, { hint: SECTIONS[item.section] + (item.hint ? ' · ' + item.hint : '') })).join('')) : ''}`;
}

export function nextSettingsScrolled(scrollTop, wasScrolled = false) {
  const top = Number(scrollTop);
  if (!Number.isFinite(top) || top <= 0) return false;
  return wasScrolled ? top > 2 : top > 6;
}

function syncMountedSettingsScroll(resetTop = false) {
  if (typeof document === 'undefined' || typeof document.querySelector !== 'function') return;
  const main = document.querySelector('.window-settings .as-settings-main');
  if (!main) return;
  if (resetTop) main.scrollTop = 0;
  const next = resetTop ? false : nextSettingsScrolled(main.scrollTop, main.classList.contains('is-scrolled'));
  main.classList.toggle('is-scrolled', next);
  local.settings.scrolled = next;
}

export function renderSettings() {
  const s = api.state.settings;
  const design = s?.design;
  const isModern = design === 'mosaic' || design === 'material';
  let section = ALIASES[local.settings.section] || local.settings.section || 'home';
  if (section !== 'home' && !ALL.some(([key]) => key === section)) section = 'home';
  const rawQuery = local.settings.query || '';
  const query = rawQuery.trim();
  const viewKey = query ? `search:${query}` : section;
  const viewChanged = local.settings._viewKey !== viewKey;
  const hasDom = typeof document !== 'undefined' && typeof document.querySelector === 'function';
  if (viewChanged) {
    local.settings._viewKey = viewKey;
    local.settings.scrolled = false;
  } else if (hasDom) {
    const liveMain = document.querySelector('.window-settings .as-settings-main');
    if (liveMain && liveMain.dataset?.view === section) {
      local.settings.scrolled = nextSettingsScrolled(liveMain.scrollTop, Boolean(local.settings.scrolled));
    }
  }
  const scrolled = Boolean(local.settings.scrolled);
  if (hasDom && typeof queueMicrotask === 'function') {
    queueMicrotask(() => syncMountedSettingsScroll(viewChanged));
  }
  let content;
  if (query) content = searchPage(query);
  else if (section === 'home') content = isModern ? renderModernHome(design, s, { all: ALL, navIcon, activeFilesList: activeFiles(), notesCount: api.state.notes.length }) : homePage(s);
  else if (section === 'changed') content = changedPage(s);
  else if (section === 'diagnostics') content = diagnosticsPage(s);
  else if (section === 'storage') content = storagePage();
  else if (section === 'telemetry') content = renderTelemetryView(design, api, group('Сбор метрик', row('telemetryEnabled', s) + row('telemetryInterval', s)));
  else if (section === 'system') content = systemPage(s) + (isModern ? renderModernTelemetry(design, api) : '');
  else if (section === 'personal') content = personalPage(s);
  else if (section === 'about') content = aboutPage() + (isModern ? renderModernTelemetry(design, api) : '');
  else if (section === 'updates') content = updatesPage();
  else if (section === 'agent') { if (!api.agentModels) api.loadAgentConfig?.(); content = renderAgentSettings(api); }
  else content = customizationPage(section, s, api.state.styleProfiles || []) ?? (isModern ? renderModernHome(design, s, { all: ALL, navIcon, activeFilesList: activeFiles(), notesCount: api.state.notes.length }) : homePage(s));
  const current = ALL.find(([key]) => key === section);
  const title = query ? 'Поиск' : section === 'home' ? '' : current?.[2] || '';
  if (isModern) {
    return renderSettingsModern(design, { api, s, section, query, rawQuery, title, content, listOpen: local.settings.listOpen, navGroups: NAV, navIcon, scrolled });
  }
  const modCounts = getModifiedCountBySection(s);
  const totalMod = Object.values(modCounts).reduce((a, b) => a + b, 0);
  const nav = NAV.map(([title, items]) => `<div class="as-nav-group"><span class="as-nav-label">${title}</span>${items.map(([key, ico, text, tone]) => { const count = key === 'changed' ? totalMod : (modCounts[key] || 0); const badge = count > 0 ? `<span class="as-nav-badge" title="Изменено параметров: ${count}">${count}</span>` : ''; return `<button class="as-nav-item ${key === section && !query ? 'selected' : ''}" data-action="settings-section" data-id="${key}" ${key === section && !query ? 'aria-current="page"' : ''}>${navIcon(ico, tone)}<span>${text}</span>${badge}</button>`; }).join('')}</div>`).join('');
  return `<div class="as-settings ${local.settings.listOpen === false || query ? 'show-page' : 'show-list'}">
    <aside class="as-settings-side">
      <button class="as-profile ${section === 'personal' ? 'selected' : ''}" data-action="settings-section" data-id="personal"><span class="avatar">${avatarInitial(s.name)}</span><span><b>${esc(s.name)}</b><small>Личная учётная запись</small></span></button>
      <div class="as-side-sticky">
        <label class="as-settings-search settings-search">${icon('search')}<input type="search" data-field="settings-search" placeholder="Найти параметр" aria-label="Поиск настроек" value="${esc(local.settings.query || '')}" autocomplete="off"></label>
        <div class="as-side-filters">
          <button type="button" class="as-filter-pill ${section === 'changed' && !query ? 'is-active' : ''}" data-action="settings-section" data-id="changed">${icon('sliders')}<span>Изменённые</span><b>${totalMod}</b></button>
          ${totalMod > 0 ? `<button type="button" class="as-filter-pill is-reset" data-action="settings-reset-all" title="Сбросить все настройки">${icon('restoreItem')}</button>` : ''}
        </div>
      </div>
      <nav class="as-nav" aria-label="Разделы настроек"><button class="as-nav-item ${section === 'home' && !query ? 'selected' : ''}" data-action="settings-section" data-id="home">${navIcon('home', 'azure')}<span>Главная</span></button>${nav}</nav>
    </aside>
    <main class="as-settings-main settings-content${scrolled ? ' is-scrolled' : ''}" data-view="${esc(section)}">
      <header class="as-page-bar"><button type="button" class="as-back" data-action="settings-list" aria-label="Все разделы">${icon('back')}</button><nav class="as-trail" aria-label="Расположение">${title ? `<button type="button" class="as-trail-root" data-action="settings-section" data-id="home">Настройки</button>${icon('chevron')}<h1>${esc(title)}</h1>` : '<h1>Настройки</h1>'}</nav>${totalMod > 0 && section !== 'changed' && !query ? `<button type="button" class="as-bar-mod-btn" data-action="settings-section" data-id="changed" title="Показать изменённые настройки">${icon('sliders')}<span>${totalMod}</span></button>` : ''}</header>
      <div class="as-settings-page settings-page">${content}</div>
    </main>
  </div>`;
}
export async function settingsClick(id, e, root, action, key, file) {
  if (action?.startsWith('tel-')) { telemetryClick(action, api); return; }
  if (action === 'settings-preset') {
    const next = applyPresetBundle(api.state.settings, key, apps);
    if (next) {
      Object.assign(api.state.settings, next);
      customChanged();
      const preset = QUICK_PRESETS.find(p => p.id === key);
      api.toast(`Профиль «${preset?.name || key}» применён`);
    }
    return;
  }
  if (action === 'settings-reset-key' && key && SETTING[key]) {
    const def = DEFAULTS[key];
    api.state.settings[key] = Array.isArray(def) ? [...def] : def;
    customChanged();
    api.toast(`Сброшено: ${SETTING[key].label}`);
    return;
  }
  if (action === 'settings-reset-all') {
    if (!confirm(translateText('Сбросить все настройки KarrentaOS к значениям по умолчанию? Ваши файлы, заметки и имя сохранятся.'))) return;
    for (const item of SCHEMA) {
      api.state.settings[item.key] = Array.isArray(item.def) ? [...item.def] : item.def;
    }
    delete api.state.settings.customWallpaper;
    document.querySelector('#desktop')?.style.removeProperty('--wallpaper-image');
    customChanged();
    api.toast('Все настройки сброшены к значениям по умолчанию');
    return;
  }
  if (action === 'settings-json-export') {
    download('karrenta-settings.json', JSON.stringify(exportSettingsJson(api.state.settings), null, 2), 'application/json');
    api.toast('Настройки экспортированы в karrenta-settings.json');
    return;
  }
  if (action === 'settings-json-copy') {
    const text = JSON.stringify(exportSettingsJson(api.state.settings), null, 2);
    try { await navigator.clipboard.writeText(text); api.toast('JSON настроек скопирован в буфер'); }
    catch {
      const area = root.querySelector('[data-field="settings-json-text"]');
      if (area) { area.select(); api.toast('Выделено — нажмите Ctrl+C'); }
    }
    return;
  }
  if (action === 'settings-json-paste') {
    const area = root.querySelector('[data-field="settings-json-text"]');
    const res = importSettingsJson(area?.value || '', api.state.settings, apps);
    if (!res.ok) { api.toast(res.error); return; }
    Object.assign(api.state.settings, res.settings);
    customChanged();
    api.toast(`Импортировано настроек: ${res.appliedCount}`);
    return;
  }
  if (action === 'settings-json-import') {
    const input = root.querySelector('[data-settings-json-input]');
    if (!input) return;
    input.value = '';
    input.onchange = async () => {
      try {
        const f = input.files[0];
        if (!f) return;
        if (f.size > 1024 * 1024) { api.toast('Файл больше 1 МБ'); return; }
        const res = importSettingsJson(await f.text(), api.state.settings, apps);
        if (!res.ok) { api.toast(res.error); return; }
        Object.assign(api.state.settings, res.settings);
        customChanged();
        api.toast(`Импортировано настроек: ${res.appliedCount}`);
      } catch { api.toast('Не удалось прочитать JSON'); }
    };
    input.click();
    return;
  }
  if (action === 'settings-lang' && ['ru', 'en', 'be', 'uk', 'es', 'tt'].includes(key)) {
    const names = { ru: 'Русский', en: 'English', be: 'Беларуская', uk: 'Українська', es: 'Español', tt: 'Татарча' };
    api.state.settings.language = key;
    customChanged();
    api.toast(`Язык переключён на ${names[key]}`);
    return;
  }
  if (action === 'release-check') { local.update.checking = true; api.refresh('settings'); try { const response = await fetch('./release.json', { cache: 'no-store' }); if (!response.ok) throw new Error(); const latest = await response.json(); if (typeof latest.build !== 'string') throw new Error(); local.update.available = updateAvailable(release, latest); local.update.message = local.update.available ? 'Доступна версия ' + latest.version + '. Ваши данные сохранятся.' : latest.version !== release.version ? 'Установленная версия новее доступной на сервере.' : 'Установлена актуальная версия ' + release.version + '.'; } catch { local.update.message = 'Не удалось проверить обновления. Попробуйте позже.'; } finally { local.update.checking = false; api.refresh('settings'); } }
  if (action === 'release-reload') { api.persist(); location.reload(); }
  if (action === 'motion-sample') { const ball = root.querySelector('.kos-motion-ball'); if (ball) { ball.classList.remove('go'); void ball.offsetWidth; ball.classList.add('go'); } }
  if (action === 'custom-save') ask('settings', 'Название вашего стиля', 'Мой стиль', name => { api.state.styleProfiles ||= []; api.state.styleProfiles.unshift({ id: crypto.randomUUID(), name: name.slice(0, 50), settings: styleSnapshot(api.state.settings) }); api.persist(); api.refresh('settings'); api.toast('Стиль сохранён'); }, 'Сохранить');
  if (action === 'custom-export') { download('karrenta-style.json', JSON.stringify({ kind: 'karrenta-style', version: 2, settings: styleSnapshot(api.state.settings) }, null, 2), 'application/json'); api.toast('Оформление экспортировано'); }
  if (action === 'custom-import') {
    const input = root.querySelector('[data-style-input]'); input.value = ''; input.onchange = async () => { try { const file = input.files[0]; if (!file) return; if (file.size > 3 * 1024 * 1024) throw new Error('Файл больше 3 МБ'); api.state.settings = importStyle(JSON.parse(await file.text()), api.state.settings); customChanged(); api.toast('Оформление импортировано'); } catch (error) { api.toast(error instanceof SyntaxError ? 'Не удалось прочитать JSON' : error.message); } }; input.click();
  }
  if (action === 'custom-reset') { Object.assign(api.state.settings, styleSnapshot({ ...appearanceDefaults, design: 'mosaic', wallpaper: 'native', font: 'native', accent: '#155acb', showGreeting: false, schemaVersion: 5 })); customChanged(); api.toast('Оформление сброшено'); }
  if (action === 'custom-wallpaper-reset') { api.state.settings.customWallpaper = undefined; customChanged(); }
  if (action === 'custom-wallpaper') {
    const input = root.querySelector('[data-wallpaper-input]'); if (!input) return; input.value = ''; input.onchange = async () => { const file = input.files[0]; if (!file) return; if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024) { api.toast('Выберите PNG, JPEG или WebP до 2 МБ'); return; } try { const src = await new Promise((yes, no) => { const reader = new FileReader(); reader.onload = () => yes(reader.result); reader.onerror = no; reader.readAsDataURL(file); }); api.state.settings.customWallpaper = src; customChanged(); api.toast('Ваши обои установлены'); } catch { api.toast('Не удалось открыть изображение'); } }; input.click();
  }
  if (action === 'storage-empty-trash') { if (!confirm(translateText('Удалить из корзины навсегда? Это нельзя отменить.'))) return; api.fs.emptyTrash(); api.persist(); api.refresh('settings'); api.refresh('trash'); api.toast('Корзина очищена'); }
  if (action === 'privacy-clear-recent') { for (const f of api.state.files) delete f.lastOpened; api.persist(); api.refresh('files'); api.toast('Недавние файлы очищены'); }
  if (action === 'privacy-clear-notifications') { api.state.notifications = []; api.persist(); api.toast('История уведомлений очищена'); }
}
if (typeof document !== 'undefined') {
  // Липкая шапка получает тонкий разделитель и плотный фон при прокрутке (без скачков высоты).
  document.addEventListener('scroll', e => {
    const main = e.target;
    if (!(main instanceof Element) || !main.classList.contains('as-settings-main')) return;
    const next = nextSettingsScrolled(main.scrollTop, main.classList.contains('is-scrolled'));
    main.classList.toggle('is-scrolled', next);
    local.settings.scrolled = next;
  }, { capture: true, passive: true });
  // KOS 6.1: двойной клик по ползунку сбрасывает настройку к значению по умолчанию.
  document.addEventListener('dblclick', e => {
    const input = e.target;
    if (typeof HTMLInputElement === 'undefined' || !(input instanceof HTMLInputElement) || input.type !== 'range' || !input.dataset.custom) return;
    if (!input.closest('.as-settings')) return;
    const key = input.dataset.custom;
    if (!SETTING[key]) return;
    api.state.settings[key] = DEFAULTS[key];
    customChanged();
    api.toast(`Сброшено: ${SETTING[key].label}`);
  });
  // KOS 6.1: ввод HEX-кода цвета акцента вручную.
  document.addEventListener('input', e => {
    const input = e.target;
    if (typeof HTMLInputElement === 'undefined' || !(input instanceof HTMLInputElement) || input.dataset.field !== 'accent-hex') return;
    const raw = input.value.trim();
    const normalized = raw.startsWith('#') ? raw : '#' + raw;
    if (/^#[\da-f]{6}$/i.test(normalized)) {
      const hex = normalized.toLowerCase();
      api.state.settings.accent = hex;
      const preview = input.parentElement?.querySelector('i');
      if (preview) preview.style.background = hex;
      const colorInput = input.closest('.as-accent-bar')?.querySelector('input[type="color"]');
      if (colorInput) colorInput.value = hex;
      customChanged();
    }
  });
}
// Новый раздел открывается сверху и мягко проявляется: блоки поднимаются друг за другом на пружине.
function enterPage(root) {
  const content = root.querySelector('.as-settings-main'), page = root.querySelector('.as-settings-page');
  if (!content || !page) return;
  content.scrollTop = 0;
  content.classList.remove('is-scrolled');
  local.settings.scrolled = false;
  const s = api.state.settings;
  if (!s.motion || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const k = 100 / (s.motionScale || 100), spring = getComputedStyle(document.querySelector('#desktop')).getPropertyValue('--spring').trim() || 'cubic-bezier(.22,1,.36,1)';
  [...page.children].filter(el => el.offsetParent !== null).slice(0, 10).forEach((el, i) => {
    el.getAnimations().forEach(a => a.cancel());
    el.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 420 * k, delay: i * 28 * k, easing: spring, fill: 'backwards' });
  });
}
export async function settingsDataClick(id, e, root, action, key, file) {
  if (action === 'settings-section') { const changed = local.settings.section !== key || local.settings.query; local.settings.section = key; local.settings.query = ''; local.settings.listOpen = false; if (changed) local.settings.scrolled = false; api.refresh('settings'); if (changed) enterPage(root); }
  if (action === 'settings-list') { local.settings.listOpen = true; local.settings.query = ''; local.settings.scrolled = false; api.refresh('settings'); }
  if (action === 'settings-wallpaper') { api.state.settings.wallpaper = key; delete api.state.settings.customWallpaper; document.querySelector('#desktop').style.removeProperty('--wallpaper-image'); api.persist(); api.applySettings(); api.refresh('settings'); }
  if (action === 'settings-toggle') { api.state.settings[key] = !api.state.settings[key]; if (key === 'dark') api.state.settings.theme = api.state.settings.dark ? 'dark' : 'light'; api.persist(); api.applySettings(); api.refresh('settings'); }
  if (action === 'settings-export') { download('karrenta-backup.json', JSON.stringify(await api.exportBackup(), null, 2), 'application/json'); api.toast('Резервная копия скачана'); }
  if (action === 'settings-import' || action === 'settings-restore') {
    const input = root.querySelector('[data-backup-input]');
    const feedback = message => {
      let label = root.querySelector('[data-import-error]');
      if (!label) { label = document.createElement('p'); label.dataset.importError = ''; label.setAttribute('role', 'alert'); input.after(label); }
      label.textContent = message;
    };
    input.value = '';
    input.onchange = async () => {
      try {
        const file = input.files[0];
        if (!file) return;
        const raw = JSON.parse(await file.text());
        const restored = prepareRestore(raw);
        await api.flushWrites();
        const revision = api.state.revision;
        if (action === 'settings-import') { await api.installBackup(current => { mergeBackup(current, raw); return current; }, revision); return; }
        const dialog = document.createElement('dialog');
        dialog.className = 'backup-preview';
        dialog.innerHTML = '<h2>Восстановить пространство?</h2><p>Данные из этой копии заменят текущее пространство.</p><dl>' +
          backupSummary(restored).map(([label, count]) => '<div><dt>' + label + '</dt><dd>' + count + '</dd></div>').join('') +
          '</dl><button class="soft-button" autofocus>Отмена</button> <button class="primary-button">Восстановить</button>';
        root.append(dialog);
        dialog.addEventListener('close', () => dialog.remove(), { once: true });
        const [cancel, confirmButton] = dialog.querySelectorAll('button');
        cancel.onclick = () => dialog.close();
        confirmButton.onclick = async () => {
          confirmButton.disabled = true;
          try { await api.installBackup(restored, revision); }
          catch (error) { dialog.close(); feedback(error.message); }
        };
        dialog.showModal();
      } catch (error) { feedback(error instanceof SyntaxError ? 'Не удалось прочитать JSON' : error.message); }
    };
    input.click();
  }
}
export { sectionWords };
