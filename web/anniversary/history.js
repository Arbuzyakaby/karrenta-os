import { api, download } from '../apps/shared.js';
import { release } from '../core/release.js';
import { esc } from '../ui/icons.js';
import { styleSnapshot, importStyle } from '../ui/customization.js';
import {
  db,
  btn,
  row,
  select,
  field,
  check,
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
} from './common.js';
import { snapshot, restoreLayout } from './spaces.js';
let point = null,
  compare = '',
  opened = '',
  period = 'month';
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
  return (
    heading(
      'timeline',
      'Хранятся до 40 снимков. Восстановление документа создаёт отдельную копию в «Загрузках».',
    ) +
    `<div class="an-flex">${btn('snap', 'Сохранить сейчас')}${field(
      'Срок хранения',
      select(
        'Срок',
        [
          [0, 'Отключить'],
          [1, '1 день'],
          [7, '7 дней'],
          [30, '30 дней'],
          [90, '90 дней'],
        ],
        d.keep,
      ),
    )}${btn('erase', 'Очистить историю')}</div>` +
    (p
      ? `<div class="an-line">${select(
          'Снимок',
          d.points.map((x) => [x.id, stamp(x.at) + ' · ' + x.label]),
          point,
        )}${btn('style', 'Вернуть оформление')}${btn('layout', 'Вернуть стол')}</div>
    <p>${esc(p.layout.settings.design)} · ${p.layout.apps.map((id) => esc(id)).join(', ') || 'Рабочий стол без окон'}</p>
    ${items.map((x) => row(`<strong>${esc(x.name)}</strong>`, btn('compare', 'Сравнить', x.id) + btn('restore', 'Вернуть копию', x.id)) + (compare === x.id ? diff(x, fileById(x.file)) : '')).join('')}`
      : '<p>Снимков пока нет.</p>')
  );
}
function diff(x, f) {
  const show = (body) =>
    x.type === 'image' ? `<img src="${esc(safeImage(body))}" alt="">` : `<pre>${esc(body)}</pre>`;
  return `<div class="an-pair"><div><b>В снимке</b>${show(x.body)}</div><div><b>Сейчас</b>${f ? show(f.content ?? f.src ?? f.art) : '<p>Удалено</p>'}</div></div>`;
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
  return (
    heading('moments') +
    `<div class="an-flex">${btn('period', 'Месяц', 'month', period === 'month')}${btn('period', 'Год', 'year', period === 'year')}${btn('track', d.track ? 'Остановить статистику' : 'Включить статистику')}${open('journal')}</div>
    <h2>Дней в системе за ${period === 'month' ? 'месяц' : 'год'} · ${dates.length}</h2><p>Всего дней · ${d.days.length} &nbsp; Выпусков · ${d.events.filter((x) => /^\d/.test(x.key)).length} &nbsp; В IDE · ${Math.floor(d.ideSeconds / 60)} мин.</p>
    <small>Статистика хранится только в этом профиле с момента включения.</small>
    ${d.events
      .filter((x) => dates.includes(day(new Date(x.at))))
      .map((x) => row(esc(x.title), stamp(x.at)))
      .join('')}
    <h2>Капсулы времени</h2>${entries(d.capsules, true)}
    <form data-anform="capsule"><input name="title" placeholder="Название капсулы" required maxlength="100"><textarea name="body" placeholder="Письмо себе, планы и цели"></textarea>
    ${field('Открыть', `<input type="datetime-local" name="date" required>`)}
    ${field('Фотографии и документы · до 2 МБ', '<input type="file" name="files" multiple>')}
    ${check('style', 'Сохранить оформление и расположение окон', true)}
    ${check('screen', 'Добавить снимок экрана при запечатывании', false)}
    <small>Дата открытия служит напоминанием. В резервной копии содержимое доступно сразу.</small><button>Запечатать</button></form>`
  );
}
export function journal() {
  return (
    heading('journal', day()) +
    `<form data-anform="journal"><input name="title" placeholder="Заголовок" required maxlength="100">${select(
      'mood',
      ['Радость', 'Спокойствие', 'Вдохновение', 'Грусть', 'Тревога'].map((x) => [x, x]),
    )}<textarea name="body" placeholder="Что запомнилось сегодня?" required></textarea>
    ${field('Фотографии · до 2 МБ', '<input type="file" name="files" multiple accept="image/png,image/jpeg,image/webp">')}<button>Добавить запись</button></form>` +
    entries(db().journal, false)
  );
}
function entries(list, capsule) {
  return (
    list
      .map((x) => {
        const ready = !capsule || x.date <= Date.now();
        return (
          row(
            `<b>${esc(x.title)}</b><br><small>${stamp(x.date)} ${esc(x.mood)}</small>`,
            (ready ? btn('read', opened === x.id ? 'Скрыть' : 'Открыть', x.id) : 'Откроется позже') +
              btn('delete', 'Удалить', x.id),
          ) +
          (ready && opened === x.id
            ? `<pre>${esc(x.body)}</pre><div class="an-flex">${x.files.map((file, i) => `${safeImage(file.data) ? `<img class="an-photo" src="${esc(file.data)}" alt="">` : ''}${btn('attachment', file.name, i)}`).join('')}${x.layout ? btn('capsuleLayout', 'Восстановить стол') : ''}</div>`
            : '')
        );
      })
      .join('') || '<p>Записей пока нет.</p>'
  );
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
  if (action === 'snap') {
    if (!d.keep) throw Error('Выберите срок хранения');
    checkpoint('Вручную');
    point = null;
  }
  if (action === 'erase' && confirm('Удалить все снимки?')) {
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
    confirm('Восстановить окна и оформление выбранного стола? Текущая раскладка сохранится в истории.')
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
    api.toast('Копия сохранена в Загрузки');
  }
  if (action === 'period') period = v;
  if (action === 'track') {
    d.track = !d.track;
    remember();
  }
  if (action === 'read') opened = opened === v ? '' : v;
  if (action === 'delete' && confirm('Удалить запись?'))
    list.splice(
      list.findIndex((x) => x.id === v),
      1,
    );
  if (action === 'attachment') {
    const f = entry.files[+v];
    download(
      f.name,
      Uint8Array.from(atob(f.data.split(',')[1]), (c) => c.charCodeAt(0)),
      'application/octet-stream',
    );
  }
  if (action === 'capsuleLayout' && confirm('Вернуть стол из капсулы?')) {
    checkpoint('Перед открытием капсулы');
    restoreLayout(entry.layout);
  }
  save(id);
}
