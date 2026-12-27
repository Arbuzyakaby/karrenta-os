// Реестр настроек KarrentaOS 5.0 (AstraSky). Один список описывает каждую настройку: тип, значение
// по умолчанию, допустимые значения, раздел, подпись и пояснение. Из него строятся значения по умолчанию,
// проверка сохранённых данных, поиск в Настройках, страницы разделов, сброс разделов и инструменты агента.

export const SECTIONS = {
  personalization: 'Персонализация', shellTheme: 'Мозаика и Контур', sky: 'Небо и материал', desktop: 'Рабочий стол', shell: 'Трей и уголок', dock: 'Dock',
  windows: 'Окна и многозадачность', explorer: 'Проводник', notifications: 'Уведомления', display: 'Экран', sound: 'Звук',
  motion: 'Анимации', accessibility: 'Специальные возможности', time: 'Время и язык', privacy: 'Конфиденциальность',
  apps: 'Приложения', power: 'Питание', telemetry: 'Телеметрия', developer: 'Для разработчиков', system: 'Сеть и устройства',
};
// Старые имена разделов (4.x) — для агента и сброса.
export const SECTION_ALIASES = { appearance: 'personalization', material: 'sky' };

const bool = (key, def, section, label, extra = {}) => ({ key, type: 'bool', def, section, label, agent: true, ...extra });
const choice = (key, values, def, section, label, extra = {}) => ({ key, type: 'enum', values, def, section, label, agent: true, ...extra });
const range = (key, min, max, def, section, label, extra = {}) => ({ key, type: 'range', min, max, def, section, label, agent: true, ...extra });
const text = (key, def, max, section, label, extra = {}) => ({ key, type: 'text', def, max, section, label, agent: true, ...extra });

export const WALLPAPERS = [
  ['native', 'По оформлению', 'auto'], ['petals', 'Лепестки', 'light'], ['mosaic', 'Мозаика', 'dark'],
  ['dawn', 'Рассвет', 'light'], ['zenith', 'Зенит', 'light'], ['cirrus', 'Перистые облака', 'light'], ['dusk', 'Сумерки', 'dark'],
  ['aurora', 'Северное сияние', 'dark'], ['nebula', 'Туманность', 'dark'], ['daycycle', 'Небо по времени суток', 'auto'],
  ['sand', 'Тихая форма', 'light'], ['altitude', 'Высота', 'light'],
];
export const HOT_ACTIONS = [['none', 'Ничего'], ['desktop', 'Рабочий стол'], ['overview', 'Обзор окон'], ['launcher', 'Все приложения'], ['controls', 'Центр управления'], ['notifications', 'Уведомления'], ['agent', 'Агент'], ['lock', 'Блокировка']];
export const DEFAULT_PINNED = ['files', 'browser', 'notes', 'gallery', 'music', 'calendar', 'calculator', 'terminal', 'settings'];
export const DEFAULT_GREETING = 'Ясного неба над вашими делами.';

export const SCHEMA = [
  // ——— Персонализация ———
  choice('design', ['mosaic', 'material', 'astrasky'], 'mosaic', 'personalization', 'Оформление системы', { words: 'мозаика контур астраскай astrasky metro material дизайн плитки стиль' }),
  choice('theme', ['light', 'dark', 'auto', 'sun'], 'light', 'personalization', 'Тема', { words: 'тёмная светлая ночь день режим', hint: 'Светлая, тёмная или автоматическая' }),
  { key: 'accent', type: 'color', def: '#4c6fff', section: 'personalization', label: 'Цвет акцента', agent: true, words: 'цвет', hint: 'Кнопки, выделение, переключатели' },
  choice('wallpaper', WALLPAPERS.map(([id]) => id), 'dawn', 'personalization', 'Обои', { words: 'фон картинка небо' }),
  choice('font', ['native', 'roboto', 'astra', 'system', 'onest', 'humanist', 'classic', 'mono', 'readable'], 'astra', 'personalization', 'Шрифт интерфейса', { words: 'текст гарнитура', hint: 'Гарнитура всех окон и меню' }),
  choice('fontWeight', ['light', 'normal', 'bold'], 'normal', 'personalization', 'Насыщенность текста', { hint: 'Тоньше или плотнее' }),
  range('rounding', 6, 28, 14, 'personalization', 'Скругление окон', { unit: ' px', words: 'углы радиус' }),
  choice('density', ['compact', 'normal', 'spacious'], 'normal', 'personalization', 'Плотность интерфейса', { words: 'компактный просторный отступы', hint: 'Высота строк, кнопок и заголовков' }),
  choice('iconShape', ['squircle', 'circle', 'square'], 'squircle', 'personalization', 'Форма значков', { words: 'иконки круг квадрат', hint: 'Контур цветных значков приложений' }),
  choice('iconStyle', ['color', 'tinted', 'mono'], 'color', 'personalization', 'Цвет значков', { words: 'иконки монохром оттенок', hint: 'Цветные, в оттенке акцента или монохромные' }),
  choice('iconWeight', ['light', 'normal', 'bold'], 'normal', 'personalization', 'Толщина линий значков', { words: 'иконки линии' }),
  choice('titlebar', ['clear', 'accent', 'sky'], 'clear', 'personalization', 'Заголовки окон', { words: 'шапка заголовок цвет', hint: 'Прозрачные, с оттенком акцента или небесным градиентом' }),

  // ——— Мозаика и Контур ———
  choice('mosaicPalette', ['classic', 'vivid', 'warm', 'nordic', 'mono'], 'classic', 'shellTheme', 'Палитра плиток', { words: 'мозаика плитки цвета палитра', hint: 'Цветовая гамма живых плиток и папок' }),
  range('mosaicTileRadius', 0, 12, 5, 'shellTheme', 'Скругление плиток', { unit: ' px', words: 'мозаика углы радиус плитки', hint: 'От строгих 0 px до мягких плиток' }),
  choice('mosaicGridGap', ['tight', 'normal', 'airy'], 'normal', 'shellTheme', 'Зазор между плитками', { words: 'мозаика сетка интервал отступ' }),
  bool('mosaicMotifs', true, 'shellTheme', 'Геометрический узор плиток', { words: 'мозаика орнамент круги декор', hint: 'Фоновые фигуры на цветных плитках' }),
  bool('mosaicLiveTiles', true, 'shellTheme', 'Живые данные на плитках', { words: 'мозаика виджеты счётчики', hint: 'Показывать счётчики и превью на плитках' }),
  choice('mosaicHeaderStyle', ['surface', 'accent', 'compact'], 'surface', 'shellTheme', 'Заголовки окон в Мозаике', { words: 'мозаика шапка окно цвет' }),
  choice('konturScheme', ['tonal', 'expressive', 'vibrant', 'neutral', 'monochrome'], 'tonal', 'shellTheme', 'Цветовая схема Контура', { words: 'контур material палитра expressive vibrant monochrome', hint: 'Алгоритм генерации тонов Material 3' }),
  choice('konturContrast', ['standard', 'medium', 'high'], 'standard', 'shellTheme', 'Контрастность палитры', { words: 'контур контраст читаемость', hint: 'Усиление контраста тональных поверхностей' }),
  bool('konturExpressive', true, 'shellTheme', 'Живые кнопки и ползунки', { words: 'контур expressive пружины морфинг ползунок кнопки', hint: 'Пружинный морфинг форм и живые ползунки Material 3 Expressive' }),
  choice('konturShape', ['pill', 'rounded', 'compact'], 'pill', 'shellTheme', 'Форма элементов Контура', { words: 'контур капсулы скругление форма' }),
  choice('konturSurfaceTone', ['soft', 'tinted', 'clean'], 'soft', 'shellTheme', 'Тон поверхностей', { words: 'контур фон оттенок поверхности' }),
  bool('konturRipple', true, 'shellTheme', 'Волна при нажатии (Ink Ripple)', { words: 'контур волна ripple клик' }),

  // ——— Небо и материал ———
  choice('skyMotion', ['living', 'still'], 'living', 'sky', 'Живое небо', { words: 'анимация облака звёзды движение', hint: 'Звёзды мерцают, облака плывут' }),
  range('skyStars', 0, 100, 70, 'sky', 'Звёзды', { unit: ' %', words: 'ночь звёзды', hint: 'Сколько звёзд видно ночью' }),
  bool('skyDayStars', false, 'sky', 'Звёзды и днём', { hint: 'Показывать звёзды в светлой теме' }),
  range('skyClouds', 0, 100, 55, 'sky', 'Облака', { unit: ' %', words: 'облака' }),
  bool('meteors', true, 'sky', 'Падающие звёзды', { words: 'метеор комета', hint: 'Иногда пролетают по ночному небу' }),
  choice('meteorRate', ['rare', 'normal', 'often'], 'normal', 'sky', 'Частота падающих звёзд'),
  range('aurora', 0, 100, 45, 'sky', 'Полярное сияние', { unit: ' %', words: 'сияние ночь', hint: 'Мягкое сияние в тёмной теме' }),
  range('glassOpacity', 40, 100, 90, 'sky', 'Плотность окон', { unit: ' %', words: 'прозрачность стекло эфир' }),
  range('glassBlur', 0, 40, 26, 'sky', 'Размытие под окнами', { unit: ' px', words: 'размытие' }),
  range('widgetOpacity', 30, 100, 84, 'sky', 'Плотность виджетов', { unit: ' %' }),
  range('menuOpacity', 30, 100, 92, 'sky', 'Плотность меню', { unit: ' %' }),
  bool('reduceTransparency', false, 'sky', 'Без прозрачности', { words: 'читаемость сплошной', hint: 'Сплошные поверхности без размытия' }),
  bool('rippleOnPress', true, 'sky', 'Искра при нажатии', { words: 'волна клик искра', hint: 'Мягкое кольцо света от точки нажатия' }),

  // ——— Рабочий стол ———
  range('wallpaperBlur', 0, 12, 0, 'desktop', 'Мягкость обоев', { unit: ' px', words: 'размытие обоев' }),
  range('wallpaperDim', 40, 120, 100, 'desktop', 'Яркость обоев', { unit: ' %', words: 'затемнение' }),
  range('wallpaperSaturation', 0, 160, 100, 'desktop', 'Насыщенность обоев', { unit: ' %' }),
  bool('parallax', false, 'desktop', 'Параллакс обоев', { words: 'глубина движение мышь', hint: 'Небо чуть смещается за указателем' }),
  choice('wallpaperFit', ['cover', 'contain'], 'cover', 'desktop', 'Заполнение обоев'),
  choice('wallpaperPosition', ['center', 'left', 'right'], 'center', 'desktop', 'Положение обоев'),
  bool('showClock', true, 'desktop', 'Часы на рабочем столе'),
  choice('clockStyle', ['soft', 'thin', 'serif', 'mono'], 'soft', 'desktop', 'Циферблат'),
  bool('showGreeting', true, 'desktop', 'Приветствие под часами'),
  text('desktopGreeting', DEFAULT_GREETING, 80, 'desktop', 'Текст приветствия', { words: 'девиз фраза' }),
  bool('showSignature', true, 'desktop', 'Подпись KarrentaOS в углу'),
  bool('widgets', true, 'desktop', 'Виджеты рабочего стола'),
  bool('showLabels', true, 'desktop', 'Подписи значков'),
  choice('desktopIcons', ['small', 'medium', 'large'], 'medium', 'desktop', 'Размер значков', { words: 'ярлыки крупные' }),
  choice('desktopLayout', ['column', 'grid'], 'column', 'desktop', 'Расположение значков'),
  { key: 'desktopApps', type: 'apps', def: ['files', 'browser', 'notes', 'settings'], section: 'desktop', label: 'Значки на рабочем столе', agent: true },

  // ——— Трей и уголок ———
  choice('shellMode', ['tray', 'corner'], 'tray', 'shell', 'Где часы и статус', { words: 'верхняя панель трей капля угол меню' }),
  choice('cornerPosition', ['tr', 'tl', 'br', 'bl'], 'tr', 'shell', 'Угол звезды'),
  choice('cornerReveal', ['click', 'hover'], 'click', 'shell', 'Звезда раскрывается'),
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

  // ——— Dock ———
  choice('dockStyle', ['floating', 'bar', 'minimal'], 'floating', 'dock', 'Вид Dock'),
  choice('dockPosition', ['bottom', 'left', 'right', 'top'], 'bottom', 'dock', 'Край экрана', { words: 'сверху снизу слева справа положение' }),
  choice('dockAlign', ['center', 'left', 'right'], 'center', 'dock', 'Место вдоль края'),
  range('dockMargin', 0, 40, 10, 'dock', 'Отступ от края', { unit: ' px', words: 'расстояние зазор', hint: 'Сколько воздуха между Dock и краем экрана' }),
  bool('dockLocked', false, 'dock', 'Закрепить на месте', { words: 'запретить перетаскивание блокировка', hint: 'Dock нельзя случайно перетащить к другому краю' }),
  range('dockSize', 36, 64, 48, 'dock', 'Размер значков', { unit: ' px' }),
  range('dockSpacing', 0, 16, 6, 'dock', 'Расстояние между значками', { unit: ' px' }),
  bool('dockMagnify', true, 'dock', 'Увеличение под курсором', { words: 'лупа' }),
  range('dockMagnifyScale', 10, 80, 35, 'dock', 'Сила увеличения', { unit: ' %' }),
  bool('dockLabels', false, 'dock', 'Подписи под значками'),
  bool('dockTooltips', true, 'dock', 'Подсказки с названиями', { words: 'всплывающая подсказка название', hint: 'Название приложения при наведении' }),
  bool('dockBounce', true, 'dock', 'Подпрыгивание при запуске', { words: 'анимация прыжок', hint: 'Значок подскакивает, пока приложение открывается' }),
  choice('dockIndicator', ['dot', 'line', 'none'], 'dot', 'dock', 'Отметка открытых приложений'),
  bool('dockLauncher', true, 'dock', 'Кнопка всех приложений'),
  bool('dockPinned', true, 'dock', 'Закреплённые приложения'),
  bool('dockRecent', true, 'dock', 'Открытые приложения'),
  bool('dockTrash', true, 'dock', 'Корзина'),
  bool('dockSeparators', true, 'dock', 'Разделители', { words: 'черта линия группы', hint: 'Тонкие линии между группами значков' }),
  bool('dockGlow', false, 'dock', 'Сияние кромки', { words: 'подсветка свечение', hint: 'Акцентное свечение вокруг Dock' }),
  range('dockOpacity', 40, 100, 80, 'dock', 'Плотность Dock', { unit: ' %' }),
  range('dockRadius', 12, 40, 24, 'dock', 'Скругление Dock', { unit: ' px' }),
  range('dockBlur', 0, 40, 26, 'dock', 'Размытие под Dock', { unit: ' px', words: 'стекло прозрачность' }),
  bool('dockShadow', true, 'dock', 'Тень Dock', { words: 'объём глубина' }),
  choice('dockAutoHide', ['never', 'smart', 'always'], 'never', 'dock', 'Прятать Dock', { words: 'скрытие автоматически' }),
  range('dockHideDelay', 0, 1500, 350, 'dock', 'Задержка перед скрытием', { unit: ' мс', words: 'пауза прятать', hint: 'Сколько Dock ждёт, прежде чем уйти за край' }),
  choice('dockClick', ['minimize', 'focus'], 'minimize', 'dock', 'Нажатие на открытое приложение', { words: 'щелчок клик свернуть', hint: 'Свернуть окно или просто оставить его впереди' }),
  { key: 'pinnedApps', type: 'apps', def: DEFAULT_PINNED, section: 'dock', label: 'Закреплённые приложения', agent: true },

  // ——— Окна и многозадачность ———
  choice('windowButtons', ['astra', 'orbs', 'minimal'], 'astra', 'windows', 'Кнопки окна', { words: 'закрыть свернуть' }),
  choice('windowButtonsSide', ['right', 'left'], 'right', 'windows', 'Сторона кнопок'),
  choice('titleAlign', ['left', 'center'], 'left', 'windows', 'Название окна', { words: 'заголовок по центру' }),
  choice('windowBorder', ['subtle', 'glow', 'accent', 'none'], 'subtle', 'windows', 'Кромка активного окна', { words: 'рамка граница свечение' }),
  choice('titlebarDoubleClick', ['maximize', 'minimize', 'none'], 'maximize', 'windows', 'Двойной щелчок по заголовку'),
  bool('shakeToMinimize', true, 'windows', 'Встряхнуть, чтобы свернуть остальные', { words: 'aero shake тряска' }),
  choice('shakeSensitivity', ['low', 'normal', 'high'], 'normal', 'windows', 'Чувствительность встряски'),
  choice('windowOpen', ['drop', 'rise', 'none'], 'drop', 'windows', 'Появление окна', { words: 'анимация' }),
  range('windowShadow', 0, 100, 60, 'windows', 'Глубина тени', { unit: ' %' }),
  bool('snapQuarters', true, 'windows', 'Привязка к четвертям', { words: 'углы привязка snap' }),
  bool('inactiveDim', false, 'windows', 'Приглушать неактивные окна'),
  bool('restoreWindows', true, 'windows', 'Открывать окна после перезагрузки', { words: 'сессия восстановление' }),

  // ——— Проводник ———
  choice('explorerStart', ['home', 'pc', 'files', 'desktop', 'downloads'], 'home', 'explorer', 'Открывать Проводник в', { words: 'начальная папка главная этот компьютер' }),
  choice('explorerView', ['xl', 'large', 'medium', 'small', 'list', 'details', 'tiles', 'content'], 'medium', 'explorer', 'Вид папок по умолчанию', { words: 'значки таблица список плитка' }),
  choice('explorerGroup', ['none', 'type', 'date', 'size'], 'none', 'explorer', 'Группировка по умолчанию'),
  choice('explorerOpenFolders', ['same', 'tab', 'window'], 'same', 'explorer', 'Открывать папки', { words: 'вкладка окно' }),
  bool('explorerSingleClick', false, 'explorer', 'Открывать одним щелчком', { words: 'клик' }),
  bool('explorerExtensions', false, 'explorer', 'Расширения имён файлов', { words: 'txt расширение' }),
  bool('explorerCheckboxes', false, 'explorer', 'Флажки элементов', { words: 'выделение галочки' }),
  bool('explorerFoldersFirst', true, 'explorer', 'Папки перед файлами'),
  bool('explorerNavPane', true, 'explorer', 'Область навигации', { words: 'дерево боковая панель' }),
  bool('explorerDetailsPane', false, 'explorer', 'Область сведений', { words: 'свойства справа' }),
  bool('explorerPreviewPane', false, 'explorer', 'Область просмотра', { words: 'предпросмотр' }),
  bool('explorerStatusBar', true, 'explorer', 'Строка состояния'),
  bool('explorerTabs', true, 'explorer', 'Вкладки', { words: 'tabs' }),
  bool('explorerCompact', false, 'explorer', 'Компактный вид', { words: 'плотно отступы' }),
  bool('explorerShowRecent', true, 'explorer', 'Недавние файлы на Главной'),
  bool('explorerShowFavorites', true, 'explorer', 'Избранное на Главной'),
  bool('explorerShowDrives', true, 'explorer', 'Диски в области навигации'),
  bool('explorerFullPath', false, 'explorer', 'Полный путь в заголовке'),
  bool('explorerConfirmDelete', true, 'explorer', 'Спрашивать перед удалением', { words: 'корзина подтверждение' }),

  // ——— Уведомления ———
  bool('dnd', false, 'notifications', 'Не беспокоить', { words: 'тишина фокус' }),
  bool('notifyBanners', true, 'notifications', 'Всплывающие подсказки', { words: 'тост баннер' }),
  choice('notifyPosition', ['bottom', 'top', 'top-right', 'bottom-right'], 'bottom', 'notifications', 'Где появляются подсказки'),
  range('notifyDuration', 2, 10, 4, 'notifications', 'Сколько держится подсказка', { unit: ' с' }),
  bool('notifyBadges', true, 'notifications', 'Счётчики на значках', { words: 'бейдж' }),
  bool('notifySound', false, 'notifications', 'Звук уведомления'),

  // ——— Экран ———
  range('brightness', 45, 100, 100, 'display', 'Яркость', { unit: ' %' }),
  bool('nightLight', false, 'display', 'Ночной свет', { words: 'тёплый жёлтый глаза вечер', hint: 'Тёплые оттенки, меньше синего' }),
  range('nightLightStrength', 5, 60, 22, 'display', 'Сила ночного света', { unit: ' %' }),
  choice('nightLightSchedule', ['manual', 'evening'], 'manual', 'display', 'Расписание ночного света', { hint: '«Вечером» — с 20:00 до 7:00' }),
  choice('colorFilter', ['none', 'grayscale', 'invert', 'protanopia', 'deuteranopia', 'tritanopia', 'sepia'], 'none', 'display', 'Цветовой фильтр', { words: 'дальтонизм оттенки серого инверсия' }),
  choice('uiScale', ['auto', '50', '67', '75', '80', '90', '100', '125', '150', '175', '200'], 'auto', 'display', 'Масштаб интерфейса'),
  range('textSize', 100, 130, 100, 'display', 'Размер текста', { unit: ' %' }),

  // ——— Звук ———
  range('volume', 0, 100, 40, 'sound', 'Громкость музыки', { unit: ' %' }),
  bool('uiSounds', false, 'sound', 'Звуки интерфейса', { words: 'звук нажатие щелчок', hint: 'Тихие звуки нажатий и сворачивания' }),
  range('soundVolume', 0, 100, 45, 'sound', 'Громкость звуков', { unit: ' %' }),
  bool('haptics', true, 'sound', 'Вибрация', { words: 'отклик тактильный' }),

  // ——— Анимации ———
  bool('motion', true, 'motion', 'Анимации'),
  range('motionScale', 50, 150, 100, 'motion', 'Скорость анимаций', { unit: ' %' }),
  range('springiness', 0, 100, 50, 'motion', 'Упругость', { unit: ' %', words: 'пружина' }),
  bool('hoverLift', true, 'motion', 'Подъём карточек при наведении', { words: 'наведение эффект' }),

  // ——— Специальные возможности ———
  choice('touchMode', ['auto', 'on', 'off'], 'auto', 'accessibility', 'Сенсорный режим'),
  bool('contrast', false, 'accessibility', 'Повышенный контраст'),
  choice('focusRing', ['normal', 'glow', 'bold'], 'normal', 'accessibility', 'Рамка фокуса', { words: 'клавиатура tab' }),
  choice('scrollbars', ['auto', 'wide', 'hidden'], 'auto', 'accessibility', 'Полосы прокрутки'),
  choice('letterSpacing', ['normal', 'wide'], 'normal', 'accessibility', 'Межбуквенный интервал', { words: 'дислексия читаемость' }),
  bool('underlineLinks', false, 'accessibility', 'Подчёркивать ссылки'),

  // ——— Время и язык ———
  choice('language', ['ru', 'en'], 'ru', 'time', 'Язык системы', { words: 'language english русский локализация язык', hint: 'Русский или English — применяется ко всей системе' }),
  choice('clockFormat', ['24', '12'], '24', 'time', 'Формат времени'),
  choice('clockZone', ['Europe/Minsk', 'local', 'UTC', 'Europe/Moscow', 'Europe/Kyiv', 'Asia/Almaty', 'Europe/London', 'America/New_York', 'Asia/Tokyo'], 'Europe/Minsk', 'time', 'Часовой пояс'),
  choice('dateStyle', ['long', 'short', 'numeric'], 'long', 'time', 'Формат даты', { words: 'число месяц' }),
  choice('weekStart', ['mon', 'sun'], 'mon', 'time', 'Первый день недели', { words: 'понедельник воскресенье календарь' }),

  // ——— Конфиденциальность ———
  bool('trackRecent', true, 'privacy', 'Запоминать недавние файлы', { words: 'история недавние' }),
  choice('autoLock', ['never', '5', '15', '30', '60'], 'never', 'privacy', 'Блокировать без действий', { words: 'блокировка экран минуты' }),
  bool('lockOnStart', false, 'privacy', 'Экран блокировки при запуске'),
  bool('hideNotificationText', false, 'privacy', 'Скрывать текст уведомлений'),

  // ——— Приложения ———
  { key: 'startupApps', type: 'apps', def: [], section: 'apps', label: 'Автозапуск', agent: true, words: 'запуск старт автоматически' },
  bool('appsOpenMaximized', false, 'apps', 'Открывать окна развёрнутыми', { words: 'на весь экран' }),

  // ——— Питание ———
  choice('powerMode', ['balanced', 'saver', 'performance'], 'balanced', 'power', 'Режим питания', { words: 'батарея экономия производительность', hint: 'Экономия выключает живое небо и размытие' }),

  // ——— Телеметрия ———
  bool('telemetryEnabled', true, 'telemetry', 'Локальная телеметрия и мониторинг', { words: 'телеметрия мониторинг cpu ram fps графики', hint: 'Сбор метрик производительности локально на этом устройстве' }),
  choice('telemetryInterval', ['1', '2', '5'], '1', 'telemetry', 'Интервал обновления', { words: 'телеметрия частота секунды' }),

  // ——— Для разработчиков ———
  bool('devOutlines', false, 'developer', 'Контуры элементов', { words: 'отладка разметка' }),
  bool('devFps', false, 'developer', 'Счётчик кадров', { words: 'fps производительность' }),
  bool('devBuild', false, 'developer', 'Номер сборки на рабочем столе'),

  // ——— Сеть и устройства ———
  bool('wifi', true, 'system', 'Wi-Fi'),
  bool('bluetooth', false, 'system', 'Bluetooth'),
];

export const SETTING = Object.fromEntries(SCHEMA.map(item => [item.key, item]));
export const DEFAULTS = Object.fromEntries(SCHEMA.map(item => [item.key, Array.isArray(item.def) ? [...item.def] : item.def]));
const sectionOf = section => SECTION_ALIASES[section] || section;
export const sectionKeys = section => SCHEMA.filter(item => item.section === sectionOf(section)).map(item => item.key);
export const sectionWords = section => SCHEMA.filter(item => item.section === sectionOf(section)).map(item => `${item.label} ${item.words || ''} ${item.hint || ''}`).join(' ').toLowerCase();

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
  if (item.type === 'text') {
    if (typeof raw !== 'string') return { ok: false, error: `${item.label}: строка` };
    return { ok: true, value: raw.replace(/[\x00-\x1f<>]/g, '').slice(0, item.max) };
  }
  if (item.type === 'apps') {
    if (!Array.isArray(raw)) return { ok: false, error: `${item.label}: список приложений` };
    return { ok: true, value: [...new Set(raw.filter(id => typeof id === 'string' && id !== 'trash' && (!apps || Object.hasOwn(apps, id))))] };
  }
  return { ok: false, error: 'Неизвестный тип' };
}

// Настройки до 5.0: верхняя панель уехала в трей (4.0), старые оформление и обои стали небом (5.0).
const OLD_WALLPAPERS = { sage: 'dawn', dusk: 'dusk', lavender: 'cirrus', deep: 'aurora', pearl: 'cirrus', mint: 'dawn', lagoon: 'zenith' };
// Настройки оформления 4.x, которых больше нет: вода, свет, рельеф, фактура.
export const RETIRED = ['waterMode', 'relief', 'lightAngle', 'caustics', 'causticSpeed', 'waterTint', 'texture', 'highlight', 'grain', 'panelMaterial'];
const OLD_ACCENTS = ['#53724f', '#2fa58a'];
export function upgradeLegacySettings(settings = {}) {
  const s = { ...settings };
  if (typeof s.dockAutoHide === 'boolean') s.dockAutoHide = s.dockAutoHide ? 'always' : 'never';
  if (Object.hasOwn(OLD_WALLPAPERS, s.wallpaper)) s.wallpaper = OLD_WALLPAPERS[s.wallpaper];
  if (OLD_ACCENTS.includes(s.accent)) s.accent = DEFAULTS.accent;
  if (s.clockStyle === 'sans') s.clockStyle = 'soft';
  if (typeof s.waterSounds === 'boolean' && s.uiSounds === undefined) s.uiSounds = s.waterSounds;
  // Переход с 4.x: прежние значения по умолчанию становятся значениями AstraSky, выбор пользователя сохраняется.
  if (s.schemaVersion !== 5) {
    if (s.wallpaper === undefined) s.wallpaper = 'dawn';
    if (s.windowButtons === 'drops' || s.windowButtons === 'keys') s.windowButtons = 'astra';
    if (s.dockSize === 50) s.dockSize = 48;
    if (s.rounding === 18) s.rounding = 14;
  }
  if (s.windowButtons === 'drops') s.windowButtons = 'orbs';
  if (s.windowButtons === 'keys') s.windowButtons = 'astra';
  if (s.font === undefined || (s.font === 'system' && s.astraFont !== true && s.schemaVersion !== 5)) s.font = 'astra';
  const moved = { barClock: 'trayClock', barSeconds: 'traySeconds', barShowSearch: 'trayShowSearch', barShowControls: 'trayShowStatus', barShowNotifications: 'trayShowNotifications' };
  for (const [from, to] of Object.entries(moved)) if (s[from] !== undefined && s[to] === undefined) s[to] = s[from];
  for (const key of Object.keys(s)) if (/^bar[A-Z]/.test(key) || RETIRED.includes(key) || key === 'waterSounds') delete s[key];
  s.schemaVersion = 5;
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
  return SCHEMA.filter(item => item.agent && (!section || item.section === sectionOf(section))).map(item => ({
    key: item.key, section: item.section, label: item.label, type: item.type,
    ...(item.values ? { values: item.values } : {}), ...(item.type === 'range' ? { min: item.min, max: item.max } : {}),
    value: settings[item.key],
  }));
}
