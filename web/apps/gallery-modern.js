// KarrentaOS 6.0 — «Мозаика» (mos-gallery) и «Контур» (knt-gallery) для Галереи.
// Состояние и обработчики остаются в gallery.js.
import { formatDateLocale } from '../core/i18n.js';

function fileActions(file, prefix, icon) {
  const edit = file.type === 'image'
    ? `<button type="button" class="${prefix}-btn" data-action="gallery-edit" aria-label="Изменить в Альбоме" title="Изменить в Альбоме">${icon('brush')}</button>`
    : '';
  return `${edit}
    <button type="button" class="${prefix}-btn ${file.favorite ? 'is-selected' : ''}" data-action="gallery-favorite" aria-label="В избранное" title="В избранное" aria-pressed="${Boolean(file.favorite)}">${icon('heart')}</button>
    <button type="button" class="${prefix}-btn" data-action="gallery-wallpaper" aria-label="Сделать обоями" title="Сделать обоями">${icon('wall')}</button>
    <button type="button" class="${prefix}-btn" data-action="gallery-download" aria-label="Скачать" title="Скачать">${icon('download')}</button>`;
}

function emptyState(prefix, icon) {
  return `<div class="${prefix} is-empty">
    <div class="${prefix}-empty">
      <div class="${prefix}-empty-mark" aria-hidden="true">${icon('photo')}</div>
      <h1>Ваша галерея</h1>
      <p>Загрузите изображения в Проводнике или нарисуйте что-нибудь в Альбоме.</p>
      <div class="${prefix}-empty-actions">
        <button type="button" data-open="files" class="${prefix}-cta primary">${icon('explorer')}<span>Открыть Проводник</span></button>
        <button type="button" data-open="paint" class="${prefix}-cta">${icon('palette')}<span>Альбом</span></button>
      </div>
    </div>
  </div>`;
}

function detailsPanel(file, prefix, esc, api) {
  const kb = Math.max(1, Math.round((file.src || '').length * 0.75 / 1024));
  const created = file.created
    ? `<div><dt>Добавлено</dt><dd>${esc(formatDateLocale(new Date(file.created), { day: 'numeric', month: 'long', year: 'numeric' }))}</dd></div>`
    : '';
  const path = api.fs.path(file.id).replace('/home/guest', 'K:');
  return `<aside class="${prefix}-info" aria-label="Сведения об изображении">
    <h3>Сведения</h3>
    <dl>
      <div><dt>Имя</dt><dd>${esc(file.name)}</dd></div>
      <div><dt>Тип</dt><dd>${file.type === 'art' ? 'Встроенный рисунок' : 'Изображение'}</dd></div>
      <div><dt>Размер</dt><dd>${kb} КБ</dd></div>
      ${created}
      <div><dt>Путь</dt><dd>${esc(path)}</dd></div>
    </dl>
  </aside>`;
}

export function renderGalleryModern(design, { images, file, g, favs, esc, icon, art, api }) {
  const prefix = design === 'mosaic' ? 'mos-gallery' : 'knt-gallery';

  if (!file) return emptyState(prefix, icon);

  const actions = fileActions(file, prefix, icon);

  if (g.grid) {
    const tiles = images.map((f, i) => {
      const selected = i === g.index;
      return `<button type="button" class="${prefix}-tile ${selected ? 'selected' : ''}" data-action="gallery-pick" data-id="${i}" aria-label="${esc(f.name)}" aria-pressed="${selected}" title="Двойной щелчок — открыть">
        <span class="${prefix}-media">${art(f)}</span>
        ${f.favorite ? `<i class="${prefix}-fav" aria-hidden="true">${icon('heart')}</i>` : ''}
        <span class="${prefix}-caption">${esc(f.name)}</span>
      </button>`;
    }).join('');

    return `<div class="${prefix} grid-mode">
      <header class="${prefix}-head">
        <div>
          <span class="${prefix}-kicker">${icon('photo')}<span>Снимки и рисунки</span></span>
          <h1>Галерея</h1>
          <p>${images.length} изображ.${favs ? ` · ${favs} в избранном` : ''}</p>
        </div>
        <button type="button" class="${prefix}-mode-btn" data-action="gallery-grid">${icon('preview')}<span>Просмотр</span></button>
      </header>
      <div class="${prefix}-grid" role="list" aria-label="Изображения">${tiles}</div>
      <div class="${prefix}-dock" role="toolbar" aria-label="Выбранное изображение">
        <b>${esc(file.name)}</b>
        <div class="${prefix}-dock-actions">
          <button type="button" class="${prefix}-open-btn" data-action="gallery-open" data-id="${g.index}">${icon('preview')}<span>Открыть</span></button>
          ${actions}
        </div>
      </div>
    </div>`;
  }

  const zoom = g.zoom || 1;
  const thumbs = images.map((f, i) => {
    const selected = i === g.index;
    return `<button type="button" class="${selected ? 'selected' : ''}" data-action="gallery-select" data-id="${i}" aria-label="${esc(f.name)}" aria-current="${selected}">${art(f)}</button>`;
  }).join('');

  return `<div class="${prefix} viewer ${g.info ? 'with-info' : ''}">
    <header class="${prefix}-bar" role="toolbar" aria-label="Просмотр">
      <div class="${prefix}-group is-left">
        <button type="button" class="${prefix}-btn" data-action="gallery-grid" aria-label="Все изображения" title="Все изображения">${icon('grid')}</button>
        <div class="${prefix}-title"><b>${esc(file.name)}</b><small>${g.index + 1} из ${images.length}</small></div>
      </div>
      <div class="${prefix}-group is-zoom">
        <button type="button" class="${prefix}-btn" data-action="gallery-zoom" data-id="-1" aria-label="Уменьшить">${icon('minus')}</button>
        <span class="${prefix}-zoom">${Math.round(zoom * 100)} %</span>
        <button type="button" class="${prefix}-btn" data-action="gallery-zoom" data-id="1" aria-label="Увеличить">${icon('plus')}</button>
        <button type="button" class="${prefix}-btn" data-action="gallery-rotate" aria-label="Повернуть" title="Повернуть">${icon('rotateRight')}</button>
      </div>
      <div class="${prefix}-group is-right">
        ${actions}
        <button type="button" class="${prefix}-btn ${g.info ? 'is-selected' : ''}" data-action="gallery-info" aria-label="Сведения" title="Сведения" aria-pressed="${Boolean(g.info)}">${icon('info')}</button>
      </div>
    </header>
    <div class="${prefix}-body">
      <div class="${prefix}-stage gallery-stage">
        <button type="button" class="${prefix}-arrow left" data-action="gallery-prev" aria-label="Предыдущее">${icon('back')}</button>
        <div class="${prefix}-photo" style="--zoom:${zoom};--rot:${g.rotate || 0}deg">${art(file)}</div>
        <button type="button" class="${prefix}-arrow right" data-action="gallery-next" aria-label="Следующее">${icon('chevron')}</button>
      </div>
      ${g.info ? detailsPanel(file, prefix, esc, api) : ''}
    </div>
    <div class="${prefix}-strip gallery-filmstrip" aria-label="Лента миниатюр">${thumbs}</div>
  </div>`;
}
