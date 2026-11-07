// Оформление KarrentaOS 4.0 SkeuoMint: применение настроек к рабочему столу и страницы раздела «Внешний вид».
// Значения по умолчанию и проверка — в core/settings-schema.js.
import { icon, esc, apps, appIcon } from './icons.js';
import { assetPath } from '../core/assets.js';
import { DEFAULTS, normalizeSchema, upgradeLegacySettings, WALLPAPERS, HOT_ACTIONS } from '../core/settings-schema.js';
import { SCALES, resolveScale, autoScale, maxScale, setScale } from '../system/scale.js';

export const appearanceDefaults = DEFAULTS;
export const stylePresets = [
  { id: 'mint', name: 'Мятная гладь', description: 'Свежая вода и светлая керамика', wallpaper: 'mint', accent: '#2fa58a', waterTint: 'mint', dark: false },
  { id: 'lagoon', name: 'Лагуна', description: 'Бирюза и морская волна', wallpaper: 'lagoon', accent: '#1f97ad', waterTint: 'lagoon', dark: false },
  { id: 'pearl', name: 'Жемчуг', description: 'Перламутр и тихий нефрит', wallpaper: 'pearl', accent: '#3f8f7f', waterTint: 'pearl', dark: false },
  { id: 'deep', name: 'Глубина', description: 'Ночная вода и светящаяся мята', wallpaper: 'deep', accent: '#4fd1b0', waterTint: 'sea', dark: true },
];
export const ACCENTS = ['#2fa58a', '#1f97ad', '#3f8f7f', '#5aa86b', '#4f7fd1', '#8a6fd1', '#d1795a', '#c2557a'];
export function systemReducesTransparency() { try { return matchMedia('(prefers-reduced-transparency: reduce)').matches; } catch { return false; } }
export function coarsePointer() { try { return matchMedia('(pointer: coarse)').matches; } catch { return false; } }
export function systemPrefersDark() { try { return matchMedia('(prefers-color-scheme: dark)').matches; } catch { return false; } }
export const themeChoices = [['light', 'Светлая', 'Пена и светлая керамика', 'sun'], ['dark', 'Тёмная', 'Ночная вода', 'moon'], ['auto', 'Как в системе', 'Следует за устройством', 'desktop']];
export function themePicker(settings) {
  const s = normalizeAppearance(settings);
  return `<div class="theme-picker" role="radiogroup" aria-label="Тема оформления">${themeChoices.map(([id, name, text, ico]) => `<button role="radio" aria-checked="${s.theme === id}" class="theme-card ${s.theme === id ? 'selected' : ''}" data-custom-theme="${id}"><span class="theme-sample ${id}"><i></i><i></i><i></i></span><b>${icon(ico)}${name}</b><small>${text}</small></button>`).join('')}</div>`;
}

export function normalizeAppearance(settings = {}) {
  const legacy = upgradeLegacySettings(settings);
  const s = normalizeSchema(legacy, apps);
  if (!['light', 'dark', 'auto'].includes(legacy.theme)) s.theme = legacy.dark === true ? 'dark' : 'light';
  s.desktopFiles = Array.isArray(s.desktopFiles) ? [...new Set(s.desktopFiles.filter(id => typeof id === 'string'))] : [];
  if (typeof s.name !== 'string') s.name = 'Гость';
  s.dark = s.theme === 'dark' || (s.theme === 'auto' && systemPrefersDark());
  return s;
}

// Направление света: 135° — свет слева сверху. Тени ложатся в противоположную сторону.
export function lightVector(angle) {
  const rad = (Number(angle) || 0) * Math.PI / 180;
  return { x: Math.round(-Math.cos(rad) * 1000) / 1000, y: Math.round(Math.sin(rad) * 1000) / 1000 };
}
const SPRINGS = [
  'cubic-bezier(.22,1,.36,1)',
  'linear(0, .009, .035 2.1%, .141 4.4%, .281 6.7%, .723 12.9%, .938 16.7%, 1.017 19.4%, 1.035 21.3%, 1.042 23.5%, 1.03 27.6%, 1.002 35.4%, .995 41%, 1)',
  'linear(0, .007, .029 2.2%, .118 4.7%, .625 14.4%, .826 19%, .953, 1.033 28.6%, 1.068 32.4%, 1.076 35.5%, 1.065 39.7%, 1.024 48.5%, .996 57.6%, .991 63.6%, 1)',
];
export function applyAppearance(root, settings) {
  const s = normalizeAppearance(settings);
  for (const key of Object.keys(settings)) if (/^bar[A-Z]/.test(key) || key === 'panelMaterial' || key === 'grain') delete settings[key];
  Object.assign(settings, s);
  const set = (key, value) => root.style.setProperty(key, String(value));
  set('--user-accent', s.accent);
  const channels = s.accent.slice(1).match(/../g).map(hex => parseInt(hex, 16));
  const rgb = channels.map(c => c / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  const luminance = .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2];
  set('--on-accent', luminance > .32 ? '#0d2a24' : '#ffffff');
  set('--accent-hover', '#' + channels.map(c => Math.round(luminance > .32 ? c * .88 : c * .85 + 255 * .06).toString(16).padStart(2, '0')).join(''));
  const solid = s.reduceTransparency || systemReducesTransparency(), touch = s.touchMode === 'on' || (s.touchMode === 'auto' && coarsePointer());
  set('--glass-opacity', s.glassOpacity / 100); set('--glass-blur', s.glassBlur + 'px');
  set('--widget-alpha', s.widgetOpacity / 100); set('--menu-alpha', s.menuOpacity / 100); set('--dock-alpha', s.dockOpacity / 100);
  if (solid) { for (const key of ['--glass-opacity', '--widget-alpha', '--menu-alpha', '--dock-alpha']) set(key, 1); set('--glass-blur', '0px'); }
  const light = lightVector(s.lightAngle);
  set('--light-x', light.x); set('--light-y', light.y); set('--light-angle', (((-90 - s.lightAngle) % 360) + 360) % 360 + 'deg');
  set('--relief', s.relief / 100); set('--highlight', s.highlight / 100);
  set('--caustic-speed', (60 - s.causticSpeed * .5).toFixed(1) + 's');
  set('--window-shadow', s.windowShadow / 100);
  set('--motion-scale', s.motion ? 100 / s.motionScale : 0);
  set('--spring', SPRINGS[s.springiness < 34 ? 0 : s.springiness < 67 ? 1 : 2]);
  set('--custom-radius', s.rounding + 'px');
  set('--text-size', s.textSize / 100);
  applyScale(root, s);
  set('--wallpaper-blur', s.wallpaperBlur + 'px'); set('--wallpaper-fit', s.wallpaperFit); set('--wallpaper-position', s.wallpaperPosition);
  set('--dock-icon-size', (touch ? Math.max(s.dockSize, 50) : s.dockSize) + 'px');
  set('--dock-gap', s.dockSpacing + 'px'); set('--dock-radius', s.dockRadius + 'px');
  set('--dock-magnify', s.dockMagnify && !touch ? s.dockMagnifyScale / 100 : 0);
  set('--user-font', { onest: "'Onest','Segoe UI Variable','Segoe UI',sans-serif", humanist: "'Manrope','Segoe UI',sans-serif", classic: "Georgia,'Times New Roman',serif" }[s.font] || "'Segoe UI Variable','Segoe UI',sans-serif");
  const data = {
    dockStyle: s.dockStyle, dockLabels: s.dockLabels, dockPosition: s.dockPosition, dockIndicator: s.dockIndicator, dockPinnedApps: s.dockPinned,
    dockAlign: s.dockAlign, dockAutohide: s.dockAutoHide, clockStyle: s.clockStyle, hideClock: !s.showClock, hideLabels: !s.showLabels,
    inactiveDim: s.inactiveDim, solid, touch, desktopLayout: s.desktopLayout, shellMode: s.shellMode, cornerPosition: s.cornerPosition,
    waterMode: solid ? 'calm' : s.waterMode, waterTint: s.waterTint, texture: s.texture, caustics: s.caustics && !solid, ripple: s.rippleOnPress,
    windowButtons: s.windowButtons, buttonsSide: s.windowButtonsSide, windowOpen: s.windowOpen,
  };
  for (const [key, value] of Object.entries(data)) root.dataset[key] = String(value);
  root.dataset.theme = s.dark ? 'dark' : 'light'; root.style.colorScheme = s.dark ? 'dark' : 'light';
  try { document.querySelector('meta[name="theme-color"]')?.setAttribute('content', s.dark ? '#0e1d1b' : '#cfeee2'); } catch {}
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

// ---------- Строительные блоки страниц ----------
const range = (key, label, value, min, max, unit) => `<label class="custom-range"><span>${label}<output data-output="${key}">${value}${unit}</output></span><input type="range" min="${min}" max="${max}" step="1" value="${value}" data-custom="${key}" data-unit="${unit}" aria-label="${label}"></label>`;
const toggle = (key, label, description, s) => `<div class="settings-row"><span>${label}<small>${description}</small></span><button role="switch" aria-checked="${s[key]}" aria-label="${label}" class="toggle ${s[key] ? 'on' : ''}" data-custom-toggle="${key}"><i></i></button></div>`;
const select = (key, label, values, s) => `<label class="custom-select"><span>${label}</span><select data-custom="${key}" aria-label="${label}">${values.map(([value, text]) => `<option value="${value}" ${String(s[key]) === value ? 'selected' : ''}>${text}</option>`).join('')}</select></label>`;
const appChoices = (key, s) => `<div class="app-choices">${Object.entries(apps).filter(([id]) => !['trash', 'about'].includes(id)).map(([id, a]) => `<button class="${s[key].includes(id) ? 'selected' : ''}" data-custom-app="${id}" data-custom-list="${key}" aria-pressed="${s[key].includes(id)}">${appIcon(id)}<span>${a.title}</span><i>${s[key].includes(id) ? icon('check') : icon('plus')}</i></button>`).join('')}</div>`;
const choice = (key, label, s, options, sketch) => `<div class="kp-choices ${sketch ? '' : 'compact'}" role="radiogroup" aria-label="${label}">${options.map(([value, name, hint]) => `<button role="radio" aria-checked="${s[key] === value}" class="kp-choice ${s[key] === value ? 'selected' : ''}" data-panel="set:${key}=${value}">${sketch ? sketch(value) : ''}<b>${name}</b>${hint ? `<small>${hint}</small>` : ''}</button>`).join('')}</div>`;
const section = (title, body, help = '') => `<section class="custom-section"><h2>${title}</h2>${body}${help ? `<p class="settings-help">${help}</p>` : ''}</section>`;
const intro = (title, text) => `<h1>${title}</h1><p class="settings-description">${text}</p>`;

// Эскиз рабочего стола: окно, Dock с треем или капля в углу. Им показаны и предпросмотр, и варианты выбора.
const sketchOf = s => ({ shell: s.shellMode, corner: s.cornerPosition, dock: s.dockStyle, pos: s.dockPosition, align: s.dockAlign });
export const panelSketch = (o, cls = '') => `<span class="kp-sketch sm-sketch ${cls}" data-shell="${o.shell}" data-corner="${o.corner}" data-dock="${o.dock}" data-pos="${o.pos}" data-align="${o.align}" aria-hidden="true"><span class="ks-drop"></span><span class="ks-win"><i></i></span><span class="ks-dock"><i></i><i></i><i></i><i></i><b></b></span></span>`;
const previewIntro = (title, text, s) => `${intro(title, text)}<div class="kp-preview-wrap">${panelSketch(sketchOf(s), 'kp-preview')}<p class="kp-preview-tip">${icon('info')}Щёлкните Dock правой кнопкой мыши или удерживайте пальцем — быстрые настройки откроются прямо на месте.</p></div>`;

function scalePicker(s) {
  const screen = screenSize(), auto = autoScale(screen), max = maxScale(screen), now = resolveScale(s.uiScale, screen);
  const options = [['auto', `Авто (${auto} %)`], ...SCALES.map(v => [String(v), v + ' %' + (v === 100 ? ' — без масштаба' : '') + (v > max ? ' — не помещается' : '')])];
  return `${select('uiScale', 'Масштаб интерфейса', options, s)}<p class="settings-help">Как «Масштаб» в параметрах экрана Windows: окна, текст, Dock и меню становятся крупнее вместе. Сейчас ${now} %${s.uiScale !== 'auto' && Number(s.uiScale) > now ? `, больше не помещается на экране ${screen.width} × ${screen.height}` : ''}. «Авто» подбирает масштаб по размеру экрана.</p>`;
}

// ---------- Страницы ----------
export function appearancePage(s, profiles = []) {
  return `${intro('Оформление', 'SkeuoMint — мягкая керамика и живая вода. Ваше пространство начинается с настроения.')}
  ${section('Обои', `<div class="wallpaper-grid">${WALLPAPERS.map(([key, name]) => `<button data-action="settings-wallpaper" data-id="${key}" class="wallpaper-choice ${s.wallpaper === key && !s.customWallpaper ? 'chosen' : ''}"><span class="wallpaper-thumb sm-wall-${key}"></span><span>${name}${s.wallpaper === key && !s.customWallpaper ? icon('check') : ''}</span></button>`).join('')}</div>`)}
  ${section('Тема', themePicker(s))}
  ${section('Готовые настроения', `<div class="style-presets">${stylePresets.map(p => `<button data-custom-preset="${p.id}"><span class="style-preview sm-wall-${p.wallpaper}"><i style="--sample-accent:${p.accent}"></i><b>k.</b></span><b>${p.name}</b><small>${p.description}</small></button>`).join('')}</div>`)}
  ${section('Цвет акцента', `<div class="accent-palette">${ACCENTS.map(c => `<button style="--swatch:${c}" data-custom-accent="${c}" class="${s.accent === c ? 'selected' : ''}" aria-label="Акцент ${c}" aria-pressed="${s.accent === c}">${s.accent === c ? icon('check') : ''}</button>`).join('')}<label title="Свой цвет"><input type="color" value="${s.accent}" data-custom="accent" aria-label="Свой цвет акцента">${icon('plus')}</label></div>`)}
  ${section('Форма и шрифт', `${select('font', 'Шрифт интерфейса', [['system', 'Системный'], ['onest', 'Onest — мягкий'], ['humanist', 'Manrope'], ['classic', 'Классический с засечками']], s)}${range('rounding', 'Скругление окон', s.rounding, 8, 28, ' px')}<div class="material-sample" aria-label="Предпросмотр оформления"><span>${icon('leaf')} SkeuoMint</span><b>Больше места для своего.</b><button class="primary-button" type="button" data-custom-preview>Пример кнопки</button></div>`)}
  <section class="custom-section custom-profiles"><h2>Ваши стили</h2><div class="profile-actions"><button class="soft-button" data-action="custom-save">${icon('save')}Сохранить стиль</button><button class="soft-button" data-action="custom-export">${icon('download')}Экспорт</button><button class="soft-button" data-action="custom-import">${icon('upload')}Импорт</button></div><input type="file" accept=".json,application/json" data-style-input hidden>${profiles.map(p => `<button class="saved-style" data-custom-saved="${esc(p.id)}"><i style="background:${esc(p.settings.accent || DEFAULTS.accent)}"></i><span>${esc(p.name)}</span>${icon('chevron')}</button>`).join('')}<button class="text-button" data-action="custom-reset">Сбросить оформление</button></section>`;
}
export function materialPage(s) {
  const tint = v => `<span class="sm-tint" data-tint="${v}"><i></i></span>`;
  return `${intro('Материал', 'Вместо стекла — вода. Керамика держит форму, вода дышит и ловит свет.')}
  <div class="sm-material-preview" aria-hidden="true"><span class="smp-ceramic"><i></i><i></i></span><span class="smp-water"><b>Вода</b><i></i></span><span class="smp-well"><i></i></span><span class="smp-sun" style="--a:${s.lightAngle}deg"></span></div>
  ${section('Вода', choice('waterMode', 'Вода', s, [['styled', 'Стилизованная', 'Плывущие блики и кольца ряби от нажатий'], ['living', 'Живая', 'Настоящая волна: бежит от курсора и пальца, отражается от краёв'], ['calm', 'Спокойная', 'Неподвижная гладь, мягкое свечение без волн']], v => `<span class="sm-water-swatch" data-mode="${v}"><i></i></span>`), 'Живая вода — физическая волна на Dock и в капле: проведите курсором или пальцем, нажмите значок, коснитесь пустого стола. Когда вода успокаивается, расчёт останавливается и не тратит батарею.')}
  ${section('Свет и рельеф', `${range('lightAngle', 'Направление света', s.lightAngle, 0, 359, '°')}${range('relief', 'Рельеф поверхностей', s.relief, 0, 100, ' %')}${range('highlight', 'Блики на кромке', s.highlight, 0, 100, ' %')}${select('texture', 'Фактура', [['ceramic', 'Матовая керамика'], ['smooth', 'Гладкая'], ['none', 'Без фактуры']], s)}`)}
  ${section('Блики и рябь', `${toggle('caustics', 'Блики воды', 'Медленный свет на водных поверхностях', s)}${range('causticSpeed', 'Скорость бликов', s.causticSpeed, 0, 100, ' %')}${toggle('rippleOnPress', 'Рябь при нажатии', 'Кольцо расходится от точки нажатия', s)}`)}
  ${section('Оттенок воды', choice('waterTint', 'Оттенок воды', s, [['mint', 'Мята'], ['lagoon', 'Лагуна'], ['sea', 'Море'], ['pearl', 'Жемчуг'], ['accent', 'Цвет акцента']], tint))}
  ${section('Прозрачность', `${range('glassOpacity', 'Плотность окон', s.glassOpacity, 40, 100, ' %')}${range('glassBlur', 'Размытие под водой', s.glassBlur, 0, 40, ' px')}${range('widgetOpacity', 'Плотность виджетов', s.widgetOpacity, 30, 100, ' %')}${range('menuOpacity', 'Плотность меню', s.menuOpacity, 30, 100, ' %')}${range('dockOpacity', 'Плотность Dock', s.dockOpacity, 40, 100, ' %')}${toggle('reduceTransparency', 'Без прозрачности', 'Сплошные поверхности без размытия и движения воды. Включается сама, если так настроена система.', s)}`)}`;
}
export function desktopPage(s) {
  return `${intro('Рабочий стол', 'Оставьте на виду то, что нужно вам.')}<section class="custom-section"><h2>Собственные обои</h2><div class="custom-wallpaper-preview"></div><div class="profile-actions"><button class="soft-button" data-action="custom-wallpaper">${icon('upload')}Выбрать изображение</button><button class="soft-button" data-action="custom-wallpaper-reset">${icon('restore')}Вернуть обои Karrenta</button></div><input type="file" accept="image/png,image/jpeg,image/webp" data-wallpaper-input hidden><p class="settings-help">PNG, JPEG или WebP, до 2 МБ.</p>${select('wallpaperFit', 'Заполнение', [['cover', 'Заполнить экран'], ['contain', 'Показать целиком']], s)}${select('wallpaperPosition', 'Положение', [['center', 'По центру'], ['left', 'Слева'], ['right', 'Справа']], s)}${range('wallpaperBlur', 'Мягкость обоев', s.wallpaperBlur, 0, 12, ' px')}</section>
  <section class="custom-section"><h2>Часы и виджеты</h2>${toggle('showClock', 'Часы на рабочем столе', 'Крупные часы и дата', s)}${select('clockStyle', 'Циферблат', [['soft', 'Мягкий'], ['serif', 'Классический'], ['mono', 'Цифровой']], s)}${select('clockFormat', 'Формат времени', [['24', '24 часа'], ['12', '12 часов']], s)}${select('clockZone', 'Часовой пояс', [['Europe/Minsk', 'Минск'], ['local', 'Как на устройстве'], ['UTC', 'UTC']], s)}${toggle('widgets', 'Виджеты рабочего стола', 'Часы, планы, заметки и многое другое', s)}<div class="profile-actions widget-actions"><button class="soft-button" data-w-action="gallery">${icon('plus')}Добавить виджет</button><button class="soft-button" data-w-action="edit">${icon('edit')}Изменить расположение</button><button class="soft-button" data-w-action="reset">${icon('refresh')}Сбросить</button></div><p class="settings-help">Удерживайте виджет, чтобы изменить размер и положение. На сенсорном экране удерживайте пустое место стола.</p></section>
  <section class="custom-section"><h2>Значки</h2>${toggle('showLabels', 'Подписи значков', 'Названия приложений под значками', s)}${select('desktopLayout', 'Расположение', [['column', 'Вдоль края'], ['grid', 'Компактная сетка']], s)}${appChoices('desktopApps', s)}</section>`;
}
export function shellPage(s) {
  const b = sketchOf(s), hot = HOT_ACTIONS;
  return `${previewIntro('Трей и капля', 'Верхней панели больше нет: часы, поиск, статус и уведомления живут в трее Dock или в водяной капле в углу экрана.', s)}
  ${section('Где живут часы и статус', choice('shellMode', 'Где часы и статус', s, [['tray', 'Трей в Dock', 'В конце Dock, всегда под рукой'], ['corner', 'Капля в углу', 'Раскрывается по нажатию']], v => panelSketch({ ...b, shell: v })))}
  ${s.shellMode === 'corner' ? section('Капля', `${choice('cornerPosition', 'Угол капли', s, [['tl', 'Слева сверху'], ['tr', 'Справа сверху'], ['bl', 'Слева снизу'], ['br', 'Справа снизу']], v => panelSketch({ ...b, shell: 'corner', corner: v }))}${select('cornerReveal', 'Раскрывается', [['click', 'По нажатию'], ['hover', 'При наведении']], s)}`, 'Капля сворачивается сама, когда указатель уходит, или по Esc.') : ''}
  ${section('Что показывать', `${toggle('trayShowSearch', 'Поиск', 'Приложения, заметки и файлы', s)}${toggle('trayShowStatus', 'Статус', 'Wi-Fi, звук и батарея — открывают Центр управления', s)}${toggle('trayShowNotifications', 'Уведомления', 'История событий со счётчиком', s)}${toggle('trayShowAgent', 'Спросить агента', 'Быстрый вопрос прямо из трея или капли', s)}`)}
  ${section('Часы', `${select('trayClock', 'Показывать', [['date', 'Дату и время'], ['full', 'День недели, дату и время'], ['time', 'Только время'], ['hidden', 'Не показывать']], s)}${toggle('traySeconds', 'Секунды', 'Часы идут по секундам', s)}`)}
  ${section('Горячие углы', ['TL', 'TR', 'BL', 'BR'].map(c => select('hotCorner' + c, { TL: 'Левый верхний', TR: 'Правый верхний', BL: 'Левый нижний', BR: 'Правый нижний' }[c], hot, s)).join(''), 'Подведите указатель в угол экрана и задержите на мгновение. Угол с каплей не срабатывает.')}
  <div class="profile-actions"><button class="soft-button" data-panel="reset:shell">${icon('restore')}Вернуть как было</button></div>`;
}
export function dockPage(s) {
  const b = sketchOf(s), order = s.pinnedApps.filter(id => apps[id]);
  return `${previewIntro('Dock', 'Ваши приложения в водяном жёлобе. Перетащите Dock к любому краю: мышью — за ручку, пальцем — удерживая панель.', s)}
  ${section('Вид', choice('dockStyle', 'Вид Dock', s, [['floating', 'Парящий', 'Капсула над краем экрана'], ['bar', 'Полоса', 'Прилегает к краю'], ['minimal', 'Без фона', 'Только значки']], v => panelSketch({ ...b, dock: v })))}
  ${section('Край экрана', `${choice('dockPosition', 'Край экрана', s, [['left', 'Слева'], ['bottom', 'Снизу'], ['right', 'Справа']], v => panelSketch({ ...b, pos: v }))}${select('dockAlign', 'Место вдоль края', [['center', 'По центру'], ['left', 'В начале'], ['right', 'В конце']], s)}`, 'На телефоне Dock всегда внизу.')}
  ${section('Значки', `${range('dockSize', 'Размер значков', s.dockSize, 36, 64, ' px')}${range('dockSpacing', 'Расстояние между значками', s.dockSpacing, 0, 16, ' px')}${toggle('dockMagnify', 'Увеличение под курсором', 'Значки плавно растут, как капли под линзой', s)}${range('dockMagnifyScale', 'Сила увеличения', s.dockMagnifyScale, 10, 80, ' %')}${toggle('dockLabels', 'Подписи под значками', 'Названия приложений всегда на виду', s)}${select('dockIndicator', 'Отметка открытых приложений', [['dot', 'Капля'], ['line', 'Черта'], ['none', 'Без отметки']], s)}`)}
  ${section('Что показывать', `${toggle('dockLauncher', 'Все приложения', 'Кнопка со списком приложений и поиском', s)}${toggle('dockPinned', 'Закреплённые приложения', 'Выключено: в Dock только открытые приложения', s)}${toggle('dockRecent', 'Открытые приложения', 'Незакреплённые окна после разделителя', s)}${toggle('dockTrash', 'Корзина', 'В конце Dock', s)}`)}
  ${section('Форма и поведение', `${range('dockOpacity', 'Плотность', s.dockOpacity, 40, 100, ' %')}${range('dockRadius', 'Скругление', s.dockRadius, 12, 40, ' px')}${select('dockAutoHide', 'Прятать Dock', [['never', 'Никогда'], ['smart', 'Когда мешает окну'], ['always', 'Всегда']], s)}`, '«Когда мешает окну» — Dock уходит, только если окно наезжает на него, и возвращается, когда указатель у края. На сенсорном экране Dock всегда виден.')}
  <section class="custom-section"><h2>Закреплённые приложения</h2><p class="settings-help">Порядок слева направо. Открытые приложения появляются в Dock сами; через меню значка их можно оставить.</p><div class="kp-order">${order.map((id, i) => `<div class="kp-order-row">${appIcon(id)}<span>${esc(apps[id].title)}</span><button class="icon-button" data-panel="move:${id}=-1" ${i === 0 ? 'disabled' : ''} aria-label="Раньше">${icon('back')}</button><button class="icon-button" data-panel="move:${id}=1" ${i === order.length - 1 ? 'disabled' : ''} aria-label="Позже">${icon('chevron')}</button><button class="icon-button" data-panel="unpin:${id}" aria-label="Убрать ${esc(apps[id].title)} из Dock">${icon('close')}</button></div>`).join('') || '<p class="settings-help">Нет закреплённых приложений.</p>'}</div>${appChoices('pinnedApps', s)}</section>
  <div class="profile-actions"><button class="soft-button" data-panel="reset:dock">${icon('restore')}Вернуть настройки Dock</button></div>`;
}
export function windowsPage(s) {
  const buttons = v => `<span class="sm-buttons-sample" data-buttons="${v}"><i></i><i></i><i></i></span>`;
  return `${intro('Окна', 'Как окна выглядят, появляются и слушаются жестов.')}
  ${section('Кнопки окна', `${choice('windowButtons', 'Кнопки окна', s, [['drops', 'Капли', 'Цветные водяные капли'], ['keys', 'Клавиши', 'Выпуклые керамические кнопки'], ['minimal', 'Строгие', 'Тонкие значки']], buttons)}${select('windowButtonsSide', 'Сторона кнопок', [['right', 'Справа'], ['left', 'Слева']], s)}${select('titlebarDoubleClick', 'Двойной щелчок по заголовку', [['maximize', 'Развернуть'], ['minimize', 'Свернуть'], ['none', 'Ничего']], s)}`)}
  ${section('Встряска', `${toggle('shakeToMinimize', 'Встряхнуть, чтобы свернуть остальные', 'Потрясите окно за заголовок — остальные окна свернутся. Потрясите ещё раз — вернутся.', s)}${select('shakeSensitivity', 'Чувствительность', [['low', 'Низкая — сильная встряска'], ['normal', 'Обычная'], ['high', 'Высокая — лёгкая встряска']], s)}`)}
  ${section('Появление и тень', `${choice('windowOpen', 'Появление окна', s, [['drop', 'Из капли', 'Окно растекается из капли'], ['rise', 'Всплытие', 'Мягко поднимается'], ['none', 'Сразу', 'Без анимации']])}${range('windowShadow', 'Глубина тени', s.windowShadow, 0, 100, ' %')}${toggle('inactiveDim', 'Приглушать неактивные окна', 'Окно в фоне становится тише, чтобы не отвлекать', s)}`)}
  ${section('Привязка', toggle('snapQuarters', 'Привязка к четвертям', 'Перетащите окно в угол экрана — оно займёт четверть. К краю — половину, к верху — весь экран.', s))}`;
}
export function motionPage(s) {
  return `${intro('Движение и звук', 'Пружины, капли и всплески. Всё мягко и под вашим контролем.')}
  ${section('Анимации', `${toggle('motion', 'Анимации', 'Открытие, сворачивание, рябь и переходы', s)}${range('motionScale', 'Скорость', s.motionScale, 50, 150, ' %')}${range('springiness', 'Упругость', s.springiness, 0, 100, ' %')}<div class="sm-motion-sample"><button class="soft-button" type="button" data-action="motion-sample">${icon('sparkles')}Попробовать</button><span class="sm-motion-ball" aria-hidden="true"></span></div>`, 'Системная настройка уменьшения движения имеет приоритет над анимациями KarrentaOS.')}
  ${section('Звук и отклик', `${toggle('waterSounds', 'Звуки воды', 'Тихие капли при нажатиях и всплеск при сворачивании', s)}${range('soundVolume', 'Громкость звуков', s.soundVolume, 0, 100, ' %')}${toggle('haptics', 'Вибрация', 'Короткий отклик на сенсорном экране', s)}`)}`;
}
export function accessibilityPage(s) {
  return `${intro('Удобство', 'Читаемость и управление под вашим контролем.')}<section class="custom-section"><h2>Масштаб</h2>${scalePicker(s)}</section>${section('Сенсорный экран', select('touchMode', 'Режим сенсора', [['auto', 'Автоматически'], ['on', 'Включён'], ['off', 'Выключен']], s), 'Крупные элементы, увеличенные зоны нажатия и удержание вместо правой кнопки мыши.')}<section class="custom-section"><h2>Текст</h2>${range('textSize', 'Размер текста', s.textSize, 100, 130, '%')}${toggle('contrast', 'Повышенный контраст', 'Плотные поверхности и более тёмный текст', s)}<div class="type-sample"><h2>Хорошо видно. Легко читать.</h2><p>Текст сохраняет чёткость при любом выбранном размере. Ваши записи остаются на месте.</p></div></section>`;
}
export const SHORTCUTS = [
  ['Ctrl + Space', 'Поиск и все приложения'], ['Ctrl + Alt + O', 'Обзор окон'], ['Ctrl + Alt + D', 'Показать рабочий стол'], ['Ctrl + Alt + A', 'Спросить агента'],
  ['Alt + Shift + ← / →', 'Привязать окно к половине экрана'], ['Alt + Shift + ↑', 'Развернуть окно'], ['Alt + Shift + ↓', 'Вернуть обычный размер'],
  ['Ctrl + Alt + M', 'Свернуть остальные окна'], ['Ctrl + S', 'Сохранить заметку'], ['Esc', 'Закрыть меню и каплю'], ['Встряска окна', 'Свернуть или вернуть остальные окна'],
];
export function keyboardPage() {
  return `${intro('Клавиатура', 'Сочетания клавиш и жесты KarrentaOS.')}<section class="custom-section"><h2>Сочетания</h2><div class="sm-shortcuts">${SHORTCUTS.map(([keys, text]) => `<div class="sm-shortcut"><span>${text}</span><kbd>${keys.split(' + ').map(k => `<b>${esc(k)}</b>`).join('<i>+</i>')}</kbd></div>`).join('')}</div></section>`;
}
export function customizationPage(name, settings, profiles = []) {
  const s = normalizeAppearance(settings);
  const pages = { appearance: () => appearancePage(s, profiles), material: () => materialPage(s), desktop: () => desktopPage(s), shell: () => shellPage(s), dock: () => dockPage(s), windows: () => windowsPage(s), motion: () => motionPage(s), accessibility: () => accessibilityPage(s), keyboard: keyboardPage };
  return pages[name]?.() ?? null;
}
export function styleSnapshot(settings) { const s = normalizeAppearance(settings); const snapshot = Object.fromEntries([...Object.keys(appearanceDefaults), 'wallpaper', 'dark'].filter(key => !['wifi', 'bluetooth', 'dnd', 'brightness', 'volume'].includes(key)).map(key => [key, s[key]])); snapshot.customWallpaper = typeof settings.customWallpaper === 'string' && settings.customWallpaper.length < 2800000 && /^(data:image\/(png|jpeg|webp);base64,|\.\/(assets\/)?wallpaper\.png$)/.test(settings.customWallpaper) ? assetPath(settings.customWallpaper) : undefined; return snapshot; }
export function importStyle(data, current) {
  if (data?.kind !== 'karrenta-style' || !data.settings || typeof data.settings !== 'object') throw new Error('Это не файл оформления KarrentaOS');
  return { ...current, ...styleSnapshot({ ...current, ...data.settings, customWallpaper: data.settings.customWallpaper }) };
}
