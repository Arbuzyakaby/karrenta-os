import { api, windowSnapshot, restoreWindowState, download } from '../apps/shared.js';
import { apps, esc } from '../ui/icons.js';
import { styleSnapshot, importStyle, designs, normalizeAppearance } from '../ui/customization.js';
import { WALLPAPERS, SCHEMA } from '../core/settings-schema.js';
import {
  windows,
  setWindowBounds,
  minimizeWindow,
  closeWindow,
  maximizeWindow,
} from '../system/window-manager.js';
import {
  db,
  btn,
  row,
  select,
  field,
  check,
  uid,
  save,
  open,
  heading,
  setAppearance,
  palettes,
  orbitSrc,
} from './common.js';
const choices = () => Object.entries(apps).map(([k, a]) => [k, a.title]);
const shared = [
  'spaces',
  'timeline',
  'capture',
  'automate',
  'moments',
  'journal',
  'studio',
  'shelf',
  'clocks',
  'archive',
];
const keys = ['desktopApps', 'desktopFiles', 'shortcutNames', 'shortcutOrder', 'pinnedApps', 'widgets'];
const copy = (s) => Object.fromEntries(keys.map((k) => [k, structuredClone(s[k])]));
export function snapshot() {
  const s = api.state,
    info = api.windowsInfo().filter((w) => !shared.includes(w.app));
  return {
    settings: styleSnapshot(s.settings),
    orbitalColors: structuredClone(db().custom || null),
    icons: copy(s.settings),
    widgets: structuredClone(s.widgets),
    apps: info.map((w) => w.window),
    info,
    instances: windowSnapshot(),
    folders: structuredClone(db().folders),
  };
}
export let switching = false;
export function restoreLayout(layout) {
  if (!layout) return;
  switching = true;
  try {
    const s = api.state;
    const valid = (id) => /^[a-z]+(?:~[2-6])?$/.test(id) && Object.hasOwn(apps, id.split('~')[0]);
    const ids = layout.apps.filter(valid);
    for (const [id, w] of windows) if (!shared.includes(w.app) && !ids.includes(id)) closeWindow(id);
    s.widgets = structuredClone(layout.widgets || { items: [] });
    db().folders = structuredClone(layout.folders || []);
    db().custom = structuredClone(layout.orbitalColors || null);
    s.settings = normalizeAppearance({
      ...importStyle({ kind: 'karrenta-style', settings: layout.settings }, s.settings),
      ...copy(layout.icons),
    });
    api.applySettings();
    for (const id of ids) {
      restoreWindowState(id, layout.instances[id]);
      api.open(id.split('~')[0], { winId: id });
      const w = layout.info.find((x) => x.window === id);
      if (w?.bounds) setWindowBounds(id, w.bounds);
      if (w?.maximized) maximizeWindow(id, false);
      if (w?.minimized) minimizeWindow(id);
    }
    save('spaces');
  } finally {
    switching = false;
  }
}
export function switchSpace(id) {
  const d = db(),
    target = d.spaces.find((x) => x.id === id);
  if (!target || id === d.active) return;
  const old = d.spaces.find((x) => x.id === d.active);
  if (old) old.layout = snapshot();
  d.active = id;
  restoreLayout(target.layout);
  delete target.layout;
  save('spaces', 'Пространство · ' + target.name);
}
const spaceOptions = () => db().spaces.map((x) => [x.id, x.symbol + ' ' + x.name]);
const appChecks = () =>
  `<div class="an-checks">${choices()
    .map(([id, name]) => `<label><input type="checkbox" name="app" value="${id}"> ${name}</label>`)
    .join('')}</div>`;
export function spaces() {
  const d = db();
  return (
    heading(
      'spaces',
      'Для каждого стола сохраняются окна, виджеты, ярлыки, обои и Dock. Файлы общие для всех столов.',
    ) +
    d.spaces
      .map((x) =>
        row(
          `<b>${esc(x.symbol + ' ' + x.name)}</b>`,
          x.id === d.active ? 'Текущий' : btn('switch', 'Перейти', x.id) + btn('removeSpace', 'Удалить', x.id),
        ),
      )
      .join('') +
    `<form data-anform="space"><div class="an-flex">${select(
      'symbol',
      ['✦', '◉', '❖', '✎', '◈', '☀', '⌘'].map((i) => [i, i]),
    )}<input name="name" required placeholder="Название стола" maxlength="40">
    ${select('template', [['current', 'Как текущий'], ['blank', 'Чистый стол'], ...d.templates.map((x) => [x.id, x.name])])}<button>Создать</button><button name="saveTemplate">Сохранить шаблон</button></div></form>
    <h2>Папки Dock</h2>${d.folders.map((f) => row(esc(f.name), btn('unfolder', 'Расформировать', f.id))).join('')}
    <form data-anform="folder"><input required name="name" placeholder="Название папки" maxlength="40">${appChecks()}<button>Добавить папку в Dock</button></form>`
  );
}
export function automation() {
  const d = db();
  return (
    heading(
      'automate',
      'Соберите последовательность действий. Запуск по времени работает, пока открыта KarrentaOS.',
    ) +
    d.rules
      .map((x) =>
        row(
          `<b>${esc(x.name)}</b> ${esc(x.time)}<br><small>${x.apps.map((i) => esc(apps[i]?.title)).join(' · ')}</small>`,
          btn('run', 'Запустить', x.id) + btn('removeRule', 'Удалить', x.id),
        ),
      )
      .join('') +
    `<form data-anform="rule"><input name="name" placeholder="Название сценария" maxlength="70" required><div class="an-flex">${field('Пространство', select('space', [['', 'Остаться на текущем'], ...spaceOptions()]))}${field('Папка Проводника', select('folder', [['', 'Не открывать'], ...api.state.files.filter((f) => !f.deleted && f.type === 'folder').map((f) => [f.id, f.name])]))}</div>
    <b>Открыть приложения</b>${appChecks()}<div class="an-flex">${field('Фокус, мин', '<input name="focus" type="number" min="0" max="180" value="0">')}${field('Каждый день (по желанию)', '<input type="time" name="time">')}${check('dnd', 'Не беспокоить', false)}</div><button>Сохранить сценарий</button></form>`
  );
}
export function runRule(x) {
  if (!x) return;
  switchSpace(x.space);
  for (const id of x.apps) if (Object.hasOwn(apps, id)) api.open(id);
  if (x.folder) api.open('files', { folder: x.folder });
  if (x.dnd) {
    api.state.settings.dnd = true;
    api.applySettings();
  }
  if (x.focus) {
    const duration = x.focus * 60;
    Object.assign(api.state.focus, {
      duration,
      remaining: duration,
      endAt: Date.now() + duration * 1000,
      mode: 'focus',
    });
    api.open('focus');
    api.refresh('focus');
  }
  save('automate', 'Запущен сценарий «' + x.name + '»');
}
export function studio() {
  const s = api.state.settings,
    d = db();
  return (
    heading('studio') +
    `<div class="an-preview" style="background-image:url('${orbitSrc(0, d.custom || palettes[0])}')"><span>${esc(designs[s.design])}<br><b>KarrentaOS 26.12</b></span></div>
    <form data-anform="style"><div class="an-checks">${field('Оформление', select('design', Object.entries(designs), s.design))}${field('Обои', select('wallpaper', WALLPAPERS, s.wallpaper))}${field(
      'Тема',
      select(
        'theme',
        [
          ['dark', 'Тёмная'],
          ['light', 'Светлая'],
          ['sun', 'По солнцу'],
          ['auto', 'Системная'],
        ],
        s.theme,
      ),
    )}
    ${field('Акцент', `<input type="color" name="accent" value="${esc(s.accent)}">`)}
    ${SCHEMA.filter(
      (x) =>
        [
          'rounding',
          'glassBlur',
          'motionScale',
          'dockSize',
          'windowOpacity',
          'iconSize',
          'menuOpacity',
          'soundVolume',
        ].includes(x.key) && x.type === 'range',
    )
      .map((x) =>
        field(x.label, `<input type="range" min="${x.min}" max="${x.max}" value="${+s[x.key]}" name="${x.key}">`),
      )
      .join('')}
    ${field(
      'Звуки',
      select(
        'sound',
        [
          ['default', 'Классика'],
          ['glass', 'Стекло'],
          ['pearl', 'Жемчуг'],
          ['quiet', 'Без звука'],
        ],
        d.sound,
      ),
    )}
    ${field(
      'Аватар',
      select(
        'avatar',
        [
          ['', 'Инициалы'],
          ['✦', 'Звезда'],
          ['◉', 'Орбита'],
          ['❖', 'Кристалл'],
        ],
        d.avatar,
      ),
    )}
    ${field(
      'Заставка',
      select(
        'idle',
        [
          [0, 'Нет'],
          [1, '1 мин'],
          [5, '5 мин'],
          [15, '15 мин'],
        ],
        d.idle,
      ),
    )}
    ${check('live', 'Живые орбиты', d.live)}${check('autoAccent', 'Акцент из обоев', d.autoAccent)}${check('festive', 'Юбилейный логотип и запуск', d.festive)}
    </div><details><summary>Свои орбиты</summary><div class="an-flex">${(d.custom || palettes[0]).map((v, i) => field('Цвет ' + (i + 1), `<input type="color" name="c${i}" value="${esc(v)}">`)).join('')}${check('custom', 'Использовать свои цвета', !!d.custom)}</div></details>
    <div class="an-flex"><button>Применить</button>${btn('export', 'Экспорт .kostheme')}${open('settings', 'Все настройки')}</div>
    ${field('Импорт .kostheme', '<input type="file" name="themeFile" accept=".kostheme,.json">')}</form>
    <h2>Сочетания клавиш</h2><form data-anform="shortcut">${field('Ctrl + Alt + буква', `<input name="key" maxlength="1" pattern="[A-Za-z]" required>`)}${select('id', choices())}<button>Назначить</button></form>
    ${Object.entries(d.shortcuts)
      .map(([k, id]) => row('Ctrl + Alt + ' + esc(k) + ' · ' + esc(apps[id]?.title), btn('unset', 'Убрать', k)))
      .join('')}`
  );
}
export function spaceAction(id, action, v) {
  const d = db();
  if (action === 'export')
    download(
      'Karrenta.kostheme',
      JSON.stringify({ kind: 'karrenta-style', settings: styleSnapshot(api.state.settings), custom: d.custom }),
      'application/json',
    );
  if (action === 'unset') delete d.shortcuts[v];
  if (action === 'switch') switchSpace(v);
  if (action === 'run') runRule(d.rules.find((x) => x.id === v));
  if (action === 'removeRule') d.rules = d.rules.filter((x) => x.id !== v);
  if (action === 'removeSpace' && confirm('Удалить стол и его раскладку? Общие файлы сохранятся.'))
    d.spaces = d.spaces.filter((x) => x.id !== v || x.id === d.active);
  if (action === 'unfolder') {
    d.folders = d.folders.filter((x) => x.id !== v);
    api.applySettings();
  }
  save(id);
}
export function spaceForm(id, form, submitter) {
  const fd = new FormData(form),
    d = db(),
    x = Object.fromEntries(fd),
    items = fd.getAll('app');
  switch (form.dataset.anform) {
    case 'style': {
      const s = {};
      for (const k of ['live', 'autoAccent', 'festive']) d[k] = fd.has(k);
      d.sound = x.sound;
      d.avatar = x.avatar;
      d.idle = +x.idle;
      d.custom = fd.has('custom') ? [x.c0, x.c1, x.c2] : null;
      for (const item of SCHEMA)
        if (fd.has(item.key)) s[item.key] = item.type === 'range' ? +x[item.key] : x[item.key];
      if (d.custom) s.wallpaper = 'orbit0';
      if (d.autoAccent && s.wallpaper.startsWith('orbit'))
        s.accent = (d.custom || palettes[+s.wallpaper.slice(5)])[1];
      if (s.wallpaper !== api.state.settings.wallpaper || d.custom) s.customWallpaper = undefined;
      setAppearance({ ...s, uiSounds: x.sound !== 'quiet' });
      break;
    }
    case 'space': {
      const layout = structuredClone(d.templates.find((t) => t.id === x.template)?.layout || snapshot());
      if (x.template === 'blank')
        Object.assign(layout, {
          widgets: { items: [] },
          apps: [],
          info: [],
          icons: { ...layout.icons, desktopApps: [], desktopFiles: [] },
          folders: [],
        });
      d[submitter?.name === 'saveTemplate' ? 'templates' : 'spaces'].push({
        id: uid(),
        name: x.name,
        symbol: x.symbol,
        layout,
      });
      break;
    }
    case 'folder':
      if (items.length < 2) throw Error('Выберите два приложения или больше');
      d.folders.push({ id: uid(), name: x.name, apps: items });
      api.applySettings();
      break;
    case 'shortcut':
      d.shortcuts[x.key.toUpperCase()] = x.id;
      break;
    case 'rule':
      d.rules.push({
        id: uid(),
        name: x.name,
        space: x.space,
        folder: x.folder,
        apps: items,
        dnd: fd.has('dnd'),
        focus: +x.focus,
        time: x.time,
      });
      break;
  }
  if (id !== 'studio') form.reset();
  save(id, 'Сохранено');
}
export async function themeImport(el) {
  const file = el.files[0];
  if (!file) return;
  if (file.size > 3000000) throw Error('Тема слишком большая');
  const data = JSON.parse(await file.text()),
    s = importStyle(data, api.state.settings);
  db().custom =
    Array.isArray(data.custom) && data.custom.length === 3 && data.custom.every((c) => /^#[0-9a-f]{6}$/i.test(c))
      ? data.custom
      : null;
  setAppearance(s);
  save('studio', 'Тема загружена');
}
