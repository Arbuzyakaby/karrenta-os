import { api, download } from '../apps/shared.js';
import { release } from '../core/release.js';
import { formatDateLocale, translateText } from '../core/i18n.js';
import { esc, apps, icon } from '../ui/icons.js';
import { styleSnapshot, importStyle, designs } from '../ui/customization.js';
import {
  db,
  btn,
  row,
  select,
  field,
  check,
  card,
  empty,
  stat,
  chip,
  stamp,
  day,
  uid,
  save,
  open,
  read,
  heading,
  safeImage,
  setAppearance,
  fileById,
  formatBytes,
} from './common.js';
import { snapshot, restoreLayout } from './spaces.js';

let point = null,
  compare = '',
  opened = '',
  period = 'month',
  moodFilter = 'all';

const MOODS = [
  ['Радость', 'sun'],
  ['Спокойствие', 'leaf'],
  ['Вдохновение', 'sparkles'],
  ['Грусть', 'cloud'],
  ['Тревога', 'zap'],
];

const records = () => api.state.files.filter((f) => !f.deleted && ['text', 'image', 'art'].includes(f.type));

export function checkpoint(label = 'Автосохранение', layout = snapshot()) {
  const d = db();
  if (!d.keep) return;
  const now = Date.now(),
    files = records();
  const key = JSON.stringify([
    files.map((f) => [f.id, f.name, f.updated, f.content?.length]),
    layout.settings.wallpaper,
    layout.settings.design,
    layout.settings.accent,
    layout.apps,
    layout.info,
    layout.icons,
    layout.widgets?.items?.map((w) => [w.id, w.x, w.y, w.size, w.memo?.length]),
  ]);
  const unchanged = label === 'Автосохранение' && key === d.points[0]?.key;
  if (unchanged && !d.points.some((p) => p.at < now - d.keep * 86400000)) return;
  const refs = [];
  for (const f of files) {
    const body = f.content ?? f.src ?? f.art ?? '';
    const old = d.versions.find((x) => x.file === f.id && x.name === f.name && x.body === body);
    if (old) {
      refs.push(old.id);
      continue;
    }
    const id = uid();
    refs.push(id);
    d.versions.push({ id, file: f.id, type: f.type, name: f.name, body });
  }
  d.points.unshift({ id: uid(), label, at: now, layout, refs, key });
  d.points = d.points.filter((p) => p.at >= now - d.keep * 86400000).slice(0, 40);
  const used = new Set(d.points.flatMap((p) => p.refs));
  d.versions = d.versions.filter((x) => used.has(x.id));
  api.persist();
}

export function timeline() {
  const d = db(),
    p = d.points.find((x) => x.id === point) || d.points[0];
  point = p?.id;
  const items = p ? d.versions.filter((x) => p.refs.includes(x.id)) : [];
  const actions =
    btn('snap', 'Сохранить снимок', '', false, { glyph: 'save', variant: 'primary' }) +
    (d.points.length ? btn('erase', 'Очистить', '', false, { glyph: 'trash', variant: 'danger' }) : '');
  const toolbar = `<div class="an-toolbar an-line">
    <div class="an-flex">${field(
      'Срок хранения',
      select(
        'Срок',
        [
          [0, 'Отключено'],
          [1, '1 день'],
          [7, '7 дней'],
          [30, '30 дней'],
          [90, '90 дней'],
        ],
        d.keep,
      ),
    )}</div>
    <div class="an-flex">${chip(`Снимков: ${d.points.length} / 40`)}${chip(`Версий файлов: ${d.versions.length}`)}</div>
  </div>`;

  if (!p) {
    return (
      heading('timeline', 'Хранит до 40 снимков рабочего стола и документов KNFS 2.', actions) +
      toolbar +
      empty(
        'timer',
        'Снимков пока нет',
        'Нажмите «Сохранить снимок», чтобы зафиксировать текущие файлы, окна и оформление.',
        btn('snap', 'Создать первый снимок', '', false, { glyph: 'save', variant: 'primary' }),
      )
    );
  }

  const designName = designs[p.layout?.settings?.design] || p.layout?.settings?.design || 'Система';
  const openApps = (p.layout?.apps || []).map((id) => apps[id.split('~')[0]]?.title || id);

  return (
    heading(
      'timeline',
      'Восстановление документа создаёт отдельную копию в «Загрузках» KNFS 2.',
      actions,
    ) +
    toolbar +
    card(
      'Выбранный снимок',
      `<div class="an-line">${select(
        'Снимок',
        d.points.map((x) => [x.id, stamp(x.at) + ' · ' + x.label]),
        point,
      )}<div class="an-flex">${btn('style', 'Вернуть оформление', '', false, { glyph: 'palette' })}${btn('layout', 'Вернуть стол', '', false, { glyph: 'layout', variant: 'primary' })}</div></div>
      <div class="an-flex an-meta-chips">${chip(designName, 'accent')}${chip(stamp(p.at))}${
        openApps.length ? openApps.map((t) => chip(t)).join('') : chip('Без открытых окон')
      }</div>`,
    ) +
    card(
      `Документы в снимке (${items.length})`,
      items.length
        ? items
            .map((x) => {
              const cur = fileById(x.file);
              const changed = !cur || (cur.content ?? cur.src ?? cur.art ?? '') !== x.body;
              return (
                row(
                  `<div class="an-file-meta">${icon(x.type === 'image' ? 'photo' : 'file')}<div><strong>${esc(x.name)}</strong><div class="an-flex">${chip(x.type === 'image' ? 'Изображение' : 'Текст')}${chip(formatBytes(x.body.length))}${changed ? chip('Изменён', 'warn') : chip('Без изменений')}</div></div></div>`,
                  btn('compare', compare === x.id ? 'Скрыть сравнение' : 'Сравнить', x.id, compare === x.id, {
                    glyph: 'eye',
                  }) + btn('restore', 'Вернуть копию', x.id, false, { glyph: 'restoreItem' }),
                ) + (compare === x.id ? diff(x, cur) : '')
              );
            })
            .join('')
        : empty('file', 'В этом снимке нет файлов'),
    )
  );
}

function diff(x, f) {
  const show = (body) =>
    x.type === 'image'
      ? `<img src="${esc(safeImage(body))}" alt="">`
      : `<pre>${esc(body || '(пусто)')}</pre>`;
  return `<div class="an-pair"><div class="an-diff-col"><span class="an-diff-label">В снимке</span>${show(x.body)}</div><div class="an-diff-col"><span class="an-diff-label">Сейчас в KNFS 2</span>${f ? show(f.content ?? f.src ?? f.art) : '<p class="an-sub">Файл удалён</p>'}</div></div>`;
}

function milestone(key, title) {
  const d = db();
  if (!d.events.some((x) => x.key === key)) d.events.unshift({ id: uid(), at: Date.now(), key, title });
}

export function remember() {
  const d = db();
  if (!d.track) return;
  const today = day();
  if (!d.days.includes(today)) d.days.push(today);
  milestone('start', 'Начало личной истории');
  milestone(release.version, 'Установлена KarrentaOS ' + release.label);
  if (api.state.notes.some((n) => !['welcome', 'ideas'].includes(n.id) && !n.deleted))
    milestone('note', 'Первая заметка');
  if (records().some((f) => f.type === 'image' && f.id !== 'wallpaper' && f.parent === 'pictures'))
    milestone('art', 'Первое изображение в Галерее');
  if (api.state.tasks.filter((t) => t.done).length >= 100) milestone('tasks', '100 выполненных задач');
  if (d.ideSeconds >= 3600) milestone('ide', 'Час в Студии кода');
}

export function moments() {
  const d = db(),
    dates = d.days.filter((t) => t.startsWith(day().slice(0, period === 'month' ? 7 : 4)));
  const periodEvents = d.events.filter((x) => dates.includes(day(new Date(x.at))));
  const actions =
    btn('period', 'Месяц', 'month', period === 'month') +
    btn('period', 'Год', 'year', period === 'year') +
    btn('track', d.track ? 'Пауза статистики' : 'Включить статистику', '', !d.track, { glyph: 'zap' }) +
    open('journal');

  return (
    heading('moments', 'Личная статистика активности и капсулы времени на этом устройстве.', actions) +
    `<div class="an-stats">
      ${stat(`За ${period === 'month' ? 'месяц' : 'год'}`, `${dates.length} дн.`, 'активных дней', 'calendar')}
      ${stat('Всего в системе', `${d.days.length} дн.`, `выпусков: ${d.events.filter((x) => /^\d/.test(x.key)).length}`, 'spark')}
      ${stat('В Студии кода', `${Math.floor(d.ideSeconds / 60)} мин.`, 'зафиксировано', 'code')}
      ${stat('Капсулы', String(d.capsules.length), `готово: ${d.capsules.filter((c) => c.date <= Date.now()).length}`, 'lock')}
    </div>` +
    card(
      'Вехи и события',
      periodEvents.length
        ? periodEvents
            .map((x) => row(`<div class="an-file-meta">${icon('starFill')}<b>${esc(x.title)}</b></div>`, chip(stamp(x.at))))
            .join('')
        : empty('spark', 'Событий за период пока нет', 'Продолжайте работать — важные вехи появятся автоматически.'),
    ) +
    card(
      `Капсулы времени (${d.capsules.length})`,
      entries(d.capsules, true) +
        `<form data-anform="capsule" class="an-subform">
          <h3>Запечатать новую капсулу</h3>
          <input name="title" placeholder="Название капсулы" required maxlength="100">
          <textarea name="body" placeholder="Письмо себе, планы и цели"></textarea>
          <div class="an-grid-2">
            ${field('Дата и время открытия', '<input type="datetime-local" name="date" required>')}
            ${field('Фотографии и документы · до 2 МБ', '<input type="file" name="files" multiple>')}
          </div>
          <div class="an-flex">
            ${check('style', 'Сохранить оформление и расположение окон', true)}
            ${check('screen', 'Добавить снимок экрана при запечатывании', false)}
          </div>
          <div class="an-line"><small>Дата открытия служит напоминанием. В резервной копии содержимое доступно сразу.</small><button class="an-btn an-btn-primary">${icon('lock')}<span>Запечатать</span></button></div>
        </form>`,
    )
  );
}

export function journal() {
  const list = db().journal;
  const filtered = moodFilter === 'all' ? list : list.filter((x) => x.mood === moodFilter);
  const todayLabel = formatDateLocale(new Date(), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  return (
    heading('journal', todayLabel.charAt(0).toUpperCase() + todayLabel.slice(1), chip(`Записей: ${list.length}`)) +
    `<form data-anform="journal">
      <div class="an-grid-2">
        <input name="title" placeholder="Заголовок дня…" required maxlength="100">
        ${select(
          'mood',
          MOODS.map(([m]) => [m, m]),
          'Спокойствие',
        )}
      </div>
      <textarea name="body" placeholder="Что запомнилось сегодня?" required></textarea>
      <div class="an-line">
        ${field('Фотографии · до 2 МБ', '<input type="file" name="files" multiple accept="image/png,image/jpeg,image/webp">')}
        <button class="an-btn an-btn-primary">${icon('plus')}<span>Добавить запись</span></button>
      </div>
    </form>` +
    `<div class="an-tabs an-filter-bar">${btn('mood', 'Все', 'all', moodFilter === 'all')}${MOODS.map(([m, g]) =>
      btn('mood', m, m, moodFilter === m, { glyph: g }),
    ).join('')}</div>` +
    card('', entries(filtered, false))
  );
}

function entries(list, capsule) {
  if (!list.length) {
    return empty(
      capsule ? 'lock' : 'note',
      capsule ? 'Капсул пока нет' : 'Записей пока нет',
      capsule ? 'Запечатайте послание себе в будущее.' : 'Добавьте первую запись дня выше.',
    );
  }
  return list
    .map((x) => {
      const ready = !capsule || x.date <= Date.now();
      const status = capsule
        ? ready
          ? chip('Готова к открытию', 'ok')
          : chip('Запечатана до ' + stamp(x.date), 'warn')
        : x.mood
          ? chip(x.mood, 'accent')
          : '';
      return (
        row(
          `<div class="an-entry-head"><b>${esc(x.title)}</b><div class="an-flex"><small>${stamp(x.date)}</small>${status}${x.files?.length ? chip(`Файлов: ${x.files.length}`) : ''}</div></div>`,
          (ready
            ? btn('read', opened === x.id ? 'Скрыть' : 'Открыть', x.id, opened === x.id, { glyph: 'eye' })
            : '') + btn('delete', '', x.id, false, { glyph: 'trash', variant: 'danger', ariaLabel: 'Удалить' }),
        ) +
        (ready && opened === x.id
          ? `<div class="an-entry-body"><pre>${esc(x.body || '(без текста)')}</pre><div class="an-flex">${(x.files || [])
              .map(
                (file, i) =>
                  `${safeImage(file.data) ? `<img class="an-photo" src="${esc(file.data)}" alt="">` : ''}${btn('attachment', file.name, i, false, { glyph: 'download' })}`,
              )
              .join('')}${x.layout ? btn('capsuleLayout', 'Восстановить стол', '', false, { glyph: 'layout', variant: 'primary' }) : ''}</div></div>`
          : '')
      );
    })
    .join('');
}

export async function writeEntry(id, form) {
  const fd = new FormData(form),
    capsule = id === 'moments',
    date = capsule ? Date.parse(fd.get('date')) : Date.now();
  if (capsule && !(date > Date.now())) throw Error('Выберите будущее время');
  const files = fd.getAll('files').filter((f) => f.size);
  if (files.reduce((a, f) => a + f.size, 0) > 2e6) throw Error('Можно прикрепить до 2 МБ');
  const x = {
    id: uid(),
    date,
    title: fd.get('title'),
    body: fd.get('body'),
    mood: fd.get('mood'),
    files: await Promise.all(files.map(async (f) => ({ name: f.name, data: await read(f) }))),
  };
  if (fd.has('style')) x.layout = snapshot();
  if (capsule && fd.has('screen')) {
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
    try {
      const video = document.createElement('video');
      video.muted = true;
      video.srcObject = stream;
      await video.play();
      const c = document.createElement('canvas'),
        scale = Math.min(1, 1440 / video.videoWidth);
      c.width = video.videoWidth * scale;
      c.height = video.videoHeight * scale;
      c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
      x.files.push({ name: 'Рабочий стол.webp', data: c.toDataURL('image/webp', 0.84) });
    } finally {
      stream.getTracks().forEach((t) => t.stop());
    }
  }
  db()[capsule ? 'capsules' : 'journal'].unshift(x);
  opened = capsule ? '' : x.id;
  form.reset();
  save(id, capsule ? 'Капсула сохранена' : 'Запись сохранена');
}

export function historyChange(el) {
  if (el.name === 'Снимок') {
    point = el.value;
    compare = '';
  }
  if (el.name === 'Срок') {
    db().keep = +el.value;
    if (db().keep) checkpoint('Настроена история');
  }
  save('timeline');
}

export function historyAction(id, action, v) {
  const d = db(),
    p = d.points.find((x) => x.id === point),
    list = id === 'moments' ? d.capsules : d.journal,
    entry = list.find((x) => x.id === opened);
  if (!p && ['restore', 'style', 'layout', 'compare'].includes(action)) {
    save('timeline', 'Снимок больше не хранится. Выберите другой.');
    return;
  }
  if (action === 'mood') moodFilter = v;
  if (action === 'snap') {
    if (!d.keep) throw Error('Выберите срок хранения');
    checkpoint('Вручную');
    point = null;
  }
  if (action === 'erase' && confirm(translateText('Удалить все снимки?'))) {
    d.points = [];
    d.versions = [];
    point = null;
  }
  if (action === 'compare') compare = compare === v ? '' : v;
  if (action === 'style')
    setAppearance(importStyle({ kind: 'karrenta-style', settings: p.layout.settings }, api.state.settings));
  if (
    action === 'layout' &&
    p &&
    confirm(translateText('Восстановить окна и оформление выбранного стола? Текущая раскладка сохранится в истории.'))
  ) {
    checkpoint('Перед восстановлением');
    restoreLayout(p.layout);
  }
  if (action === 'restore') {
    const x = d.versions.find((x) => x.id === v);
    api.fs.importFile({
      name: x.name,
      type: x.type,
      ...(x.type === 'image'
        ? { src: safeImage(x.body) }
        : x.type === 'text'
          ? { content: x.body }
          : { art: x.body }),
    });
    api.toast('Копия сохранена в Загрузки KNFS 2');
  }
  if (action === 'period') period = v;
  if (action === 'track') {
    d.track = !d.track;
    remember();
  }
  if (action === 'read') opened = opened === v ? '' : v;
  if (action === 'delete' && confirm(translateText('Удалить запись?'))) {
    const idx = list.findIndex((x) => x.id === v);
    if (idx >= 0) list.splice(idx, 1);
  }
  if (action === 'attachment') {
    const f = entry?.files?.[+v];
    if (f) {
      download(
        f.name,
        Uint8Array.from(atob(f.data.split(',')[1]), (c) => c.charCodeAt(0)),
        'application/octet-stream',
      );
    }
  }
  if (action === 'capsuleLayout' && entry?.layout && confirm(translateText('Вернуть стол из капсулы?'))) {
    checkpoint('Перед открытием капсулы');
    restoreLayout(entry.layout);
  }
  save(id);
}
