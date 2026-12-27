import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  SUPPORTED_LANGS,
  setLang,
  getLang,
  localeTag,
  t,
  translateText,
  translateTree,
  installDomI18n,
} from '../web/core/i18n.js';
import {
  BRAND_MARK_PATH,
  brandLogo,
  brandWordmark,
} from '../web/ui/brand.js';

test('SUPPORTED_LANGS, setLang, getLang, localeTag, and t()', () => {
  assert.deepEqual(SUPPORTED_LANGS, ['ru', 'en']);

  assert.equal(setLang('unknown'), 'ru');
  assert.equal(getLang(), 'ru');
  assert.equal(localeTag(), 'ru-RU');
  assert.equal(t('Привет', 'Hello'), 'Привет');

  assert.equal(setLang('en'), 'en');
  assert.equal(getLang(), 'en');
  assert.equal(localeTag(), 'en-US');
  assert.equal(localeTag('ru'), 'ru-RU');
  assert.equal(localeTag('en'), 'en-US');
  assert.equal(t('Привет', 'Hello'), 'Hello');

  setLang('ru');
});

test('translateText returns exact Russian unchanged when lang is ru', () => {
  setLang('ru');
  assert.equal(translateText('Проводник'), 'Проводник');
  assert.equal(translateText('  Настройки  '), '  Настройки  ');
  assert.equal(translateText('Здравствуйте, Антон'), 'Здравствуйте, Антон');
  assert.equal(translateText(''), '');
  assert.equal(translateText(null), null);
  assert.equal(translateText(42), 42);
});

test('translateText translates all 18 apps and preserves whitespace in en mode', () => {
  setLang('en');
  const apps = [
    ['Проводник', 'Files'],
    ['Браузер', 'Browser'],
    ['Блокнот', 'Notes'],
    ['Галерея', 'Gallery'],
    ['Музыка', 'Music'],
    ['Календарь', 'Calendar'],
    ['Калькулятор', 'Calculator'],
    ['Терминал', 'Terminal'],
    ['Настройки', 'Settings'],
    ['Корзина', 'Trash'],
    ['О KarrentaOS', 'About KarrentaOS'],
    ['Мои планы', 'My Plans'],
    ['Фокус', 'Focus'],
    ['Альбом', 'Studio Paint'],
    ['Мост Windows', 'Windows Bridge'],
    ['Агент', 'Agent'],
    ['Игры', 'Games'],
    ['Студия кода', 'Code Studio'],
  ];
  assert.equal(apps.length, 18);
  for (const [ru, en] of apps) {
    assert.equal(translateText(ru), en, `app ${ru}`);
  }
  assert.equal(translateText('  Проводник\n'), '  Files\n');
  assert.equal(translateText('\tСтудия кода '), '\tCode Studio ');
});

test('translateText translates designs, shell, settings, browser, games, IDE, notes, terminal, and telemetry', () => {
  setLang('en');
  const samples = [
    // Designs & shell
    ['Мозаика', 'Mosaic'],
    ['Контур', 'Kontur'],
    ['AstraSky', 'AstraSky'],
    ['Ясного неба над вашими делами.', 'Clear skies over your work.'],
    ['Ваше пространство', 'Your space'],
    ['Приложения, заметки, файлы…', 'Apps, notes, files…'],
    ['Центр управления', 'Control Center'],
    ['Не беспокоить', 'Do Not Disturb'],
    ['Ночной свет', 'Night Light'],
    ['Звездопад', 'Meteors'],
    ['Питание подключено', 'Power connected'],
    ['Свернуть остальные', 'Minimize others'],
    ['Спросить агента', 'Ask Agent'],
    // Settings
    ['Персонализация', 'Personalization'],
    ['Мозаика и Контур', 'Mosaic & Kontur'],
    ['Небо и материал', 'Sky & Material'],
    ['Язык системы', 'System language'],
    ['Специальные возможности', 'Accessibility'],
    ['У вас актуальная версия', 'You are up to date'],
    ['Доступно обновление', 'Update available'],
    // Browser
    ['Поиск в сети или введите адрес', 'Search the web or enter address'],
    ['Режим чтения', 'Reader mode'],
    ['Встроенный движок Karrenta · сайты открываются прямо в окне', 'Built-in Karrenta engine · sites open right in the window'],
    ['Википедия', 'Wikipedia'],
    // Games
    ['Змейка', 'Snake'],
    ['Тетрис', 'Tetris'],
    ['Сапёр', 'Minesweeper'],
    ['2048', '2048'],
    ['Новичок', 'Easy'],
    ['Любитель', 'Medium'],
    ['Профи', 'Expert'],
    ['Новая партия', 'New game'],
    // Code Studio IDE
    ['Структура', 'Outline'],
    ['Проблемы', 'Problems'],
    ['Нет проблем', 'No problems'],
    ['Готов к запуску', 'Ready to run'],
    ['Форматировать', 'Format'],
    // Notes 2.0 & Terminal 2.0
    ['Сплит', 'Split'],
    ['Поиск и замена', 'Find & replace'],
    ['Матрица', 'Emerald'],
    ['Янтарь', 'Amber'],
    ['Поиск по выводу…', 'Search output…'],
    // Telemetry & About
    ['Процессор', 'Processor'],
    ['Сервер Rust', 'Rust Server'],
    ['Журнал событий', 'Event Log'],
    ['Нативное ядро Rust', 'Native Rust engine'],
  ];
  for (const [ru, en] of samples) {
    assert.equal(translateText(ru), en, `term ${ru}`);
  }
});

test('translateText applies dynamic regex patterns accurately', () => {
  setLang('en');
  assert.equal(translateText('Здравствуйте, Антон'), 'Hello, Антон');
  assert.equal(translateText('Открыть Блокнот'), 'Open Notes');
  assert.equal(translateText('Открыть Студия кода'), 'Open Code Studio');
  assert.equal(translateText('Действия с отчёт.md'), 'Actions for отчёт.md');
  assert.equal(translateText('Закрыть вкладку GitHub'), 'Close tab GitHub');
  assert.equal(translateText('Добавить ярлык Игры на рабочий стол'), 'Add Games shortcut to desktop');
  assert.equal(translateText('Записей · 12'), 'Notes · 12');
  assert.equal(translateText('Осталось · 3'), 'Left · 3');
  assert.equal(translateText('Поиск: неон'), 'Search: неон');
  assert.equal(translateText('Найдено: 7'), 'Found: 7');
  assert.equal(translateText('Ищем «космос»…'), 'Searching “космос”…');
  assert.equal(translateText('Рекорд 1024'), 'Best 1024');
  assert.equal(translateText('Лучшее 01:42'), 'Best 01:42');
  assert.equal(translateText('4 встроенные игры · партий: 9'), '4 built-in games · played: 9');
  assert.equal(translateText('15 партий'), '15 games');
  assert.equal(translateText('25 мин'), '25 min');
  assert.equal(translateText('10 с'), '10 s');
  assert.equal(translateText('5 шт.'), '5 items');
  assert.equal(translateText('2 из 10'), '2 of 10');
  assert.equal(translateText('14 объектов в KNFS · 6 заметок'), '14 KNFS items · 6 notes');
  assert.equal(translateText('По запросу «abc» ничего не нашлось.'), 'No results found for “abc”.');
  assert.equal(translateText('Установлена актуальная версия 6.0.0.'), 'You are running the latest version (6.0.0).');
  assert.equal(translateText('8 файлов'), '8 files');
  assert.equal(translateText('120 строк'), '120 lines');
  assert.equal(translateText('42 слов'), '42 words');
  assert.equal(translateText('Браузер · 6.0'), 'Browser · 6.0');
  assert.equal(translateText('KarrentaOS 6.0 · Мозаика'), 'KarrentaOS 6.0 · Mosaic');
  assert.equal(translateText('KarrentaOS 6.0 · Контур'), 'KarrentaOS 6.0 · Kontur');
  assert.equal(translateText('12 яд.'), '12 cores');
  assert.equal(translateText('6 ядер · 12 потоков'), '6 cores · 12 threads');
  assert.equal(translateText('Поток 1'), 'Thread 1');
  assert.equal(translateText('Нагрузка по потокам CPU'), 'Per-Thread CPU Load');
  assert.equal(translateText('Обзор 6.0'), "What's New in 6.0");
  assert.equal(translateText('16,4 ГБ'), '16,4 GB');
  assert.equal(translateText('512 МБ'), '512 MB');
  assert.equal(translateText('14,2 КБ'), '14,2 KB');
  assert.equal(translateText('64 Б'), '64 B');
});

test('translateTree and installDomI18n degrade gracefully without DOM globals', () => {
  setLang('en');
  assert.doesNotThrow(() => translateTree(null));
  assert.equal(installDomI18n(null), null);
  setLang('ru');
});

test('translateTree respects skip tags/classes and translates text + safe attrs only', () => {
  setLang('en');
  const makeEl = (tag, cls = '', attrs = {}, children = []) => {
    const map = new Map(Object.entries(attrs));
    const el = {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      className: cls,
      value: tag === 'input' ? 'Проводник' : undefined,
      childNodes: children,
      getAttribute: k => map.get(k) ?? null,
      setAttribute: (k, v) => map.set(k, v),
      matches(sel) {
        return sel.split(',').some(s => {
          s = s.trim();
          if (s.startsWith('.')) return cls.split(/\s+/).includes(s.slice(1));
          if (s.startsWith('[') && s.endsWith(']')) return map.has(s.slice(1, -1));
          return s.toUpperCase() === el.tagName;
        });
      },
      closest(sel) {
        let cur = el;
        while (cur) {
          if (cur.matches?.(sel)) return cur;
          cur = cur.parentElement;
        }
        return null;
      },
    };
    for (const c of children) c.parentElement = el;
    return el;
  };
  const makeText = val => ({ nodeType: 3, nodeValue: val });

  const normalText = makeText('Проводник');
  const codeText = makeText('Настройки');
  const termText = makeText('Терминал');
  const inputEl = makeEl('input', '', { placeholder: 'Найти параметр', 'aria-label': 'Поиск настроек' });
  const root = makeEl('div', '', {}, [
    normalText,
    inputEl,
    makeEl('code', '', {}, [codeText]),
    makeEl('div', 'terminal-output', {}, [termText]),
  ]);

  translateTree(root);

  assert.equal(normalText.nodeValue, 'Files');
  assert.equal(inputEl.getAttribute('placeholder'), 'Find a setting');
  assert.equal(inputEl.getAttribute('aria-label'), 'Search settings');
  assert.equal(inputEl.value, 'Проводник'); // must never touch input.value
  assert.equal(codeText.nodeValue, 'Настройки');
  assert.equal(termText.nodeValue, 'Терминал');
  setLang('ru');
});

test('brandLogo, brandWordmark, BRAND_MARK_PATH, and favicon.svg emit valid Prism-K SVGs', () => {
  assert.equal(typeof BRAND_MARK_PATH, 'string');
  assert.ok(BRAND_MARK_PATH.startsWith('M') && BRAND_MARK_PATH.length > 80);

  const c1 = brandLogo(32, 'color');
  const c2 = brandLogo(48, 'color');
  assert.match(c1, /^<svg class="karrenta-logo karrenta-logo-color" width="32" height="32" viewBox="0 0 64 64"/);
  assert.match(c2, /^<svg class="karrenta-logo karrenta-logo-color" width="48" height="48" viewBox="0 0 64 64"/);
  assert.ok(c1.includes('#2563eb') && c1.includes('#4f46e5') && c1.includes('#06b6d4'));
  assert.ok(c1.includes('</svg>'));

  const id1 = c1.match(/linearGradient id="([^"]+)"/)?.[1];
  const id2 = c2.match(/linearGradient id="([^"]+)"/)?.[1];
  assert.ok(id1 && id2 && id1 !== id2, 'color logos must have unique gradient IDs');

  const mono = brandLogo(24, 'mono');
  assert.match(mono, /^<svg class="karrenta-logo karrenta-logo-mono" width="24" height="24" viewBox="0 0 64 64"/);
  assert.ok(mono.includes('currentColor'));
  assert.ok(!mono.includes('<linearGradient'));

  const wm = brandWordmark('hero-mark');
  assert.ok(wm.startsWith('<span class="karrenta-wordmark hero-mark">'));
  assert.ok(wm.includes('karrenta-logo-color'));
  assert.ok(wm.includes('<span>Karrenta<b>OS</b></span></span>'));

  const favicon = fs.readFileSync(new URL('../web/favicon.svg', import.meta.url), 'utf8');
  assert.ok(favicon.includes('viewBox="0 0 64 64"'));
  assert.ok(favicon.includes('#2563eb') && favicon.includes('#4f46e5') && favicon.includes('#06b6d4'));
});
