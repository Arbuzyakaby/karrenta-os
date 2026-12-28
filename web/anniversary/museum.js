import { api } from '../apps/shared.js';
import { release } from '../core/release.js';
import { esc } from '../ui/icons.js';
import { WALLPAPERS } from '../core/settings-schema.js';
import { btn, open, select, age, imageUrl, orbitSrc, palettes, setAppearance, db, save } from './common.js';
const tabs = {
  home: 'Обзор',
  dna: 'История',
  compare: 'Сравнение',
  demo: 'Запустить 1.0',
  collection: 'Коллекция',
  puzzle: 'Мозаика',
};
const epochs = [
  'Sand Blasted Glass',
  'Три стола',
  'KNFS',
  'Новый Dock',
  'AstraSky',
  'Мозаика и Контур',
  'Anniversary',
];
const versions = epochs.map((name, i) => [i + 1, `${i === 6 ? '26.12' : i + 1 + '.0'} · ${name}`]);
const releases = release.history;
let tab = 'home',
  current = 0,
  left = 1,
  right = 6,
  demo = 1,
  selected = -1;
const puzzle = [4, 6, 3, 7, 0, 1, 8, 2, 5];
export function museumPage(page) {
  if (Object.hasOwn(tabs, page)) tab = page;
}
export function museum() {
  return `<nav class="an-tabs">${Object.entries(tabs)
    .map(([id, name]) => btn('page', name, id, tab === id))
    .join('')}</nav><section data-view="${tab}" class="an-page">${body()}</section>`;
}
const preview = (i) => `<img src="${imageUrl(i)}" alt="KarrentaOS ${i}.0">`;
const choose = (name, i) => select(name, versions.slice(0, 6), i);
const version = (r) => (r.version === '26.12.0' ? '26.12' : r.version);
function body() {
  if (tab === 'home')
    return `<header class="an-hero" style="background-image:url('${orbitSrc()}')"><div><strong>KarrentaOS 26.12</strong><h1>Два месяца.<br>Целая история.</h1><p>Anniversary Update · 28 декабря 2026</p>${btn('page', 'Открыть историю', 'dna')} ${btn('page', 'Попробовать 1.0', 'demo')}</div></header>
   <div class="an-line"><h2>С чего всё началось</h2><time data-age>${age()}</time></div>
   <p>28 октября 2026 года мы выпустили KarrentaOS с восемью приложениями и рабочим столом из матового стекла. Через два месяца мы собрали первые выпуски в Музее. Здесь можно открыть старые окна, сравнить интерфейсы и вернуть любимое оформление. Спасибо, что вы с нами.</p>
   <div class="an-flex">${open('moments', 'Моя история')}${open('timeline')}${open('spaces')}${open('studio')}${btn('page', '12 обоев и Heritage', 'collection')}</div>
   <div class="an-shots">${[1, 6].map((i) => `<button data-an="epoch" data-value="${i}">${preview(i)}<b>${versions[i - 1][1]}</b></button>`).join('')}</div>
   <h2>Что нового в 26.12</h2>${releases[0].changes.map((t) => `<p>${esc(t)}</p>`).join('')}`;
  if (tab === 'demo')
    return `<div class="an-line">${btn('demo', 'Версия 1.0', 1, demo === 1)}${btn('demo', 'Версия 2.0', 2, demo === 2)}<small>Изолированный сеанс. Изменения исчезнут после выхода.</small></div>
    <iframe title="Демонстрация KarrentaOS ${demo}.0" class="an-demo" sandbox="allow-scripts" src="./assets/museum/${demo}.html"></iframe>`;
  if (tab === 'compare')
    return `<div class="an-line">${choose('Слева', left)}${choose('Справа', right)}</div><div class="an-compare">${preview(right)}${preview(left)}<i></i><input aria-label="Разделитель" type="range" min="0" max="100" value="50"></div>`;
  if (tab === 'dna') {
    const r = releases[current],
      n = Number(r.version.split('.')[0]),
      pic = n > 6 ? 7 : n;
    return `<div class="an-line"><h1>KarrentaOS DNA</h1><time data-age>${age()}</time></div><div class="an-dna">${versions.map(([i, name]) => btn('epoch', name, i, pic === i)).join('')}</div>
      <div class="an-line">${select(
        'Выпуск',
        releases.map((r, i) => [i, version(r) + ' · ' + r.date]),
        current,
      )}
      ${btn('look', 'Применить стиль эпохи', pic)}${n <= 2 ? btn('demo', 'Запустить', n) : ''}</div>
      <div class="an-history"><div>${pic === 7 ? `<img src="${orbitSrc()}" alt="Две орбиты">` : preview(pic)}<small>${versions[pic - 1][1]} · начало эпохи</small></div><article><h2>${version(r)}</h2>${r.changes.map((t) => `<p>${esc(t)}</p>`).join('')}</article></div>`;
  }
  if (tab === 'collection')
    return `<h1>Коллекция Anniversary</h1>
   <div class="an-line"><img width="48" src="./assets/museum/1.svg" alt="Первая эмблема"><span>2026 · Sand Blasted Glass</span><img width="48" src="./favicon.svg" alt="Современная эмблема">${btn('look', 'Heritage', 1)}${open('studio', 'Студия тем')}</div>
   <div class="an-flex">${['Золото', 'Серебро', 'Перламутр'].map((v, i) => btn('metal', v, i)).join('')}${btn('celebrate', db().festive ? 'Выключить праздник' : 'Включить праздник')}</div>
   <div class="an-shots">${WALLPAPERS.filter(([id]) => id.startsWith('orbit') || id === 'glass26')
     .map(
       ([id, name]) =>
         `<button data-an="wall" data-value="${id}"><img alt="" src="${id === 'glass26' ? './assets/museum/glass.webp' : orbitSrc(+id.slice(5))}"><b>${name} ${api.state.settings.wallpaper === id ? '✓' : ''}</b></button>`,
     )
     .join('')}</div>`;
  const won = puzzle.every((v, i) => v === i);
  return `<h1>${won ? 'Эмблема собрана!' : 'Соберите эмблему'}</h1><p>Выберите две плитки, чтобы поменять их местами.</p><div class="an-puzzle">${puzzle.map((v, i) => `<button aria-label="Плитка ${i + 1}" aria-pressed="${selected === i}" data-an="swap" data-value="${i}" style="background-position:${(v % 3) * 50}% ${Math.floor(v / 3) * 50}%"></button>`).join('')}</div>${btn('shuffle', 'Перемешать')} ${won ? btn('look', 'Секретная классика', 0) : ''}`;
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
  if (action === 'epoch') {
    current = releases.findIndex((x) => x.version.startsWith((+v === 7 ? 26 : v) + '.0.'));
    if (current < 0) current = 0;
    tab = 'dna';
  }
  if (action === 'demo') {
    demo = +v;
    tab = 'demo';
  }
  if (action === 'metal') setAppearance({ accent: ['#ad7627', '#6a7f96', '#a16bab'][+v] });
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
    api.toast('Оформление применено');
  }
  if (action === 'wall') {
    const i = +v.slice(5);
    setAppearance({
      wallpaper: v,
      customWallpaper: undefined,
      ...(db().autoAccent && palettes[i] ? { accent: palettes[i][1] } : {}),
    });
  }
  if (action === 'swap') {
    if (selected < 0) selected = +v;
    else {
      [puzzle[selected], puzzle[+v]] = [puzzle[+v], puzzle[selected]];
      selected = -1;
    }
  }
  if (action === 'shuffle') {
    selected = -1;
    for (let i = 8; i; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [puzzle[i], puzzle[j]] = [puzzle[j], puzzle[i]];
    }
  }
  save('museum');
}
