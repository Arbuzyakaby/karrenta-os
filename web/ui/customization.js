// Оформление KarrentaOS 7.0 — Мозаика 7.0 (единственная дизайн-система).
// Без сторонних тем, без переключателей оформления, без размытия и тяжёлых вычислений.
import { icon, esc, apps, appIcon } from './icons.js';
import { release } from '../core/release.js';
import { formatDateLocale, formatDateTimeLocale } from '../core/i18n.js';
import { assetPath } from '../core/assets.js';
import { SCHEMA, DEFAULTS, SETTING, normalizeSchema, upgradeLegacySettings, WALLPAPERS, HOT_ACTIONS, RETIRED, QUICK_PRESETS, isSettingModified, detectActivePreset, getModifiedCountBySection } from '../core/settings-schema.js';
import { SCALES, resolveScale, autoScale, maxScale, setScale } from '../system/scale.js';

export const appearanceDefaults = DEFAULTS;

export const stylePresets = [
  { id: 'editorial', name: 'Редакция', description: 'Чистая бумага, тушь и красный маркер', wallpaper: 'editorial', accent: '#ef4444', dark: false },
  { id: 'grid', name: 'Швейцарская сетка', description: 'Модульная типографская сетка и строгий контраст', wallpaper: 'grid', accent: '#ef4444', dark: false },
  { id: 'zune', name: 'Zune Обсидиан', description: 'Ночная медиа-эстетика и маджента-акцент', wallpaper: 'zune', accent: '#e11d74', dark: true },
  { id: 'monolith', name: 'Монолит', description: 'Угольно-чёрная плоскость и алый разрез', wallpaper: 'monolith', accent: '#ef4444', dark: true },
];

export const ACCENTS = ['#ef4444', '#e11d74', '#ea580c', '#0a0a0a', '#2563eb', '#16a34a', '#ca8a04', '#7c3aed'];

export function coarsePointer() { try { return matchMedia('(pointer: coarse)').matches; } catch { return false; } }
export function systemPrefersDark() { try { return matchMedia('(prefers-color-scheme: dark)').matches; } catch { return false; } }
const sunDown = () => { const h = new Date().getHours(); return h < 7 || h >= 20; };

export const themeChoices = [
  ['light', 'Светлая', 'Бумага и тушь', 'sun'],
  ['dark', 'Тёмная', 'Zune Обсидиан', 'moon'],
  ['auto', 'Как в системе', 'Следует за устройством', 'desktop'],
  ['sun', 'По солнцу', 'Светлая днём, тёмная с 20:00', 'sunrise'],
];

export function themePicker(settings) {
  const s = normalizeAppearance(settings);
  return `<div class="as-theme-picker" role="radiogroup" aria-label="Тема оформления">${themeChoices.map(([id, name, text, ico]) => `<button role="radio" aria-checked="${s.theme === id}" class="as-theme-card ${s.theme === id ? 'selected' : ''}" data-custom-theme="${id}"><span class="as-theme-sample t-${id}"><i></i><i></i><b></b></span><span class="as-theme-name">${icon(ico)}<b>${name}</b></span><small>${text}</small></button>`).join('')}</div>`;
}

export function normalizeAppearance(settings = {}) {
  const legacy = upgradeLegacySettings(settings);
  const s = normalizeSchema(legacy, apps);
  if (!['light', 'dark', 'auto', 'sun'].includes(legacy.theme)) s.theme = legacy.dark === true ? 'dark' : 'light';
  s.desktopFiles = Array.isArray(s.desktopFiles) ? [...new Set(s.desktopFiles.filter(id => typeof id === 'string'))] : [];
  if (typeof s.name !== 'string') s.name = 'Гость';
  s.dark = s.theme === 'dark' || (s.theme === 'auto' && systemPrefersDark()) || (s.theme === 'sun' && sunDown());
  return s;
}

// KarrentaOS 7.0: ровно 4 собственных шрифта (Karrenta Sans, Karrenta Radius, Karrenta Display, Karrenta Mono).
const FONTS = {
  'karrenta-sans': "'Karrenta Sans',sans-serif",
  'karrenta-radius': "'Karrenta Radius','Karrenta Sans',sans-serif",
  'karrenta-display': "'Karrenta Display','Karrenta Sans',sans-serif",
  'karrenta-mono': "'Karrenta Mono',monospace",
};

export function applyAppearance(root, settings) {
  const s = normalizeAppearance(settings);
  for (const key of Object.keys(settings)) if (/^bar[A-Z]/.test(key) || RETIRED.includes(key)) delete settings[key];
  Object.assign(settings, s);
  const set = (key, value) => root.style.setProperty(key, String(value));
  const accent = s.accent || '#ef4444';
  set('--user-accent', accent);
  const channels = accent.slice(1).match(/../g).map(hex => parseInt(hex, 16));
  const rgb = channels.map(c => c / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  const luminance = .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2];
  set('--on-accent', luminance > .36 ? '#0a0a0a' : '#fafafa');
  set('--accent-hover', '#' + channels.map(c => Math.round(luminance > .4 ? c * .82 : c * .86).toString(16).padStart(2, '0')).join(''));

  const touch = s.touchMode === 'on' || (s.touchMode === 'auto' && coarsePointer());
  const slowMult = s.devSlowMotion ? 4 : 1;
  set('--motion-scale', s.motion ? (100 / (s.motionScale || 100)) * slowMult : 0);
  set('--custom-radius', '0px');
  set('--text-size', (s.textSize || 100) / 100);
  applyScale(root, s);
  set('--wallpaper-fit', s.wallpaperFit);
  set('--wallpaper-position', s.wallpaperPosition);
  set('--wall-bright', ((s.wallpaperDim ?? 100) / 100).toFixed(2));
  set('--wall-sat', ((s.wallpaperSaturation ?? 100) / 100).toFixed(2));
  set('--wall-vignette', ((s.wallpaperVignette ?? 0) / 100).toFixed(2));
  set('--dock-icon-size', (touch ? Math.max(s.dockSize, 46) : s.dockSize) + 'px');
  set('--dock-gap', s.dockSpacing + 'px');
  set('--mos-radius', '0px');
  set('--mos-gap', ({ tight: '6px', normal: '10px', airy: '16px' })[s.mosaicGridGap] || '10px');

  const lhMap = { compact: '1.3', normal: '1.55', relaxed: '1.7' };
  const animMultMap = { fast: '0.55', normal: '1', slow: '1.4' };
  set('--kos-text-scale', ((s.textScale ?? 100) / 100).toFixed(3));
  set('--kos-line-height', lhMap[s.lineHeight] || '1.55');
  set('--mono-font', "'Karrenta Mono',monospace");
  set('--desk-icon-gap', (s.desktopIconGap ?? 10) + 'px');
  set('--snap-threshold', (s.snapThreshold ?? 24) + 'px');
  set('--anim-speed-mult', animMultMap[s.animSpeed] || '0.55');
  set('--window-snap-gap', (s.windowGap ?? 0) + 'px');
  set('--display-warmth', ((s.warmthLevel ?? 0) / 100).toFixed(2));
  set('--user-font', FONTS[s.font] || FONTS['karrenta-sans']);

  const data = {
    design: 'mosaic',
    dockPosition: s.dockPosition,
    dockLabels: s.dockLabels,
    dockIndicator: s.dockIndicator,
    dockPinnedApps: s.dockPinned,
    dockSeparators: s.dockSeparators,
    dockTooltips: s.dockTooltips,
    clockStyle: s.clockStyle,
    hideClock: !s.showClock,
    hideLabels: !s.showLabels,
    inactiveDim: s.inactiveDim,
    touch,
    desktopLayout: s.desktopLayout,
    shellMode: s.shellMode,
    cornerPosition: s.cornerPosition,
    mosaicPalette: s.mosaicPalette,
    mosaicLiveTiles: s.mosaicLiveTiles,
    mosaicHeader: s.mosaicHeaderStyle,
    buttonsSide: s.windowButtonsSide,
    windowOpen: s.windowOpen,
    density: s.density,
    iconStyle: s.iconStyle,
    iconWeight: s.iconWeight,
    fontWeight: s.fontWeight,
    titleAlign: s.titleAlign,
    deskIcons: s.desktopIcons,
    signature: s.showSignature,
    greeting: s.showGreeting,
    focusRing: s.focusRing,
    scrollbars: s.scrollbars,
    letter: s.letterSpacing,
    underlineLinks: s.underlineLinks,
    toastPos: s.notifyPosition,
    badges: s.notifyBadges,
    devOutlines: s.devOutlines,
    devGridOverlay: Boolean(s.devGridOverlay),
    devWindowMetrics: Boolean(s.devWindowMetrics),
    devBuild: s.devBuild,
    devSlowMotion: Boolean(s.devSlowMotion),
    devStrictContrast: Boolean(s.devStrictContrast),
    devLogLevel: s.devLogLevel || 'errors',
    lineHeight: s.lineHeight || 'normal',
    activeAccentBorder: Boolean(s.activeAccentBorder),
    scrollbarStyle: s.scrollbarStyle || 'auto',
    focusRingStyle: s.focusRingStyle || 'high',
    clockSize: s.clockSize || 'normal',
    clock24h: s.clock24h !== false,
    titlebarDbl: s.titlebarDblClickAction || 'maximize',
    centerNewWindows: s.centerNewWindows !== false,
    rememberBounds: s.rememberWindowBounds !== false,
    compactTitlebars: Boolean(s.compactTitlebars),
    animSpeed: s.animSpeed || 'fast',
    gpuLayers: s.gpuLayers !== false,
    confirmClose: Boolean(s.confirmCloseApps),
    startupBehavior: s.startupBehavior || 'restore',
    clipboardLimit: s.clipboardHistoryLimit || '25',
    selectionContrast: s.selectionContrast || 'normal',
    windowBadges: s.showWindowBadges !== false,
    reduceFlicker: Boolean(s.reduceFlicker),
  };
  for (const [key, value] of Object.entries(data)) root.dataset[key] = String(value);
  root.dataset.theme = s.dark ? 'dark' : 'light';
  root.style.colorScheme = s.dark ? 'dark' : 'light';
  const signature = root.querySelector?.('.desktop-signature small');
  if (signature) signature.textContent = 'Мозаика';
  try { document.querySelector('meta[name="theme-color"]')?.setAttribute('content', s.dark ? '#0a0a0a' : '#fafafa'); } catch {}
  try {
    const p = root.querySelector('.desktop-intro p');
    if (p) { p.textContent = s.desktopGreeting; p.hidden = !s.showGreeting || !s.desktopGreeting; }
  } catch {}
  root.classList.toggle('high-contrast', s.contrast);
}

export const screenSize = () => typeof innerWidth === 'number' ? { width: innerWidth, height: innerHeight } : { width: 1280, height: 800 };
export function applyScale(root, s) {
  const percent = resolveScale(s.uiScale, screenSize()), k = percent / 100;
  root.style.zoom = k === 1 ? '' : String(k);
  root.style.setProperty('--ui-scale', String(k));
  root.dataset.scaled = String(k !== 1); root.dataset.scale = String(percent);
  const measured = k === 1 || !root.offsetWidth ? k : root.getBoundingClientRect().width / root.offsetWidth;
  setScale(k, measured > 0.5 ? measured : k);
  return percent;
}

const L = {
  theme: { light: 'Светлая', dark: 'Тёмная', auto: 'Как в системе', sun: 'По солнцу' },
  font: {
    'karrenta-sans': 'Karrenta Sans — редакционный',
    'karrenta-radius': 'Karrenta Radius — геометрический',
    'karrenta-display': 'Karrenta Display — заголовочный',
    'karrenta-mono': 'Karrenta Mono — моноширинный',
  },
  fontWeight: { light: 'Тонкий', normal: 'Обычный', bold: 'Плотный' },
  iconWeight: { light: 'Тонкие', normal: 'Обычные', bold: 'Жирные' },
  density: { compact: 'Компактно', normal: 'Обычно', spacious: 'Просторно' },
  iconStyle: { color: 'Цветные', tinted: 'В цвете акцента', mono: 'Монохромные' },
  mosaicPalette: { editorial: 'Редакция', zune: 'Zune', construct: 'Конструктивизм', mono: 'Монохромная' },
  mosaicGridGap: { tight: 'Плотный', normal: 'Обычный', airy: 'Свободный' },
  mosaicHeaderStyle: { surface: 'В тон окна', accent: 'Акцентный', compact: 'Компактный' },
  telemetryInterval: { 1: '1 с', 2: '2 с', 5: '5 с' },
  wallpaperFit: { cover: 'Заполнить экран', contain: 'Показать целиком' },
  wallpaperPosition: { center: 'По центру', left: 'Слева', right: 'Справа' },
  clockStyle: { editorial: 'Редакционный', thin: 'Zune Тонкий', mono: 'Моноширинный' },
  desktopIcons: { small: 'Мелкие', medium: 'Средние', large: 'Крупные' },
  desktopLayout: { column: 'Вдоль края', grid: 'Компактная сетка' },
  shellMode: { tray: 'Трей в панели задач', corner: 'Угол экрана' },
  cornerPosition: { tl: 'Слева сверху', tr: 'Справа сверху', bl: 'Слева снизу', br: 'Справа снизу' },
  cornerReveal: { click: 'По нажатию', hover: 'При наведении' },
  trayClock: { date: 'Дата и время', full: 'День недели, дата и время', time: 'Только время', hidden: 'Не показывать' },
  dockPosition: { bottom: 'Снизу', top: 'Сверху', left: 'Слева', right: 'Справа' },
  dockIndicator: { line: 'Красная черта', dot: 'Квадрат', none: 'Без отметки' },
  dockClick: { minimize: 'Свернуть окно', focus: 'Оставить окно впереди' },
  windowButtonsSide: { right: 'Справа', left: 'Слева' },
  titleAlign: { left: 'Слева', center: 'По центру' },
  titlebarDoubleClick: { maximize: 'Развернуть', minimize: 'Свернуть', none: 'Ничего' },
  shakeSensitivity: { low: 'Низкая', normal: 'Обычная', high: 'Высокая' },
  windowOpen: { rise: 'Быстрый сдвиг', none: 'Мгновенно' },
  explorerStart: { home: 'Главная', pc: 'Этот компьютер', files: 'Мои файлы', desktop: 'Рабочий стол', downloads: 'Загрузки' },
  explorerView: { xl: 'Огромные значки', large: 'Крупные значки', medium: 'Обычные значки', small: 'Мелкие значки', list: 'Список', details: 'Таблица', tiles: 'Плитка', content: 'Содержимое' },
  explorerGroup: { none: 'Без группировки', type: 'По типу', date: 'По дате изменения', size: 'По размеру' },
  explorerOpenFolders: { same: 'В том же окне', tab: 'В новой вкладке', window: 'В новом окне' },
  notifyPosition: { bottom: 'Снизу по центру', top: 'Сверху по центру', 'top-right': 'Справа сверху', 'bottom-right': 'Справа снизу' },
  nightLightSchedule: { manual: 'Вручную', evening: 'Вечером, с 20:00 до 7:00' },
  colorFilter: { none: 'Без фильтра', grayscale: 'Оттенки серого', invert: 'Инверсия', sepia: 'Сепия', protanopia: 'Протанопия', deuteranopia: 'Дейтеранопия', tritanopia: 'Тританопия' },
  touchMode: { auto: 'Автоматически', on: 'Включён', off: 'Выключен' },
  focusRing: { normal: 'Обычная', bold: 'Контрастная' },
  scrollbars: { auto: 'Тонкие', wide: 'Широкие', hidden: 'Скрытые' },
  letterSpacing: { normal: 'Обычный', wide: 'Увеличенный' },
  language: {
    ru: 'Русский',
    en: 'English',
    be: 'Беларуская',
    'be-latn': 'Biełaruskaja łacinka',
    uk: 'Українська',
    es: 'Español',
    tt: 'Татарча',
    pl: 'Polski',
    la: 'Latina',
    'ru-old': 'Русскій дореформенный',
    fi: 'Suomi',
  },
  clockFormat: { 24: '24 часа', 12: '12 часов' },
  clockZone: { 'Europe/Minsk': 'Минск', local: 'Как на устройстве', UTC: 'UTC', 'Europe/Moscow': 'Москва', 'Europe/Kyiv': 'Киев', 'Asia/Almaty': 'Алматы', 'Europe/London': 'Лондон', 'America/New_York': 'Нью-Йорк', 'Asia/Tokyo': 'Токио' },
  dateStyle: { long: 'Вторник, 29 декабря', short: 'вт, 29 дек.', numeric: '29.12.2026' },
  weekStart: { mon: 'Понедельник', sun: 'Воскресенье' },
  autoLock: { never: 'Никогда', 5: 'Через 5 минут', 15: 'Через 15 минут', 30: 'Через 30 минут', 60: 'Через час' },
  powerMode: { balanced: 'Сбалансированный', saver: 'Экономия энергии', performance: 'Максимальная скорость' },
  hotCornerTL: Object.fromEntries(HOT_ACTIONS), hotCornerTR: Object.fromEntries(HOT_ACTIONS), hotCornerBL: Object.fromEntries(HOT_ACTIONS), hotCornerBR: Object.fromEntries(HOT_ACTIONS),
  lineHeight: { compact: 'Плотный (1.3)', normal: 'Обычный (1.55)', relaxed: 'Свободный (1.7)' },
  monoFont: { 'karrenta-mono': 'Karrenta Mono' },
  scrollbarStyle: { auto: 'Обычные', thin: 'Тонкие', hidden: 'Скрытые' },
  focusRingStyle: { accent: 'Акцентная', high: 'Высококонтрастная', subtle: 'Деликатная' },
  clockSize: { compact: 'Компактные', normal: 'Обычные', large: 'Крупные' },
  titlebarDblClickAction: { maximize: 'Развернуть окно', shade: 'Свернуть в полосу', center: 'Центрировать' },
  animSpeed: { fast: 'Быстрый (0.55×)', normal: 'Обычный (1×)', slow: 'Плавный (1.4×)' },
  selectionContrast: { normal: 'Обычный', strong: 'Усиленный' },
  autoLockTimeout: { off: 'Выключено', 5: '5 минут', 15: '15 минут', 30: '30 минут' },
  startupBehavior: { restore: 'Восстанавливать окна', clean: 'Чистый рабочий стол', launcher: 'Открывать Пуск' },
  clipboardHistoryLimit: { 10: '10 записей', 25: '25 записей', 50: '50 записей', off: 'Не хранить' },
  devLogLevel: { off: 'Выключено', errors: 'Только ошибки', info: 'Инфо', debug: 'Отладка (Debug)' },
};
export const valueLabel = (key, value) => L[key]?.[value] ?? String(value);

const ICONS = {
  theme: 'moon', accent: 'palette', font: 'type', fontWeight: 'edit', density: 'table', iconStyle: 'palette', iconWeight: 'pencil',
  mosaicPalette: 'palette', mosaicGridGap: 'grid', mosaicLiveTiles: 'layers', mosaicHeaderStyle: 'pane',
  telemetryEnabled: 'waveform', telemetryInterval: 'timer', language: 'language',
  wallpaperDim: 'sun', wallpaperSaturation: 'palette', wallpaperFit: 'wall', wallpaperPosition: 'wall', showClock: 'clock', clockStyle: 'clock', showGreeting: 'sparkles', desktopGreeting: 'edit', showSignature: 'brand', widgets: 'grid', showLabels: 'note', desktopIcons: 'apps', desktopLayout: 'grid',
  shellMode: 'tray', cornerPosition: 'spark', cornerReveal: 'spark', trayClock: 'clock', traySeconds: 'timer', trayShowSearch: 'search', trayShowStatus: 'wifi', trayShowNotifications: 'bell', trayShowAgent: 'spark',
  dockPosition: 'dockbar', dockSize: 'apps', dockSpacing: 'apps', dockLabels: 'note', dockIndicator: 'more', dockLauncher: 'grid', dockPinned: 'pin', dockRecent: 'clock', dockTrash: 'trash', dockSeparators: 'more', dockTooltips: 'info', dockClick: 'minus',
  windowButtonsSide: 'pane', titleAlign: 'pane', titlebarDoubleClick: 'pane', shakeToMinimize: 'waveform', shakeSensitivity: 'waveform', windowOpen: 'sparkles', snapQuarters: 'layout', inactiveDim: 'moon', restoreWindows: 'restoreItem',
  explorerStart: 'home', explorerView: 'gridLarge', explorerGroup: 'group', explorerOpenFolders: 'tabs', explorerSingleClick: 'check', explorerExtensions: 'ext', explorerCheckboxes: 'checkbox', explorerFoldersFirst: 'folder', explorerNavPane: 'sidebar', explorerDetailsPane: 'details', explorerPreviewPane: 'preview', explorerStatusBar: 'more', explorerTabs: 'tabs', explorerCompact: 'table', explorerShowRecent: 'clock', explorerShowFavorites: 'star', explorerShowDrives: 'drive', explorerFullPath: 'link', explorerConfirmDelete: 'trash',
  dnd: 'bellOff', notifyBanners: 'bell', notifyPosition: 'pane', notifyDuration: 'timer', notifyBadges: 'info', notifySound: 'volume',
  brightness: 'sun', nightLight: 'moon', nightLightStrength: 'sun', nightLightSchedule: 'clock', colorFilter: 'eye', uiScale: 'display', textSize: 'note',
  volume: 'music', uiSounds: 'volume', soundVolume: 'volume', haptics: 'waveform', motion: 'sparkles', motionScale: 'timer',
  touchMode: 'access', contrast: 'contrast', focusRing: 'checkbox', scrollbars: 'sliders', letterSpacing: 'note', underlineLinks: 'link',
  clockFormat: 'clock', clockZone: 'globe', dateStyle: 'calendar', weekStart: 'calendar', trackRecent: 'clock', autoLock: 'lock', lockOnStart: 'lock', hideNotificationText: 'eye',
  appsOpenMaximized: 'maximize', powerMode: 'power', devOutlines: 'code', devGridOverlay: 'grid', devFps: 'waveform', devWindowMetrics: 'layout', devBuild: 'info', devSlowMotion: 'timer', devStrictContrast: 'eye', devVerboseLogs: 'list', devLogLevel: 'sliders', wifi: 'wifi', bluetooth: 'bluetooth',
  hotCornerTL: 'layout', hotCornerTR: 'layout', hotCornerBL: 'layout', hotCornerBR: 'layout',
  textScale: 'type', lineHeight: 'list', monoFont: 'code', activeAccentBorder: 'maximize', scrollbarStyle: 'sliders', focusRingStyle: 'checkbox',
  clockSize: 'clock', clock24h: 'clock', wallpaperVignette: 'wall', desktopIconGap: 'grid',
  titlebarDblClickAction: 'pane', snapThreshold: 'layout', centerNewWindows: 'layout', rememberWindowBounds: 'save',
  compactTitlebars: 'minus', windowGap: 'grid', showWindowBadges: 'info', animSpeed: 'timer', gpuLayers: 'waveform', reduceFlicker: 'eye',
  warmthLevel: 'sun', selectionContrast: 'check', autoLockTimeout: 'lock', confirmCloseApps: 'shield', startupBehavior: 'power', clipboardHistoryLimit: 'clipboard',
};

const controlFor = (key, s) => {
  const item = SETTING[key], value = s[key];
  if (item.type === 'bool') return `<button role="switch" aria-checked="${Boolean(value)}" aria-label="${esc(item.label)}" class="toggle ${value ? 'on' : ''}" data-custom-toggle="${key}"><i></i></button>`;
  if (item.type === 'enum') {
    return `<select data-custom="${key}" aria-label="${esc(item.label)}">${item.values.map(v => `<option value="${esc(v)}" ${String(value) === v ? 'selected' : ''}>${esc(valueLabel(key, v))}</option>`).join('')}</select>`;
  }
  if (item.type === 'range') {
    const unit = item.unit || '';
    return `<span class="as-range"><input type="range" min="${item.min}" max="${item.max}" step="1" value="${value}" data-custom="${key}" data-unit="${esc(unit)}" aria-label="${esc(item.label)}" style="--fill:${((value - item.min) / (item.max - item.min) * 100).toFixed(1)}%"><output data-output="${key}">${value}${esc(unit)}</output></span>`;
  }
  if (item.type === 'text') return `<input class="as-text" data-custom="${key}" value="${esc(value)}" maxlength="${item.max}" aria-label="${esc(item.label)}">`;
  if (item.type === 'color') return `<input type="color" data-custom="${key}" value="${esc(value)}" aria-label="${esc(item.label)}">`;
  return '';
};

export function row(key, s, extra = {}) {
  const item = SETTING[key]; if (!item) return '';
  const hint = extra.hint ?? item.hint ?? '';
  const wide = item.type === 'range' || item.type === 'text';
  const modified = isSettingModified(key, s[key]);
  const resetDot = modified && extra.hideReset !== true
    ? `<button type="button" class="as-row-reset" data-action="settings-reset-key" data-id="${esc(key)}" title="Сбросить к значению по умолчанию" aria-label="Сбросить ${esc(extra.label || item.label)}"><span class="as-mod-dot"></span>${icon('restoreItem')}</button>`
    : '';
  return `<div class="as-row ${wide ? 'wide' : ''} ${modified ? 'is-modified' : ''} ${extra.cls || ''}" data-setting="${key}"><span class="as-row-icon">${icon(extra.icon || ICONS[key] || 'settings')}</span><span class="as-row-text"><b>${esc(extra.label || item.label)}${modified ? '<i class="as-mod-badge" title="Изменено"></i>' : ''}</b>${hint ? `<small>${esc(hint)}</small>` : ''}</span><span class="as-row-control">${resetDot}${controlFor(key, s)}</span></div>`;
}
export const rows = (keys, s) => keys.map(k => typeof k === 'string' ? row(k, s) : row(k[0], s, k[1])).join('');
export const group = (title, body, help = '') => `<section class="as-group">${title ? `<h2>${title}</h2>` : ''}<div class="as-rows">${body}</div>${help ? `<p class="as-help">${help}</p>` : ''}</section>`;
export const looseGroup = (title, body, help = '') => `<section class="as-group loose">${title ? `<h2>${title}</h2>` : ''}${body}${help ? `<p class="as-help">${help}</p>` : ''}</section>`;
export const intro = (title, text, sectionKey = '') => `<header class="as-page-head"><p>${text}</p>${sectionKey ? `<button type="button" class="soft-button as-head-reset" data-panel="reset:${esc(sectionKey)}">${icon('restoreItem')}Сбросить раздел</button>` : ''}</header>`;

export function livePreviewCard(s) {
  const textScale = (s.textScale ?? 100) / 100;
  const vig = (s.wallpaperVignette ?? 0) / 100;
  const borderCss = s.activeAccentBorder ? `2px solid ${esc(s.accent)}` : `2px solid ${s.dark ? '#fafafa' : '#0a0a0a'}`;
  const wallBg = s.customWallpaper ? `background-image:url('${esc(s.customWallpaper).slice(0, 2900000)}')` : '';
  return `<div class="as-live-preview ${s.dark ? 'is-dark' : ''} ${s.compactTitlebars ? 'is-compact' : ''}" data-live-preview aria-label="Живое превью оформления">
    <div class="alp-stage">
      <span class="as-wall as-wall-${esc(s.customWallpaper ? 'custom' : s.wallpaper)}" style="${wallBg}"></span>
      <span class="alp-vignette" style="opacity:${vig.toFixed(2)}"></span>
      <div class="alp-win" style="--alp-border:${borderCss};--alp-scale:${textScale.toFixed(2)};--alp-accent:${esc(s.accent)}">
        <div class="alp-titlebar">
          <span class="alp-title">KARRENTAOS · МОЗАИКА 7.0</span>
          <span class="alp-badge">${esc(release.label)}</span>
        </div>
        <div class="alp-body">
          <div class="alp-sample-copy">
            <b>Редакционный контраст</b>
            <small>${esc(valueLabel('font', s.font))} · ${esc(s.accent.toUpperCase())}</small>
          </div>
          <div class="alp-sample-actions">
            <span class="alp-btn-primary">Готово</span>
            <span class="alp-btn-soft">Отмена</span>
          </div>
        </div>
      </div>
      <div class="alp-dock">
        ${['files', 'browser', 'notes', 'music', 'settings'].map(id => appIcon(id)).join('')}
      </div>
    </div>
    <div class="alp-meta">
      <span><i style="background:${esc(s.accent)}"></i>${esc(valueLabel('theme', s.theme))}</span>
      <span>${esc(valueLabel('font', s.font))}</span>
      <span>${esc(valueLabel('mosaicPalette', s.mosaicPalette))}</span>
      <span>Текст ${s.textScale ?? 100} %</span>
    </div>
  </div>`;
}

export function quickPresetsGrid(s) {
  const activeId = detectActivePreset(s);
  return `<div class="as-quick-presets" role="group" aria-label="Быстрые профили настроек">
    ${QUICK_PRESETS.map(p => {
      const isActive = activeId === p.id;
      return `<button type="button" class="as-qp-card ${isActive ? 'is-active' : ''}" data-action="settings-preset" data-id="${esc(p.id)}" aria-pressed="${isActive}">
        <div class="as-qp-top">
          <span class="as-qp-swatches" aria-hidden="true">${p.swatch.map(c => `<i style="background:${c}"></i>`).join('')}</span>
          <span class="as-qp-badge">${isActive ? `${icon('check')}Активен` : esc(p.badge)}</span>
        </div>
        <div class="as-qp-title">${icon(p.icon)}<b>${esc(p.name)}</b></div>
        <small>${esc(p.description)}</small>
      </button>`;
    }).join('')}
  </div>`;
}

const resetButton = section => `<div class="as-page-foot"><button class="soft-button" data-panel="reset:${section}">${icon('restoreItem')}Сбросить раздел</button></div>`;
const choice = (key, label, s, options, sketch) => `<div class="kp-choices as-choices ${sketch ? '' : 'compact'}" role="radiogroup" aria-label="${label}">${options.map(([value, name, hint]) => `<button role="radio" aria-checked="${s[key] === value}" class="kp-choice ${s[key] === value ? 'selected' : ''}" data-panel="set:${key}=${value}">${sketch ? sketch(value) : ''}<b>${name}</b>${hint ? `<small>${hint}</small>` : ''}</button>`).join('')}</div>`;
const appChoices = (key, s) => `<div class="app-choices as-app-choices">${Object.entries(apps).filter(([id]) => !['trash', 'about'].includes(id)).map(([id, a]) => `<button class="${s[key].includes(id) ? 'selected' : ''}" data-custom-app="${id}" data-custom-list="${key}" aria-pressed="${s[key].includes(id)}">${appIcon(id)}<span>${a.title}</span><i>${s[key].includes(id) ? icon('check') : icon('plus')}</i></button>`).join('')}</div>`;

const sketchOf = s => ({ shell: s.shellMode, corner: s.cornerPosition, dock: 'bar', pos: s.dockPosition, align: 'center' });
export const panelSketch = (o, cls = '') => `<span class="kp-sketch kos-sketch as-sketch ${cls}" data-shell="${o.shell}" data-corner="${o.corner}" data-dock="bar" data-pos="${o.pos}" data-align="center" aria-hidden="true"><span class="ks-drop"></span><span class="ks-win"><i></i></span><span class="ks-dock"><i></i><i></i><i></i><i></i><b></b></span></span>`;
const previewIntro = (title, text, s) => `${intro(title, text)}<div class="kp-preview-wrap as-preview">${panelSketch(sketchOf(s), 'kp-preview')}<p class="kp-preview-tip">${icon('info')}Щёлкните панель задач правой кнопкой мыши — быстрые настройки откроются на месте.</p></div>`;

function scaleRow(s) {
  const screen = screenSize(), auto = autoScale(screen), max = maxScale(screen), now = resolveScale(s.uiScale, screen);
  const options = [['auto', `Авто (${auto} %)`], ...SCALES.map(v => [String(v), v + ' %' + (v === 100 ? ' — без масштаба' : '') + (v > max ? ' — не помещается' : '')])];
  return `<div class="as-row" data-setting="uiScale"><span class="as-row-icon">${icon('display')}</span><span class="as-row-text"><b>Масштаб интерфейса</b><small>Сейчас ${now} % · экран ${screen.width} × ${screen.height}</small></span><span class="as-row-control"><select data-custom="uiScale" aria-label="Масштаб интерфейса">${options.map(([v, t]) => `<option value="${v}" ${String(s.uiScale) === v ? 'selected' : ''}>${t}</option>`).join('')}</select></span></div>`;
}

export function personalizationPage(s, profiles = []) {
  const wallpapers = WALLPAPERS.map(([key, name]) => `<button data-action="settings-wallpaper" data-id="${key}" class="as-wall-choice ${s.wallpaper === key && !s.customWallpaper ? 'chosen' : ''}" aria-pressed="${s.wallpaper === key && !s.customWallpaper}"><span class="as-wall as-wall-${key}"></span><span class="as-wall-name">${name}${s.wallpaper === key && !s.customWallpaper ? icon('check') : ''}</span></button>`).join('');
  const modCounts = getModifiedCountBySection(s);
  return `${intro('Персонализация', `Светлый и тёмный режимы, обои, шрифты KarrentaOS и акценты.${modCounts.personalization ? ` Изменено: ${modCounts.personalization}.` : ''}`, 'personalization')}
  ${livePreviewCard(s)}
  ${looseGroup('Быстрые профили', quickPresetsGrid(s), 'Один клик применяет согласованный профиль Мозаики 7.0.')}
  ${looseGroup('Тема', themePicker(s))}
  ${looseGroup('Обои', `<div class="as-wall-grid">${wallpapers}<button data-action="custom-wallpaper" class="as-wall-choice ${s.customWallpaper ? 'chosen' : ''}"><span class="as-wall as-wall-upload">${icon('upload')}</span><span class="as-wall-name">Своё изображение${s.customWallpaper ? icon('check') : ''}</span></button></div><input type="file" accept="image/png,image/jpeg,image/webp" data-wallpaper-input hidden>`, 'Свои обои — PNG, JPEG или WebP до 2 МБ.')}
  ${looseGroup('Цвет акцента', `<div class="as-accent-bar"><div class="as-accents">${ACCENTS.map(c => `<button style="--swatch:${c}" data-custom-accent="${c}" class="${s.accent === c ? 'selected' : ''}" aria-label="Акцент ${c}" aria-pressed="${s.accent === c}">${s.accent === c ? icon('check') : ''}</button>`).join('')}<label class="as-accent-custom" title="Свой цвет"><input type="color" value="${esc(s.accent)}" data-custom="accent" aria-label="Свой цвет акцента">${icon('plus')}</label></div><label class="as-hex-input"><span>HEX</span><input type="text" data-field="accent-hex" value="${esc(s.accent.toUpperCase())}" maxlength="7" placeholder="#EF4444" aria-label="HEX-код цвета акцента" spellcheck="false" autocomplete="off"><i style="background:${esc(s.accent)}"></i></label></div>`)}
  ${group('Типографика KarrentaOS 7.0', rows(['font', 'fontWeight', 'textScale', 'lineHeight', 'monoFont'], s))}
  ${group('Макет, границы и фокус', rows(['density', 'activeAccentBorder', 'scrollbarStyle', 'focusRingStyle', 'iconStyle', 'iconWeight'], s))}
  <section class="as-group loose"><h2>Ваши профили</h2><div class="as-actions"><button class="soft-button" data-action="custom-save">${icon('save')}Сохранить стиль</button><button class="soft-button" data-action="custom-export">${icon('download')}Экспорт</button><button class="soft-button" data-action="custom-import">${icon('upload')}Импорт</button><button class="text-button" data-action="custom-reset">Сбросить оформление</button></div><input type="file" accept=".json,application/json" data-style-input hidden>${profiles.length ? `<div class="as-rows">${profiles.map(p => `<button class="as-row as-saved" data-custom-saved="${esc(p.id)}"><span class="as-row-icon" style="color:${esc(p.settings.accent || DEFAULTS.accent)}">${icon('palette')}</span><span class="as-row-text"><b>${esc(p.name)}</b><small>Применить стиль</small></span>${icon('chevron')}</button>`).join('')}</div>` : ''}</section>${resetButton('personalization')}`;
}

export function mosaicPage(s) {
  const playground = `<div class="theme-playground">
    <div class="theme-pg-head">
      <b>Плиточный полигон Мозаики 7.0</b>
      <small>Плоская редакционная геометрия 0 px · пивоты Zune</small>
    </div>
    <div class="theme-pg-controls">
      <button type="button" class="primary-button">Основная</button>
      <button type="button" class="soft-button">Вторичная</button>
      <button type="button" class="icon-button" aria-label="Пример кнопки со значком">${icon('sparkles')}</button>
      <span class="as-seg" role="group" aria-label="Пример пивота">
        <button type="button" class="selected" aria-pressed="true">Редакция</button>
        <button type="button" aria-pressed="false">Zune</button>
      </span>
    </div>
    <div class="theme-pg-tiles" aria-label="Предпросмотр плиток Мозаики">
      <div class="theme-pg-tile mos-ag-tile t0">${icon('grid')}<span>Задачи</span></div>
      <div class="theme-pg-tile mos-ag-tile t1">${icon('palette')}<span>Стиль</span></div>
      <div class="theme-pg-tile mos-ag-tile t2">${icon('sparkles')}<span>Агент</span></div>
      <div class="theme-pg-tile mos-ag-tile t3">${icon('waveform')}<span>Пульс</span></div>
    </div>
  </div>`;
  return `${intro('Мозаика 7.0', 'Палитры живых плиток, ритм сетки и стиль заголовков единого дизайн-языка KarrentaOS 7.0.', 'mosaic')}
  ${livePreviewCard(s)}
  ${looseGroup('Предпросмотр', playground)}
  ${group('Плитки и сетка', rows(['mosaicPalette', 'mosaicGridGap', 'mosaicLiveTiles', 'mosaicHeaderStyle'], s))}
  ${resetButton('mosaic')}`;
}

export function desktopPage(s) {
  return `${intro('Рабочий стол', 'Часы, приветствие, значки и виджеты.', 'desktop')}
  ${group('Обои', rows(['wallpaperDim', 'wallpaperSaturation', 'wallpaperVignette', 'wallpaperFit', 'wallpaperPosition'], s) + `<div class="as-row"><span class="as-row-icon">${icon('wall')}</span><span class="as-row-text"><b>Свои обои</b><small>${s.customWallpaper ? 'Установлено ваше изображение' : valueLabel('wallpaper', s.wallpaper)}</small></span><span class="as-row-control as-actions"><button class="soft-button" data-action="custom-wallpaper">${icon('upload')}Выбрать</button>${s.customWallpaper ? `<button class="soft-button" data-action="custom-wallpaper-reset">${icon('restoreItem')}Вернуть</button>` : ''}</span></div><input type="file" accept="image/png,image/jpeg,image/webp" data-wallpaper-input hidden>`)}
  ${group('Часы, приветствие и штамп', rows(['showClock', 'clockStyle', 'clockSize', 'clock24h', 'showGreeting', 'desktopGreeting', 'showSignature'], s))}
  ${group('Виджеты', row('widgets', s) + `<div class="as-row"><span class="as-row-icon">${icon('grid')}</span><span class="as-row-text"><b>Расположение виджетов</b><small>Добавляйте и меняйте размеры плиточных виджетов</small></span><span class="as-row-control as-actions"><button class="soft-button" data-w-action="gallery">${icon('plus')}Добавить</button><button class="soft-button" data-w-action="edit">${icon('edit')}Изменить</button><button class="icon-button" data-w-action="reset" aria-label="Сбросить виджеты">${icon('refresh')}</button></span></div>`)}
  ${group('Значки', rows(['showLabels', 'desktopIcons', 'desktopIconGap', 'desktopLayout'], s))}
  ${looseGroup('Значки на рабочем столе', appChoices('desktopApps', s))}${resetButton('desktop')}`;
}

export function shellPage(s) {
  const b = sketchOf(s);
  return `${previewIntro('Трей и углы', 'Часы, поиск, статус, уведомления и горячие углы экрана.', s)}
  ${looseGroup('Где живут часы и статус', choice('shellMode', 'Где часы и статус', s, [['tray', 'Трей в панели задач', 'Всегда закреплён справа'], ['corner', 'Меню в углу', 'Компактный маркер в углу экрана']], v => panelSketch({ ...b, shell: v })))}
  ${s.shellMode === 'corner' ? looseGroup('Угол', `${choice('cornerPosition', 'Угол меню', s, [['tl', 'Слева сверху'], ['tr', 'Справа сверху'], ['bl', 'Слева снизу'], ['br', 'Справа снизу']], v => panelSketch({ ...b, shell: 'corner', corner: v }))}<div class="as-rows">${row('cornerReveal', s)}</div>`) : ''}
  ${group('Что показывать', rows(['trayShowSearch', 'trayShowStatus', 'trayShowNotifications', 'trayShowAgent'], s))}
  ${group('Часы', rows(['trayClock', 'traySeconds'], s))}
  ${group('Горячие углы', rows(['hotCornerTL', 'hotCornerTR', 'hotCornerBL', 'hotCornerBR'], s))}
  ${resetButton('shell')}`;
}

export function dockPage(s) {
  const b = sketchOf(s), order = s.pinnedApps.filter(id => apps[id]);
  return `${previewIntro('Панель задач', 'Фиксированная архитектурная шина 7.0: кнопка Пуск, прокручиваемая лента приложений и закреплённый трей. Никогда не вылезает за экран.', s)}
  ${looseGroup('Край экрана', choice('dockPosition', 'Край экрана', s, [['bottom', 'Снизу'], ['top', 'Сверху'], ['left', 'Слева'], ['right', 'Справа']], v => panelSketch({ ...b, pos: v })), 'Рабочая область окон автоматически резервирует место под панель задач.')}
  ${group('Значки и вид', rows(['dockSize', 'dockSpacing', 'dockLabels', 'dockTooltips', 'dockIndicator'], s))}
  ${group('Что показывать', rows(['dockLauncher', 'dockPinned', 'dockRecent', 'dockTrash', 'dockSeparators'], s))}
  ${group('Поведение', rows(['dockClick'], s), 'Shift+щелчок или средняя кнопка открывают новое окно Блокнота и Проводника.')}
  <section class="as-group loose"><h2>Закреплённые приложения</h2><div class="as-rows kp-order">${order.map((id, i) => `<div class="as-row kp-order-row"><span class="as-row-app">${appIcon(id)}</span><span class="as-row-text"><b>${esc(apps[id].title)}</b></span><span class="as-row-control"><button class="icon-button" data-panel="move:${id}=-1" ${i === 0 ? 'disabled' : ''} aria-label="Раньше">${icon('chevronUp')}</button><button class="icon-button" data-panel="move:${id}=1" ${i === order.length - 1 ? 'disabled' : ''} aria-label="Позже">${icon('chevronDown')}</button><button class="icon-button" data-panel="unpin:${id}" aria-label="Убрать ${esc(apps[id].title)} из Dock">${icon('close')}</button></span></div>`).join('') || '<p class="as-help">Нет закреплённых приложений.</p>'}</div>${appChoices('pinnedApps', s)}</section>
  ${resetButton('dock')}`;
}

export function windowsPage(s) {
  return `${intro('Окна и многозадачность', 'Острые контуры, привязка к краям и поведение шапок.', 'windows')}
  ${group('Заголовок и шапка', rows(['windowButtonsSide', 'titleAlign', 'compactTitlebars', 'showWindowBadges', 'titlebarDoubleClick', 'titlebarDblClickAction'], s))}
  ${group('Многозадачность и привязка', rows(['snapQuarters', 'snapThreshold', 'windowGap', 'centerNewWindows', 'rememberWindowBounds', 'shakeToMinimize', 'shakeSensitivity', 'restoreWindows'], s))}
  ${group('Появление и фокус', rows(['windowOpen', 'inactiveDim'], s))}${resetButton('windows')}`;
}

export function explorerPage(s) {
  return `${intro('Проводник', 'Вкладки, области навигации, сведений и просмотра, восемь видов и группировка.', 'explorer')}
  ${group('Запуск и папки', rows(['explorerStart', 'explorerOpenFolders', 'explorerSingleClick', 'explorerTabs'], s))}
  ${group('Вид', rows(['explorerView', 'explorerGroup', 'explorerCompact', 'explorerFoldersFirst', 'explorerCheckboxes', 'explorerExtensions'], s))}
  ${group('Области окна', rows(['explorerNavPane', 'explorerDetailsPane', 'explorerPreviewPane', 'explorerStatusBar', 'explorerShowDrives', 'explorerFullPath'], s))}
  ${group('Главная', rows(['explorerShowRecent', 'explorerShowFavorites', 'trackRecent'], s))}
  ${group('Безопасность', rows(['explorerConfirmDelete'], s))}${resetButton('explorer')}`;
}

export function notificationsPage(s) {
  return `${intro('Уведомления', 'Что и как сообщает система.', 'notifications')}
  ${group('', rows(['dnd', 'notifyBanners', 'notifyPosition', 'notifyDuration', 'notifyBadges', 'notifySound'], s))}
  ${group('Конфиденциальность', rows(['hideNotificationText'], s))}${resetButton('notifications')}`;
}

export function displayPage(s) {
  return `${intro('Экран', 'Яркость, ночной свет, масштаб и цветовые фильтры.', 'display')}
  ${group('Яркость и цветовая температура', rows(['brightness', 'warmthLevel', 'nightLight', 'nightLightStrength', 'nightLightSchedule', 'colorFilter'], s))}
  ${group('Масштаб и макет', scaleRow(s) + rows(['textSize'], s))}
  <div class="type-sample as-type-sample"><h2>Ясно видно. Легко читать.</h2><p>Четыре собственных шрифта KarrentaOS без размытия и с чётким контрастом.</p></div>${resetButton('display')}`;
}

export function soundPage(s) {
  return `${intro('Звук', 'Музыка, звуки интерфейса и вибрация.', 'sound')}${group('', rows(['volume', 'uiSounds', 'soundVolume', 'haptics'], s))}${resetButton('sound')}`;
}

export function motionPage(s) {
  return `${intro('Движение и ускорение GPU', 'Аппаратное композитирование и скорость переходов.', 'motion')}
  ${group('Темп и GPU', rows(['motion', 'animSpeed', 'motionScale', 'gpuLayers', 'reduceFlicker'], s))}${resetButton('motion')}`;
}

export function accessibilityPage(s) {
  return `${intro('Специальные возможности', 'Читаемость, контраст и управление.', 'accessibility')}
  ${group('Зрение', rows(['contrast', 'selectionContrast', 'focusRing', 'letterSpacing', 'underlineLinks', 'scrollbars'], s))}
  ${group('Ввод', rows(['touchMode'], s))}${resetButton('accessibility')}`;
}

export function timePage(s) {
  const now = new Date();
  const tz = s.clockZone === 'local' ? undefined : s.clockZone;
  return `${intro('Время и язык', 'Часы, часовой пояс и 10 языков интерфейса.', 'time')}
  <div class="as-time-hero"><b>${formatDateTimeLocale(now, { hour: '2-digit', minute: '2-digit', hour12: s.clockFormat === '12', timeZone: tz }, s.language)}</b><span>${formatDateLocale(now, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: tz }, s.language)}</span></div>
  ${group('', rows(['language', 'clockFormat', 'clockZone', 'dateStyle', 'weekStart'], s))}
  ${resetButton('time')}`;
}

export function privacyPage(s) {
  return `${intro('Конфиденциальность', 'Блокировка, история и защита закрытия окон.', 'privacy')}
  ${group('Блокировка и защита', rows(['autoLockTimeout', 'autoLock', 'lockOnStart', 'confirmCloseApps'], s))}
  ${group('История и буфер', rows(['trackRecent', 'clipboardHistoryLimit', 'hideNotificationText'], s) + `<div class="as-row"><span class="as-row-icon">${icon('clock')}</span><span class="as-row-text"><b>Очистить недавние файлы</b></span><span class="as-row-control"><button class="soft-button" data-action="privacy-clear-recent">Очистить</button></span></div><div class="as-row"><span class="as-row-icon">${icon('bell')}</span><span class="as-row-text"><b>Очистить историю уведомлений</b></span><span class="as-row-control"><button class="soft-button" data-action="privacy-clear-notifications">Очистить</button></span></div>`)}
  ${group('Агент', `<button class="as-row as-link" data-action="settings-section" data-id="agent"><span class="as-row-icon">${icon('spark')}</span><span class="as-row-text"><b>Доступ агента</b><small>Права и инструменты ИИ-агента</small></span>${icon('chevron')}</button>`)}${resetButton('privacy')}`;
}

export function appsPage(s) {
  return `${intro('Приложения', 'Поведение при запуске, автозапуск и установленные приложения.', 'apps')}
  ${group('Запуск и окна', rows(['startupBehavior', 'appsOpenMaximized'], s))}
  ${looseGroup('Автозапуск', appChoices('startupApps', s))}
  ${looseGroup('Установленные', `<div class="as-app-list">${Object.entries(apps).map(([id, a]) => `<button class="as-app-item" data-open="${id}">${appIcon(id)}<span><b>${esc(a.title)}</b><small>Встроенное · KarrentaOS 7.0</small></span>${icon('external')}</button>`).join('')}</div>`)}${resetButton('apps')}`;
}

export function powerPage(s) {
  return `${intro('Питание', 'Режим работы системы.', 'power')}
  ${looseGroup('Режим', choice('powerMode', 'Режим питания', s, [['saver', 'Экономия', 'Минимум анимаций'], ['balanced', 'Баланс', 'Оптимальный режим'], ['performance', 'Скорость', 'Мгновенный отклик GPU']], v => `<span class="as-power-glyph p-${v}">${icon(v === 'saver' ? 'battery' : v === 'balanced' ? 'power' : 'zap')}</span>`))}
  <div class="as-row-card">${icon('battery')}<span><b>Питание подключено</b><small>100 % · KarrentaOS 7.0</small></span></div>${resetButton('power')}`;
}

export function developerPage(s, devInfo = {}) {
  const viewport = typeof innerWidth === 'number' ? `${innerWidth} × ${innerHeight}` : '—';
  const dpr = typeof devicePixelRatio === 'number' ? `${devicePixelRatio}×` : '1×';
  const domNodes = typeof document !== 'undefined' ? document.querySelectorAll('*').length : 0;
  const openWindows = typeof document !== 'undefined' ? document.querySelectorAll('#desktop .window:not(.minimized)').length : 0;
  const rustStatus = devInfo.rustOnline ? `Rust API · ${devInfo.rustLatencyMs ?? 0} мс` : devInfo.rustChecked ? 'Офлайн (localStorage)' : 'Проверка…';
  const tokens = [
    ['--mos-bg', s.dark ? '#0A0A0A' : '#FAFAFA'],
    ['--mos-surface', s.dark ? '#141414' : '#F5F5F5'],
    ['--mos-ink', s.dark ? '#FAFAFA' : '#0A0A0A'],
    ['--mos-red', s.accent || '#ef4444'],
    ['--mos-line-med', s.dark ? '#3A3A3A' : '#D4D4D4'],
  ];
  const pingOutput = devInfo.pingResult
    ? `<div class="as-dev-ping-out ${devInfo.pingResult.ok ? 'is-ok' : 'is-err'}"><code>${esc(devInfo.pingResult.text)}</code></div>`
    : '';
  return `${intro('Для разработчиков', 'Расширенные инструменты отладки интерфейса, ядра Rust и токенов Мозаики 7.1.', 'developer')}
  <div class="as-diag-grid as-dev-grid">
    <div class="as-diag-card is-accent"><span>Движок настроек</span><b>${esc(rustStatus)}</b><small>Сборка ${esc(release.build)}</small></div>
    <div class="as-diag-card"><span>Экран / DPR</span><b>${esc(viewport)}</b><small>Плотность ${esc(dpr)} · ${s.dark ? 'Dark' : 'Light'}</small></div>
    <div class="as-diag-card"><span>DOM-узлы</span><b>${domNodes}</b><small>Открытых окон: ${openWindows}</small></div>
    <div class="as-diag-card"><span>Реестр</span><b>${SCHEMA.length} ключей</b><small>Уровень логов: ${esc(valueLabel('devLogLevel', s.devLogLevel || 'errors'))}</small></div>
  </div>
  ${group('Визуальная отладка интерфейса', rows(['devOutlines', 'devGridOverlay', 'devFps', 'devWindowMetrics', 'devBuild', 'devSlowMotion', 'devStrictContrast'], s))}
  ${group('Логирование и диагностика', rows(['devLogLevel', 'devVerboseLogs', 'telemetryEnabled'], s))}
  ${group('Инструменты и проверки Rust API', `
    <div class="as-row">
      <span class="as-row-icon">${icon('waveform')}</span>
      <span class="as-row-text"><b>Проверить Rust Settings API</b><small>Замерить задержку GET /system/settings и /system/health</small></span>
      <span class="as-row-control"><button type="button" class="primary-button" data-action="dev-ping-rust">${icon('refresh')}Ping Rust</button></span>
    </div>
    ${pingOutput}
    <div class="as-row">
      <span class="as-row-icon">${icon('copy')}</span>
      <span class="as-row-text"><b>Снимок состояния системы</b><small>Скопировать JSON-дамп окружения, окон и изменённых настроек</small></span>
      <span class="as-row-control"><button type="button" class="soft-button" data-action="dev-dump-state">${icon('copy')}Скопировать JSON</button></span>
    </div>
    <div class="as-row">
      <span class="as-row-icon">${icon('sliders')}</span>
      <span class="as-row-text"><b>Принудительно переприменить токены</b><small>Пересчитать CSS-переменные и замерить время применения</small></span>
      <span class="as-row-control"><button type="button" class="soft-button" data-action="dev-reapply">${icon('check')}Применить</button></span>
    </div>
    <div class="as-row">
      <span class="as-row-icon">${icon('bell')}</span>
      <span class="as-row-text"><b>Тестовое системное уведомление</b><small>Проверить отображение и позицию всплывающих подсказок</small></span>
      <span class="as-row-control"><button type="button" class="soft-button" data-action="dev-test-toast">${icon('bell')}Отправить</button></span>
    </div>
  `)}
  ${group('Быстрый запуск среды разработки', `
    <button type="button" class="as-row as-link" data-open="ide"><span class="as-row-icon">${icon('code')}</span><span class="as-row-text"><b>Открыть Студию кода</b><small>Редактор с подсветкой синтаксиса, проверкой и запуском на Rust</small></span>${icon('chevron')}</button>
    <button type="button" class="as-row as-link" data-open="terminal"><span class="as-row-icon">${icon('terminal')}</span><span class="as-row-text"><b>Открыть Терминал</b><small>Оболочка Karrenta Shell и конвейеры</small></span>${icon('chevron')}</button>
    <button type="button" class="as-row as-link" data-action="settings-section" data-id="telemetry"><span class="as-row-icon">${icon('waveform')}</span><span class="as-row-text"><b>Живая телеметрия Rust</b><small>CPU, RAM, HTTP RPS и события ядра</small></span>${icon('chevron')}</button>
  `)}
  ${group('Активные CSS-токены Мозаики 7.1', `<div class="as-dev-tokens">${tokens.map(([name, val]) => `<div class="as-dev-token"><i style="background:${esc(val)}"></i><code>${esc(name)}</code><span>${esc(val)}</span></div>`).join('')}</div>`)}
  ${resetButton('developer')}`;
}

export const SHORTCUTS = [
  ['Ctrl + Space', 'Поиск и все приложения'], ['Ctrl + Alt + O', 'Обзор окон'], ['Ctrl + Alt + D', 'Показать рабочий стол'], ['Ctrl + Alt + A', 'Спросить агента'],
  ['Alt + Shift + ← / →', 'Привязать окно к половине экрана'], ['Alt + Shift + ↑', 'Развернуть окно'], ['Alt + Shift + ↓', 'Вернуть обычный размер'],
  ['Ctrl + Alt + M', 'Свернуть остальные окна'], ['Ctrl + Alt + L', 'Заблокировать экран'], ['Ctrl + S', 'Сохранить заметку'],
  ['Esc', 'Закрыть меню и оверлей'], ['Встряска окна', 'Свернуть или вернуть остальные окна'],
];
export const EXPLORER_SHORTCUTS = [
  ['Ctrl + C / X / V', 'Копировать, вырезать, вставить'], ['F2', 'Переименовать'], ['Delete', 'В корзину'], ['Ctrl + Shift + N', 'Новая папка'], ['Ctrl + T / W', 'Новая вкладка, закрыть вкладку'],
  ['Alt + ← / →', 'Назад, вперёд'], ['Alt + ↑', 'Вверх на уровень'], ['Ctrl + L', 'Адресная строка'], ['Ctrl + F', 'Поиск'], ['Alt + Enter', 'Свойства'], ['F5', 'Обновить'],
];
export const SETTINGS_SHORTCUTS = [
  ['Двойной клик по ползунку', 'Сбросить параметр к значению по умолчанию'],
  ['Точка сброса в строке', 'Вернуть одну настройку к исходному значению'],
  ['Кнопка «Изменённые»', 'Показать только отличающиеся от стандарта настройки'],
  ['Ctrl + F', 'Фокус в поле поиска по настройкам'],
];
const shortcutList = list => `<div class="kos-shortcuts as-shortcuts">${list.map(([keys, text]) => `<div class="kos-shortcut"><span>${esc(text)}</span><kbd>${keys.split(' + ').map(k => `<b>${esc(k)}</b>`).join('<i>+</i>')}</kbd></div>`).join('')}</div>`;
export function keyboardPage() {
  return `${intro('Горячие клавиши', 'Справочник сочетаний клавиш и быстрых действий KarrentaOS 7.0.')}
  <div class="as-kbd-banner">${icon('keys')}<div><b>Быстрая навигация</b><small>Сочетания работают по всей системе Мозаика 7.0.</small></div><span class="as-pill">${SHORTCUTS.length + EXPLORER_SHORTCUTS.length + SETTINGS_SHORTCUTS.length} команд</span></div>
  ${looseGroup('Система и окна', shortcutList(SHORTCUTS))}
  ${looseGroup('Проводник', shortcutList(EXPLORER_SHORTCUTS))}
  ${looseGroup('Настройки и ползунки', shortcutList(SETTINGS_SHORTCUTS))}`;
}

export function customizationPage(name, settings, profiles = [], devInfo = {}) {
  const s = normalizeAppearance(settings);
  const pages = {
    personalization: () => personalizationPage(s, profiles),
    appearance: () => personalizationPage(s, profiles),
    mosaic: () => mosaicPage(s),
    shellTheme: () => mosaicPage(s),
    desktop: () => desktopPage(s),
    shell: () => shellPage(s),
    dock: () => dockPage(s),
    windows: () => windowsPage(s),
    explorer: () => explorerPage(s),
    notifications: () => notificationsPage(s),
    display: () => displayPage(s),
    sound: () => soundPage(s),
    motion: () => motionPage(s),
    accessibility: () => accessibilityPage(s),
    time: () => timePage(s),
    privacy: () => privacyPage(s),
    apps: () => appsPage(s),
    power: () => powerPage(s),
    developer: () => developerPage(s, devInfo),
    keyboard: keyboardPage,
  };
  return pages[name]?.() ?? null;
}

const styleSections = new Set(['personalization', 'mosaic', 'dock', 'shell', 'windows', 'motion']);
const styleKeys = SCHEMA.filter(item => styleSections.has(item.section) ||
  item.key.startsWith('wallpaper') || ['clockFormat', 'clockStyle', 'showClock', 'showGreeting', 'showSignature', 'desktopIcons', 'showLabels'].includes(item.key)
).map(item => item.key);

export function styleSnapshot(settings) {
  const s = normalizeAppearance(settings);
  const snapshot = Object.fromEntries(styleKeys.map(key => [key, s[key]]));
  snapshot.schemaVersion = s.schemaVersion;
  snapshot.customWallpaper = typeof settings.customWallpaper === 'string' && settings.customWallpaper.length < 2800000 && /^(data:image\/(png|jpeg|webp);base64,|\.\/(assets\/)?wallpaper\.(?:png|webp)$)/.test(settings.customWallpaper) ? assetPath(settings.customWallpaper) : undefined;
  return snapshot;
}

export function importStyle(data, current) {
  if (data?.kind !== 'karrenta-style' || !data.settings || typeof data.settings !== 'object') throw new Error('Это не файл оформления KarrentaOS');
  return { ...current, ...styleSnapshot({ ...current, ...upgradeLegacySettings(data.settings), customWallpaper: data.settings.customWallpaper }) };
}
