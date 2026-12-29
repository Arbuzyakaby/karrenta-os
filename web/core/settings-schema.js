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
  ['glass26','Матовое стекло','light'],
  ...['Две орбиты','Север','Янтарь','Жемчуг','Графит','Ирис','Коралл','Малахит','Шёлк','Затмение','Риф','Лёд'].map((name,i)=>['orbit'+i,name,'dark']),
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
  choice('design', ['mosaic', 'material', 'astrasky', 'heritage'], 'mosaic', 'personalization', 'Оформление системы', { words: 'мозаика контур астраскай astrasky metro material дизайн плитки стиль' }),
  choice('theme', ['light', 'dark', 'auto', 'sun'], 'light', 'personalization', 'Тема', { words: 'тёмная светлая ночь день режим', hint: 'Светлая, тёмная или автоматическая' }),
  { key: 'accent', type: 'color', def: '#4c6fff', section: 'personalization', label: 'Цвет акцента', agent: true, words: 'цвет', hint: 'Кнопки, выделение, переключатели' },
  choice('wallpaper', WALLPAPERS.map(([id]) => id), 'dawn', 'personalization', 'Обои', { words: 'фон картинка небо' }),
  choice('font', ['native', 'karrenta-sans', 'karrenta-display', 'karrenta-mono', 'roboto'], 'karrenta-sans', 'personalization', 'Шрифт интерфейса', { words: 'текст гарнитура karrenta roboto', hint: '3 собственных шрифта KarrentaOS и сторонний Roboto' }),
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
  choice('language', ['ru', 'en', 'be', 'uk', 'es', 'tt', 'pl'], 'ru', 'time', 'Язык системы', { words: 'language english русский белорусский беларуская украинский українська испанский español татарский татарча польский polski локализация язык', hint: 'Русский, English, Беларуская, Українська, Español, Татарча, Polski — применяется ко всей системе' }),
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

  // ——— KOS 6.1: Расширенная персонализация и типографика ———
  range('textScale', 85, 125, 100, 'personalization', 'Масштаб текста интерфейса', { unit: ' %', words: 'шрифт размер текст масштаб крупнее мельче', hint: 'Плавно масштабирует шрифты внутри окон' }),
  choice('lineHeight', ['compact', 'normal', 'relaxed'], 'normal', 'personalization', 'Межстрочный интервал', { words: 'строки чтение комфорт интервал', hint: 'Плотность строк в списках и текстах' }),
  choice('monoFont', ['karrenta-mono'], 'karrenta-mono', 'personalization', 'Моноширинный шрифт', { words: 'код терминал шрифт моноширинный karrenta', hint: 'Собственный моноширинный шрифт Karrenta Mono' }),
  choice('windowShadowDepth', ['none', 'soft', 'medium', 'deep'], 'medium', 'personalization', 'Выраженность теней окон', { words: 'тень глубина объём окна', hint: 'Плоский вид или глубокое парение окон' }),
  bool('activeAccentBorder', false, 'personalization', 'Акцентная рамка активного окна', { words: 'рамка фокус акцент окно граница', hint: 'Подсвечивает активное окно цветом акцента' }),
  range('inactiveDimLevel', 0, 40, 12, 'personalization', 'Затемнение неактивных окон', { unit: ' %', words: 'приглушить неактивные фокус окна', hint: 'Насколько мягко тускнеют фоновые окна' }),
  choice('scrollbarStyle', ['auto', 'thin', 'hidden'], 'auto', 'personalization', 'Стиль полос прокрутки', { words: 'скролл прокрутка полоса тонкая скрытая', hint: 'Обычный, тонкий или незаметный скроллбар' }),
  choice('focusRingStyle', ['accent', 'high', 'subtle'], 'accent', 'personalization', 'Стиль рамки фокуса', { words: 'фокус клавиатура контур tab выделение', hint: 'Вид контура при навигации с клавиатуры' }),

  // ——— KOS 6.1: Рабочий стол и подпись ———
  choice('clockSize', ['compact', 'normal', 'large'], 'normal', 'desktop', 'Размер часов на столе', { words: 'часы размер крупнее мельче циферблат', hint: 'Меняет масштаб часов на рабочем столе' }),
  bool('clock24h', true, 'desktop', '24-часовой формат часов стола', { words: 'часы формат 24 12 ам пм', hint: 'Показывать время как 14:30 вместо 2:30 PM' }),
  range('wallpaperVignette', 0, 80, 0, 'desktop', 'Виньетка обоев', { unit: ' %', words: 'обои края затемнение виньетка фокус', hint: 'Мягко затемняет края экрана для контраста' }),
  choice('signatureStyle', ['pill', 'minimal', 'subtle'], 'pill', 'desktop', 'Стиль подписи KarrentaOS', { words: 'подпись водяной знак угол логотип', hint: 'Выразительность подписи в углу стола' }),
  range('desktopIconGap', 4, 24, 10, 'desktop', 'Отступ между значками', { unit: ' px', words: 'значки иконки зазор сетка стол', hint: 'Расстояние между ярлыками на рабочем столе' }),

  // ——— KOS 6.1: Окна и многозадачность ———
  choice('titlebarDblClickAction', ['maximize', 'shade', 'center'], 'maximize', 'windows', 'Двойной клик по шапке', { words: 'заголовок двойной клик развернуть свернуть центр', hint: 'Развернуть, свернуть в полосу или центрировать' }),
  range('snapThreshold', 8, 64, 24, 'windows', 'Порог привязки к краю', { unit: ' px', words: 'привязка край порог расстояние snap', hint: 'Дистанция активации магнитной привязки' }),
  bool('centerNewWindows', true, 'windows', 'Центрировать новые окна', { words: 'центр новое окно открытие позиция', hint: 'Открывать окна ближе к центру экрана' }),
  bool('rememberWindowBounds', true, 'windows', 'Запоминать размеры окон', { words: 'память размеры позиция окна сохранение', hint: 'Сохранять последнее положение приложений' }),
  bool('showWindowShadows', true, 'windows', 'Показывать тени окон', { words: 'тени окна плоский отключить', hint: 'Выключите для более лёгкого и плоского вида' }),
  bool('compactTitlebars', false, 'windows', 'Компактные заголовки окон', { words: 'шапка высота компактный заголовок', hint: 'Уменьшает высоту верхней полосы каждого окна' }),
  range('windowGap', 0, 24, 8, 'windows', 'Отступ при привязке окон', { unit: ' px', words: 'зазор отступ привязка края', hint: 'Воздух между окном и краем экрана' }),
  bool('showWindowBadges', true, 'windows', 'Бейджи состояния в шапках', { words: 'бейдж статус значок заголовок', hint: 'Показывать индикаторы состояния внутри окон' }),

  // ——— KOS 6.1: Производительность и эффекты ———
  choice('animSpeed', ['fast', 'normal', 'slow'], 'normal', 'motion', 'Темп переходов', { words: 'скорость анимация плавность быстро медленно', hint: 'Общий темп раскрытия и переходов' }),
  bool('ecoBlur', false, 'motion', 'Эко-режим размытия', { words: 'эко производительность размытие blur лаги', hint: 'Отключает тяжёлый backdrop-blur для скорости' }),
  bool('hoverTransitions', true, 'motion', 'Плавное наведение', { words: 'наведение hover анимация переход', hint: 'Плавные отклики кнопок и карточек' }),
  bool('ambientGlow', true, 'motion', 'Фоновое свечение интерфейса', { words: 'свечение неон glow аура эффект', hint: 'Мягкие акценты вокруг активных элементов' }),
  bool('gpuLayers', true, 'motion', 'Аппаратные слои окон', { words: 'gpu ускорение композитор производительность', hint: 'Плавная перерисовка при перетаскивании' }),
  bool('reduceFlicker', false, 'motion', 'Мягкие переходы без вспышек', { words: 'вспышки комфорт глаза плавность', hint: 'Сглаживает резкие смены яркости и тем' }),

  // ——— KOS 6.1: Экран и комфорт ———
  range('warmthLevel', 0, 100, 0, 'display', 'Тёплый оттенок экрана', { unit: ' %', words: 'тёплый жёлтый фильтр чтение глаза', hint: 'Плавное утепление цветовой температуры' }),
  choice('selectionContrast', ['normal', 'strong'], 'normal', 'accessibility', 'Контраст выделения текста', { words: 'выделение текст контраст читаемость', hint: 'Яркость подсветки выделенного текста' }),

  // ——— KOS 6.1: Конфиденциальность, безопасность и система ———
  choice('autoLockTimeout', ['off', '5', '15', '30'], 'off', 'privacy', 'Таймер автоблокировки', { words: 'автоблокировка минуты бездействие экран', hint: 'Заблокировать экран после паузы в работе' }),
  bool('blurOnLock', true, 'privacy', 'Размывать экран при блокировке', { words: 'блокировка размытие приватность экран', hint: 'Скрывать содержимое окон за размытием' }),
  bool('confirmCloseApps', false, 'privacy', 'Подтверждать закрытие приложений', { words: 'закрытие подтверждение защита случайно', hint: 'Защищает от случайного закрытия окон' }),
  choice('startupBehavior', ['restore', 'clean', 'launcher'], 'restore', 'apps', 'Поведение при запуске', { words: 'запуск старт сессия окна лаунчер', hint: 'Восстановить окна, чистый стол или лаунчер' }),
  choice('clipboardHistoryLimit', ['10', '25', '50', 'off'], '25', 'privacy', 'Лимит истории буфера', { words: 'буфер обмена история лимит память', hint: 'Сколько записей помнить в буфере обмена' }),
];

// ——— Готовые профили настроек (KOS 6.1) ———
export const QUICK_PRESETS = [
  {
    id: 'classic',
    name: 'Классический',
    description: 'Сбалансированный светлый вид со стандартной плотностью и мягкими тенями.',
    badge: 'Баланс',
    icon: 'home',
    swatch: ['#4c6fff', '#dbe7ff', '#ffffff'],
    settings: {
      theme: 'light', wallpaper: 'dawn', accent: '#4c6fff', rounding: 14, density: 'normal',
      textScale: 100, lineHeight: 'normal', fontWeight: 'normal', windowShadowDepth: 'medium',
      activeAccentBorder: false, showWindowShadows: true, compactTitlebars: false,
      ecoBlur: false, reduceTransparency: false, motion: true, animSpeed: 'normal',
      ambientGlow: true, hoverTransitions: true, contrast: false, underlineLinks: false,
      focusRingStyle: 'accent', selectionContrast: 'normal', wallpaperVignette: 0,
      skyMotion: 'living', powerMode: 'balanced', dnd: false,
    },
  },
  {
    id: 'focus',
    name: 'Фокус',
    description: 'Минимум шума: компактные шапки, спокойное небо, тишина и чёткие границы.',
    badge: 'Минимум',
    icon: 'focus',
    swatch: ['#3b5bdb', '#1e293b', '#e2e8f0'],
    settings: {
      theme: 'light', wallpaper: 'sand', accent: '#3b5bdb', rounding: 10, density: 'compact',
      textScale: 98, lineHeight: 'normal', fontWeight: 'normal', windowShadowDepth: 'soft',
      activeAccentBorder: true, showWindowShadows: true, compactTitlebars: true,
      ecoBlur: false, reduceTransparency: false, motion: true, animSpeed: 'fast',
      ambientGlow: false, hoverTransitions: true, contrast: false, underlineLinks: false,
      focusRingStyle: 'accent', selectionContrast: 'normal', wallpaperVignette: 14,
      skyMotion: 'still', powerMode: 'balanced', dnd: true, showGreeting: false,
      dockAutoHide: 'smart', inactiveDim: true, inactiveDimLevel: 18,
    },
  },
  {
    id: 'contrast',
    name: 'Высокий контраст',
    description: 'Максимальная читаемость: крупный текст, чёткий фокус и плотные поверхности.',
    badge: 'Доступность',
    icon: 'access',
    swatch: ['#155acb', '#000000', '#ffffff'],
    settings: {
      theme: 'light', wallpaper: 'sand', accent: '#155acb', rounding: 8, density: 'spacious',
      textScale: 112, lineHeight: 'relaxed', fontWeight: 'bold', windowShadowDepth: 'soft',
      activeAccentBorder: true, showWindowShadows: true, compactTitlebars: false,
      ecoBlur: true, reduceTransparency: true, motion: true, animSpeed: 'fast',
      ambientGlow: false, hoverTransitions: true, contrast: true, underlineLinks: true,
      focusRingStyle: 'high', selectionContrast: 'strong', scrollbarStyle: 'auto',
      scrollbars: 'wide', wallpaperVignette: 0, skyMotion: 'still',
    },
  },
  {
    id: 'neon',
    name: 'Неон / Ночь',
    description: 'Глубокий ночной космос, яркий фиолетовый акцент, сияние и объёмные тени.',
    badge: 'Ночь',
    icon: 'sparkles',
    swatch: ['#8b6bff', '#0b1030', '#ff6fa3'],
    settings: {
      theme: 'dark', wallpaper: 'nebula', accent: '#8b6bff', rounding: 18, density: 'normal',
      textScale: 100, lineHeight: 'normal', fontWeight: 'normal', windowShadowDepth: 'deep',
      activeAccentBorder: true, showWindowShadows: true, compactTitlebars: false,
      ecoBlur: false, reduceTransparency: false, motion: true, animSpeed: 'normal',
      ambientGlow: true, hoverTransitions: true, windowBorder: 'glow', dockGlow: true,
      aurora: 90, skyMotion: 'living', skyStars: 95, meteors: true,
      wallpaperVignette: 26, powerMode: 'performance', inactiveDim: true, inactiveDimLevel: 20,
    },
  },
  {
    id: 'eco',
    name: 'Эко',
    description: 'Быстрый отклик и экономия ресурсов: без размытия, свечения и лишних анимаций.',
    badge: 'Скорость',
    icon: 'battery',
    swatch: ['#17a77c', '#e6f4ef', '#475569'],
    settings: {
      powerMode: 'saver', ecoBlur: true, reduceTransparency: true, motion: false,
      animSpeed: 'fast', hoverTransitions: false, ambientGlow: false,
      showWindowShadows: false, windowShadowDepth: 'none', skyMotion: 'still',
      meteors: false, parallax: false, dockGlow: false, dockShadow: false,
      dockBounce: false, glassBlur: 0, dockBlur: 0, wallpaperBlur: 0,
      accent: '#17a77c', activeAccentBorder: true,
    },
  },
  {
    id: 'spacious',
    name: 'Простор',
    description: 'Воздушный интерфейс с крупными отступами, мягким скруглением и свободной сеткой.',
    badge: 'Комфорт',
    icon: 'layout',
    swatch: ['#2ec5e6', '#e0f7fc', '#64748b'],
    settings: {
      theme: 'light', wallpaper: 'cirrus', accent: '#2ec5e6', rounding: 22, density: 'spacious',
      textScale: 106, lineHeight: 'relaxed', fontWeight: 'normal', windowShadowDepth: 'soft',
      activeAccentBorder: false, showWindowShadows: true, compactTitlebars: false,
      desktopIconGap: 18, dockSize: 54, dockSpacing: 10, dockRadius: 28,
      windowGap: 16, ecoBlur: false, reduceTransparency: false, motion: true,
      animSpeed: 'normal', ambientGlow: true, wallpaperVignette: 8,
    },
  },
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
  const LEGACY_FONTS = { astra: 'karrenta-sans', system: 'karrenta-sans', onest: 'karrenta-sans', humanist: 'karrenta-sans', classic: 'karrenta-display', readable: 'karrenta-sans', mono: 'karrenta-mono' };
  if (s.font === undefined) s.font = 'karrenta-sans';
  else if (Object.hasOwn(LEGACY_FONTS, s.font)) s.font = LEGACY_FONTS[s.font];
  if (s.monoFont !== undefined && s.monoFont !== 'karrenta-mono') s.monoFont = 'karrenta-mono';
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

// ——— KOS 6.1: Сравнение со значениями по умолчанию, профили, экспорт/импорт и диагностика ———
export function isSettingModified(key, value) {
  const item = SETTING[key];
  if (!item || value === undefined) return false;
  if (Array.isArray(item.def)) {
    if (!Array.isArray(value)) return true;
    if (value.length !== item.def.length) return true;
    return item.def.some((v, i) => value[i] !== v);
  }
  if (item.type === 'color') return String(value).toLowerCase() !== String(item.def).toLowerCase();
  if (item.type === 'enum') return String(value) !== String(item.def);
  if (item.type === 'range') return Number(value) !== Number(item.def);
  return value !== item.def;
}

export function getModifiedSettings(settings = {}) {
  const out = [];
  for (const item of SCHEMA) {
    const val = settings[item.key];
    if (val !== undefined && isSettingModified(item.key, val)) {
      out.push({ key: item.key, section: item.section, item, value: val, def: Array.isArray(item.def) ? [...item.def] : item.def });
    }
  }
  return out;
}

export function getModifiedCountBySection(settings = {}) {
  const counts = {};
  for (const item of SCHEMA) {
    const val = settings[item.key];
    if (val !== undefined && isSettingModified(item.key, val)) {
      counts[item.section] = (counts[item.section] || 0) + 1;
    }
  }
  return counts;
}

export function detectActivePreset(settings = {}) {
  for (const preset of QUICK_PRESETS) {
    const matches = Object.entries(preset.settings).every(([k, expected]) => {
      const actual = settings[k];
      if (actual === undefined) return false;
      const item = SETTING[k];
      if (item?.type === 'color') return String(actual).toLowerCase() === String(expected).toLowerCase();
      if (item?.type === 'range') return Number(actual) === Number(expected);
      if (item?.type === 'enum') return String(actual) === String(expected);
      return actual === expected;
    });
    if (matches) return preset.id;
  }
  return null;
}

export function applyPresetBundle(settings = {}, presetId, apps = null) {
  const preset = QUICK_PRESETS.find(p => p.id === presetId);
  if (!preset) return null;
  const merged = { ...settings, ...preset.settings };
  if (preset.settings.theme) merged.dark = preset.settings.theme === 'dark';
  return normalizeSchema(merged, apps);
}

export function exportSettingsJson(settings = {}) {
  const payload = {};
  for (const item of SCHEMA) {
    if (settings[item.key] !== undefined) {
      payload[item.key] = Array.isArray(settings[item.key]) ? [...settings[item.key]] : settings[item.key];
    }
  }
  return {
    kind: 'karrenta-settings',
    version: '6.2',
    exportedAt: new Date().toISOString(),
    count: Object.keys(payload).length,
    settings: payload,
  };
}

export function importSettingsJson(raw, current = {}, apps = null) {
  let data = raw;
  if (typeof raw === 'string') {
    try { data = JSON.parse(raw); } catch { return { ok: false, error: 'Некорректный JSON' }; }
  }
  if (!data || typeof data !== 'object') return { ok: false, error: 'Ожидается объект JSON' };
  const source = data.kind === 'karrenta-settings' && data.settings && typeof data.settings === 'object'
    ? data.settings
    : data.kind === 'karrenta-style' && data.settings && typeof data.settings === 'object'
      ? data.settings
      : data;
  const next = { ...current };
  let appliedCount = 0;
  const skipped = [];
  for (const [key, value] of Object.entries(source)) {
    if (!SETTING[key]) { skipped.push(key); continue; }
    const checked = checkSetting(key, value, apps);
    if (checked.ok) {
      next[key] = checked.value;
      appliedCount++;
    } else {
      skipped.push(key);
    }
  }
  if (!appliedCount) return { ok: false, error: 'В JSON не найдено допустимых настроек KarrentaOS', skipped };
  return { ok: true, settings: next, appliedCount, skipped };
}

export function getSettingsDiagnostics(settings = {}, storageBytes = 0) {
  const sectionCounts = getModifiedCountBySection(settings);
  const modifiedCount = Object.values(sectionCounts).reduce((a, b) => a + b, 0);
  const activePreset = detectActivePreset(settings);
  return {
    totalKeys: SCHEMA.length,
    modifiedCount,
    defaultCount: SCHEMA.length - modifiedCount,
    activePreset,
    storageBytes,
    sectionCounts,
    design: settings.design || DEFAULTS.design,
    theme: settings.theme || DEFAULTS.theme,
  };
}
