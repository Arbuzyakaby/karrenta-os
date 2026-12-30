// Реестр настроек KarrentaOS 7.0 (Мозаика 7.0).
// Единственная дизайн-система — Мозаика 7.0 (редакционная геометрия, Zune-типографика, живые плитки).
// Без переключателей тем, без сторонних шрифтов, без тяжёлого размытия.

export const SECTIONS = {
  personalization: 'Персонализация',
  mosaic: 'Мозаика',
  desktop: 'Рабочий стол',
  shell: 'Трей и углы',
  dock: 'Панель задач',
  windows: 'Окна',
  explorer: 'Проводник',
  notifications: 'Уведомления',
  display: 'Экран',
  sound: 'Звук',
  motion: 'Движение',
  accessibility: 'Доступность',
  time: 'Время и язык',
  privacy: 'Приватность',
  apps: 'Приложения',
  power: 'Питание',
  telemetry: 'Телеметрия',
  developer: 'Разработчику',
  system: 'Система',
};

export const SECTION_ALIASES = {
  appearance: 'personalization',
  shellTheme: 'mosaic',
  sky: 'personalization',
  material: 'personalization',
};

const bool = (key, def, section, label, extra = {}) => ({ key, type: 'bool', def, section, label, agent: true, ...extra });
const choice = (key, values, def, section, label, extra = {}) => ({ key, type: 'enum', values, def, section, label, agent: true, ...extra });
const range = (key, min, max, def, section, label, extra = {}) => ({ key, type: 'range', min, max, def, section, label, agent: true, ...extra });
const text = (key, def, max, section, label, extra = {}) => ({ key, type: 'text', def, max, section, label, agent: true, ...extra });

export const WALLPAPERS = [
  ['editorial', 'Бумажный лист', 'light'],
  ['bauhaus', 'Баухаус-разрез', 'light'],
  ['grid', 'Швейцарская сетка', 'light'],
  ['cut', 'Красный разрез', 'light'],
  ['zune', 'Zune Обсидиан', 'dark'],
  ['monolith', 'Монолит', 'dark'],
  ['signal', 'Сигнал', 'dark'],
  ['graphite', 'Графит', 'dark'],
  ['love', 'How Welcome is Your Love', 'dark'],
  ['frog', 'Лягушка-мастер', 'dark'],
];

export const HOT_ACTIONS = [
  ['none', 'Ничего'],
  ['desktop', 'Рабочий стол'],
  ['overview', 'Обзор окон'],
  ['launcher', 'Все приложения'],
  ['controls', 'Центр управления'],
  ['notifications', 'Уведомления'],
  ['agent', 'Агент'],
  ['lock', 'Блокировка'],
];

export const DEFAULT_PINNED = ['files', 'browser', 'notes', 'gallery', 'music', 'calendar', 'calculator', 'terminal', 'settings'];
export const DEFAULT_GREETING = 'Порядок в форме, ясность в деле.';

export const SCHEMA = [
  // ——— Персонализация ———
  choice('theme', ['light', 'dark', 'auto', 'sun'], 'light', 'personalization', 'Тема', { words: 'тёмная светлая ночь день режим', hint: 'Редакционная светлая или Zune тёмная' }),
  { key: 'accent', type: 'color', def: '#ef4444', section: 'personalization', label: 'Цвет акцента', agent: true, words: 'цвет красный маркер', hint: 'Линия активных вкладок, маркеры и отклик кнопок' },
  choice('wallpaper', WALLPAPERS.map(([id]) => id), 'editorial', 'personalization', 'Обои', { words: 'фон картинка лист сетка zune' }),
  choice('font', ['karrenta-sans', 'karrenta-radius', 'karrenta-display', 'karrenta-mono'], 'karrenta-sans', 'personalization', 'Шрифт интерфейса', { words: 'текст гарнитура karrenta radius sans display mono', hint: '4 собственных шрифта KarrentaOS без сторонних гарнитур' }),
  choice('fontWeight', ['light', 'normal', 'bold'], 'normal', 'personalization', 'Насыщенность текста', { hint: 'Тоньше или плотнее' }),
  range('textScale', 85, 125, 100, 'personalization', 'Масштаб текста интерфейса', { unit: ' %', words: 'шрифт размер текст масштаб крупнее мельче', hint: 'Плавно масштабирует шрифты внутри окон' }),
  choice('lineHeight', ['compact', 'normal', 'relaxed'], 'normal', 'personalization', 'Межстрочный интервал', { words: 'строки чтение комфорт интервал' }),
  choice('monoFont', ['karrenta-mono'], 'karrenta-mono', 'personalization', 'Моноширинный шрифт', { words: 'код терминал шрифт моноширинный karrenta' }),
  choice('density', ['compact', 'normal', 'spacious'], 'normal', 'personalization', 'Плотность интерфейса', { words: 'компактный просторный отступы', hint: 'Высота строк, кнопок и заголовков' }),
  choice('iconStyle', ['color', 'tinted', 'mono'], 'color', 'personalization', 'Цвет значков', { words: 'иконки монохром оттенок' }),
  choice('iconWeight', ['light', 'normal', 'bold'], 'normal', 'personalization', 'Толщина линий значков', { words: 'иконки линии' }),
  bool('activeAccentBorder', false, 'personalization', 'Акцентная рамка активного окна', { words: 'рамка фокус акцент окно граница' }),
  choice('scrollbarStyle', ['auto', 'thin', 'hidden'], 'auto', 'personalization', 'Стиль полос прокрутки', { words: 'скролл прокрутка полоса' }),
  choice('focusRingStyle', ['accent', 'high', 'subtle'], 'high', 'personalization', 'Стиль рамки фокуса', { words: 'фокус клавиатура контур tab' }),

  // ——— Мозаика 7.0 ———
  choice('mosaicPalette', ['editorial', 'zune', 'construct', 'mono'], 'editorial', 'mosaic', 'Палитра плиток', { words: 'мозаика zune плитки цвета палитра редакция конструктивизм', hint: 'Цветовая система плиток Пуска, папок и хабов' }),
  choice('mosaicGridGap', ['tight', 'normal', 'airy'], 'normal', 'mosaic', 'Зазор между плитками', { words: 'мозаика сетка интервал отступ' }),
  bool('mosaicLiveTiles', true, 'mosaic', 'Живые данные на плитках', { words: 'мозаика виджеты счётчики', hint: 'Показывать счётчики и превью на плитках' }),
  choice('mosaicHeaderStyle', ['surface', 'accent', 'compact'], 'surface', 'mosaic', 'Заголовки окон', { words: 'мозаика шапка окно цвет' }),

  // ——— Рабочий стол ———
  range('wallpaperDim', 40, 120, 100, 'desktop', 'Яркость обоев', { unit: ' %', words: 'затемнение' }),
  range('wallpaperSaturation', 0, 160, 100, 'desktop', 'Насыщенность обоев', { unit: ' %' }),
  range('wallpaperVignette', 0, 80, 0, 'desktop', 'Виньетка обоев', { unit: ' %' }),
  choice('wallpaperFit', ['cover', 'contain'], 'cover', 'desktop', 'Заполнение обоев'),
  choice('wallpaperPosition', ['center', 'left', 'right'], 'center', 'desktop', 'Положение обоев'),
  bool('showClock', true, 'desktop', 'Часы на рабочем столе'),
  choice('clockStyle', ['editorial', 'thin', 'mono'], 'editorial', 'desktop', 'Циферблат'),
  choice('clockSize', ['compact', 'normal', 'large'], 'normal', 'desktop', 'Размер часов на столе'),
  bool('clock24h', true, 'desktop', '24-часовой формат часов стола'),
  bool('showGreeting', true, 'desktop', 'Приветствие под часами'),
  text('desktopGreeting', DEFAULT_GREETING, 80, 'desktop', 'Текст приветствия', { words: 'девиз фраза' }),
  bool('showSignature', true, 'desktop', 'Штамп KarrentaOS в углу'),
  bool('widgets', true, 'desktop', 'Виджеты рабочего стола'),
  bool('showLabels', true, 'desktop', 'Подписи значков'),
  choice('desktopIcons', ['small', 'medium', 'large'], 'medium', 'desktop', 'Размер значков'),
  range('desktopIconGap', 4, 24, 10, 'desktop', 'Отступ между значками', { unit: ' px' }),
  choice('desktopLayout', ['column', 'grid'], 'column', 'desktop', 'Расположение значков'),
  { key: 'desktopApps', type: 'apps', def: ['files', 'browser', 'notes', 'settings'], section: 'desktop', label: 'Значки на рабочем столе', agent: true },

  // ——— Трей и углы ———
  choice('shellMode', ['tray', 'corner'], 'tray', 'shell', 'Где часы и статус'),
  choice('cornerPosition', ['tr', 'tl', 'br', 'bl'], 'tr', 'shell', 'Угол меню'),
  choice('cornerReveal', ['click', 'hover'], 'click', 'shell', 'Угол раскрывается'),
  choice('trayClock', ['time', 'date', 'full', 'hidden'], 'date', 'shell', 'Часы в трее'),
  bool('traySeconds', false, 'shell', 'Секунды'),
  bool('trayShowSearch', true, 'shell', 'Поиск'),
  bool('trayShowStatus', true, 'shell', 'Статус и Центр управления'),
  bool('trayShowNotifications', true, 'shell', 'Уведомления'),
  bool('trayShowAgent', true, 'shell', 'Быстрый вопрос агенту'),
  choice('hotCornerTL', HOT_ACTIONS.map(([id]) => id), 'none', 'shell', 'Левый верхний угол'),
  choice('hotCornerTR', HOT_ACTIONS.map(([id]) => id), 'none', 'shell', 'Правый верхний угол'),
  choice('hotCornerBL', HOT_ACTIONS.map(([id]) => id), 'none', 'shell', 'Левый нижний угол'),
  choice('hotCornerBR', HOT_ACTIONS.map(([id]) => id), 'desktop', 'shell', 'Правый нижний угол'),

  // ——— Панель задач (Dock 7.0) ———
  choice('dockPosition', ['bottom', 'top', 'left', 'right'], 'bottom', 'dock', 'Край экрана', { words: 'dock панель снизу сверху слева справа' }),
  range('dockSize', 36, 54, 44, 'dock', 'Размер значков', { unit: ' px' }),
  range('dockSpacing', 0, 12, 4, 'dock', 'Расстояние между значками', { unit: ' px' }),
  bool('dockLabels', false, 'dock', 'Подписи под значками'),
  bool('dockTooltips', true, 'dock', 'Подсказки с названиями'),
  choice('dockIndicator', ['line', 'dot', 'none'], 'line', 'dock', 'Отметка открытых приложений'),
  bool('dockLauncher', true, 'dock', 'Кнопка «Пуск»'),
  bool('dockPinned', true, 'dock', 'Закреплённые приложения'),
  bool('dockRecent', true, 'dock', 'Открытые приложения'),
  bool('dockTrash', true, 'dock', 'Корзина'),
  bool('dockSeparators', true, 'dock', 'Разделители'),
  choice('dockClick', ['minimize', 'focus'], 'minimize', 'dock', 'Нажатие на открытое приложение'),
  { key: 'pinnedApps', type: 'apps', def: DEFAULT_PINNED, section: 'dock', label: 'Закреплённые приложения', agent: true },

  // ——— Окна ———
  choice('windowButtonsSide', ['right', 'left'], 'right', 'windows', 'Сторона кнопок'),
  choice('titleAlign', ['left', 'center'], 'left', 'windows', 'Название окна'),
  bool('compactTitlebars', false, 'windows', 'Компактные заголовки окон'),
  bool('showWindowBadges', true, 'windows', 'Бейджи состояния в шапках'),
  choice('titlebarDoubleClick', ['maximize', 'minimize', 'none'], 'maximize', 'windows', 'Двойной щелчок по заголовку'),
  choice('titlebarDblClickAction', ['maximize', 'shade', 'center'], 'maximize', 'windows', 'Действие двойного клика'),
  bool('snapQuarters', true, 'windows', 'Привязка к четвертям'),
  range('snapThreshold', 8, 64, 24, 'windows', 'Порог привязки к краю', { unit: ' px' }),
  range('windowGap', 0, 24, 0, 'windows', 'Отступ при привязке окон', { unit: ' px' }),
  bool('centerNewWindows', true, 'windows', 'Центрировать новые окна'),
  bool('rememberWindowBounds', true, 'windows', 'Запоминать размеры окон'),
  bool('shakeToMinimize', true, 'windows', 'Встряхнуть, чтобы свернуть остальные'),
  choice('shakeSensitivity', ['low', 'normal', 'high'], 'normal', 'windows', 'Чувствительность встряски'),
  choice('windowOpen', ['rise', 'none'], 'rise', 'windows', 'Появление окна'),
  bool('inactiveDim', false, 'windows', 'Приглушать заголовки фоновых окон'),
  bool('restoreWindows', true, 'windows', 'Открывать окна после перезагрузки'),

  // ——— Проводник ———
  choice('explorerStart', ['home', 'pc', 'files', 'desktop', 'downloads'], 'home', 'explorer', 'Открывать Проводник в'),
  choice('explorerView', ['xl', 'large', 'medium', 'small', 'list', 'details', 'tiles', 'content'], 'medium', 'explorer', 'Вид папок по умолчанию'),
  choice('explorerGroup', ['none', 'type', 'date', 'size'], 'none', 'explorer', 'Группировка по умолчанию'),
  choice('explorerOpenFolders', ['same', 'tab', 'window'], 'same', 'explorer', 'Открывать папки'),
  bool('explorerSingleClick', false, 'explorer', 'Открывать одним щелчком'),
  bool('explorerExtensions', false, 'explorer', 'Расширения имён файлов'),
  bool('explorerCheckboxes', false, 'explorer', 'Флажки элементов'),
  bool('explorerFoldersFirst', true, 'explorer', 'Папки перед файлами'),
  bool('explorerNavPane', true, 'explorer', 'Область навигации'),
  bool('explorerDetailsPane', false, 'explorer', 'Область сведений'),
  bool('explorerPreviewPane', false, 'explorer', 'Область просмотра'),
  bool('explorerStatusBar', true, 'explorer', 'Строка состояния'),
  bool('explorerTabs', true, 'explorer', 'Вкладки'),
  bool('explorerCompact', false, 'explorer', 'Компактный вид'),
  bool('explorerShowRecent', true, 'explorer', 'Недавние файлы на Главной'),
  bool('explorerShowFavorites', true, 'explorer', 'Избранное на Главной'),
  bool('explorerShowDrives', true, 'explorer', 'Диски в области навигации'),
  bool('explorerFullPath', false, 'explorer', 'Полный путь в заголовке'),
  bool('explorerConfirmDelete', true, 'explorer', 'Спрашивать перед удалением'),

  // ——— Уведомления ———
  bool('dnd', false, 'notifications', 'Не беспокоить'),
  bool('notifyBanners', true, 'notifications', 'Всплывающие подсказки'),
  choice('notifyPosition', ['bottom', 'top', 'top-right', 'bottom-right'], 'top-right', 'notifications', 'Где появляются подсказки'),
  range('notifyDuration', 2, 10, 4, 'notifications', 'Сколько держится подсказка', { unit: ' с' }),
  bool('notifyBadges', true, 'notifications', 'Счётчики на значках'),
  bool('notifySound', false, 'notifications', 'Звук уведомления'),

  // ——— Экран ———
  range('brightness', 45, 100, 100, 'display', 'Яркость', { unit: ' %' }),
  range('warmthLevel', 0, 100, 0, 'display', 'Тёплый оттенок экрана', { unit: ' %' }),
  bool('nightLight', false, 'display', 'Ночной свет'),
  range('nightLightStrength', 5, 60, 22, 'display', 'Сила ночного света', { unit: ' %' }),
  choice('nightLightSchedule', ['manual', 'evening'], 'manual', 'display', 'Расписание ночного света'),
  choice('colorFilter', ['none', 'grayscale', 'invert', 'protanopia', 'deuteranopia', 'tritanopia', 'sepia'], 'none', 'display', 'Цветовой фильтр'),
  choice('uiScale', ['auto', '50', '67', '75', '80', '90', '100', '125', '150', '175', '200'], 'auto', 'display', 'Масштаб интерфейса'),
  range('textSize', 100, 130, 100, 'display', 'Размер текста', { unit: ' %' }),

  // ——— Звук ———
  range('volume', 0, 100, 40, 'sound', 'Громкость музыки', { unit: ' %' }),
  bool('uiSounds', false, 'sound', 'Звуки интерфейса'),
  range('soundVolume', 0, 100, 45, 'sound', 'Громкость звуков', { unit: ' %' }),
  bool('haptics', true, 'sound', 'Вибрация'),

  // ——— Движение ———
  bool('motion', true, 'motion', 'Анимации'),
  choice('animSpeed', ['fast', 'normal', 'slow'], 'fast', 'motion', 'Темп переходов'),
  range('motionScale', 50, 150, 100, 'motion', 'Скорость анимаций', { unit: ' %' }),
  bool('gpuLayers', true, 'motion', 'Аппаратные GPU-слои окон'),
  bool('reduceFlicker', false, 'motion', 'Без вспышек при смене тем'),

  // ——— Доступность ———
  choice('touchMode', ['auto', 'on', 'off'], 'auto', 'accessibility', 'Сенсорный режим'),
  bool('contrast', false, 'accessibility', 'Повышенный контраст'),
  choice('selectionContrast', ['normal', 'strong'], 'normal', 'accessibility', 'Контраст выделения текста'),
  choice('focusRing', ['normal', 'bold'], 'bold', 'accessibility', 'Рамка фокуса'),
  choice('scrollbars', ['auto', 'wide', 'hidden'], 'auto', 'accessibility', 'Полосы прокрутки'),
  choice('letterSpacing', ['normal', 'wide'], 'normal', 'accessibility', 'Межбуквенный интервал'),
  bool('underlineLinks', false, 'accessibility', 'Подчёркивать ссылки'),

  // ——— Время и язык ———
  choice('language', ['ru', 'en', 'be', 'be-latn', 'uk', 'es', 'tt', 'pl', 'la', 'ru-old', 'fi'], 'ru', 'time', 'Язык системы', {
    words: 'language english русский белорусский беларуская латинка łacinka украинский українська испанский español татарский татарча польский polski латынь latina дореформенный финский suomi локализация язык',
    hint: '11 языков: RU, EN, BE, BE-LATN, UK, ES, TT, PL, LA, RU-OLD, FI',
  }),
  choice('clockFormat', ['24', '12'], '24', 'time', 'Формат времени'),
  choice('clockZone', ['Europe/Minsk', 'local', 'UTC', 'Europe/Moscow', 'Europe/Kyiv', 'Asia/Almaty', 'Europe/London', 'America/New_York', 'Asia/Tokyo'], 'Europe/Minsk', 'time', 'Часовой пояс'),
  choice('dateStyle', ['long', 'short', 'numeric'], 'long', 'time', 'Формат даты'),
  choice('weekStart', ['mon', 'sun'], 'mon', 'time', 'Первый день недели'),

  // ——— Приватность ———
  bool('trackRecent', true, 'privacy', 'Запоминать недавние файлы'),
  choice('autoLock', ['never', '5', '15', '30', '60'], 'never', 'privacy', 'Блокировать без действий'),
  choice('autoLockTimeout', ['off', '5', '15', '30'], 'off', 'privacy', 'Таймер автоблокировки'),
  bool('lockOnStart', false, 'privacy', 'Экран блокировки при запуске'),
  bool('confirmCloseApps', false, 'privacy', 'Подтверждать закрытие приложений'),
  bool('hideNotificationText', false, 'privacy', 'Скрывать текст уведомлений'),
  choice('clipboardHistoryLimit', ['10', '25', '50', 'off'], '25', 'privacy', 'Лимит истории буфера'),

  // ——— Приложения ———
  { key: 'startupApps', type: 'apps', def: [], section: 'apps', label: 'Автозапуск', agent: true },
  choice('startupBehavior', ['restore', 'clean', 'launcher'], 'restore', 'apps', 'Поведение при запуске'),
  bool('appsOpenMaximized', false, 'apps', 'Открывать окна развёрнутыми'),

  // ——— Питание ———
  choice('powerMode', ['balanced', 'saver', 'performance'], 'performance', 'power', 'Режим питания'),

  // ——— Телеметрия ———
  bool('telemetryEnabled', true, 'telemetry', 'Локальная телеметрия и мониторинг'),
  choice('telemetryInterval', ['1', '2', '5'], '1', 'telemetry', 'Интервал обновления'),

  // ——— Разработчику (KarrentaOS 7.1) ———
  bool('devOutlines', false, 'developer', 'Контуры элементов', { hint: 'Показывает границы DOM-блоков интерфейса', words: 'отладка сетка границы outlines' }),
  bool('devGridOverlay', false, 'developer', 'Модульная сетка 8px', { hint: 'Швейцарская базовая сетка поверх рабочего стола', words: 'сетка grid 8px верстка модульная' }),
  bool('devFps', false, 'developer', 'Счётчик кадров', { hint: 'Отображает частоту кадров в реальном времени', words: 'fps кадры производительность' }),
  bool('devWindowMetrics', false, 'developer', 'Метрики геометрии окон', { hint: 'Показывает ширину, высоту и координаты активных окон', words: 'размеры окон геометрия координаты metrics' }),
  bool('devBuild', false, 'developer', 'Номер сборки на рабочем столе', { hint: 'Отображает хэш сборки и статус ядра Rust', words: 'сборка версия хэш build' }),
  bool('devSlowMotion', false, 'developer', 'Замедление анимаций (4×)', { hint: 'Увеличивает длительность всех переходов в 4 раза для инспекции', words: 'анимации замедление slow motion debug' }),
  bool('devStrictContrast', false, 'developer', 'Инспектор фокуса и доступности', { hint: 'Подсвечивает интерактивные элементы и рамки Tab-фокуса', words: 'доступность фокус a11y контраст' }),
  bool('devVerboseLogs', false, 'developer', 'Подробный журнал событий', { hint: 'Записывает изменения настроек и API-запросы в консоль', words: 'логи консоль журнал verbose' }),
  choice('devLogLevel', ['off', 'errors', 'info', 'debug'], 'errors', 'developer', 'Уровень логирования', { hint: 'Глубина диагностики клиентского ядра', words: 'логи уровень debug info errors' }),

  // ——— Система ———
  bool('wifi', true, 'system', 'Wi-Fi'),
  bool('bluetooth', false, 'system', 'Bluetooth'),
];

export const QUICK_PRESETS = [
  {
    id: 'editorial',
    name: 'Редакция',
    description: 'Светлая бумага #FAFAFA, тушь #0A0A0A, острые 0px контуры и красный маркер #EF4444.',
    badge: 'Стандарт',
    icon: 'home',
    swatch: ['#0A0A0A', '#EF4444', '#FAFAFA'],
    settings: {
      theme: 'light', wallpaper: 'editorial', accent: '#ef4444', mosaicPalette: 'editorial',
      font: 'karrenta-sans', density: 'normal', textScale: 100, lineHeight: 'normal',
      fontWeight: 'normal', activeAccentBorder: false, compactTitlebars: false,
      motion: true, animSpeed: 'fast', contrast: false, underlineLinks: false,
      focusRingStyle: 'high', selectionContrast: 'normal', wallpaperVignette: 0,
      powerMode: 'performance', dnd: false,
    },
  },
  {
    id: 'zune',
    name: 'Zune Ночь',
    description: 'Глубокий обсидиан #0A0A0A, маджента-акцент #E11D74 и крупная медиа-типографика Radius.',
    badge: 'Zune',
    icon: 'music',
    swatch: ['#0A0A0A', '#E11D74', '#EA580C'],
    settings: {
      theme: 'dark', wallpaper: 'zune', accent: '#e11d74', mosaicPalette: 'zune',
      font: 'karrenta-radius', density: 'normal', textScale: 100, lineHeight: 'normal',
      fontWeight: 'normal', activeAccentBorder: true, compactTitlebars: false,
      motion: true, animSpeed: 'fast', contrast: false, underlineLinks: false,
      focusRingStyle: 'accent', selectionContrast: 'normal', wallpaperVignette: 12,
      powerMode: 'performance', dnd: false,
    },
  },
  {
    id: 'construct',
    name: 'Конструктивизм',
    description: 'Швейцарская сетка, плотные отступы, плакатные плитки и быстрый фокус на деле.',
    badge: 'Плакат',
    icon: 'grid',
    swatch: ['#0A0A0A', '#EF4444', '#CA8A04'],
    settings: {
      theme: 'light', wallpaper: 'grid', accent: '#ef4444', mosaicPalette: 'construct',
      font: 'karrenta-sans', density: 'compact', textScale: 98, lineHeight: 'compact',
      fontWeight: 'normal', activeAccentBorder: true, compactTitlebars: true,
      motion: true, animSpeed: 'fast', contrast: false, underlineLinks: false,
      focusRingStyle: 'high', selectionContrast: 'strong', wallpaperVignette: 0,
      powerMode: 'performance', dnd: true,
    },
  },
  {
    id: 'contrast',
    name: 'Монолит / Контраст',
    description: 'Максимум читаемости: монохромные плитки, крупный шрифт и усиленный фокус.',
    badge: 'Контраст',
    icon: 'access',
    swatch: ['#0A0A0A', '#525252', '#FAFAFA'],
    settings: {
      theme: 'light', wallpaper: 'editorial', accent: '#0a0a0a', mosaicPalette: 'mono',
      font: 'karrenta-radius', density: 'spacious', textScale: 112, lineHeight: 'relaxed',
      fontWeight: 'bold', activeAccentBorder: true, compactTitlebars: false,
      motion: false, animSpeed: 'fast', contrast: true, underlineLinks: true,
      focusRingStyle: 'high', selectionContrast: 'strong', scrollbarStyle: 'auto',
      scrollbars: 'wide', wallpaperVignette: 0, powerMode: 'saver',
    },
  },
];

export const SETTING = Object.fromEntries(SCHEMA.map(item => [item.key, item]));
export const DEFAULTS = Object.fromEntries(SCHEMA.map(item => [item.key, Array.isArray(item.def) ? [...item.def] : item.def]));
const sectionOf = section => SECTION_ALIASES[section] || section;
export const sectionKeys = section => SCHEMA.filter(item => item.section === sectionOf(section)).map(item => item.key);
export const sectionWords = section => SCHEMA.filter(item => item.section === sectionOf(section)).map(item => `${item.label} ${item.words || ''} ${item.hint || ''}`).join(' ').toLowerCase();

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
    return item.values.includes(value) ? { ok: true, value } : { ok: false, error: `${item.label}: допустимо ${item.values.join(', ')}` };
  }
  if (item.type === 'range') {
    const n = Number(raw);
    if (!Number.isFinite(n)) return { ok: false, error: `${item.label}: нужно число` };
    return { ok: true, value: Math.round(Math.min(item.max, Math.max(item.min, n))) };
  }
  if (item.type === 'color') {
    const value = String(raw).trim();
    return /^#[0-9a-f]{6}$/i.test(value) ? { ok: true, value: value.toLowerCase() } : { ok: false, error: `${item.label}: нужен цвет вида #ef4444` };
  }
  if (item.type === 'text') {
    return typeof raw === 'string' ? { ok: true, value: raw.trim().slice(0, item.max) } : { ok: false, error: `${item.label}: нужна строка` };
  }
  if (item.type === 'apps') {
    if (!Array.isArray(raw)) return { ok: false, error: `${item.label}: нужен список приложений` };
    const clean = [...new Set(raw.filter(id => typeof id === 'string' && (!apps || Object.hasOwn(apps, id))))];
    return { ok: true, value: clean };
  }
  return { ok: false, error: `Неизвестный тип настройки: ${key}` };
}

export const RETIRED = [
  'design', 'konturScheme', 'konturContrast', 'konturExpressive', 'konturShape', 'konturSurfaceTone', 'konturRipple',
  'skyMotion', 'skyStars', 'skyDayStars', 'skyClouds', 'meteors', 'meteorRate', 'aurora',
  'glassOpacity', 'glassBlur', 'widgetOpacity', 'menuOpacity', 'reduceTransparency', 'rippleOnPress',
  'rounding', 'mosaicTileRadius', 'mosaicMotifs', 'iconShape', 'titlebar',
  'windowButtons', 'windowBorder', 'windowShadow', 'windowShadowDepth', 'showWindowShadows', 'inactiveDimLevel',
  'ecoBlur', 'ambientGlow', 'hoverTransitions', 'hoverLift', 'springiness', 'blurOnLock',
  'parallax', 'wallpaperBlur', 'signatureStyle',
  'dockStyle', 'dockAlign', 'dockMargin', 'dockLocked', 'dockMagnify', 'dockMagnifyScale',
  'dockBounce', 'dockGlow', 'dockOpacity', 'dockRadius', 'dockBlur', 'dockShadow', 'dockAutoHide', 'dockHideDelay',
  'depth', 'lighting', 'gloss', 'texture', 'grain', 'surfaceMode', 'waterMode', 'waterStrength',
  'waterRefract', 'waterCaustics', 'waterSounds', 'panelMaterial', 'windowMaterial', 'panelStyle',
  'topBar', 'dock', 'dockMode', 'dockEdges', 'dockTray', 'barAlign', 'barStyle', 'barOpacity',
  'barHeight', 'barMargin', 'barCenter', 'barShowApps', 'barShowTitle', 'barShowWorkspace',
  'barShowStatus', 'barShowClock', 'barShowAgent', 'glass', 'frosted',
];

const LEGACY_WALLPAPERS = {
  dawn: 'editorial', zenith: 'bauhaus', cirrus: 'grid', altitude: 'editorial',
  daycycle: 'editorial', petals: 'editorial', glass26: 'editorial', native: 'editorial',
  dusk: 'zune', aurora: 'zune', nebula: 'monolith',
  mint: 'editorial', lagoon: 'bauhaus', sand: 'editorial', mosaic: 'signal',
};

const LEGACY_PALETTES = {
  classic: 'editorial',
  vivid: 'construct',
  warm: 'zune',
  nordic: 'editorial',
};

const LEGACY_FONTS = {
  native: 'karrenta-sans',
  roboto: 'karrenta-radius',
  astra: 'karrenta-sans',
  system: 'karrenta-sans',
  onest: 'karrenta-sans',
  humanist: 'karrenta-sans',
  classic: 'karrenta-display',
  readable: 'karrenta-sans',
  mono: 'karrenta-mono',
};

export function upgradeLegacySettings(raw = {}) {
  const s = { ...raw };
  if (typeof s.wallpaper === 'string') {
    if (Object.hasOwn(LEGACY_WALLPAPERS, s.wallpaper)) s.wallpaper = LEGACY_WALLPAPERS[s.wallpaper];
    else if (/^orbit\d+$/.test(s.wallpaper)) s.wallpaper = 'zune';
  }
  if (typeof s.mosaicPalette === 'string' && Object.hasOwn(LEGACY_PALETTES, s.mosaicPalette)) {
    s.mosaicPalette = LEGACY_PALETTES[s.mosaicPalette];
  }
  if (s.clockStyle === 'soft' || s.clockStyle === 'serif') s.clockStyle = 'editorial';
  if (s.windowOpen === 'drop') s.windowOpen = 'rise';
  if (s.focusRing === 'glow') s.focusRing = 'bold';
  if (s.font !== undefined && Object.hasOwn(LEGACY_FONTS, s.font)) s.font = LEGACY_FONTS[s.font];
  if (s.monoFont !== undefined && s.monoFont !== 'karrenta-mono') s.monoFont = 'karrenta-mono';
  const moved = { barClock: 'trayClock', barSeconds: 'traySeconds', barShowSearch: 'trayShowSearch', barShowControls: 'trayShowStatus', barShowNotifications: 'trayShowNotifications' };
  for (const [from, to] of Object.entries(moved)) if (s[from] !== undefined && s[to] === undefined) s[to] = s[from];
  for (const key of Object.keys(s)) if (/^bar[A-Z]/.test(key) || RETIRED.includes(key)) delete s[key];
  s.schemaVersion = 7;
  return s;
}

export function normalizeSchema(settings = {}, apps = null) {
  const out = { ...settings };
  for (const key of RETIRED) delete out[key];
  for (const item of SCHEMA) {
    const checked = settings[item.key] === undefined ? null : checkSetting(item.key, settings[item.key], apps);
    out[item.key] = checked?.ok ? checked.value : Array.isArray(item.def) ? [...item.def] : item.def;
  }
  return out;
}

export function describeSettings(settings, section = '') {
  return SCHEMA.filter(item => item.agent && (!section || item.section === sectionOf(section))).map(item => ({
    key: item.key, section: item.section, label: item.label, type: item.type,
    ...(item.values ? { values: item.values } : {}),
    ...(item.type === 'range' ? { min: item.min, max: item.max } : {}),
    value: settings[item.key],
  }));
}

export function isSettingModified(key, value) {
  const item = SETTING[key];
  if (!item || value === undefined) return false;
  if (Array.isArray(item.def)) {
    if (!Array.isArray(value) || value.length !== item.def.length) return true;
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
    version: '7.0',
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
  const source = (data.kind === 'karrenta-settings' || data.kind === 'karrenta-style') && data.settings && typeof data.settings === 'object'
    ? upgradeLegacySettings(data.settings)
    : upgradeLegacySettings(data);
  const next = { ...current };
  let appliedCount = 0;
  const skipped = [];
  for (const [key, value] of Object.entries(source)) {
    if (!SETTING[key]) { skipped.push(key); continue; }
    const checked = checkSetting(key, value, apps);
    if (checked.ok) { next[key] = checked.value; appliedCount++; }
    else skipped.push(key);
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
    theme: settings.theme || DEFAULTS.theme,
  };
}
