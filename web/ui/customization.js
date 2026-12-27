// Оформление KarrentaOS 6.0: применение настроек к рабочему столу и страницы разделов Настроек.
// Значения по умолчанию, проверка и подписи — в core/settings-schema.js. Страницы строятся из реестра:
// у каждой строки свой значок, подпись, пояснение и элемент управления, выбранный по типу настройки.
import { icon, esc, apps, appIcon } from './icons.js';
import { applyMaterial } from './material.js';
import { release } from '../core/release.js';
import { localeTag } from '../core/i18n.js';
import { assetPath } from '../core/assets.js';
import { SCHEMA, DEFAULTS, SETTING, normalizeSchema, upgradeLegacySettings, WALLPAPERS, HOT_ACTIONS, RETIRED } from '../core/settings-schema.js';
import { SCALES, resolveScale, autoScale, maxScale, setScale } from '../system/scale.js';

export const appearanceDefaults = DEFAULTS;
export const designs = { mosaic: 'Мозаика', material: 'Контур', astrasky: 'AstraSky' };
export function designPicker(s) {
  return looseGroup(release.channel === 'WIP' ? 'Оформление системы · WIP' : 'Оформление системы', '<div class="design-picker">' + Object.entries(designs).map(([id, name]) =>
    `<button data-design-choice="${id}" aria-pressed="${s.design === id}">
      <span class="design-preview preview-${id}" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
      <span><b>${name}</b><small>${id === 'mosaic' ? 'Цветные плитки' : id === 'material' ? 'Мягкие оттенки' : 'Небо и стекло'}</small></span>
      ${s.design === id ? icon('check') : ''}
    </button>`).join('') + '</div>');
}
export const stylePresets = [
  { id: 'dawn', name: 'Рассвет', description: 'Утреннее небо и персиковый горизонт', wallpaper: 'dawn', accent: '#4c6fff', dark: false },
  { id: 'zenith', name: 'Зенит', description: 'Чистая лазурь и белые облака', wallpaper: 'zenith', accent: '#2f7cff', dark: false },
  { id: 'altitude', name: 'Высота', description: 'Бескрайнее небо и одно облако', wallpaper: 'altitude', accent: '#2f6bff', dark: false },
  { id: 'cirrus', name: 'Перистые', description: 'Лавандовые облака и сирень', wallpaper: 'cirrus', accent: '#8b6bff', dark: false },
  { id: 'dusk', name: 'Сумерки', description: 'Розовый закат и первые звёзды', wallpaper: 'dusk', accent: '#ff6fa3', dark: true },
  { id: 'aurora', name: 'Сияние', description: 'Ночь, звёзды и зелёное сияние', wallpaper: 'aurora', accent: '#2fcf9f', dark: true },
  { id: 'nebula', name: 'Туманность', description: 'Глубокий космос в цвете', wallpaper: 'nebula', accent: '#a77bff', dark: true },
];
export const ACCENTS = ['#4c6fff', '#2f7cff', '#2ec5e6', '#2fcf9f', '#8b6bff', '#c26bff', '#ff6fa3', '#ff7a59', '#f2a33a', '#5b6488'];
export function systemReducesTransparency() { try { return matchMedia('(prefers-reduced-transparency: reduce)').matches; } catch { return false; } }
export function coarsePointer() { try { return matchMedia('(pointer: coarse)').matches; } catch { return false; } }
export function systemPrefersDark() { try { return matchMedia('(prefers-color-scheme: dark)').matches; } catch { return false; } }
const sunDown = () => { const h = new Date().getHours(); return h < 7 || h >= 20; };
export const themeChoices = [['light', 'Светлая', 'Светлый фон окон', 'sun'], ['dark', 'Тёмная', 'Тёмный фон окон', 'moon'], ['auto', 'Как в системе', 'Следует за устройством', 'desktop'], ['sun', 'По солнцу', 'Светлая днём, тёмная с 20:00', 'sunrise']];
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

const SPRINGS = [
  'cubic-bezier(.22,1,.36,1)',
  'linear(0, .009, .035 2.1%, .141 4.4%, .281 6.7%, .723 12.9%, .938 16.7%, 1.017 19.4%, 1.035 21.3%, 1.042 23.5%, 1.03 27.6%, 1.002 35.4%, .995 41%, 1)',
  'linear(0, .007, .029 2.2%, .118 4.7%, .625 14.4%, .826 19%, .953, 1.033 28.6%, 1.068 32.4%, 1.076 35.5%, 1.065 39.7%, 1.024 48.5%, .996 57.6%, .991 63.6%, 1)',
];
const FONTS = {
  roboto: "'Roboto','Segoe UI',sans-serif",
  astra: "'Manrope','Segoe UI Variable','Segoe UI',sans-serif", system: "'Segoe UI Variable','Segoe UI',sans-serif", onest: "'Onest','Segoe UI Variable','Segoe UI',sans-serif",
  humanist: "'Trebuchet MS','Segoe UI',sans-serif", classic: "Georgia,'Times New Roman',serif", mono: "'Cascadia Code','Consolas',monospace", readable: "Verdana,'Segoe UI',sans-serif",
};
function hueOf(hex) {
  const [r, g, b] = hex.slice(1).match(/../g).map(h => parseInt(h, 16) / 255), max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (!d) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return Math.round((h * 60 + 360) % 360);
}
export function applyAppearance(root, settings) {
  const s = normalizeAppearance(settings);
  for (const key of Object.keys(settings)) if (/^bar[A-Z]/.test(key) || RETIRED.includes(key) || key === 'waterSounds') delete settings[key];
  Object.assign(settings, s);
  const set = (key, value) => root.style.setProperty(key, String(value));
  set('--user-accent', s.accent);
  const palette = applyMaterial(root, s);
  const channels = s.accent.slice(1).match(/../g).map(hex => parseInt(hex, 16));
  const rgb = channels.map(c => c / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  const luminance = .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2];
  set('--on-accent', palette?.onPrimary ?? (luminance > .179 ? '#000000' : '#ffffff'));
  set('--accent-hover', '#' + channels.map(c => Math.round(luminance > .4 ? c * .88 : c * .85 + 255 * .06).toString(16).padStart(2, '0')).join(''));
  set('--accent-hue', (hueOf(s.accent) - 50) + 'deg');
  const saver = s.powerMode === 'saver';
  const solid = s.reduceTransparency || systemReducesTransparency(), touch = s.touchMode === 'on' || (s.touchMode === 'auto' && coarsePointer());
  set('--glass-opacity', s.glassOpacity / 100); set('--glass-blur', (saver ? Math.min(s.glassBlur, 8) : s.glassBlur) + 'px');
  set('--widget-alpha', s.widgetOpacity / 100); set('--menu-alpha', s.menuOpacity / 100); set('--dock-alpha', s.dockOpacity / 100);
  if (solid) { for (const key of ['--glass-opacity', '--widget-alpha', '--menu-alpha', '--dock-alpha']) set(key, 1); set('--glass-blur', '0px'); }
  set('--window-shadow', s.windowShadow / 100);
  set('--motion-scale', s.motion ? 100 / s.motionScale : 0);
  set('--spring', SPRINGS[s.springiness < 34 ? 0 : s.springiness < 67 ? 1 : 2]);
  set('--custom-radius', s.rounding + 'px');
  set('--text-size', s.textSize / 100);
  applyScale(root, s);
  set('--wallpaper-blur', s.wallpaperBlur + 'px'); set('--wallpaper-fit', s.wallpaperFit); set('--wallpaper-position', s.wallpaperPosition);
  set('--dock-icon-size', (touch ? Math.max(s.dockSize, 50) : s.dockSize) + 'px');
  set('--dock-gap', s.dockSpacing + 'px'); set('--dock-radius', s.dockRadius + 'px');
  set('--dock-margin', s.dockMargin + 'px'); set('--dock-blur', (solid ? 0 : saver ? Math.min(s.dockBlur, 8) : s.dockBlur) + 'px'); set('--dock-hide-delay', s.dockHideDelay + 'ms');
  set('--dock-magnify', s.dockMagnify && !touch ? s.dockMagnifyScale / 100 : 0);
  set('--mos-radius', s.mosaicTileRadius + 'px');
  set('--mos-gap', ({ tight: '6px', normal: '10px', airy: '14px' })[s.mosaicGridGap] || '10px');
  set('--user-font', FONTS[s.font] || (palette ? FONTS.roboto : FONTS.astra));
  const data = {
    design: s.design, dockStyle: s.dockStyle, dockLabels: s.dockLabels, dockPosition: s.dockPosition, dockIndicator: s.dockIndicator, dockPinnedApps: s.dockPinned,
    dockAlign: s.dockAlign, dockAutohide: s.dockAutoHide, clockStyle: s.clockStyle, hideClock: !s.showClock, hideLabels: !s.showLabels,
    inactiveDim: s.inactiveDim, solid, touch, desktopLayout: s.desktopLayout, shellMode: s.shellMode, cornerPosition: s.cornerPosition,
    ripple: s.rippleOnPress,
    mosaicPalette: s.mosaicPalette, mosaicMotifs: s.mosaicMotifs, mosaicLiveTiles: s.mosaicLiveTiles, mosaicHeader: s.mosaicHeaderStyle,
    konturScheme: s.konturScheme, konturContrast: s.konturContrast, konturExpressive: s.konturExpressive, konturShape: s.konturShape,
    konturSurface: s.konturSurfaceTone, konturRipple: s.konturRipple,
    windowButtons: s.windowButtons, buttonsSide: s.windowButtonsSide, windowOpen: s.windowOpen,
    density: s.density, iconShape: s.iconShape, iconStyle: s.iconStyle, iconWeight: s.iconWeight, fontWeight: s.fontWeight, titlebar: s.titlebar,
    windowBorder: s.windowBorder, titleAlign: s.titleAlign, deskIcons: s.desktopIcons, signature: s.showSignature, greeting: s.showGreeting, dockGlow: s.dockGlow,
    dockSeparators: s.dockSeparators, dockBounce: s.dockBounce, dockShadow: s.dockShadow, dockLocked: s.dockLocked, dockTooltips: s.dockTooltips,
    focusRing: s.focusRing, scrollbars: s.scrollbars, letter: s.letterSpacing, underlineLinks: s.underlineLinks, toastPos: s.notifyPosition,
    badges: s.notifyBadges, devOutlines: s.devOutlines, devBuild: s.devBuild, parallax: s.parallax && !touch && !saver, hoverLift: s.hoverLift,
  };
  for (const [key, value] of Object.entries(data)) root.dataset[key] = String(value);
  root.dataset.theme = s.dark ? 'dark' : 'light'; root.style.colorScheme = s.dark ? 'dark' : 'light';
  const signature = root.querySelector?.('.desktop-signature small');
  if (signature) signature.textContent = designs[s.design];
  try { document.querySelector('meta[name="theme-color"]')?.setAttribute('content', palette?.surface ?? (s.dark ? '#070b1f' : '#dbe7ff')); } catch {}
  try { const p = root.querySelector('.desktop-intro p'); if (p) { p.textContent = s.desktopGreeting; p.hidden = !s.showGreeting || !s.desktopGreeting; } } catch {}
  root.classList.toggle('high-contrast', s.contrast);
  root.classList.toggle('dock-no-magnify', !s.dockMagnify || touch);
}
// Масштаб как в Windows: zoom на всём рабочем столе. Пропорцию экранных и внутренних пикселей
// измеряем после применения — так координаты указателя совпадают с окнами в любом браузере.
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

// ---------- Подписи значений ----------
const L = {
  design: designs,
  theme: { light: 'Светлая', dark: 'Тёмная', auto: 'Как в системе', sun: 'По солнцу' },
  font: { native: 'По оформлению', roboto: 'Roboto', astra: 'Manrope — AstraSky', system: 'Segoe UI — системный', onest: 'Onest — мягкий', humanist: 'Гуманистический', classic: 'С засечками', mono: 'Моноширинный', readable: 'Крупный и читаемый' },
  fontWeight: { light: 'Тонкий', normal: 'Обычный', bold: 'Плотный' }, iconWeight: { light: 'Тонкие', normal: 'Обычные', bold: 'Жирные' },
  density: { compact: 'Компактно', normal: 'Обычно', spacious: 'Просторно' },
  iconShape: { squircle: 'Суперэллипс', circle: 'Круг', square: 'Квадрат' }, iconStyle: { color: 'Цветные', tinted: 'В оттенке акцента', mono: 'Монохромные' },
  titlebar: { clear: 'Прозрачные', accent: 'Акцентные', sky: 'Небесные' },
  mosaicPalette: { classic: 'Классическая', vivid: 'Яркая', warm: 'Тёплая', nordic: 'Северная', mono: 'Монохромная' },
  mosaicGridGap: { tight: 'Плотный', normal: 'Обычный', airy: 'Свободный' },
  mosaicHeaderStyle: { surface: 'В тон окна', accent: 'Акцентный', compact: 'Компактный' },
  konturScheme: { tonal: 'Тональная', expressive: 'Выразительная (Expressive)', vibrant: 'Насыщенная (Vibrant)', neutral: 'Нейтральная', monochrome: 'Монохромная' },
  konturContrast: { standard: 'Стандартная', medium: 'Повышенная', high: 'Высокая' },
  konturShape: { pill: 'Капсулы (Pill)', rounded: 'Скруглённая', compact: 'Компактная' },
  konturSurfaceTone: { soft: 'Мягкий', tinted: 'С оттенком акцента', clean: 'Чистый' },
  telemetryInterval: { 1: '1 с', 2: '2 с', 5: '5 с' },
  skyMotion: { living: 'Живое', still: 'Неподвижное' }, meteorRate: { rare: 'Редко', normal: 'Иногда', often: 'Часто' },
  wallpaperFit: { cover: 'Заполнить экран', contain: 'Показать целиком' }, wallpaperPosition: { center: 'По центру', left: 'Слева', right: 'Справа' },
  clockStyle: { soft: 'Звёздный', thin: 'Тонкий', serif: 'Классический', mono: 'Цифровой' }, desktopIcons: { small: 'Мелкие', medium: 'Средние', large: 'Крупные' },
  desktopLayout: { column: 'Вдоль края', grid: 'Компактная сетка' },
  shellMode: { tray: 'Трей в Dock', corner: 'Звезда в углу' }, cornerPosition: { tl: 'Слева сверху', tr: 'Справа сверху', bl: 'Слева снизу', br: 'Справа снизу' }, cornerReveal: { click: 'По нажатию', hover: 'При наведении' },
  trayClock: { date: 'Дата и время', full: 'День недели, дата и время', time: 'Только время', hidden: 'Не показывать' },
  dockStyle: { floating: 'Парящий', bar: 'Полоса', minimal: 'Без фона' }, dockPosition: { bottom: 'Снизу', left: 'Слева', right: 'Справа', top: 'Сверху' }, dockAlign: { center: 'По центру', left: 'В начале', right: 'В конце' },
  dockIndicator: { dot: 'Звёздочка', line: 'Черта', none: 'Без отметки' }, dockAutoHide: { never: 'Никогда', smart: 'Когда мешает окну', always: 'Всегда' }, dockClick: { minimize: 'Свернуть окно', focus: 'Оставить окно впереди' },
  windowButtons: { astra: 'Астра — как в Windows', orbs: 'Орбиты — цветные круги', minimal: 'Строгие' }, windowButtonsSide: { right: 'Справа', left: 'Слева' }, titleAlign: { left: 'Слева', center: 'По центру' },
  windowBorder: { subtle: 'Тонкая', glow: 'Сияние акцента', accent: 'Цвет акцента', none: 'Без кромки' }, titlebarDoubleClick: { maximize: 'Развернуть', minimize: 'Свернуть', none: 'Ничего' },
  shakeSensitivity: { low: 'Низкая', normal: 'Обычная', high: 'Высокая' }, windowOpen: { drop: 'Из звезды', rise: 'Всплытие', none: 'Сразу' },
  explorerStart: { home: 'Главная', pc: 'Этот компьютер', files: 'Мои файлы', desktop: 'Рабочий стол', downloads: 'Загрузки' },
  explorerView: { xl: 'Огромные значки', large: 'Крупные значки', medium: 'Обычные значки', small: 'Мелкие значки', list: 'Список', details: 'Таблица', tiles: 'Плитка', content: 'Содержимое' },
  explorerGroup: { none: 'Без группировки', type: 'По типу', date: 'По дате изменения', size: 'По размеру' }, explorerOpenFolders: { same: 'В том же окне', tab: 'В новой вкладке', window: 'В новом окне' },
  notifyPosition: { bottom: 'Снизу по центру', top: 'Сверху по центру', 'top-right': 'Справа сверху', 'bottom-right': 'Справа снизу' },
  nightLightSchedule: { manual: 'Вручную', evening: 'Вечером, с 20:00 до 7:00' },
  colorFilter: { none: 'Без фильтра', grayscale: 'Оттенки серого', invert: 'Инверсия', sepia: 'Сепия', protanopia: 'Протанопия (красный)', deuteranopia: 'Дейтеранопия (зелёный)', tritanopia: 'Тританопия (синий)' },
  touchMode: { auto: 'Автоматически', on: 'Включён', off: 'Выключен' }, focusRing: { normal: 'Обычная', glow: 'Сияние', bold: 'Толстая' }, scrollbars: { auto: 'Тонкие', wide: 'Широкие', hidden: 'Скрытые' }, letterSpacing: { normal: 'Обычный', wide: 'Увеличенный' },
  language: { ru: 'Русский', en: 'English' },
  clockFormat: { 24: '24 часа', 12: '12 часов' }, clockZone: { 'Europe/Minsk': 'Минск', local: 'Как на устройстве', UTC: 'UTC', 'Europe/Moscow': 'Москва', 'Europe/Kyiv': 'Киев', 'Asia/Almaty': 'Алматы', 'Europe/London': 'Лондон', 'America/New_York': 'Нью-Йорк', 'Asia/Tokyo': 'Токио' },
  dateStyle: { long: 'Пятница, 20 ноября', short: 'пт, 20 нояб.', numeric: '20.11.2026' }, weekStart: { mon: 'Понедельник', sun: 'Воскресенье' },
  autoLock: { never: 'Никогда', 5: 'Через 5 минут', 15: 'Через 15 минут', 30: 'Через 30 минут', 60: 'Через час' },
  powerMode: { balanced: 'Сбалансированный', saver: 'Экономия энергии', performance: 'Максимальная плавность' },
  hotCornerTL: Object.fromEntries(HOT_ACTIONS), hotCornerTR: Object.fromEntries(HOT_ACTIONS), hotCornerBL: Object.fromEntries(HOT_ACTIONS), hotCornerBR: Object.fromEntries(HOT_ACTIONS),
};
export const valueLabel = (key, value) => L[key]?.[value] ?? String(value);
const ICONS = {
  theme: 'moon', accent: 'palette', font: 'note', fontWeight: 'edit', rounding: 'maximize', density: 'table', iconShape: 'apps', iconStyle: 'palette', iconWeight: 'pencil', titlebar: 'pane',
  mosaicPalette: 'palette', mosaicTileRadius: 'maximize', mosaicGridGap: 'grid', mosaicMotifs: 'sparkles', mosaicLiveTiles: 'layers', mosaicHeaderStyle: 'pane',
  konturScheme: 'palette', konturContrast: 'sun', konturExpressive: 'waveform', konturShape: 'circle', konturSurfaceTone: 'layers', konturRipple: 'sparkles',
  telemetryEnabled: 'waveform', telemetryInterval: 'timer', language: 'language',
  skyMotion: 'cloud', skyStars: 'star', skyDayStars: 'sun', skyClouds: 'cloud', meteors: 'spark', meteorRate: 'sparkles', aurora: 'constellation', glassOpacity: 'layers', glassBlur: 'layers', widgetOpacity: 'grid', menuOpacity: 'list', reduceTransparency: 'eye', rippleOnPress: 'sparkles',
  wallpaperBlur: 'wall', wallpaperDim: 'sun', wallpaperSaturation: 'palette', parallax: 'layers', wallpaperFit: 'wall', wallpaperPosition: 'wall', showClock: 'clock', clockStyle: 'clock', showGreeting: 'sparkles', desktopGreeting: 'edit', showSignature: 'spark', widgets: 'grid', showLabels: 'note', desktopIcons: 'apps', desktopLayout: 'grid',
  shellMode: 'tray', cornerPosition: 'spark', cornerReveal: 'spark', trayClock: 'clock', traySeconds: 'timer', trayShowSearch: 'search', trayShowStatus: 'wifi', trayShowNotifications: 'bell', trayShowAgent: 'spark',
  dockStyle: 'dockbar', dockPosition: 'dockbar', dockAlign: 'dockbar', dockSize: 'apps', dockSpacing: 'apps', dockMagnify: 'search', dockMagnifyScale: 'search', dockLabels: 'note', dockIndicator: 'more', dockLauncher: 'grid', dockPinned: 'pin', dockRecent: 'clock', dockTrash: 'trash', dockGlow: 'sparkles', dockOpacity: 'layers', dockRadius: 'maximize', dockAutoHide: 'eye',
  dockMargin: 'layout', dockLocked: 'lock', dockTooltips: 'info', dockBounce: 'up', dockSeparators: 'more', dockBlur: 'layers', dockShadow: 'moon', dockHideDelay: 'timer', dockClick: 'minus',
  windowButtons: 'close', windowButtonsSide: 'pane', titleAlign: 'pane', windowBorder: 'maximize', titlebarDoubleClick: 'pane', shakeToMinimize: 'waveform', shakeSensitivity: 'waveform', windowOpen: 'sparkles', windowShadow: 'layers', snapQuarters: 'layout', inactiveDim: 'moon', restoreWindows: 'restoreItem',
  explorerStart: 'home', explorerView: 'gridLarge', explorerGroup: 'group', explorerOpenFolders: 'tabs', explorerSingleClick: 'check', explorerExtensions: 'ext', explorerCheckboxes: 'checkbox', explorerFoldersFirst: 'folder', explorerNavPane: 'sidebar', explorerDetailsPane: 'details', explorerPreviewPane: 'preview', explorerStatusBar: 'more', explorerTabs: 'tabs', explorerCompact: 'table', explorerShowRecent: 'clock', explorerShowFavorites: 'star', explorerShowDrives: 'drive', explorerFullPath: 'link', explorerConfirmDelete: 'trash',
  dnd: 'bellOff', notifyBanners: 'bell', notifyPosition: 'pane', notifyDuration: 'timer', notifyBadges: 'info', notifySound: 'volume',
  brightness: 'sun', nightLight: 'moon', nightLightStrength: 'sun', nightLightSchedule: 'clock', colorFilter: 'eye', uiScale: 'display', textSize: 'note',
  volume: 'music', uiSounds: 'volume', soundVolume: 'volume', haptics: 'waveform', motion: 'sparkles', motionScale: 'timer', springiness: 'waveform', hoverLift: 'up',
  touchMode: 'access', contrast: 'sun', focusRing: 'checkbox', scrollbars: 'sliders', letterSpacing: 'note', underlineLinks: 'link',
  clockFormat: 'clock', clockZone: 'globe', dateStyle: 'calendar', weekStart: 'calendar', trackRecent: 'clock', autoLock: 'lock', lockOnStart: 'lock', hideNotificationText: 'eye',
  appsOpenMaximized: 'maximize', powerMode: 'power', devOutlines: 'code', devFps: 'waveform', devBuild: 'info', wifi: 'wifi', bluetooth: 'bluetooth',
  hotCornerTL: 'layout', hotCornerTR: 'layout', hotCornerBL: 'layout', hotCornerBR: 'layout',
};

// ---------- Строительные блоки страниц ----------
const controlFor = (key, s) => {
  const item = SETTING[key], value = s[key];
  if (item.type === 'bool') return `<button role="switch" aria-checked="${Boolean(value)}" aria-label="${esc(item.label)}" class="toggle ${value ? 'on' : ''}" data-custom-toggle="${key}"><i></i></button>`;
  if (item.type === 'enum') return `<select data-custom="${key}" aria-label="${esc(item.label)}">${item.values.map(v => `<option value="${esc(v)}" ${String(value) === v ? 'selected' : ''}>${esc(valueLabel(key, v))}</option>`).join('')}</select>`;
  if (item.type === 'range') { const unit = item.unit || ''; return `<span class="as-range"><input type="range" min="${item.min}" max="${item.max}" step="1" value="${value}" data-custom="${key}" data-unit="${esc(unit)}" aria-label="${esc(item.label)}" style="--fill:${((value - item.min) / (item.max - item.min) * 100).toFixed(1)}%"><output data-output="${key}">${value}${esc(unit)}</output></span>`; }
  if (item.type === 'text') return `<input class="as-text" data-custom="${key}" value="${esc(value)}" maxlength="${item.max}" aria-label="${esc(item.label)}">`;
  if (item.type === 'color') return `<input type="color" data-custom="${key}" value="${esc(value)}" aria-label="${esc(item.label)}">`;
  return '';
};
export function row(key, s, extra = {}) {
  const item = SETTING[key]; if (!item) return '';
  const hint = extra.hint ?? item.hint ?? '';
  const wide = item.type === 'range' || item.type === 'text';
  return `<div class="as-row ${wide ? 'wide' : ''} ${extra.cls || ''}" data-setting="${key}"><span class="as-row-icon">${icon(extra.icon || ICONS[key] || 'settings')}</span><span class="as-row-text"><b>${esc(extra.label || item.label)}</b>${hint ? `<small>${esc(hint)}</small>` : ''}</span><span class="as-row-control">${controlFor(key, s)}</span></div>`;
}
export const rows = (keys, s) => keys.map(k => typeof k === 'string' ? row(k, s) : row(k[0], s, k[1])).join('');
export const group = (title, body, help = '') => `<section class="as-group">${title ? `<h2>${title}</h2>` : ''}<div class="as-rows">${body}</div>${help ? `<p class="as-help">${help}</p>` : ''}</section>`;
export const looseGroup = (title, body, help = '') => `<section class="as-group loose">${title ? `<h2>${title}</h2>` : ''}${body}${help ? `<p class="as-help">${help}</p>` : ''}</section>`;
// Заголовок раздела показывает шапка Настроек («Настройки › Раздел»), здесь — только пояснение.
export const intro = (title, text) => `<header class="as-page-head"><p>${text}</p></header>`;
const resetButton = section => `<div class="as-page-foot"><button class="soft-button" data-panel="reset:${section}">${icon('restoreItem')}Сбросить раздел</button></div>`;
const choice = (key, label, s, options, sketch) => `<div class="kp-choices as-choices ${sketch ? '' : 'compact'}" role="radiogroup" aria-label="${label}">${options.map(([value, name, hint]) => `<button role="radio" aria-checked="${s[key] === value}" class="kp-choice ${s[key] === value ? 'selected' : ''}" data-panel="set:${key}=${value}">${sketch ? sketch(value) : ''}<b>${name}</b>${hint ? `<small>${hint}</small>` : ''}</button>`).join('')}</div>`;
const appChoices = (key, s) => `<div class="app-choices as-app-choices">${Object.entries(apps).filter(([id]) => !['trash', 'about'].includes(id)).map(([id, a]) => `<button class="${s[key].includes(id) ? 'selected' : ''}" data-custom-app="${id}" data-custom-list="${key}" aria-pressed="${s[key].includes(id)}">${appIcon(id)}<span>${a.title}</span><i>${s[key].includes(id) ? icon('check') : icon('plus')}</i></button>`).join('')}</div>`;

// Эскиз рабочего стола: окно, Dock с треем или звезда в углу.
const sketchOf = s => ({ shell: s.shellMode, corner: s.cornerPosition, dock: s.dockStyle, pos: s.dockPosition, align: s.dockAlign });
export const panelSketch = (o, cls = '') => `<span class="kp-sketch kos-sketch as-sketch ${cls}" data-shell="${o.shell}" data-corner="${o.corner}" data-dock="${o.dock}" data-pos="${o.pos}" data-align="${o.align}" aria-hidden="true"><span class="ks-drop"></span><span class="ks-win"><i></i></span><span class="ks-dock"><i></i><i></i><i></i><i></i><b></b></span></span>`;
const previewIntro = (title, text, s) => `${intro(title, text)}<div class="kp-preview-wrap as-preview">${panelSketch(sketchOf(s), 'kp-preview')}<p class="kp-preview-tip">${icon('info')}Щёлкните Dock правой кнопкой мыши или удерживайте пальцем — быстрые настройки откроются прямо на месте.</p></div>`;

function scaleRow(s) {
  const screen = screenSize(), auto = autoScale(screen), max = maxScale(screen), now = resolveScale(s.uiScale, screen);
  const options = [['auto', `Авто (${auto} %)`], ...SCALES.map(v => [String(v), v + ' %' + (v === 100 ? ' — без масштаба' : '') + (v > max ? ' — не помещается' : '')])];
  return `<div class="as-row" data-setting="uiScale"><span class="as-row-icon">${icon('display')}</span><span class="as-row-text"><b>Масштаб интерфейса</b><small>Сейчас ${now} % · экран ${screen.width} × ${screen.height}</small></span><span class="as-row-control"><select data-custom="uiScale" aria-label="Масштаб интерфейса">${options.map(([v, t]) => `<option value="${v}" ${String(s.uiScale) === v ? 'selected' : ''}>${t}</option>`).join('')}</select></span></div>`;
}

// ---------- Страницы ----------
export function personalizationPage(s, profiles = []) {
  const wallpapers = WALLPAPERS.map(([key, name]) => `<button data-action="settings-wallpaper" data-id="${key}" class="as-wall-choice ${s.wallpaper === key && !s.customWallpaper ? 'chosen' : ''}" aria-pressed="${s.wallpaper === key && !s.customWallpaper}"><span class="as-wall as-wall-${key}"></span><span class="as-wall-name">${name}${s.wallpaper === key && !s.customWallpaper ? icon('check') : ''}</span></button>`).join('');
  return `${intro('Персонализация', 'Оформление, светлый и тёмный режимы, обои и цвет акцента.')}
  ${designPicker(s)}
  <div class="as-hero-preview ${s.dark ? 'dark' : ''}" aria-hidden="true"><span class="as-wall as-wall-${s.customWallpaper ? 'custom' : s.wallpaper}" ${s.customWallpaper ? `style="background-image:url('${esc(s.customWallpaper).slice(0, 2900000)}')"` : ''}></span><span class="ahp-win"><i></i><i></i><i></i><b></b></span><span class="ahp-dock">${['files', 'browser', 'notes', 'music', 'settings'].map(id => appIcon(id)).join('')}</span></div>
  ${looseGroup('Тема', themePicker(s))}
  ${looseGroup('Обои', `<div class="as-wall-grid">${wallpapers}<button data-action="custom-wallpaper" class="as-wall-choice ${s.customWallpaper ? 'chosen' : ''}"><span class="as-wall as-wall-upload">${icon('upload')}</span><span class="as-wall-name">Своё изображение${s.customWallpaper ? icon('check') : ''}</span></button></div><input type="file" accept="image/png,image/jpeg,image/webp" data-wallpaper-input hidden>`, 'Свои обои — PNG, JPEG или WebP до 2 МБ. «Небо по времени суток» само меняет рассвет, день, сумерки и ночь.')}
  ${looseGroup('Цвет акцента', `<div class="as-accents">${ACCENTS.map(c => `<button style="--swatch:${c}" data-custom-accent="${c}" class="${s.accent === c ? 'selected' : ''}" aria-label="Акцент ${c}" aria-pressed="${s.accent === c}">${s.accent === c ? icon('check') : ''}</button>`).join('')}<label class="as-accent-custom" title="Свой цвет"><input type="color" value="${s.accent}" data-custom="accent" aria-label="Свой цвет акцента">${icon('plus')}</label></div>`)}
  ${looseGroup('Готовые настроения', `<div class="as-presets">${stylePresets.map(p => `<button data-custom-preset="${p.id}"><span class="as-wall as-wall-${p.wallpaper}"><i style="--sample-accent:${p.accent}"></i></span><b>${p.name}</b><small>${p.description}</small></button>`).join('')}</div>`)}
  ${group('Текст и форма', rows(['font', 'fontWeight', 'rounding', 'density'], s))}
  ${group('Значки и заголовки', rows(['iconShape', 'iconStyle', 'iconWeight', 'titlebar'], s))}
  <section class="as-group loose"><h2>Ваши стили</h2><div class="as-actions"><button class="soft-button" data-action="custom-save">${icon('save')}Сохранить стиль</button><button class="soft-button" data-action="custom-export">${icon('download')}Экспорт</button><button class="soft-button" data-action="custom-import">${icon('upload')}Импорт</button><button class="text-button" data-action="custom-reset">Сбросить оформление</button></div><input type="file" accept=".json,application/json" data-style-input hidden>${profiles.length ? `<div class="as-rows">${profiles.map(p => `<button class="as-row as-saved" data-custom-saved="${esc(p.id)}"><span class="as-row-icon" style="color:${esc(p.settings.accent || DEFAULTS.accent)}">${icon('palette')}</span><span class="as-row-text"><b>${esc(p.name)}</b><small>Применить стиль</small></span>${icon('chevron')}</button>`).join('')}</div>` : ''}</section>${resetButton('personalization')}`;
}
export function shellThemePage(s) {
  const tileRadiusFill = ((s.mosaicTileRadius - 0) / 12 * 100).toFixed(1);
  const playground = `<div class="theme-playground">
    <div class="theme-pg-head">
      <b>Живой полигон</b>
      <small>Нажимайте и двигайте — оформление меняется сразу</small>
    </div>
    <div class="theme-pg-controls">
      <button type="button" class="primary-button">Основная</button>
      <button type="button" class="soft-button">Мягкая</button>
      <button type="button" class="icon-button" aria-label="Пример кнопки со значком">${icon('sparkles')}</button>
      <span class="as-seg" role="group" aria-label="Пример переключателя">
        <button type="button" class="selected" aria-pressed="true">День</button>
        <button type="button" aria-pressed="false">Ночь</button>
      </span>
      <label class="theme-pg-switch">
        <span>Пружины</span>
        <button type="button" role="switch" aria-checked="${Boolean(s.konturExpressive)}" aria-label="Живые кнопки и ползунки" class="toggle ${s.konturExpressive ? 'on' : ''}" data-custom-toggle="konturExpressive"><i></i></button>
      </label>
      <span class="as-range theme-pg-range">
        <input type="range" min="0" max="12" step="1" value="${s.mosaicTileRadius}" data-preview-slider data-unit=" px" aria-label="Проверка скругления плиток" style="--fill:${tileRadiusFill}%">
        <output>${s.mosaicTileRadius} px</output>
      </span>
    </div>
    <div class="theme-pg-tiles" aria-label="Предпросмотр плиток Мозаики">
      <div class="theme-pg-tile mos-ag-tile t0">${icon('grid')}<span>Задачи</span></div>
      <div class="theme-pg-tile mos-ag-tile t1">${icon('palette')}<span>Стиль</span></div>
      <div class="theme-pg-tile mos-ag-tile t2">${icon('sparkles')}<span>Агент</span></div>
      <div class="theme-pg-tile mos-ag-tile t3">${icon('waveform')}<span>Пульс</span></div>
    </div>
  </div>`;
  return `${intro('Мозаика и Контур', 'Тонкая настройка плиток Мозаики и живых поверхностей Material 3 Expressive в Контуре.')}
  ${designPicker(s)}
  ${looseGroup('Предпросмотр', playground)}
  ${group('Мозаика — плитки и сетка', rows(['mosaicPalette', 'mosaicTileRadius', 'mosaicGridGap', 'mosaicMotifs', 'mosaicLiveTiles', 'mosaicHeaderStyle'], s))}
  ${group('Контур — Material 3 Expressive', rows(['konturScheme', 'konturContrast', 'konturExpressive', 'konturShape', 'konturSurfaceTone', 'konturRipple'], s))}
  ${resetButton('shellTheme')}`;
}
export function skyPage(s) {
  return `${intro('Небо и материал', 'Эффекты неба видны на небесных обоях. Прозрачность стекла настраивается для AstraSky.')}
  <div class="as-sky-preview ${s.dark ? 'dark' : ''}" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><b></b><span>Эфир</span></div>
  ${group('Живое небо', rows(['skyMotion', 'skyClouds', 'skyStars', 'skyDayStars', 'aurora'], s), 'Небо останавливается, когда включены «Экономия энергии» или выключены анимации.')}
  ${group('Падающие звёзды', rows(['meteors', 'meteorRate'], s))}
  ${group('Прозрачность', rows(['glassOpacity', 'glassBlur', 'widgetOpacity', 'menuOpacity', 'reduceTransparency'], s))}
  ${group('Отклик', rows(['rippleOnPress'], s))}${resetButton('sky')}`;
}
export function desktopPage(s) {
  return `${intro('Рабочий стол', 'Часы, приветствие, значки и виджеты — оставьте на виду то, что нужно вам.')}
  ${group('Обои', rows(['wallpaperDim', 'wallpaperSaturation', 'wallpaperBlur', 'parallax', 'wallpaperFit', 'wallpaperPosition'], s) + `<div class="as-row"><span class="as-row-icon">${icon('wall')}</span><span class="as-row-text"><b>Свои обои</b><small>${s.customWallpaper ? 'Установлено ваше изображение' : valueLabel('wallpaper', s.wallpaper)}</small></span><span class="as-row-control as-actions"><button class="soft-button" data-action="custom-wallpaper">${icon('upload')}Выбрать</button>${s.customWallpaper ? `<button class="soft-button" data-action="custom-wallpaper-reset">${icon('restoreItem')}Вернуть</button>` : ''}</span></div><input type="file" accept="image/png,image/jpeg,image/webp" data-wallpaper-input hidden>`)}
  ${group('Часы и приветствие', rows(['showClock', 'clockStyle', 'showGreeting', 'desktopGreeting', 'showSignature'], s))}
  ${group('Виджеты', row('widgets', s) + `<div class="as-row"><span class="as-row-icon">${icon('grid')}</span><span class="as-row-text"><b>Расположение виджетов</b><small>Удерживайте виджет, чтобы изменить размер и место</small></span><span class="as-row-control as-actions"><button class="soft-button" data-w-action="gallery">${icon('plus')}Добавить</button><button class="soft-button" data-w-action="edit">${icon('edit')}Изменить</button><button class="icon-button" data-w-action="reset" aria-label="Сбросить виджеты">${icon('refresh')}</button></span></div>`)}
  ${group('Значки', rows(['showLabels', 'desktopIcons', 'desktopLayout'], s))}
  ${looseGroup('Значки на рабочем столе', appChoices('desktopApps', s))}${resetButton('desktop')}`;
}
export function shellPage(s) {
  const b = sketchOf(s);
  return `${previewIntro('Трей и уголок', 'Часы, поиск, статус и уведомления живут в трее Dock или в звезде в углу экрана.', s)}
  ${looseGroup('Где живут часы и статус', choice('shellMode', 'Где часы и статус', s, [['tray', 'Трей в Dock', 'В конце Dock, всегда под рукой'], ['corner', 'Звезда в углу', 'Раскрывается по нажатию']], v => panelSketch({ ...b, shell: v })))}
  ${s.shellMode === 'corner' ? looseGroup('Звезда', `${choice('cornerPosition', 'Угол звезды', s, [['tl', 'Слева сверху'], ['tr', 'Справа сверху'], ['bl', 'Слева снизу'], ['br', 'Справа снизу']], v => panelSketch({ ...b, shell: 'corner', corner: v }))}<div class="as-rows">${row('cornerReveal', s)}</div>`) : ''}
  ${group('Что показывать', rows(['trayShowSearch', 'trayShowStatus', 'trayShowNotifications', 'trayShowAgent'], s))}
  ${group('Часы', rows(['trayClock', 'traySeconds'], s))}
  ${group('Горячие углы', rows(['hotCornerTL', 'hotCornerTR', 'hotCornerBL', 'hotCornerBR'], s), 'Подведите указатель в угол экрана и задержите на мгновение.')}
  ${resetButton('shell')}`;
}
export function dockPage(s) {
  const b = sketchOf(s), order = s.pinnedApps.filter(id => apps[id]);
  return `${previewIntro('Dock', 'Ваши приложения на эфирной капсуле. Перетащите Dock к любому краю: мышью — за ручку, пальцем — удерживая панель.', s)}
  ${looseGroup('Вид', choice('dockStyle', 'Вид Dock', s, [['floating', 'Парящий', 'Капсула над краем экрана'], ['bar', 'Полоса', 'Прилегает к краю'], ['minimal', 'Без фона', 'Только значки']], v => panelSketch({ ...b, dock: v })))}
  ${looseGroup('Край экрана', choice('dockPosition', 'Край экрана', s, [['left', 'Слева'], ['top', 'Сверху'], ['bottom', 'Снизу'], ['right', 'Справа']], v => panelSketch({ ...b, pos: v })), 'Окна, меню и виджеты сами отходят от Dock на любом краю. На телефоне Dock всегда внизу.')}
  ${group('Расположение', rows(['dockAlign', 'dockMargin', 'dockLocked'], s))}
  ${group('Значки', rows(['dockSize', 'dockSpacing', 'dockMagnify', 'dockMagnifyScale', 'dockLabels', 'dockTooltips', 'dockIndicator', 'dockBounce'], s))}
  ${group('Что показывать', rows(['dockLauncher', 'dockPinned', 'dockRecent', 'dockTrash', 'dockSeparators'], s))}
  ${group('Материал', rows(['dockOpacity', 'dockBlur', 'dockRadius', 'dockShadow', 'dockGlow'], s))}
  ${group('Поведение', rows(['dockClick', 'dockAutoHide', 'dockHideDelay'], s), 'Shift+щелчок или средняя кнопка по значку открывают новое окно Блокнота и Проводника.')}
  <section class="as-group loose"><h2>Закреплённые приложения</h2><div class="as-rows kp-order">${order.map((id, i) => `<div class="as-row kp-order-row"><span class="as-row-app">${appIcon(id)}</span><span class="as-row-text"><b>${esc(apps[id].title)}</b></span><span class="as-row-control"><button class="icon-button" data-panel="move:${id}=-1" ${i === 0 ? 'disabled' : ''} aria-label="Раньше">${icon('chevronUp')}</button><button class="icon-button" data-panel="move:${id}=1" ${i === order.length - 1 ? 'disabled' : ''} aria-label="Позже">${icon('chevronDown')}</button><button class="icon-button" data-panel="unpin:${id}" aria-label="Убрать ${esc(apps[id].title)} из Dock">${icon('close')}</button></span></div>`).join('') || '<p class="as-help">Нет закреплённых приложений.</p>'}</div>${appChoices('pinnedApps', s)}</section>
  ${resetButton('dock')}`;
}
export function windowsPage(s) {
  const buttons = v => `<span class="as-buttons-sample" data-buttons="${v}"><i></i><i></i><i></i></span>`;
  return `${intro('Окна и многозадачность', 'Как окна выглядят, появляются, привязываются и слушаются жестов.')}
  ${looseGroup('Кнопки окна', choice('windowButtons', 'Кнопки окна', s, [['astra', 'Астра', 'Широкие, как в Windows 11'], ['orbs', 'Орбиты', 'Цветные круги'], ['minimal', 'Строгие', 'Тонкие значки']], buttons))}
  ${group('Заголовок', rows(['windowButtonsSide', 'titleAlign', 'titlebarDoubleClick', 'windowBorder'], s))}
  ${group('Многозадачность', rows(['snapQuarters', 'shakeToMinimize', 'shakeSensitivity', 'restoreWindows'], s), 'Перетащите окно в угол экрана — оно займёт четверть, к краю — половину, к верху — весь экран.')}
  ${group('Появление и тень', rows(['windowOpen', 'windowShadow', 'inactiveDim'], s))}${resetButton('windows')}`;
}
export function explorerPage(s) {
  return `${intro('Проводник', 'Всё как на настоящем ПК: вкладки, области навигации, сведений и просмотра, восемь видов и группировка.')}
  ${group('Запуск и папки', rows(['explorerStart', 'explorerOpenFolders', 'explorerSingleClick', 'explorerTabs'], s))}
  ${group('Вид', rows(['explorerView', 'explorerGroup', 'explorerCompact', 'explorerFoldersFirst', 'explorerCheckboxes', 'explorerExtensions'], s))}
  ${group('Области окна', rows(['explorerNavPane', 'explorerDetailsPane', 'explorerPreviewPane', 'explorerStatusBar', 'explorerShowDrives', 'explorerFullPath'], s))}
  ${group('Главная', rows(['explorerShowRecent', 'explorerShowFavorites', 'trackRecent'], s))}
  ${group('Безопасность', rows(['explorerConfirmDelete'], s))}${resetButton('explorer')}`;
}
export function notificationsPage(s) {
  return `${intro('Уведомления', 'Что и как сообщает система. «Не беспокоить» оставляет события в истории, но не показывает их.')}
  ${group('', rows(['dnd', 'notifyBanners', 'notifyPosition', 'notifyDuration', 'notifyBadges', 'notifySound'], s))}
  ${group('Конфиденциальность', rows(['hideNotificationText'], s))}${resetButton('notifications')}`;
}
export function displayPage(s) {
  return `${intro('Экран', 'Яркость, ночной свет, масштаб и цветовые фильтры.')}
  ${group('Яркость и цвет', rows(['brightness', 'nightLight', 'nightLightStrength', 'nightLightSchedule', 'colorFilter'], s), 'Ночной свет убирает часть синего и делает экран теплее вечером.')}
  ${group('Масштаб и макет', scaleRow(s) + rows(['textSize'], s), 'Как «Масштаб» в параметрах экрана Windows: окна, текст, Dock и меню становятся крупнее вместе.')}
  <div class="type-sample as-type-sample"><h2>Ясно видно. Легко читать.</h2><p>Текст сохраняет чёткость при любом выбранном размере.</p></div>${resetButton('display')}`;
}
export function soundPage(s) {
  return `${intro('Звук', 'Музыка, звуки интерфейса и вибрация.')}${group('', rows(['volume', 'uiSounds', 'soundVolume', 'haptics'], s))}${resetButton('sound')}`;
}
export function motionPage(s) {
  return `${intro('Анимации', 'Пружины, вспышки и переходы — мягко и под вашим контролем.')}
  ${group('', rows(['motion', 'motionScale', 'springiness', 'hoverLift'], s) + `<div class="as-row"><span class="as-row-icon">${icon('sparkles')}</span><span class="as-row-text"><b>Проверить</b><small>Звезда пролетит с выбранной пружиной</small></span><span class="as-row-control kos-motion-sample"><button class="soft-button" type="button" data-action="motion-sample">${icon('spark')}Попробовать</button><span class="kos-motion-ball as-motion-star" aria-hidden="true"></span></span></div>`, 'Системная настройка уменьшения движения важнее анимаций KarrentaOS.')}${resetButton('motion')}`;
}
export function accessibilityPage(s) {
  return `${intro('Специальные возможности', 'Читаемость, контраст и управление.')}
  ${group('Зрение', rows(['contrast', 'focusRing', 'letterSpacing', 'underlineLinks', 'scrollbars'], s))}
  ${group('Ввод', rows(['touchMode'], s), 'Сенсорный режим: крупные элементы, увеличенные зоны нажатия и удержание вместо правой кнопки мыши.')}
  ${group('См. также', `<button class="as-row as-link" data-action="settings-section" data-id="display"><span class="as-row-icon">${icon('display')}</span><span class="as-row-text"><b>Экран</b><small>Масштаб, размер текста, цветовые фильтры</small></span>${icon('chevron')}</button><button class="as-row as-link" data-action="settings-section" data-id="motion"><span class="as-row-icon">${icon('sparkles')}</span><span class="as-row-text"><b>Анимации</b><small>Выключить движение</small></span>${icon('chevron')}</button>`)}${resetButton('accessibility')}`;
}
export function timePage(s) {
  const now = new Date();
  return `${intro('Время и язык', 'Часы, часовой пояс и формат даты.')}
  <div class="as-time-hero"><b>${now.toLocaleTimeString(localeTag(s.language), { hour: '2-digit', minute: '2-digit', hour12: s.clockFormat === '12', timeZone: s.clockZone === 'local' ? undefined : s.clockZone })}</b><span>${now.toLocaleDateString(localeTag(s.language), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span></div>
  ${group('', rows(['language', 'clockFormat', 'clockZone', 'dateStyle', 'weekStart'], s))}
  ${resetButton('time')}`;
}
export function privacyPage(s) {
  return `${intro('Конфиденциальность', 'Блокировка, история и то, что видно на экране.')}
  ${group('Блокировка', rows(['autoLock', 'lockOnStart'], s))}
  ${group('История', rows(['trackRecent', 'hideNotificationText'], s) + `<div class="as-row"><span class="as-row-icon">${icon('clock')}</span><span class="as-row-text"><b>Очистить недавние файлы</b><small>Список «Недавние» в Проводнике станет пустым</small></span><span class="as-row-control"><button class="soft-button" data-action="privacy-clear-recent">Очистить</button></span></div><div class="as-row"><span class="as-row-icon">${icon('bell')}</span><span class="as-row-text"><b>Очистить историю уведомлений</b></span><span class="as-row-control"><button class="soft-button" data-action="privacy-clear-notifications">Очистить</button></span></div>`)}
  ${group('Агент', `<button class="as-row as-link" data-action="settings-section" data-id="agent"><span class="as-row-icon">${icon('spark')}</span><span class="as-row-text"><b>Доступ агента</b><small>Что агент может делать без вашего подтверждения</small></span>${icon('chevron')}</button>`)}${resetButton('privacy')}`;
}
export function appsPage(s) {
  return `${intro('Приложения', 'Автозапуск и поведение окон приложений.')}
  ${group('Окна', rows(['appsOpenMaximized'], s))}
  ${looseGroup('Автозапуск', appChoices('startupApps', s), 'Отмеченные приложения откроются сами при запуске KarrentaOS.')}
  ${looseGroup('Установленные', `<div class="as-app-list">${Object.entries(apps).map(([id, a]) => `<button class="as-app-item" data-open="${id}">${appIcon(id)}<span><b>${esc(a.title)}</b><small>Встроенное · KarrentaOS</small></span>${icon('external')}</button>`).join('')}</div>`)}${resetButton('apps')}`;
}
export function powerPage(s) {
  return `${intro('Питание', 'Баланс между красотой и временем работы.')}
  ${looseGroup('Режим', choice('powerMode', 'Режим питания', s, [['saver', 'Экономия', 'Без живого неба и сильного размытия'], ['balanced', 'Баланс', 'Всё как задумано'], ['performance', 'Плавность', 'Максимум анимаций']], v => `<span class="as-power-glyph p-${v}">${icon(v === 'saver' ? 'battery' : v === 'balanced' ? 'power' : 'sparkles')}</span>`))}
  <div class="as-row-card">${icon('battery')}<span><b>Питание подключено</b><small>Батарея 100 % · KarrentaOS работает в браузере</small></span></div>${resetButton('power')}`;
}
export function developerPage(s) {
  return `${intro('Для разработчиков', 'Инструменты отладки интерфейса.')}${group('', rows(['devOutlines', 'devFps', 'devBuild'], s))}${resetButton('developer')}`;
}
export const SHORTCUTS = [
  ['Ctrl + Space', 'Поиск и все приложения'], ['Ctrl + Alt + O', 'Обзор окон'], ['Ctrl + Alt + D', 'Показать рабочий стол'], ['Ctrl + Alt + A', 'Спросить агента'],
  ['Alt + Shift + ← / →', 'Привязать окно к половине экрана'], ['Alt + Shift + ↑', 'Развернуть окно'], ['Alt + Shift + ↓', 'Вернуть обычный размер'],
  ['Ctrl + Alt + M', 'Свернуть остальные окна'], ['Ctrl + S', 'Сохранить заметку'], ['Esc', 'Закрыть меню и звезду'], ['Встряска окна', 'Свернуть или вернуть остальные окна'],
];
export const EXPLORER_SHORTCUTS = [
  ['Ctrl + C / X / V', 'Копировать, вырезать, вставить'], ['F2', 'Переименовать'], ['Delete', 'В корзину'], ['Ctrl + Shift + N', 'Новая папка'], ['Ctrl + T / W', 'Новая вкладка, закрыть вкладку'],
  ['Alt + ← / →', 'Назад, вперёд'], ['Alt + ↑', 'Вверх на уровень'], ['Ctrl + L', 'Адресная строка'], ['Ctrl + F', 'Поиск'], ['Ctrl + колесо', 'Размер значков'], ['Alt + Enter', 'Свойства'], ['F5', 'Обновить'],
];
const shortcutList = list => `<div class="kos-shortcuts as-shortcuts">${list.map(([keys, text]) => `<div class="kos-shortcut"><span>${text}</span><kbd>${keys.split(' + ').map(k => `<b>${esc(k)}</b>`).join('<i>+</i>')}</kbd></div>`).join('')}</div>`;
export function keyboardPage() {
  return `${intro('Клавиатура', 'Сочетания клавиш и жесты KarrentaOS.')}${looseGroup('Система', shortcutList(SHORTCUTS))}${looseGroup('Проводник', shortcutList(EXPLORER_SHORTCUTS))}`;
}
export function customizationPage(name, settings, profiles = []) {
  const s = normalizeAppearance(settings);
  const pages = {
    personalization: () => personalizationPage(s, profiles), appearance: () => personalizationPage(s, profiles), shellTheme: () => shellThemePage(s), sky: () => skyPage(s), material: () => skyPage(s),
    desktop: () => desktopPage(s), shell: () => shellPage(s), dock: () => dockPage(s), windows: () => windowsPage(s), explorer: () => explorerPage(s),
    notifications: () => notificationsPage(s), display: () => displayPage(s), sound: () => soundPage(s), motion: () => motionPage(s), accessibility: () => accessibilityPage(s),
    time: () => timePage(s), privacy: () => privacyPage(s), apps: () => appsPage(s), power: () => powerPage(s), developer: () => developerPage(s), keyboard: keyboardPage,
  };
  return pages[name]?.() ?? null;
}
// Стили не меняют сеть, приватность, блокировку, автозапуск или данные рабочего стола.
const styleSections = new Set(['personalization', 'shellTheme', 'sky', 'dock', 'shell', 'windows', 'motion']);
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
  return { ...current, ...styleSnapshot({ ...current, ...data.settings, design: data.settings.design ?? 'astrasky', customWallpaper: data.settings.customWallpaper }) };
}
