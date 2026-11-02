// Реестр настроек KarrentaOS 4.0 (SkeuoMint). Один список описывает каждую настройку: тип, значение
// по умолчанию, допустимые значения, раздел и подпись. Из него строятся значения по умолчанию,
// проверка сохранённых данных, поиск в Настройках, сброс разделов и инструменты агента.

export const SECTIONS = {
  appearance: 'Оформление', material: 'Материал', desktop: 'Рабочий стол', shell: 'Трей и капля', dock: 'Dock',
  windows: 'Окна', motion: 'Движение и звук', accessibility: 'Удобство', system: 'Система',
};

const bool = (key, def, section, label, extra = {}) => ({ key, type: 'bool', def, section, label, agent: true, ...extra });
const choice = (key, values, def, section, label, extra = {}) => ({ key, type: 'enum', values, def, section, label, agent: true, ...extra });
const range = (key, min, max, def, section, label, extra = {}) => ({ key, type: 'range', min, max, def, section, label, agent: true, ...extra });

export const WALLPAPERS = [['mint', 'Мятная гладь'], ['lagoon', 'Лагуна'], ['pearl', 'Жемчуг'], ['deep', 'Глубина'], ['sand', 'Тихая форма']];
export const HOT_ACTIONS = [['none', 'Ничего'], ['desktop', 'Рабочий стол'], ['overview', 'Обзор окон'], ['launcher', 'Все приложения'], ['controls', 'Центр управления'], ['notifications', 'Уведомления'], ['agent', 'Агент']];
export const DEFAULT_PINNED = ['files', 'browser', 'notes', 'gallery', 'music', 'calendar', 'calculator', 'terminal', 'settings'];

export const SCHEMA = [
  // Оформление
  choice('theme', ['light', 'dark', 'auto'], 'light', 'appearance', 'Тема', { words: 'тёмная светлая ночь' }),
  { key: 'accent', type: 'color', def: '#2fa58a', section: 'appearance', label: 'Цвет акцента', agent: true, words: 'цвет' },
  choice('wallpaper', WALLPAPERS.map(([id]) => id), 'mint', 'appearance', 'Обои', { words: 'фон картинка' }),
  choice('font', ['system', 'onest', 'humanist', 'classic'], 'system', 'appearance', 'Шрифт интерфейса'),
  range('rounding', 8, 28, 18, 'appearance', 'Скругление окон', { unit: ' px' }),
  // Материал SkeuoMint: вода вместо стекла
  choice('waterMode', ['styled', 'living', 'calm'], 'styled', 'material', 'Вода', { words: 'живая преломление волны' }),
  range('relief', 0, 100, 60, 'material', 'Рельеф поверхностей', { unit: ' %', words: 'тень объём выпуклость' }),
  range('lightAngle', 0, 359, 135, 'material', 'Направление света', { unit: '°', words: 'тень свет угол' }),
  bool('caustics', true, 'material', 'Блики воды', { words: 'каустика' }),
  range('causticSpeed', 0, 100, 40, 'material', 'Скорость бликов', { unit: ' %' }),
  bool('rippleOnPress', true, 'material', 'Рябь при нажатии', { words: 'волна клик' }),
  choice('waterTint', ['mint', 'lagoon', 'sea', 'pearl', 'accent'], 'mint', 'material', 'Оттенок воды'),
  choice('texture', ['ceramic', 'smooth', 'none'], 'ceramic', 'material', 'Фактура', { words: 'керамика зерно шум' }),
  range('highlight', 0, 100, 60, 'material', 'Сила бликов на кромке', { unit: ' %' }),
  range('glassOpacity', 40, 100, 92, 'material', 'Плотность окон', { unit: ' %', words: 'прозрачность' }),
  range('glassBlur', 0, 40, 24, 'material', 'Размытие под водой', { unit: ' px', words: 'размытие' }),
  range('widgetOpacity', 30, 100, 84, 'material', 'Плотность виджетов', { unit: ' %' }),
  range('menuOpacity', 30, 100, 88, 'material', 'Плотность меню', { unit: ' %' }),
  bool('reduceTransparency', false, 'material', 'Без прозрачности', { words: 'читаемость сплошной' }),
  // Рабочий стол
  range('wallpaperBlur', 0, 12, 0, 'desktop', 'Мягкость обоев', { unit: ' px' }),
  choice('wallpaperFit', ['cover', 'contain'], 'cover', 'desktop', 'Заполнение обоев'),
  choice('wallpaperPosition', ['center', 'left', 'right'], 'center', 'desktop', 'Положение обоев'),
  bool('showClock', true, 'desktop', 'Часы на рабочем столе'),
  choice('clockStyle', ['soft', 'serif', 'mono'], 'soft', 'desktop', 'Циферблат'),
  choice('clockFormat', ['24', '12'], '24', 'desktop', 'Формат времени'),
  choice('clockZone', ['Europe/Minsk', 'local', 'UTC'], 'Europe/Minsk', 'desktop', 'Часовой пояс'),
  bool('widgets', true, 'desktop', 'Виджеты рабочего стола'),
  bool('showLabels', true, 'desktop', 'Подписи значков'),
  choice('desktopLayout', ['column', 'grid'], 'column', 'desktop', 'Расположение значков'),
  { key: 'desktopApps', type: 'apps', def: ['files', 'browser', 'notes', 'settings'], section: 'desktop', label: 'Значки на рабочем столе', agent: true },
  // Трей и капля: что было верхней панелью
  choice('shellMode', ['tray', 'corner'], 'tray', 'shell', 'Где часы и статус', { words: 'верхняя панель трей капля угол меню' }),
  choice('cornerPosition', ['tr', 'tl', 'br', 'bl'], 'tr', 'shell', 'Угол капли'),
  choice('cornerReveal', ['click', 'hover'], 'click', 'shell', 'Капля раскрывается'),
  choice('trayClock', ['time', 'date', 'full', 'hidden'], 'date', 'shell', 'Часы', { words: 'дата время' }),
  bool('traySeconds', false, 'shell', 'Секунды'),
  bool('trayShowSearch', true, 'shell', 'Поиск'),
  bool('trayShowStatus', true, 'shell', 'Статус и Центр управления', { words: 'wifi звук батарея' }),
  bool('trayShowNotifications', true, 'shell', 'Уведомления'),
  bool('trayShowAgent', true, 'shell', 'Быстрый вопрос агенту'),
  choice('hotCornerTL', HOT_ACTIONS.map(([id]) => id), 'none', 'shell', 'Левый верхний угол', { words: 'горячие углы' }),
  choice('hotCornerTR', HOT_ACTIONS.map(([id]) => id), 'none', 'shell', 'Правый верхний угол', { words: 'горячие углы' }),
  choice('hotCornerBL', HOT_ACTIONS.map(([id]) => id), 'none', 'shell', 'Левый нижний угол', { words: 'горячие углы' }),
  choice('hotCornerBR', HOT_ACTIONS.map(([id]) => id), 'desktop', 'shell', 'Правый нижний угол', { words: 'горячие углы' }),
  // Dock
  choice('dockStyle', ['floating', 'bar', 'minimal'], 'floating', 'dock', 'Вид Dock'),
  choice('dockPosition', ['bottom', 'left', 'right'], 'bottom', 'dock', 'Край экрана'),
  choice('dockAlign', ['center', 'left', 'right'], 'center', 'dock', 'Место вдоль края'),
  range('dockSize', 36, 64, 50, 'dock', 'Размер значков', { unit: ' px' }),
  range('dockSpacing', 0, 16, 8, 'dock', 'Расстояние между значками', { unit: ' px' }),
  bool('dockMagnify', true, 'dock', 'Увеличение под курсором', { words: 'лупа' }),
  range('dockMagnifyScale', 10, 80, 40, 'dock', 'Сила увеличения', { unit: ' %' }),
  bool('dockLabels', false, 'dock', 'Подписи под значками'),
  choice('dockIndicator', ['dot', 'line', 'none'], 'dot', 'dock', 'Отметка открытых приложений'),
  bool('dockLauncher', true, 'dock', 'Кнопка всех приложений'),
  bool('dockPinned', true, 'dock', 'Закреплённые приложения'),
  bool('dockRecent', true, 'dock', 'Открытые приложения'),
  bool('dockTrash', true, 'dock', 'Корзина'),
  range('dockOpacity', 40, 100, 78, 'dock', 'Плотность Dock', { unit: ' %' }),
  range('dockRadius', 12, 40, 26, 'dock', 'Скругление Dock', { unit: ' px' }),
  choice('dockAutoHide', ['never', 'smart', 'always'], 'never', 'dock', 'Прятать Dock', { words: 'скрытие автоматически' }),
  { key: 'pinnedApps', type: 'apps', def: DEFAULT_PINNED, section: 'dock', label: 'Закреплённые приложения', agent: true },
  // Окна
  choice('windowButtons', ['drops', 'keys', 'minimal'], 'drops', 'windows', 'Кнопки окна', { words: 'закрыть свернуть' }),
  choice('windowButtonsSide', ['right', 'left'], 'right', 'windows', 'Сторона кнопок'),
  choice('titlebarDoubleClick', ['maximize', 'minimize', 'none'], 'maximize', 'windows', 'Двойной щелчок по заголовку'),
  bool('shakeToMinimize', true, 'windows', 'Встряхнуть, чтобы свернуть остальные', { words: 'aero shake тряска' }),
  choice('shakeSensitivity', ['low', 'normal', 'high'], 'normal', 'windows', 'Чувствительность встряски'),
  choice('windowOpen', ['drop', 'rise', 'none'], 'drop', 'windows', 'Появление окна', { words: 'анимация' }),
  range('windowShadow', 0, 100, 60, 'windows', 'Глубина тени', { unit: ' %' }),
  bool('snapQuarters', true, 'windows', 'Привязка к четвертям', { words: 'углы привязка' }),
  bool('inactiveDim', false, 'windows', 'Приглушать неактивные окна'),
  // Движение и звук
  bool('motion', true, 'motion', 'Анимации'),
  range('motionScale', 50, 150, 100, 'motion', 'Скорость анимаций', { unit: ' %' }),
  range('springiness', 0, 100, 50, 'motion', 'Упругость', { unit: ' %', words: 'пружина' }),
  bool('waterSounds', false, 'motion', 'Звуки воды', { words: 'звук капля' }),
  range('soundVolume', 0, 100, 45, 'motion', 'Громкость звуков', { unit: ' %' }),
  bool('haptics', true, 'motion', 'Вибрация', { words: 'отклик' }),
  // Удобство
  choice('uiScale', ['auto', '100', '125', '150', '175', '200'], 'auto', 'accessibility', 'Масштаб интерфейса'),
  choice('touchMode', ['auto', 'on', 'off'], 'auto', 'accessibility', 'Сенсорный режим'),
  range('textSize', 100, 130, 100, 'accessibility', 'Размер текста', { unit: ' %' }),
  bool('contrast', false, 'accessibility', 'Повышенный контраст'),
  // Система
  bool('wifi', true, 'system', 'Wi-Fi'),
  bool('bluetooth', false, 'system', 'Bluetooth'),
  bool('dnd', false, 'system', 'Не беспокоить'),
  range('brightness', 45, 100, 100, 'system', 'Яркость', { unit: ' %' }),
  range('volume', 0, 100, 40, 'system', 'Громкость музыки', { unit: ' %' }),
];

export const SETTING = Object.fromEntries(SCHEMA.map(item => [item.key, item]));
export const DEFAULTS = Object.fromEntries(SCHEMA.map(item => [item.key, Array.isArray(item.def) ? [...item.def] : item.def]));
export const sectionKeys = section => SCHEMA.filter(item => item.section === section).map(item => item.key);
export const sectionWords = section => SCHEMA.filter(item => item.section === section).map(item => `${item.label} ${item.words || ''}`).join(' ').toLowerCase();

// Приводит одно значение к допустимому. Возвращает {ok, value} или {ok:false, error} — для агента и импорта.
export function checkSetting(key, raw, apps = null) {
  const item = SETTING[key];
  if (!item) return { ok: false, error: `Нет такой настройки: ${key}` };
  if (item.type === 'bool') {
    if (typeof raw === 'boolean') return { ok: true, value: raw };
    if (raw === 'true' || raw === 'false') return { ok: true, value: raw === 'true' };
    return { ok: false, error: `${item.label}: нужно true или false` };
  }
  if (item.type === 'enum') {
    const value = String(raw);
    return item.values.includes(value) ? { ok: true, value } : { ok: false, error: `${item.label}: одно из ${item.values.join(', ')}` };
  }
  if (item.type === 'range') {
    const n = Number(raw);
    if (!Number.isFinite(n)) return { ok: false, error: `${item.label}: число от ${item.min} до ${item.max}` };
    return { ok: true, value: Math.round(Math.max(item.min, Math.min(item.max, n))) };
  }
  if (item.type === 'color') {
    return /^#[\da-f]{6}$/i.test(String(raw)) ? { ok: true, value: String(raw).toLowerCase() } : { ok: false, error: `${item.label}: цвет в формате #rrggbb` };
  }
  if (item.type === 'apps') {
    if (!Array.isArray(raw)) return { ok: false, error: `${item.label}: список приложений` };
    return { ok: true, value: [...new Set(raw.filter(id => typeof id === 'string' && id !== 'trash' && (!apps || Object.hasOwn(apps, id))))] };
  }
  return { ok: false, error: 'Неизвестный тип' };
}

// Настройки до 4.0: верхняя панель уехала в трей и каплю, стекло стало водой, старые обои — новыми.
const OLD_WALLPAPERS = { sage: 'mint', sand: 'sand', dusk: 'deep', lavender: 'pearl' };
export function upgradeLegacySettings(settings = {}) {
  const s = { ...settings };
  if (typeof s.dockAutoHide === 'boolean') s.dockAutoHide = s.dockAutoHide ? 'always' : 'never';
  if (OLD_WALLPAPERS[s.wallpaper]) s.wallpaper = OLD_WALLPAPERS[s.wallpaper];
  if (s.accent === '#53724f') s.accent = DEFAULTS.accent;
  if (s.clockStyle === 'sans') s.clockStyle = 'soft';
  if (typeof s.grain === 'boolean' && s.texture === undefined) s.texture = s.grain ? 'ceramic' : 'smooth';
  const moved = { barClock: 'trayClock', barSeconds: 'traySeconds', barShowSearch: 'trayShowSearch', barShowControls: 'trayShowStatus', barShowNotifications: 'trayShowNotifications' };
  for (const [from, to] of Object.entries(moved)) if (s[from] !== undefined && s[to] === undefined) s[to] = s[from];
  for (const key of Object.keys(s)) if (/^bar[A-Z]/.test(key) || key === 'panelMaterial' || key === 'grain') delete s[key];
  return s;
}

// Проверяет все настройки разом: недопустимое значение заменяется значением по умолчанию.
export function normalizeSchema(settings = {}, apps = null) {
  const out = { ...settings };
  for (const item of SCHEMA) {
    const checked = settings[item.key] === undefined ? null : checkSetting(item.key, settings[item.key], apps);
    out[item.key] = checked?.ok ? checked.value : Array.isArray(item.def) ? [...item.def] : item.def;
  }
  return out;
}

// Описание настроек для агента: ключ, тип, допустимое и текущее значение.
export function describeSettings(settings, section = '') {
  return SCHEMA.filter(item => item.agent && (!section || item.section === section)).map(item => ({
    key: item.key, section: item.section, label: item.label, type: item.type,
    ...(item.values ? { values: item.values } : {}), ...(item.type === 'range' ? { min: item.min, max: item.max } : {}),
    value: settings[item.key],
  }));
}
