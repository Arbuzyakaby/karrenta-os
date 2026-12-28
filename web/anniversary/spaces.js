import { api, windowSnapshot, restoreWindowState, download } from '../apps/shared.js';
import { release } from '../core/release.js';
import { apps, esc, icon } from '../ui/icons.js';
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
  card,
  empty,
  chip,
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
  `<div class="an-checks an-app-checks">${choices()
    .map(
      ([id, name]) =>
        `<label class="an-check-pill"><input type="checkbox" name="app" value="${id}">${icon(apps[id].icon)}<span>${esc(name)}</span></label>`,
    )
    .join('')}</div>`;

export function spaces() {
  const d = db();
  const spaceCards = `<div class="an-space-grid">${d.spaces
    .map((x) => {
      const active = x.id === d.active;
      const winCount = active ? api.windowsInfo().filter((w) => !shared.includes(w.app)).length : x.layout?.apps?.length || 0;
      const des = active ? designs[api.state.settings.design] : designs[x.layout?.settings?.design] || 'Как текущий';
      return `<article class="an-space-card ${active ? 'is-active' : ''}">
        <div class="an-space-top"><span class="an-space-sym">${esc(x.symbol)}</span><div><b>${esc(x.name)}</b><small>${esc(des)} · окон: ${winCount}</small></div>${active ? chip('Активно', 'accent') : ''}</div>
        <div class="an-flex">${active ? '' : btn('switch', 'Перейти', x.id, false, { glyph: 'arrowRight', variant: 'primary' }) + btn('removeSpace', '', x.id, false, { glyph: 'trash', variant: 'danger', ariaLabel: 'Удалить' })}</div>
      </article>`;
    })
    .join('')}</div>`;

  return (
    heading(
      'spaces',
      'Каждый рабочий стол хранит свои окна, виджеты, ярлыки, обои и Dock. Файлы KNFS 2 общие.',
      chip(`Столов: ${d.spaces.length}`) + (d.templates.length ? chip(`Шаблонов: ${d.templates.length}`) : ''),
    ) +
    spaceCards +
    `<form data-anform="space">
      <h3>Новое пространство или шаблон</h3>
      <div class="an-flex">${select(
        'symbol',
        ['✦', '◉', '❖', '✎', '◈', '☀', '⌘'].map((i) => [i, i]),
      )}<input name="name" required placeholder="Название стола" maxlength="40" class="an-grow">
      ${select('template', [['current', 'Как текущий'], ['blank', 'Чистый стол'], ...d.templates.map((x) => [x.id, x.name])])}</div>
      <div class="an-flex"><button class="an-btn an-btn-primary">${icon('plus')}<span>Создать стол</span></button><button class="an-btn" name="saveTemplate">${icon('save')}<span>Сохранить как шаблон</span></button></div>
    </form>` +
    card(
      `Папки Dock (${d.folders.length})`,
      (d.folders.length
        ? d.folders
            .map((f) =>
              row(
                `<b>${esc(f.name)}</b><div class="an-flex">${f.apps.map((id) => chip(apps[id]?.title || id)).join('')}</div>`,
                btn('unfolder', 'Расформировать', f.id, false, { glyph: 'trash', variant: 'danger' }),
              ),
            )
            .join('')
        : empty('folder', 'Папок в Dock пока нет', 'Объедините несколько приложений в одну кнопку на Dock.')) +
        `<form data-anform="folder" class="an-subform">
          <h3>Создать папку Dock</h3>
          <input required name="name" placeholder="Название папки (например, Работа)" maxlength="40">
          ${appChecks()}
          <button class="an-btn an-btn-primary">${icon('folderPlus')}<span>Добавить папку в Dock</span></button>
        </form>`,
    )
  );
}

export function automation() {
  const d = db();
  return (
    heading(
      'automate',
      'Автоматизируйте рутину: переключение стола, запуск нужных приложений, Фокус и режим «Не беспокоить».',
      chip(`Сценариев: ${d.rules.length}`),
    ) +
    card(
      'Сохранённые сценарии',
      d.rules.length
        ? d.rules
            .map((x) =>
              row(
                `<div class="an-rule-info"><b>${esc(x.name)}</b><div class="an-flex">${x.time ? chip('Каждый день ' + x.time, 'accent') : ''}${x.focus ? chip(`Фокус ${x.focus} мин`, 'ok') : ''}${x.dnd ? chip('Не беспокоить', 'warn') : ''}${x.apps.map((i) => chip(apps[i]?.title || i)).join('')}</div></div>`,
                btn('run', 'Запустить', x.id, false, { glyph: 'play', variant: 'primary' }) +
                  btn('removeRule', '', x.id, false, { glyph: 'trash', variant: 'danger', ariaLabel: 'Удалить' }),
              ),
            )
            .join('')
        : empty('zap', 'Сценариев пока нет', 'Соберите первый сценарий ниже — он будет запускаться в один клик или по расписанию.'),
    ) +
    `<form data-anform="rule">
      <h3>Новый сценарий</h3>
      <input name="name" placeholder="Название сценария (например, Утренний фокус)" maxlength="70" required>
      <div class="an-grid-2">
        ${field('Пространство', select('space', [['', 'Остаться на текущем'], ...spaceOptions()]))}
        ${field('Папка Проводника KNFS 2', select('folder', [['', 'Не открывать'], ...api.state.files.filter((f) => !f.deleted && f.type === 'folder').map((f) => [f.id, f.name])]))}
      </div>
      <div class="an-field"><span>Открыть приложения</span>${appChecks()}</div>
      <div class="an-grid-3">
        ${field('Фокус, мин', '<input name="focus" type="number" min="0" max="180" value="0">')}
        ${field('Запуск каждый день', '<input type="time" name="time">')}
        ${check('dnd', 'Включить «Не беспокоить»', false)}
      </div>
      <button class="an-btn an-btn-primary">${icon('save')}<span>Сохранить сценарий</span></button>
    </form>`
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

const DESIGN_META = [
  ['mosaic', 'Мозаика', 'Плитки и контраст'],
  ['material', 'Контур', 'Material 3 Expressive'],
  ['astrasky', 'AstraSky', 'Небо и эфирное стекло'],
  ['heritage', 'Heritage', 'Матовое стекло 1.0'],
];

export function studio() {
  const s = api.state.settings,
    d = db();
  const wallBg = s.wallpaper.startsWith('orbit')
    ? orbitSrc(+s.wallpaper.slice(5), d.custom || undefined)
    : orbitSrc(0, d.custom || palettes[0]);
  const sliders = SCHEMA.filter(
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
  );
  return (
    heading(
      'studio',
      'Настройте все четыре дизайн-языки, живые орбиты, звук, горячие клавиши и обменивайтесь файлами .kostheme.',
      btn('export', 'Экспорт .kostheme', '', false, { glyph: 'download' }) + open('settings', 'Все настройки'),
    ) +
    `<div class="an-preview" style="background-image:url('${wallBg}')">
      <div class="an-preview-win" style="border-radius:${+s.rounding}px">
        <div class="an-preview-bar"><i></i><i></i><i></i><span>${esc(designs[s.design])} · KarrentaOS ${esc(release.label.replace(/\.0$/, ''))}</span></div>
        <div class="an-preview-body">
          <span class="an-preview-badge" style="background:${esc(s.accent)};border-radius:${Math.min(24, +s.rounding)}px">Акцент</span>
          <small>Живое превью стиля</small>
        </div>
      </div>
      <div class="an-preview-dock"><i></i><i style="background:${esc(s.accent)}"></i><i></i><i></i></div>
    </div>` +
    `<div class="an-design-strip">${DESIGN_META.map(
      ([id, name, desc]) =>
        `<button type="button" class="an-design-tile ${s.design === id ? 'is-active' : ''}" data-an="quickDesign" data-value="${id}" aria-pressed="${s.design === id}"><b>${esc(name)}</b><small>${esc(desc)}</small></button>`,
    ).join('')}</div>` +
    `<form data-anform="style">
      <div class="an-grid-3">
        ${field('Оформление', select('design', Object.entries(designs), s.design))}
        ${field('Обои', select('wallpaper', WALLPAPERS, s.wallpaper))}
        ${field(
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
      </div>
      <div class="an-orbit-strip">${palettes
        .map(
          (p, i) =>
            `<button type="button" class="an-orbit-swatch ${s.wallpaper === 'orbit' + i ? 'is-active' : ''}" data-an="quickOrbit" data-value="${i}" style="background:linear-gradient(135deg,${p[0]},${p[1]},${p[2]})" title="Орбита ${i + 1}" aria-label="Орбита ${i + 1}"></button>`,
        )
        .join('')}</div>
      <div class="an-slider-grid">
        ${field('Цвет акцента', `<div class="an-color-pick"><input type="color" name="accent" value="${esc(s.accent)}"><code>${esc(s.accent)}</code></div>`)}
        ${sliders
          .map(
            (x) =>
              `<label class="an-field"><span>${esc(x.label)} <output data-studio-out="${x.key}">${+s[x.key]}</output></span><input type="range" min="${x.min}" max="${x.max}" value="${+s[x.key]}" name="${x.key}"></label>`,
          )
          .join('')}
      </div>
      <div class="an-grid-3">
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
      </div>
      <div class="an-flex">
        ${check('live', 'Живые орбиты', d.live)}
        ${check('autoAccent', 'Акцент из обоев', d.autoAccent)}
        ${check('festive', 'Юбилейный логотип', d.festive)}
      </div>
      <details class="an-details"><summary>Свои цвета орбит</summary><div class="an-flex">${(d.custom || palettes[0]).map((v, i) => field('Цвет ' + (i + 1), `<input type="color" name="c${i}" value="${esc(v)}">`)).join('')}${check('custom', 'Использовать свои цвета', !!d.custom)}</div></details>
      <div class="an-line">
        <div class="an-flex"><button class="an-btn an-btn-primary">${icon('check')}<span>Применить стиль</span></button>${btn('export', 'Экспорт .kostheme', '', false, { glyph: 'download' })}</div>
        ${field('Импорт .kostheme', '<input type="file" name="themeFile" accept=".kostheme,.json">')}
      </div>
    </form>` +
    card(
      'Сочетания клавиш (Ctrl + Alt + буква)',
      `<form data-anform="shortcut" class="an-subform"><div class="an-flex">${field('Буква', '<input name="key" maxlength="1" pattern="[A-Za-z]" placeholder="S" required class="an-key-in">')}${field('Приложение', select('id', choices()))}<button class="an-btn an-btn-primary">${icon('plus')}<span>Назначить</span></button></div></form>` +
        (Object.keys(d.shortcuts).length
          ? Object.entries(d.shortcuts)
              .map(([k, id]) =>
                row(
                  `<kbd class="an-kbd">Ctrl + Alt + ${esc(k)}</kbd> <b>${esc(apps[id]?.title || id)}</b>`,
                  btn('unset', 'Убрать', k, false, { glyph: 'close', variant: 'danger' }),
                ),
              )
              .join('')
          : empty('keys', 'Свои сочетания не назначены')),
    )
  );
}

export function spaceAction(id, action, v) {
  const d = db();
  if (action === 'quickDesign') {
    setAppearance({ design: v });
    save('studio', 'Оформление · ' + (designs[v] || v));
    return;
  }
  if (action === 'quickOrbit') {
    const i = +v;
    d.custom = null;
    setAppearance({
      wallpaper: 'orbit' + i,
      customWallpaper: undefined,
      ...(d.autoAccent && palettes[i] ? { accent: palettes[i][1] } : {}),
    });
    save('studio');
    return;
  }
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
