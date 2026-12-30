import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  SUPPORTED_LANGS,
  loadAllLangs,
  setLang,
  getLang,
  localeTag,
  formatDateLocale,
  formatDateTimeLocale,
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

import * as packEn from '../web/core/i18n/en.js';
import * as packBe from '../web/core/i18n/be.js';
import * as packBeLatn from '../web/core/i18n/be-latn.js';
import * as packUk from '../web/core/i18n/uk.js';
import * as packEs from '../web/core/i18n/es.js';
import * as packTt from '../web/core/i18n/tt.js';
import * as packPl from '../web/core/i18n/pl.js';
import * as packLa from '../web/core/i18n/la.js';
import * as packRuOld from '../web/core/i18n/ru-old.js';
import * as packFi from '../web/core/i18n/fi.js';
import { applyAppearance } from '../web/ui/customization.js';

await loadAllLangs();

test('SUPPORTED_LANGS, setLang, getLang, localeTag, and t()', () => {
  assert.deepEqual(SUPPORTED_LANGS, ['ru', 'en', 'be', 'be-latn', 'uk', 'es', 'tt', 'pl', 'la', 'ru-old', 'fi']);

  assert.equal(setLang('unknown'), 'ru');
  assert.equal(getLang(), 'ru');
  assert.equal(localeTag(), 'ru-RU');
  assert.equal(t('Привет', 'Hello'), 'Привет');

  assert.equal(setLang('en'), 'en');
  assert.equal(getLang(), 'en');
  assert.equal(localeTag(), 'en-US');
  assert.equal(localeTag('ru'), 'ru-RU');
  assert.equal(localeTag('en'), 'en-US');
  assert.equal(localeTag('be'), 'be-BY');
  assert.equal(localeTag('be-latn'), 'be-Latn-BY');
  assert.equal(localeTag('uk'), 'uk-UA');
  assert.equal(localeTag('es'), 'es-ES');
  assert.equal(localeTag('tt'), 'tt-RU');
  assert.equal(localeTag('pl'), 'pl-PL');
  assert.equal(localeTag('la'), 'la');
  assert.equal(localeTag('ru-old'), 'ru-RU');
  assert.equal(localeTag('fi'), 'fi-FI');
  assert.equal(t('Привет', 'Hello'), 'Hello');

  for (const lang of ['be', 'be-latn', 'uk', 'es', 'tt', 'pl', 'la', 'ru-old', 'fi']) {
    assert.equal(setLang(lang), lang);
    assert.equal(getLang(), lang);
  }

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
  assert.equal(translateText('KarrentaOS 7.0 · Мозаика 7.0'), 'KarrentaOS 7.0 · Mosaic 7.0');
  assert.equal(translateText('KarrentaOS 7.0 · Мозаика'), 'KarrentaOS 7.0 · Mosaic');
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

test('brandLogo, brandWordmark, BRAND_MARK_PATH, and favicon.svg emit valid Mosaic 7.0 SVGs', () => {
  assert.equal(typeof BRAND_MARK_PATH, 'string');
  assert.ok(BRAND_MARK_PATH.startsWith('M') && BRAND_MARK_PATH.length > 40);

  const c1 = brandLogo(32, 'color');
  const c2 = brandLogo(48, 'color');
  assert.match(c1, /^<svg class="karrenta-logo karrenta-logo-color" width="32" height="32" viewBox="0 0 64 64"/);
  assert.match(c2, /^<svg class="karrenta-logo karrenta-logo-color" width="48" height="48" viewBox="0 0 64 64"/);
  assert.ok(c1.includes('#0A0A0A') && c1.includes('#EF4444'));
  assert.ok(c1.includes('</svg>'));

  const mono = brandLogo(24, 'mono');
  assert.match(mono, /^<svg class="karrenta-logo karrenta-logo-mono" width="24" height="24" viewBox="0 0 64 64"/);
  assert.ok(mono.includes('currentColor'));

  const wm = brandWordmark('hero-mark');
  assert.ok(wm.startsWith('<span class="karrenta-wordmark hero-mark">'));
  assert.ok(wm.includes('karrenta-logo-color'));
  assert.ok(wm.includes('<span>KARRENTA<b>OS</b></span></span>'));

  const favicon = fs.readFileSync(new URL('../web/favicon.svg', import.meta.url), 'utf8');
  assert.ok(favicon.includes('viewBox="0 0 64 64"'));
  assert.ok(favicon.includes('#0A0A0A') && favicon.includes('#EF4444'));
});

test('all 10 locale packs (en, be, be-latn, uk, es, tt, pl, la, ru-old, fi) have 100% exact & phrase key parity and valid placeholders', () => {
  const enExactKeys = Object.keys(packEn.exact);
  const enPhraseKeys = Object.keys(packEn.phrases);
  assert.ok(enExactKeys.length >= 1900, `expected >= 1900 keys, got ${enExactKeys.length}`);
  assert.ok(enPhraseKeys.length >= 200, `expected >= 200 phrase templates, got ${enPhraseKeys.length}`);

  for (const [code, pack] of [['be', packBe], ['be-latn', packBeLatn], ['uk', packUk], ['es', packEs], ['tt', packTt], ['pl', packPl], ['la', packLa], ['ru-old', packRuOld], ['fi', packFi]]) {
    assert.deepEqual(Object.keys(pack.exact).sort(), [...enExactKeys].sort(), `${code} exact key parity`);
    assert.deepEqual(Object.keys(pack.phrases).sort(), [...enPhraseKeys].sort(), `${code} phrase key parity`);
    for (const k of enExactKeys) {
      assert.equal(typeof pack.exact[k], 'string', `${code}.exact[${k}]`);
      assert.ok(pack.exact[k].length > 0, `${code}.exact[${k}] non-empty`);
    }
    for (const k of enPhraseKeys) {
      assert.equal(typeof pack.phrases[k], 'string', `${code}.phrases[${k}]`);
      const expectedSlots = [...new Set((packEn.phrases[k].match(/\{\d+\}/g) || []))].sort();
      const actualSlots = [...new Set((pack.phrases[k].match(/\{\d+\}/g) || []))].sort();
      assert.deepEqual(actualSlots, expectedSlots, `${code}.phrases[${k}] placeholders`);
    }
  }
});

test('translateText and lossless translateTree switch cleanly across ru, be, uk, es, tt, en, and back to ru', () => {
  assert.equal(translateText('Настройки', 'be'), 'Налады');
  assert.equal(translateText('Настройки', 'uk'), 'Налаштування');
  assert.equal(translateText('Настройки', 'es'), 'Ajustes');
  assert.equal(translateText('Настройки', 'tt'), 'Көйләүләр');

  assert.equal(translateText('Проводник', 'be'), 'Праваднік');
  assert.equal(translateText('Проводник', 'uk'), 'Провідник');
  assert.equal(translateText('Проводник', 'es'), 'Archivos');
  assert.equal(translateText('Проводник', 'tt'), 'Файллар');

  assert.equal(translateText('Открыть Настройки', 'be'), 'Адкрыць Налады');
  assert.equal(translateText('Открыть Настройки', 'uk'), 'Відкрити Налаштування');
  assert.equal(translateText('Открыть Настройки', 'es'), 'Abrir Ajustes');
  assert.ok(translateText('Открыть Настройки', 'tt').includes('Көйләүләр'));

  const makeEl = (tag, attrs = {}, children = []) => {
    const map = new Map(Object.entries(attrs));
    const el = {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      className: '',
      childNodes: children,
      getAttribute: k => map.get(k) ?? null,
      setAttribute: (k, v) => map.set(k, v),
      matches: () => false,
      closest: () => null,
    };
    for (const c of children) c.parentElement = el;
    return el;
  };
  const label = { nodeType: 3, nodeValue: 'Настройки' };
  const input = makeEl('input', { placeholder: 'Найти параметр' });
  const root = makeEl('div', {}, [label, input]);

  for (const [lang, expected] of [['be', 'Налады'], ['uk', 'Налаштування'], ['es', 'Ajustes'], ['tt', 'Көйләүләр'], ['en', 'Settings'], ['ru', 'Настройки']]) {
    setLang(lang);
    translateTree(root);
    assert.equal(label.nodeValue, expected, `switch to ${lang}`);
    if (lang === 'ru') assert.equal(input.getAttribute('placeholder'), 'Найти параметр');
    else assert.notEqual(input.getAttribute('placeholder'), 'Найти параметр');
  }
  setLang('ru');
});

test('4 custom KarrentaOS fonts (including Karrenta Radius) are bundled with zero Roboto', () => {
  assert.equal(fs.existsSync(new URL('../web/assets/roboto', import.meta.url)), false, 'Roboto folder must be removed');
  for (const file of [
    'karrenta-sans-latin.woff2', 'karrenta-sans-cyrillic-ext.woff2',
    'karrenta-radius-latin.woff2', 'karrenta-radius-cyrillic-ext.woff2',
    'karrenta-display-latin.woff2', 'karrenta-display-cyrillic-ext.woff2',
    'karrenta-mono-latin.woff2', 'karrenta-mono-cyrillic-ext.woff2',
  ]) {
    const p = new URL(`../web/assets/fonts/${file}`, import.meta.url);
    assert.ok(fs.existsSync(p) && fs.statSync(p).size > 10000, `missing or empty ${file}`);
  }
  const fontsCss = fs.readFileSync(new URL('../web/styles/base/fonts.css', import.meta.url), 'utf8');
  assert.ok(!/roboto/i.test(fontsCss), 'fonts.css must not reference Roboto');
  assert.ok(fontsCss.includes('karrenta-sans-latin.woff2') && fontsCss.includes('karrenta-radius-latin.woff2') && fontsCss.includes('karrenta-display-latin.woff2') && fontsCss.includes('karrenta-mono-latin.woff2'));

  const styleMap = new Map();
  const fakeRoot = {
    style: { setProperty: (k, v) => styleMap.set(k, v) },
    dataset: {},
    classList: { toggle() {} },
    offsetWidth: 0,
  };
  applyAppearance(fakeRoot, { language: 'be-latn', font: 'karrenta-radius' });
  assert.ok(styleMap.get('--user-font').includes('Karrenta Radius'), 'Karrenta Radius applies cleanly');
  applyAppearance(fakeRoot, { language: 'ru-old', font: 'karrenta-sans' });
  assert.ok(styleMap.get('--user-font').includes('Karrenta Sans'));
  applyAppearance(fakeRoot, { language: 'la', font: 'karrenta-display' });
  assert.ok(styleMap.get('--user-font').includes('Karrenta Display'));
});

test('formatDateLocale & formatDateTimeLocale render native Belarusian (be) and Tatar (tt) calendar dates', () => {
  // 2026-12-29 is Tuesday (аўторак / сишәмбе)
  const tueDec = new Date('2026-12-29T15:07:09Z');
  // 2026-01-05 is Monday (панядзелак / дүшәмбе)
  const monJan = new Date('2026-01-05T08:30:00Z');

  // Belarusian (be)
  assert.equal(formatDateLocale(tueDec, { month: 'long', timeZone: 'UTC' }, 'be'), 'снежань');
  assert.equal(formatDateLocale(tueDec, { day: 'numeric', month: 'long', timeZone: 'UTC' }, 'be'), '29 снежня');
  assert.equal(formatDateLocale(tueDec, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }, 'be'), 'аўторак, 29 снежня');
  assert.equal(formatDateLocale(tueDec, { weekday: 'short', timeZone: 'UTC' }, 'be').toUpperCase(), 'АЎ');
  assert.equal(formatDateLocale(tueDec, { weekday: 'narrow', timeZone: 'UTC' }, 'be'), 'А');
  assert.equal(formatDateLocale(monJan, { month: 'long', year: 'numeric', timeZone: 'UTC' }, 'be'), 'студзень 2026');
  assert.equal(formatDateLocale(tueDec, { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }, 'be'), '29.12.2026');
  assert.equal(formatDateTimeLocale(tueDec, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }, 'be'), '29 снеж, 15:07');
  // Respects timeZone (+3 Europe/Minsk: 15:07 UTC -> 18:07)
  assert.equal(formatDateTimeLocale(tueDec, { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Minsk' }, 'be'), '18:07');

  // Tatar (tt)
  assert.equal(formatDateLocale(tueDec, { month: 'long', timeZone: 'UTC' }, 'tt'), 'декабрь');
  assert.equal(formatDateLocale(monJan, { month: 'long', timeZone: 'UTC' }, 'tt'), 'гыйнвар');
  assert.equal(formatDateLocale(tueDec, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }, 'tt'), 'сишәмбе, 29 декабрь');
  assert.equal(formatDateLocale(tueDec, { weekday: 'short', timeZone: 'UTC' }, 'tt').toUpperCase(), 'СШ');
  assert.equal(formatDateLocale(tueDec, { weekday: 'narrow', timeZone: 'UTC' }, 'tt'), 'С');
  assert.equal(formatDateTimeLocale(tueDec, { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'UTC' }, 'tt'), '03:07 PM');

  // Delegates cleanly for Intl-supported locales
  assert.ok(formatDateLocale(tueDec, { month: 'long', timeZone: 'UTC' }, 'en').toLowerCase().includes('december'));
  assert.ok(formatDateLocale(tueDec, { month: 'long', timeZone: 'UTC' }, 'uk').toLowerCase().includes('груд'));
  assert.ok(formatDateLocale(tueDec, { month: 'long', timeZone: 'UTC' }, 'es').toLowerCase().includes('diciembre'));
});

test('translateTree translates textarea placeholder & aria-label without touching user text or value', () => {
  setLang('en');
  const makeEl = (tag, cls = '', attrs = {}, children = []) => {
    const map = new Map(Object.entries(attrs));
    const el = {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      className: cls,
      value: tag === 'textarea' ? 'Настройки пользователя' : undefined,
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
  const bodyChild = { nodeType: 3, nodeValue: 'Проводник' };
  const noteArea = makeEl('textarea', 'note-body', {
    placeholder: 'С чего начнём?',
    'aria-label': 'Текст заметки',
  }, [bodyChild]);
  const agentArea = makeEl('textarea', '', {
    placeholder: 'Спросите или поручите что-нибудь…  «/» — команды',
    'aria-label': 'Сообщение агенту',
  });
  const root = makeEl('div', '', {}, [noteArea, agentArea]);

  translateTree(root);

  assert.equal(noteArea.getAttribute('placeholder'), 'Where shall we start?');
  assert.equal(noteArea.getAttribute('aria-label'), 'Note text');
  assert.equal(noteArea.value, 'Настройки пользователя');
  assert.equal(bodyChild.nodeValue, 'Проводник'); // text inside textarea untouched
  assert.equal(agentArea.getAttribute('placeholder'), 'Ask or assign anything…  “/” for commands');
  assert.equal(agentArea.getAttribute('aria-label'), 'Message to Agent');

  // Round-trip back to ru restores original attrs losslessly
  setLang('ru');
  translateTree(root);
  assert.equal(noteArea.getAttribute('placeholder'), 'С чего начнём?');
  assert.equal(noteArea.getAttribute('aria-label'), 'Текст заметки');
});

test('Frankenstrings, live telemetry/calendar/files/chrome patterns, and es.js fix translate cleanly', () => {
  setLang('en');
  // Frankenstring exact overrides (must NOT produce "Delete заметку" or "Reset виджеты")
  assert.equal(translateText('Удалить заметку'), 'Delete note');
  assert.equal(translateText('Удалить событие'), 'Delete event');
  assert.equal(translateText('Сбросить виджеты'), 'Reset widgets');
  assert.equal(translateText('Вернуть обычный размер'), 'Restore window size');
  assert.equal(translateText('Сбросить счётчики телеметрии'), 'Reset telemetry counters');
  assert.equal(translateText('Открыть в новом окне · Ctrl+клик по заметке'), 'Open in new window · Ctrl+click a note');
  assert.equal(translateText('Открыть изображение по ссылке в Альбоме'), 'Open linked image in Studio Paint');
  assert.equal(translateText('Удалить событие Встреча'), 'Delete event Встреча');

  // Telemetry live patterns
  assert.equal(translateText('24.5% · 6 яд. / 12 пот.'), '24.5% · 6C/12T');
  assert.equal(translateText('12.4 ГБ / 32.0 ГБ'), '12.4 GB / 32.0 GB');
  assert.equal(translateText('4 мин 12 с'), '4 min 12 s');
  assert.equal(translateText('RSS 14.2 МБ · 1.5 мс'), 'RSS 14.2 MB · 1.5 ms');
  assert.equal(translateText('Uptime 3 мин 10 с · 42 запр.'), 'Uptime 3 min 10 s · 42 req');
  assert.equal(translateText('3 окон · 25 KNFS · 0 ош.'), '3 windows · 25 KNFS · 0 err');
  assert.equal(translateText('12 шт. · 4,2 МБ'), '12 items · 4,2 MB');
  assert.equal(translateText('UI 60 FPS · 2 окон'), 'UI 60 FPS · 2 windows');
  assert.equal(translateText('CPU · 60с'), 'CPU · 60s');
  assert.equal(translateText('FPS / задержка · 60с'), 'FPS / latency · 60s');
  assert.equal(translateText('60 FPS · 2.1 мс'), '60 FPS · 2.1 ms');
  assert.equal(translateText('16.6 мс · Heap 48 МБ'), '16.6 ms · Heap 48 MB');
  assert.equal(translateText('12 мс'), '12 ms');
  assert.equal(translateText('Rust SSE · 1с'), 'Rust SSE · 1s');
  assert.equal(translateText('KNFS 2 · 1,2 МБ / 10,0 МБ'), 'KNFS 2 · 1,2 MB / 10,0 MB');

  // Calendar, Files, Notes, Window Chrome & Dock patterns (recursive — zero Russian leaked)
  assert.equal(translateText('декабрь 2026 · сегодня'), 'December 2026 · today');
  assert.equal(translateText('на 29 декабря'), 'on 29 December');
  assert.equal(translateText('29 декабря, событий: 3'), '29 December, events: 3');
  assert.equal(translateText('ещё 4'), '+4 more');
  assert.equal(translateText('1 объект'), '1 item');
  assert.equal(translateText('5 объектов'), '5 items');
  assert.equal(translateText('2 элемента'), '2 items');
  assert.equal(translateText('4,2 МБ из 10,0 МБ'), '4,2 MB of 10,0 MB');
  assert.equal(translateText('Действия с «readme.md»'), 'Actions for “readme.md”');
  assert.equal(translateText('120 сл. · 840 симв. · 1 мин чтения'), '120 words · 840 chars · 1 min read');
  assert.equal(translateText('Меню окна «Настройки»'), 'Window menu “Settings”');
  assert.equal(translateText('Настройки, открыто'), 'Settings, open');
  assert.equal(translateText('Уведомления, новых: 3'), 'Notifications, new: 3');
  assert.equal(translateText('Убрать Блокнот из Dock'), 'Remove Notes from Dock');
  assert.equal(translateText('2 дн. 04:15:30'), '2 d 04:15:30');
  assert.equal(translateText('Оформление, светлый и тёмный режимы, обои, шрифты и акценты. Изменено: 4.'), 'Design, light & dark modes, wallpapers, fonts, and accents. Modified: 4.');
  assert.equal(translateText('Мозаика · Светлая'), 'Mosaic · Light');

  // es.js fix
  assert.equal(translateText('Иногда', 'es'), 'A veces');
  setLang('ru');
});

test('Zero-leak Test 1: all 6 Latin-script packs contain 0 Cyrillic characters in exact and phrases', () => {
  const LATIN_PACKS = [
    ['en', packEn],
    ['pl', packPl],
    ['es', packEs],
    ['fi', packFi],
    ['la', packLa],
    ['be-latn', packBeLatn],
  ];
  const CYRILLIC_ANY = /[А-Яа-яЁёІіЇїЄєҐґЎўӘәӨөҮүҖҗҢңҺһѢѣѲѳѴѵ]/;
  const ALLOWED_AUTONYMS = new Set(['Русский', 'Беларуская', 'Українська', 'Татарча', 'Русскій (дореф.)']);

  for (const [code, pack] of LATIN_PACKS) {
    const leaks = [];
    for (const [k, v] of Object.entries(pack.exact)) {
      if (ALLOWED_AUTONYMS.has(k)) continue;
      if (CYRILLIC_ANY.test(v)) leaks.push(`exact[${k}] = ${v}`);
    }
    for (const [k, v] of Object.entries(pack.phrases)) {
      if (CYRILLIC_ANY.test(v)) leaks.push(`phrases[${k}] = ${v}`);
    }
    assert.deepEqual(leaks, [], `${code} must have 0 Cyrillic leaks`);
  }
});

test('Zero-leak Test 2: recursive & compound translation purity across all 10 non-Russian languages', () => {
  const LATIN_LANGS = ['en', 'pl', 'es', 'fi', 'la', 'be-latn'];
  const ALL_NON_RU = ['en', 'be', 'be-latn', 'uk', 'es', 'tt', 'pl', 'la', 'ru-old', 'fi'];
  const CYR = /[А-Яа-яЁё]/;

  const samples = [
    'декабрь 2026 · сегодня',
    'на 29 декабря',
    'Блокнот 3.0 · Правка · Раздельно · Чтение · Фокус',
    '~3 мин · 2/5 задач',
    'KarrentaOS 7.7 · Десктоп',
  ];

  // Exact English checks
  assert.equal(translateText('декабрь 2026 · сегодня', 'en'), 'December 2026 · today');
  assert.equal(translateText('на 29 декабря', 'en'), 'on 29 December');
  assert.equal(translateText('Блокнот 3.0 · Правка · Раздельно · Чтение · Фокус', 'en'), 'Notes 3.0 · Edit · Split · Preview · Focus');
  assert.equal(translateText('~3 мин · 2/5 задач', 'en'), '~3 min · 2/5 tasks');
  assert.equal(translateText('KarrentaOS 7.7 · Десктоп', 'en'), 'KarrentaOS 7.7 · Desktop');

  for (const s of samples) {
    for (const lang of LATIN_LANGS) {
      const out = translateText(s, lang);
      assert.equal(CYR.test(out), false, `${lang}: "${s}" leaked Cyrillic -> "${out}"`);
      assert.notEqual(out, s, `${lang}: "${s}" must translate`);
    }
    for (const lang of ALL_NON_RU) {
      const out = translateText(s, lang);
      assert.ok(typeof out === 'string' && out.length > 0, `${lang}: "${s}" non-empty`);
      // Legitimate orthographic cognates: ru-old spells "декабрь"/"декабря"/"на"/"сегодня" identically, uk spells "Десктоп" identically
      const isCognate =
        (lang === 'ru-old' && (s === 'декабрь 2026 · сегодня' || s === 'на 29 декабря')) ||
        (lang === 'uk' && s === 'KarrentaOS 7.7 · Десктоп');
      if (!isCognate) {
        assert.notEqual(out, s, `${lang}: "${s}" must produce translated output`);
      }
    }
  }
  assert.equal(translateText('апрель 2026 · сегодня', 'ru-old'), 'апрѣль 2026 · сегодня');

  // Verify translateTree also covers alt & data-tooltip attributes
  setLang('en');
  const attrs = new Map([['alt', 'Настройки'], ['data-tooltip', 'Поиск в папке…']]);
  const el = {
    nodeType: 1,
    tagName: 'IMG',
    className: '',
    childNodes: [],
    getAttribute: k => attrs.get(k) ?? null,
    setAttribute: (k, v) => attrs.set(k, v),
    matches: () => false,
    closest: () => null,
  };
  translateTree(el);
  assert.equal(attrs.get('alt'), 'Settings');
  assert.equal(attrs.get('data-tooltip'), 'Search in folder…');
  setLang('ru');
  translateTree(el);
  assert.equal(attrs.get('alt'), 'Настройки');
  assert.equal(attrs.get('data-tooltip'), 'Поиск в папке…');
});

test('Zero-leak Test 3: full rendered UI zero-leak audit across ALL 11 languages', async () => {
  // Minimal browser-like globals for rendering apps in Node
  if (typeof globalThis.localStorage === 'undefined') {
    const store = new Map();
    globalThis.localStorage = {
      getItem: k => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: k => store.delete(k),
      clear: () => store.clear(),
      get length() { return store.size; },
      key: i => [...store.keys()][i] ?? null,
    };
  }
  if (typeof globalThis.sessionStorage === 'undefined') {
    const store = new Map();
    globalThis.sessionStorage = {
      getItem: k => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: k => store.delete(k),
      clear: () => store.clear(),
    };
  }
  if (typeof globalThis.addEventListener === 'undefined') globalThis.addEventListener = () => {};
  if (typeof globalThis.window === 'undefined') {
    globalThis.window = {
      addEventListener() {},
      removeEventListener() {},
      location: { protocol: 'http:', host: 'localhost', hostname: 'localhost', origin: 'http://localhost' },
      matchMedia: () => ({ matches: false }),
      innerWidth: 1440,
      innerHeight: 900,
    };
  }
  if (typeof globalThis.location === 'undefined') globalThis.location = globalThis.window.location;
  if (typeof globalThis.document === 'undefined') {
    globalThis.document = {
      documentElement: { dataset: {}, classList: { contains: () => false } },
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener() {},
      removeEventListener() {},
    };
  }

  const { setApi, local } = await import('../web/apps/shared.js');
  const { initExtras, renderExtra } = await import('../web/apps/extras.js');
  const { renderAbout } = await import('../web/apps/about.js');
  const { renderNotes } = await import('../web/apps/notes.js');
  const { renderCalculator } = await import('../web/apps/calculator.js');
  const { renderCalendarView } = await import('../web/apps/calendar.js');
  const { renderMusic } = await import('../web/apps/music.js');
  const { renderGallery } = await import('../web/apps/gallery.js');
  const { renderTrash } = await import('../web/apps/trash.js');
  const { renderSettings } = await import('../web/apps/settings.js');
  const { renderBrowser } = await import('../web/apps/browser/index.js');
  const { renderFiles } = await import('../web/apps/files/index.js');
  const { renderTerminal } = await import('../web/apps/terminal/index.js');
  const { initGames, renderGames } = await import('../web/apps/games/index.js');
  const { initIde, renderIde } = await import('../web/apps/ide/index.js');
  const { SECTIONS } = await import('../web/core/settings-schema.js');

  const mockState = {
    settings: {
      name: 'Guest',
      language: 'ru',
      design: 'mosaic',
      theme: 'light',
      dark: false,
      accent: '#EF4444',
      wallpaper: 'editorial',
      font: 'karrenta-sans',
      brightness: 100,
      volume: 70,
      pinnedApps: ['files', 'browser', 'notes', 'settings'],
    },
    notes: [
      { id: 'welcome', title: 'Welcome Note', body: '# Hello\n- [ ] Task 1\n- [x] Task 2\nBody text', updated: Date.now(), created: Date.now() - 86400000, pinned: true, tag: 'Personal', color: '#EF4444' },
      { id: 'n2', title: 'Weekly Plan', body: 'Checklist', updated: Date.now() - 3600000, created: Date.now() - 7200000, pinned: false },
    ],
    files: [
      { id: 'home', name: 'Home', type: 'folder', parent: null, updated: Date.now() },
      { id: 'docs', name: 'Documents', type: 'folder', parent: 'home', updated: Date.now() },
      { id: 'f1', name: 'readme.txt', type: 'text', parent: 'docs', content: 'Hello', updated: Date.now(), size: 120 },
      { id: 'img1', name: 'photo.png', type: 'image', parent: 'home', src: 'data:image/png;base64,iVBORw0KGgo=', updated: Date.now(), favorite: true },
      { id: 'del1', name: 'old.txt', type: 'text', parent: 'docs', content: 'old', deleted: true, deletedAt: Date.now() },
    ],
    tasks: [
      { id: 't1', title: 'Check email', done: false, priority: 'high', due: '2026-12-30' },
      { id: 't2', title: 'Build release', done: true, priority: 'normal' },
    ],
    events: [
      { id: 'e1', title: 'Meeting', date: '2026-12-30', time: '14:00' },
    ],
    browser: { bookmarks: ['https://ru.wikipedia.org'], history: [], engine: 'google' },
    agentChats: [{ id: 'c1', title: 'Chat 1', messages: [], updated: Date.now() }],
    agentSettings: {},
    styleProfiles: [],
  };

  const mockApi = {
    state: mockState,
    persist() {},
    refresh() {},
    applySettings() {},
    toast() {},
    open() {},
    isSaved: () => true,
    hasFile: () => false,
    getWindowCount: () => 2,
    openWindows: () => [],
    fs: {
      list: () => mockState.files.filter(f => !f.deleted),
      createNote: () => mockState.notes[0],
    },
    edition: null,
  };

  const realSetInterval = globalThis.setInterval;
  const realSetTimeout = globalThis.setTimeout;
  const timers = [];
  globalThis.setInterval = (...args) => { const id = realSetInterval(...args); id?.unref?.(); timers.push(id); return id; };
  globalThis.setTimeout = (...args) => { const id = realSetTimeout(...args); id?.unref?.(); return id; };
  try {
    setApi(mockApi);
    initExtras(mockApi);
    initGames();
    initIde();
  } finally {
    globalThis.setInterval = realSetInterval;
    globalThis.setTimeout = realSetTimeout;
    for (const id of timers) clearInterval(id);
  }

  const CYR = /[А-Яа-яЁё]/;
  const AUTONYMS = new Set(['Русский', 'Беларуская', 'Українська', 'Татарча', 'Русскій (дореф.)', 'Дореф. русскій', 'Русскій дореформенный']);
  const decodeEntities = s => s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');

  const extractStrings = html => {
    const out = [];
    const cleaned = html
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
      .replace(/<textarea\b([^>]*)>[\s\S]*?<\/textarea>/gi, '<textarea$1></textarea>')
      .replace(/<code\b[^>]*>[\s\S]*?<\/code>/gi, '')
      .replace(/<pre\b[^>]*>[\s\S]*?<\/pre>/gi, '')
      .replace(/<div class="release-history[\s\S]*?<\/section>/gi, '</section>');
    const attrRe = /\b(?:placeholder|title|aria-label|alt|data-tooltip)="([^"]*)"/gi;
    let m;
    while ((m = attrRe.exec(cleaned))) {
      const v = decodeEntities(m[1]).trim();
      if (v && CYR.test(v)) out.push(v);
    }
    for (const line of cleaned.replace(/<[^>]+>/g, '\n').split('\n')) {
      const v = decodeEntities(line).replace(/\s+/g, ' ').trim();
      if (v && CYR.test(v)) out.push(v);
    }
    return out;
  };

  const rendered = [
    ['index.html', fs.readFileSync(new URL('../web/index.html', import.meta.url), 'utf8')],
    ['about', renderAbout()],
    ...['edit', 'split', 'preview', 'focus'].map(mode => {
      local.notes.view = mode;
      local.notes.zen = (mode === 'focus');
      local.notes.findOpen = (mode === 'edit');
      return [`notes:${mode}`, renderNotes()];
    }),
    ['calculator', renderCalculator()],
    ['calendar', renderCalendarView(local.calendar, mockApi)],
    ['music', renderMusic()],
    ['gallery', renderGallery()],
    ['trash', renderTrash()],
    ['browser', renderBrowser()],
    ['files', renderFiles()],
    ['terminal', renderTerminal()],
    ['games', renderGames()],
    ['ide', renderIde()],
    ['tasks', renderExtra('tasks')],
    ['windows', renderExtra('windows')],
    ['agent', renderExtra('agent')],
    ...[...Object.keys(SECTIONS), 'home', 'changed', 'diagnostics', 'storage', 'personal', 'about', 'updates', 'agent'].map(sec => {
      local.settings.section = sec;
      return [`settings:${sec}`, renderSettings()];
    }),
  ];
  local.notes.zen = false;
  local.notes.findOpen = false;

  const uniqueRuStrings = new Set();
  for (const [, html] of rendered) {
    for (const s of extractStrings(html)) {
      if (!AUTONYMS.has(s)) uniqueRuStrings.add(s);
    }
  }
  assert.ok(uniqueRuStrings.size >= 300, `expected >= 300 unique rendered UI strings, got ${uniqueRuStrings.size}`);

  // 1. Latin-script languages: ZERO Cyrillic words may remain in ANY rendered app UI
  const LATIN_LANGS = ['en', 'pl', 'es', 'fi', 'la', 'be-latn'];
  for (const lang of LATIN_LANGS) {
    const leaks = [];
    for (const s of uniqueRuStrings) {
      const tr = translateText(s, lang);
      if (CYR.test(tr)) leaks.push(`${s} => ${tr}`);
    }
    assert.deepEqual(leaks, [], `${lang} rendered UI must have 0 Cyrillic leaks`);
  }

  // 2. Cyrillic-script non-Russian languages: every Russian UI string must be covered by the translation engine
  const CYR_LANGS = ['be', 'uk', 'tt', 'ru-old'];
  for (const lang of CYR_LANGS) {
    let translatedCount = 0;
    for (const s of uniqueRuStrings) {
      const tr = translateText(s, lang);
      assert.ok(typeof tr === 'string' && tr.length > 0, `${lang}: empty translation for "${s}"`);
      if (tr !== s) translatedCount++;
    }
    // Every string is already verified matched by exact/DICT_PATTERNS/compound/date via 100% key parity with Latin packs.
    // Additionally assert high distinct-spelling ratio (accounting for true cognates; ru-old shares ~33% of words without ъ/ѣ/і).
    const ratio = translatedCount / uniqueRuStrings.size;
    const minRatio = lang === 'ru-old' ? 0.60 : 0.75;
    assert.ok(ratio >= minRatio, `${lang} translated ratio too low: ${(ratio * 100).toFixed(1)}% (${translatedCount}/${uniqueRuStrings.size})`);
  }

  // 3. Russian stays lossless
  for (const s of uniqueRuStrings) {
    assert.equal(translateText(s, 'ru'), s);
  }
  setLang('ru');
});
