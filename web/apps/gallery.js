import { activeFiles, local, api } from './shared.js';
import { icon, esc } from '../ui/icons.js';
import { formatDateLocale } from '../core/i18n.js';
import { art } from './files/index.js';
import { skyEmpty } from '../ui/empty.js';
import { renderGalleryModern } from './gallery-modern.js';

export function imageFiles() { return activeFiles().filter(f => ['image', 'art'].includes(f.type)); }
// 5.4 «Простор»: сетка с большими промежутками и плавающей панелью действий у выбранного снимка;
// в просмотре панель инструментов и лента миниатюр парят над снимком отдельными островками.
export function renderGallery() {
  const images = imageFiles(); local.gallery.index = Math.min(local.gallery.index, Math.max(0, images.length - 1));
  const file = images[local.gallery.index], g = local.gallery;
  const design = api?.state?.settings?.design;
  if (['mosaic', 'material'].includes(design)) {
    const favs = images.filter(f => f.favorite).length;
    return renderGalleryModern(design, { images, file, g, favs, esc, icon, art, api });
  }
  if (!file) return `<div class="air-gallery is-empty">${skyEmpty({ glyph: 'photo', title: 'Ваша галерея', text: 'Загрузите изображения в Проводнике или нарисуйте что-нибудь в Альбоме.', tone: 'violet', actions: `<button data-open="files" class="primary-button">${icon('explorer')}Открыть Проводник</button><button data-open="paint" class="soft-button">${icon('palette')}Альбом</button>` })}</div>`;
  const favs = images.filter(f => f.favorite).length;
  const actions = `${file.type === 'image' ? `<button class="icon-button" data-action="gallery-edit" aria-label="Изменить в Альбоме" title="Изменить в Альбоме">${icon('brush')}</button>` : ''}<button class="icon-button ${file.favorite ? 'is-selected' : ''}" data-action="gallery-favorite" aria-label="В избранное" title="В избранное" aria-pressed="${Boolean(file.favorite)}">${icon('heart')}</button><button class="icon-button" data-action="gallery-wallpaper" aria-label="Сделать обоями" title="Сделать обоями">${icon('wall')}</button><button class="icon-button" data-action="gallery-download" aria-label="Скачать" title="Скачать">${icon('download')}</button>`;
  if (g.grid) return `<div class="air-gallery grid-mode"><header class="air-gallery-head"><div><span class="air-kicker">${icon('photo')}Снимки и рисунки</span><h1>Галерея</h1><p>${images.length} изображ.${favs ? ` · ${favs} в избранном` : ''}</p></div><button class="air-pill" data-action="gallery-grid">${icon('preview')}<span>Просмотр</span></button></header>
    <div class="air-gallery-grid">${images.map((f, i) => `<button class="${i === g.index ? 'selected' : ''}" data-action="gallery-pick" data-id="${i}" aria-label="${esc(f.name)}" aria-pressed="${i === g.index}" title="Двойной щелчок — открыть">${art(f)}${f.favorite ? `<i class="air-gallery-fav">${icon('heart')}</i>` : ''}<span class="air-gallery-name">${esc(f.name)}</span></button>`).join('')}</div>
    <div class="air-gallery-dock" role="toolbar" aria-label="Выбранное изображение"><b>${esc(file.name)}</b><button class="air-pill" data-action="gallery-open" data-id="${g.index}">${icon('preview')}<span>Открыть</span></button>${actions}</div></div>`;
  const zoom = g.zoom || 1;
  return `<div class="air-gallery viewer ${g.info ? 'with-info' : ''}">
    <div class="air-gallery-body"><div class="air-gallery-stage gallery-stage"><button class="air-gallery-arrow left" data-action="gallery-prev" aria-label="Предыдущее">${icon('back')}</button><div class="air-gallery-photo" style="--zoom:${zoom};--rot:${g.rotate || 0}deg">${art(file)}</div><button class="air-gallery-arrow right" data-action="gallery-next" aria-label="Следующее">${icon('chevron')}</button></div>
    ${g.info ? `<aside class="air-gallery-info"><h3>Сведения</h3><dl><div><dt>Имя</dt><dd>${esc(file.name)}</dd></div><div><dt>Тип</dt><dd>${file.type === 'art' ? 'Встроенный рисунок' : 'Изображение'}</dd></div><div><dt>Размер</dt><dd>${Math.max(1, Math.round((file.src || '').length * .75 / 1024))} КБ</dd></div>${file.created ? `<div><dt>Добавлено</dt><dd>${formatDateLocale(new Date(file.created), { day: 'numeric', month: 'long', year: 'numeric' })}</dd></div>` : ''}<div><dt>Путь</dt><dd>${esc(api.fs.path(file.id).replace('/home/guest', 'K:'))}</dd></div></dl></aside>` : ''}</div>
    <header class="air-gallery-bar" role="toolbar" aria-label="Просмотр"><div class="air-island"><button class="icon-button" data-action="gallery-grid" aria-label="Все изображения" title="Все изображения">${icon('grid')}</button><div class="air-gallery-title"><b>${esc(file.name)}</b><small>${local.gallery.index + 1} из ${images.length}</small></div></div>
      <div class="air-island"><button class="icon-button" data-action="gallery-zoom" data-id="-1" aria-label="Уменьшить">${icon('minus')}</button><span class="air-zoom">${Math.round(zoom * 100)} %</span><button class="icon-button" data-action="gallery-zoom" data-id="1" aria-label="Увеличить">${icon('plus')}</button><button class="icon-button" data-action="gallery-rotate" aria-label="Повернуть" title="Повернуть">${icon('rotateRight')}</button></div>
      <div class="air-island">${actions}<button class="icon-button" data-action="gallery-info" aria-label="Сведения" title="Сведения" aria-pressed="${Boolean(g.info)}">${icon('info')}</button></div></header>
    <div class="air-gallery-strip gallery-filmstrip">${images.map((f, i) => `<button class="${i === local.gallery.index ? 'selected' : ''}" data-action="gallery-select" data-id="${i}" aria-label="${esc(f.name)}">${art(f)}</button>`).join('')}</div>
  </div>`;
}
export function galleryDownload() {
  const file = imageFiles()[local.gallery.index];
  if (!file) return;
  if (file.type === 'image') { const a = document.createElement('a'); a.href = file.src; a.download = file.name.endsWith('.png') ? file.name : file.name + '.png'; a.click(); }
  else api.toast('Это встроенная иллюстрация. Скачайте обои «Тихая форма».');
}
export function galleryClick(id, e, root, action, key, file) {
  if (action === 'gallery-next' || action === 'gallery-prev') { const count = imageFiles().length; if (!count) return; local.gallery.zoom = 1; local.gallery.rotate = 0; local.gallery.index = (local.gallery.index + (action.endsWith('next') ? 1 : -1) + count) % count; api.refresh('gallery'); }
  if (action === 'gallery-select') { const idx = Number(key); if (!Number.isFinite(idx)) return; local.gallery.index = idx; local.gallery.zoom = 1; local.gallery.rotate = 0; api.refresh('gallery'); }
  if (action === 'gallery-pick') { const idx = Number(key); if (!Number.isFinite(idx)) return; local.gallery.index = idx; if (e.detail >= 2) { local.gallery.grid = false; local.gallery.zoom = 1; local.gallery.rotate = 0; } api.refresh('gallery'); }
  if (action === 'gallery-open') { const idx = Number(key); if (!Number.isFinite(idx)) return; local.gallery.index = idx; local.gallery.grid = false; api.refresh('gallery'); }
  if (action === 'gallery-grid') { local.gallery.grid = !local.gallery.grid; api.refresh('gallery'); }
  if (action === 'gallery-info') { local.gallery.info = !local.gallery.info; api.refresh('gallery'); }
  if (action === 'gallery-zoom') { local.gallery.zoom = Math.max(.25, Math.min(4, (local.gallery.zoom || 1) * (Number(key) > 0 ? 1.25 : .8))); api.refresh('gallery'); }
  if (action === 'gallery-rotate') { local.gallery.rotate = ((local.gallery.rotate || 0) + 90) % 360; api.refresh('gallery'); }
  if (action === 'gallery-favorite') { const f = imageFiles()[local.gallery.index]; if (!f) return; f.favorite = !f.favorite; api.persist(); api.refresh('gallery'); api.refresh('files'); }
  if (action === 'gallery-download') galleryDownload();
  if (action === 'gallery-edit') { const f = imageFiles()[local.gallery.index]; if (f?.type === 'image') api.open('paint', { fileId: f.id }); }
  if (action === 'gallery-wallpaper') { const f = imageFiles()[local.gallery.index]; if (!f) return; if (f.type === 'image') { api.state.settings.customWallpaper = f.src; document.querySelector('#desktop')?.style.setProperty('--wallpaper-image', `url("${f.src.replace(/["\n\r\\]/g, '')}")`); api.persist(); api.toast('Обои изменены'); } else api.toast('Выберите изображение, чтобы установить обои'); }
}
