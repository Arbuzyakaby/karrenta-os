// Музей KarrentaOS — интерактивный выставочный комплекс истории системы.
// Пересобран с нуля для всех четырёх дизайн-языков: Мозаика, Контур, AstraSky и Heritage.
import { api } from '../apps/shared.js';
import { release } from '../core/release.js';
import { esc, icon } from '../ui/icons.js';
import { WALLPAPERS } from '../core/settings-schema.js';
import {
  btn,
  open,
  select,
  chip,
  stat,
  age,
  imageUrl,
  orbitSrc,
  palettes,
  setAppearance,
  db,
  save,
} from './common.js';

const HALLS = [
  ['home', 'Выставка', 'spark', 'Главный зал'],
  ['dna', 'Эволюция', 'clock', '7 поколений'],
  ['compare', 'Сравнение', 'layout', 'Тогда и сейчас'],
  ['demo', 'Стенды 1.0 / 2.0', 'play', 'Живые сборки'],
  ['collection', 'Коллекция', 'palette', 'Орбиты и акценты'],
  ['puzzle', 'Экспонат', 'grid', 'Пазл эмблемы'],
];

const EPOCHS = [
  {
    id: 1,
    tag: '1.0',
    title: 'Sand Blasted Glass',
    date: '28 окт 2026',
    apps: '8 приложений',
    material: 'Матовое зернистое стекло',
    breakthrough: 'Первый рабочий стол, окна и верхняя панель',
    quote: 'С этого всё началось: тихое пространство в браузере без лишнего шума.',
  },
  {
    id: 2,
    tag: '2.0',
    title: 'Три стола и Альбом',
    date: '29 окт 2026',
    apps: '12 приложений',
    material: 'Стекло + расширенные темы',
    breakthrough: 'Три рабочих стола, Мост Windows, Планы и Фокус',
    quote: 'Система превратилась из эксперимента в полноценную рабочую среду.',
  },
  {
    id: 3,
    tag: '3.0',
    title: 'Эпоха KNFS',
    date: '29 окт 2026',
    apps: '14 приложений',
    material: 'Единые панели и карточки',
    breakthrough: 'Общая файловая система KNFS, виджеты и ИИ-агент',
    quote: 'Приложения, Терминал и Агент впервые заговорили на языке общих файлов.',
  },
  {
    id: 4,
    tag: '4.0',
    title: 'Новый Dock и Капля',
    date: '2 ноя 2026',
    apps: '15 приложений',
    material: 'Рельеф, вода и свет',
    breakthrough: 'Без верхней панели — трей Dock, капля в углу и привязка четвертей',
    quote: 'Весь экран освободился под работу, а управление переехало к краям.',
  },
  {
    id: 5,
    tag: '5.0',
    title: 'AstraSky',
    date: '20 ноя 2026',
    apps: '16 приложений',
    material: 'Эфирное небесное стекло',
    breakthrough: 'Проводник Windows 11, Альбом 2.0, Калькулятор 2.0 и сервер на Rust',
    quote: 'Небо вместо воды, 120 авторских иконок и переход ядра на нативный Rust.',
  },
  {
    id: 6,
    tag: '6.0',
    title: 'Мозаика и Контур',
    date: '27 дек 2026',
    apps: '18 приложений',
    material: 'Мозаика + Material 3 Expressive',
    breakthrough: 'Студия кода (IDE), встроенный Браузер, Игры, RU/EN и Prism-K',
    quote: 'Два новых языка дизайна, переписанные с нуля приложения и телеметрия.',
  },
  {
    id: 7,
    tag: '26.12',
    title: 'Юбилейный выпуск',
    date: '28 дек 2026',
    apps: '30 приложений',
    material: 'Мозаика, Контур и AstraSky',
    breakthrough: 'KNFS 2, 168 новых виджетов, Полка, Пространства, Машина времени и GPU-плавность',
    quote: 'Два месяца истории, собранные в одну целостную систему нового уровня.',
  },
];

const METALS = [
  ['Золото', '#ad7627'],
  ['Серебро', '#6a7f96'],
  ['Перламутр', '#a16bab'],
  ['Изумруд', '#1f5c54'],
  ['Кобальт', '#155acb'],
];

const DEMO_NOTES = {
  1: {
    label: 'KarrentaOS 1.0 · Sand Blasted Glass',
    date: '28 октября 2026',
    tip: 'Попробуйте классическую верхнюю панель, первые 8 приложений и матовое стекло.',
  },
  2: {
    label: 'KarrentaOS 2.0 · Три рабочих стола',
    date: '29 октября 2026',
    tip: 'Проверьте переключатель трёх рабочих столов, привязку окон, Фокус и первый Альбом.',
  },
};

const releases = release.history;
let tab = 'home',
  current = 0,
  left = 1,
  right = 6,
  comparePos = 50,
  demo = 1,
  demoKey = 0,
  selected = -1,
  moves = 0,
  puzzleHint = false;
const puzzle = [4, 6, 3, 7, 0, 1, 8, 2, 5];

export function setComparePos(val) {
  const n = Number(val);
  if (Number.isFinite(n)) comparePos = Math.max(0, Math.min(100, Math.round(n * 10) / 10));
  return comparePos;
}

export function museumPage(page) {
  if (HALLS.some(([id]) => id === page)) tab = page;
}

const previewImg = (i, cls = '') =>
  `<img class="${cls}" src="${imageUrl(i)}" alt="KarrentaOS ${i}.0" loading="lazy">`;
const epochById = (i) => EPOCHS[Math.max(0, Math.min(EPOCHS.length - 1, i - 1))];
const releaseShort = release.label.replace(/\.0$/, '');
const releaseBadge = (r) => (r.version.startsWith('26.12') ? '26.12' : r.version);
const epochPicForRelease = (r) => {
  const [maj, min = 0] = r.version.split('.').map(Number);
  return maj > 6 || (maj === 6 && min >= 2) ? 7 : Math.max(1, maj);
};

export function museum() {
  const activeHall = HALLS.find(([id]) => id === tab) || HALLS[0];
  return `<div class="an-m-shell" data-hall="${tab}">
    <aside class="an-m-rail" aria-label="Залы Музея">
      <div class="an-m-brand">
        <img width="34" height="34" src="./favicon.svg" alt="">
        <div><b>Музей KOS</b><small>28.10 — 28.12.2026</small></div>
      </div>
      <nav class="an-m-nav" role="tablist">
        ${HALLS.map(
          ([id, name, glyph, sub]) =>
            `<button type="button" class="an-m-nav-btn ${tab === id ? 'is-active' : ''}" role="tab" aria-selected="${tab === id}" data-an="page" data-value="${id}">
              <span class="an-m-nav-ico">${icon(glyph)}</span>
              <span class="an-m-nav-txt"><b>${esc(name)}</b><small>${esc(sub)}</small></span>
            </button>`,
        ).join('')}
      </nav>
      <div class="an-m-rail-foot">
        <span class="an-m-rail-kicker">В эфире с 1.0</span>
        <time class="an-m-clock" data-age>${age()}</time>
      </div>
    </aside>
    <main class="an-m-stage" data-view="${tab}" aria-label="${esc(activeHall[1])}">
      ${renderHall()}
    </main>
  </div>`;
}

function renderHall() {
  if (tab === 'home') return hallHome();
  if (tab === 'dna') return hallDna();
  if (tab === 'compare') return hallCompare();
  if (tab === 'demo') return hallDemo();
  if (tab === 'collection') return hallCollection();
  return hallPuzzle();
}

function hallHome() {
  const latest = releases[0];
  return `<header class="an-m-hero" style="background-image:url('${orbitSrc()}')">
      <div class="an-m-hero-grid">
        <div class="an-m-hero-copy">
          <div class="an-flex">
            ${chip(`Юбилейная выставка · ${releaseShort}`, 'hero')}
            <time class="an-age-pill" data-age>${age()}</time>
          </div>
          <h1>Два месяца.<br>Семь поколений.</h1>
          <p>От восьми окон из матового стекла до трёх дизайн-языков, 30 приложений, KNFS 2 и живых виджетов. Исследуйте эпохи, запускайте 1.0 и 2.0 прямо здесь и примеряйте любой стиль истории.</p>
          <div class="an-flex">
            ${btn('page', 'Лента эволюции', 'dna', false, { glyph: 'clock', variant: 'primary' })}
            ${btn('page', 'Запустить 1.0', 'demo', false, { glyph: 'play' })}
            ${btn('page', 'Сравнить экраны', 'compare', false, { glyph: 'layout' })}
          </div>
        </div>
        <div class="an-m-emblem-card">
          <div class="an-m-emblem-pair">
            <figure><img src="./assets/museum/1.svg" alt="Эмблема 1.0"><figcaption>1.0 · SBG</figcaption></figure>
            <span class="an-m-arrow">${icon('arrowRight')}</span>
            <figure><img src="./favicon.svg" alt="Эмблема Prism-K"><figcaption>${esc(releaseShort)} · Prism-K</figcaption></figure>
          </div>
          <small>Эволюция символа KarrentaOS</small>
        </div>
      </div>
    </header>

    <section class="an-stats an-m-metrics" aria-label="Ключевые цифры">
      ${stat('Эпох дизайна', '7', `выпусков: ${releases.length}`, 'layers')}
      ${stat('Приложений', '30', 'было 8 в версии 1.0', 'apps')}
      ${stat('Виджетов', '168', '14 × 3 размера × 4 темы', 'grid')}
      ${stat('Хранилище', 'KNFS 2', 'квота 10 МБ, теги и ссылки', 'data')}
    </section>

    <section class="an-box">
      <div class="an-box-head">
        <h2>${icon('layers')} Галерея поколений</h2>
        <span class="an-sub">Нажмите на любую эпоху, чтобы открыть её в зале эволюции</span>
      </div>
      <div class="an-m-era-grid">
        ${EPOCHS.map(
          (e) => `<button type="button" class="an-m-era-card" data-an="epoch" data-value="${e.id}">
            <div class="an-m-era-media">
              ${e.id === 7 ? `<img src="${orbitSrc()}" alt="KarrentaOS ${esc(releaseShort)}">` : previewImg(e.id)}
              <span class="an-m-era-tag">${esc(e.tag)}</span>
            </div>
            <div class="an-m-era-info">
              <b>${esc(e.title)}</b>
              <small>${esc(e.date)} · ${esc(e.apps)}</small>
            </div>
          </button>`,
        ).join('')}
      </div>
    </section>

    <div class="an-grid-2">
      <section class="an-box">
        <div class="an-box-head"><h2>${icon('sparkles')} Главные залы и инструменты</h2></div>
        <div class="an-quick-grid">
          ${open('shelf', 'Полка (Alt+S)')}
          ${open('studio', 'Студия тем')}
          ${open('spaces', 'Пространства')}
          ${open('timeline', 'Машина времени')}
          ${open('moments', 'Моменты')}
          ${open('files', 'Проводник KNFS 2')}
        </div>
      </section>
      <section class="an-box">
        <div class="an-box-head"><h2>${icon('spark')} В выпуске KarrentaOS ${esc(releaseShort)}</h2>${chip(latest.date)}</div>
        <ul class="an-changelog">${latest.changes.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
      </section>
    </div>`;
}

function hallDna() {
  const r = releases[current] || releases[0];
  const pic = epochPicForRelease(r);
  const era = epochById(pic);
  const hasPrev = current < releases.length - 1;
  const hasNext = current > 0;
  return `<header class="an-m-hall-head">
      <div><h1>KarrentaOS DNA</h1><p class="an-sub">Полная хронология всех ${releases.length} релизов — от 1.0.0 до ${esc(releaseShort)}</p></div>
      <div class="an-flex">
        ${btn('stepRelease', '← Старше', '1', false, { title: 'Предыдущий выпуск' })}
        ${select(
          'Выпуск',
          releases.map((rel, i) => [i, `${releaseBadge(rel)} · ${rel.date}`]),
          current,
        )}
        ${btn('stepRelease', 'Новее →', '-1', false, { title: 'Более новый выпуск' })}
      </div>
    </header>

    <div class="an-m-timeline-strip" role="list">
      ${EPOCHS.map(
        (e) => `<button type="button" class="an-m-era-pill ${pic === e.id ? 'is-active' : ''}" data-an="epoch" data-value="${e.id}" aria-pressed="${pic === e.id}">
          <b>${esc(e.tag)}</b><span>${esc(e.title)}</span>
        </button>`,
      ).join('')}
    </div>

    <div class="an-m-dna-grid">
      <section class="an-box an-m-dna-visual">
        <div class="an-m-frame">
          ${pic === 7 ? `<img src="${orbitSrc()}" alt="KarrentaOS ${esc(releaseShort)}">` : previewImg(pic)}
          <span class="an-m-era-tag">${esc(era.tag)} · ${esc(era.date)}</span>
        </div>
        <blockquote class="an-m-quote">«${esc(era.quote)}»</blockquote>
        <dl class="an-m-facts">
          <div><dt>Материал</dt><dd>${esc(era.material)}</dd></div>
          <div><dt>Масштаб</dt><dd>${esc(era.apps)}</dd></div>
          <div><dt>Прорыв</dt><dd>${esc(era.breakthrough)}</dd></div>
        </dl>
        <div class="an-flex">
          ${btn('look', 'Применить стиль эпохи', pic, false, { glyph: 'palette', variant: 'primary' })}
          ${pic <= 2 ? btn('demo', `Запустить ${pic}.0`, pic, false, { glyph: 'play' }) : ''}
          ${pic <= 6 ? btn('compareWith', 'Сравнить с 6.0', `${pic}-6`, false, { glyph: 'layout' }) : ''}
        </div>
      </section>

      <section class="an-box an-m-dna-notes">
        <div class="an-box-head">
          <h2>Выпуск ${esc(releaseBadge(r))}</h2>
          <div class="an-flex">${chip(r.date, 'accent')}${chip(`${current + 1} из ${releases.length}`)}</div>
        </div>
        <ul class="an-changelog">${r.changes.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
        <div class="an-line an-m-dna-pager">
          ${hasPrev ? btn('stepRelease', '← К предыдущему выпуску', '1') : '<span></span>'}
          ${hasNext ? btn('stepRelease', 'К следующему выпуску →', '-1') : '<span></span>'}
        </div>
      </section>
    </div>`;
}

function hallCompare() {
  const eraL = epochById(left);
  const eraR = epochById(right);
  const opts = EPOCHS.slice(0, 6).map((e) => [e.id, `${e.tag} · ${e.title}`]);
  const presets = [
    ['1-6', '1.0 vs 6.0'],
    ['1-5', '1.0 vs 5.0'],
    ['2-4', '2.0 vs 4.0'],
    ['3-6', '3.0 vs 6.0'],
  ];
  return `<header class="an-m-hall-head">
      <div><h1>Тогда и сейчас</h1><p class="an-sub">Потяните шторку влево или вправо, чтобы сравнить любые два поколения рабочего стола</p></div>
      <div class="an-flex">
        ${presets.map(([val, lbl]) => btn('pair', lbl, val, `${left}-${right}` === val)).join('')}
      </div>
    </header>

    <section class="an-box">
      <div class="an-line">
        <div class="an-flex">
          <label class="an-inline-field"><span>Слева</span>${select('Слева', opts, left)}</label>
          ${btn('swapCompare', '', '', false, { glyph: 'swap', ariaLabel: 'Поменять местами', title: 'Поменять местами' })}
          <label class="an-inline-field"><span>Справа</span>${select('Справа', opts, right)}</label>
        </div>
        <div class="an-flex">
          ${btn('look', `Применить ${eraL.tag}`, left, false, { glyph: 'palette' })}
          ${btn('look', `Применить ${eraR.tag}`, right, false, { glyph: 'palette', variant: 'primary' })}
        </div>
      </div>

      <div class="an-compare an-m-compare" style="--pos:${comparePos}%">
        ${previewImg(right, 'an-compare-img an-compare-right')}
        ${previewImg(left, 'an-compare-img an-compare-left')}
        <span class="an-compare-badge left">${esc(eraL.tag)} · ${esc(eraL.title)}</span>
        <span class="an-compare-badge right">${esc(eraR.tag)} · ${esc(eraR.title)}</span>
        <i aria-hidden="true"></i>
        <input aria-label="Разделитель сравнения" type="range" min="0" max="100" step="0.5" value="${comparePos}">
      </div>

      <div class="an-grid-2 an-m-compare-specs">
        <article class="an-m-spec-card">
          <div class="an-flex">${chip(eraL.tag, 'accent')}<b>${esc(eraL.title)}</b></div>
          <small>${esc(eraL.material)} · ${esc(eraL.apps)}</small>
          <p>${esc(eraL.breakthrough)}</p>
        </article>
        <article class="an-m-spec-card">
          <div class="an-flex">${chip(eraR.tag, 'accent')}<b>${esc(eraR.title)}</b></div>
          <small>${esc(eraR.material)} · ${esc(eraR.apps)}</small>
          <p>${esc(eraR.breakthrough)}</p>
        </article>
      </div>
    </section>`;
}

function hallDemo() {
  const info = DEMO_NOTES[demo] || DEMO_NOTES[1];
  return `<div class="an-m-demo-wrap">
      <div class="an-toolbar an-line">
        <div class="an-flex">
          ${btn('demo', 'Стенд 1.0 · SBG', 1, demo === 1, { glyph: 'play' })}
          ${btn('demo', 'Стенд 2.0 · Три стола', 2, demo === 2, { glyph: 'play' })}
          ${btn('reloadDemo', 'Перезапустить', '', false, { glyph: 'refresh' })}
        </div>
        <span class="an-chip">${icon('shield')}<span>Изолированная песочница · сеть отключена</span></span>
      </div>
      <div class="an-m-monitor">
        <div class="an-m-monitor-bar">
          <span class="an-m-dots"><i></i><i></i><i></i></span>
          <b>${esc(info.label)}</b>
          <small>${esc(info.date)} — ${esc(info.tip)}</small>
        </div>
        <iframe title="Демонстрация KarrentaOS ${demo}.0" class="an-demo" sandbox="allow-scripts" src="./assets/museum/${demo}.html?r=${demoKey}"></iframe>
      </div>
    </div>`;
}

function hallCollection() {
  const s = api.state.settings;
  const walls = WALLPAPERS.filter(([id]) => id.startsWith('orbit') || id === 'glass26');
  return `<header class="an-m-hall-head">
      <div><h1>Коллекция Anniversary</h1><p class="an-sub">Металлические акценты, юбилейные эмблемы и 13 обоев</p></div>
      <div class="an-flex">
        ${btn('celebrate', db().festive ? 'Выключить праздник' : 'Юбилейный режим', '', !!db().festive, { glyph: 'spark', variant: 'primary' })}
        ${open('studio', 'Студия тем')}
      </div>
    </header>

    <section class="an-box">
      <div class="an-emblem-bar">
        <div class="an-emblem-pair">
          <img width="46" height="46" src="./assets/museum/1.svg" alt="Первая эмблема">
          <div><b>Sand Blasted Glass</b><small>Первая эмблема · 28.10.2026</small></div>
          ${icon('arrowRight')}
          <img width="46" height="46" src="./favicon.svg" alt="Современная эмблема">
          <div><b>Prism-K</b><small>Современная эмблема · ${esc(releaseShort)}</small></div>
        </div>
        <div class="an-flex">
          ${METALS.map(
            ([label, hex], i) =>
              `<button type="button" class="an-btn an-metal-btn" data-an="metal" data-value="${i}" aria-pressed="${s.accent === hex}"><i class="an-dot" style="background:${hex}"></i><span>${label}</span></button>`,
          ).join('')}
        </div>
      </div>
    </section>

    <div class="an-shots an-shots-3">
      ${walls
        .map(([id, name]) => {
          const active = s.wallpaper === id;
          const idx = id.startsWith('orbit') ? +id.slice(5) : -1;
          const dots =
            idx >= 0 && palettes[idx]
              ? `<span class="an-m-dots-row">${palettes[idx].map((c) => `<i style="background:${c}"></i>`).join('')}</span>`
              : `<span class="an-m-dots-row"><i style="background:#d9e8e3"></i><i style="background:#6d948c"></i><i style="background:#215d55"></i></span>`;
          return `<button type="button" class="an-shot-card ${active ? 'is-active' : ''}" data-an="wall" data-value="${id}">
            <img alt="" src="${id === 'glass26' ? './assets/museum/glass.webp' : orbitSrc(idx)}" loading="lazy">
            <span class="an-shot-meta">
              <span><b>${esc(name)}</b>${dots}</span>
              ${active ? chip('Активно', 'accent') : '<small>Применить</small>'}
            </span>
          </button>`;
        })
        .join('')}
    </div>`;
}

function hallPuzzle() {
  const won = puzzle.every((v, i) => v === i);
  const solvedCount = puzzle.filter((v, i) => v === i).length;
  const pct = Math.round((solvedCount / 9) * 100);
  return `<header class="an-m-hall-head">
      <div><h1>${won ? 'Эмблема собрана!' : 'Интерактивный экспонат'}</h1><p class="an-sub">Соберите эмблему KarrentaOS, меняя две плитки местами, чтобы открыть секретный классический режим</p></div>
      <div class="an-flex">
        ${btn('hint', puzzleHint ? 'Скрыть номера' : 'Подсказка', '', puzzleHint, { glyph: 'eye' })}
        ${btn('shuffle', 'Перемешать', '', false, { glyph: 'refresh' })}
      </div>
    </header>

    <div class="an-m-puzzle-layout">
      <section class="an-box an-m-puzzle-stage">
        <div class="an-line">
          <span>Собрано: <b>${solvedCount} / 9</b> (${pct}%)</span>
          ${chip(`Ходов: ${moves}`, won ? 'ok' : 'accent')}
        </div>
        <div class="an-m-progress"><i style="width:${pct}%"></i></div>
        <div class="an-puzzle ${puzzleHint ? 'with-hint' : ''}">
          ${puzzle
            .map(
              (v, i) =>
                `<button type="button" aria-label="Плитка ${i + 1}" aria-pressed="${selected === i}" class="${v === i ? 'is-right' : ''}" data-an="swap" data-value="${i}" style="background-position:${(v % 3) * 50}% ${Math.floor(v / 3) * 50}%">${puzzleHint ? `<span>${v + 1}</span>` : ''}</button>`,
            )
            .join('')}
        </div>
      </section>

      <aside class="an-box an-m-puzzle-side">
        <h3>Образец</h3>
        <img class="an-m-puzzle-ref" src="./favicon.svg" alt="Образец эмблемы KarrentaOS">
        ${
          won
            ? `<div class="an-m-reward"><b>Награда открыта!</b><p class="an-sub">Секретный режим «Классика 1.0» возвращает оригинальную эмблему 1.0 и тёплый сепия-оттенок значков.</p>${btn('look', 'Применить секретную классику', 0, false, { glyph: 'sparkles', variant: 'primary' })}</div>`
            : `<p class="an-sub">Нажмите на первую плитку, затем на вторую — они поменяются местами. Плитки на правильном месте подсвечиваются зелёной рамкой.</p>`
        }
      </aside>
    </div>`;
}

export function museumChange(el) {
  if (el.name === 'Выпуск') current = +el.value;
  else if (el.name === 'Слева') left = +el.value;
  else if (el.name === 'Справа') right = +el.value;
  else return;
  api.refresh('museum');
}

export function museumAction(action, v) {
  if (action === 'page') museumPage(v);
  if (action === 'stepRelease') {
    current = Math.max(0, Math.min(releases.length - 1, current + Number(v)));
  }
  if (action === 'pair' || action === 'compareWith') {
    const [a, b] = String(v).split('-').map(Number);
    if (a && b) {
      left = a;
      right = b;
      tab = 'compare';
    }
  }
  if (action === 'swapCompare') {
    [left, right] = [right, left];
  }
  if (action === 'epoch') {
    current = releases.findIndex((x) => epochPicForRelease(x) === +v);
    if (current < 0) current = 0;
    tab = 'dna';
  }
  if (action === 'demo') {
    demo = +v;
    tab = 'demo';
  }
  if (action === 'reloadDemo') {
    demoKey++;
    tab = 'demo';
  }
  if (action === 'metal') {
    const item = METALS[+v];
    if (item) setAppearance({ accent: item[1] });
  }
  if (action === 'celebrate') {
    db().festive = !db().festive;
    api.applySettings();
  }
  if (action === 'look') {
    const [design, wallpaper, accent] = [
      ['heritage', 'glass26', '#60867e'],
      ['heritage', 'glass26', '#557878'],
      ['heritage', 'sand', '#406e69'],
      ['astrasky', 'sand', '#526d77'],
      ['astrasky', 'cirrus', '#235ebe'],
      ['astrasky', 'dawn', '#426ad1'],
      ['mosaic', 'native', '#155acb'],
      ['mosaic', 'orbit0', '#465bea'],
    ][+v];
    db().classic = v === '0';
    setAppearance({ design, wallpaper, accent, customWallpaper: undefined });
    api.toast('Оформление эпохи применено');
  }
  if (action === 'wall') {
    const i = +v.slice(5);
    setAppearance({
      wallpaper: v,
      customWallpaper: undefined,
      ...(db().autoAccent && palettes[i] ? { accent: palettes[i][1] } : {}),
    });
  }
  if (action === 'hint') puzzleHint = !puzzleHint;
  if (action === 'swap') {
    if (selected < 0) selected = +v;
    else if (selected === +v) selected = -1;
    else {
      [puzzle[selected], puzzle[+v]] = [puzzle[+v], puzzle[selected]];
      selected = -1;
      moves++;
    }
  }
  if (action === 'shuffle') {
    selected = -1;
    moves = 0;
    for (let i = 8; i; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [puzzle[i], puzzle[j]] = [puzzle[j], puzzle[i]];
    }
  }
  save('museum');
}
