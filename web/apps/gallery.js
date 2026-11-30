import { activeFiles, local, api } from './shared.js';
import { icon, esc } from '../ui/icons.js';
import { art } from './files/index.js';

export function imageFiles() { return activeFiles().filter(f => ['image', 'art'].includes(f.type)); }
export function renderGallery() {
  const images = imageFiles(); local.gallery.index = Math.min(local.gallery.index, Math.max(0, images.length - 1));
  const file = images[local.gallery.index], g = local.gallery;
  if (!file) return `<div class="ex-empty as-gallery-empty">${icon('photo')}<h2>Ваша галерея</h2><p>Загрузите изображения в Проводнике или нарисуйте что-нибудь в Альбоме.</p><div class="as-actions"><button data-open="files" class="primary-button">${icon('explorer')}Открыть Проводник</button><button data-open="paint" class="soft-button">${icon('palette')}Альбом</button></div></div>`;
  if (g.grid) return `<div class="as-gallery grid-mode"><header class="as-gallery-bar"><div class="as-gallery-title"><h1>Галерея</h1><small>${images.length} изображ.</small></div><div class="as-actions"><button class="soft-button" data-action="gallery-grid">${icon('gridLarge')}Просмотр</button></div></header><div class="as-gallery-grid">${images.map((f, i) => `<button class="${i === g.index ? 'selected' : ''}" data-action="gallery-open" data-id="${i}" aria-label="${esc(f.name)}">${art(f)}${f.favorite ? `<i class="as-gallery-fav">${icon('heart')}</i>` : ''}</button>`).join('')}</div></div>`;
  const zoom = g.zoom || 1;
  return `<div class="as-gallery viewer">
    <header class="as-gallery-bar"><button class="icon-button" data-action="gallery-grid" aria-label="Все изображения" title="Все изображения">${icon('grid')}</button><div class="as-gallery-title"><b>${esc(file.name)}</b><small>${local.gallery.index + 1} из ${images.length}${file.created ? ' · ' + new Date(file.created).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }) : ''}</small></div>
      <div class="as-gallery-tools"><button class="icon-button" data-action="gallery-zoom" data-id="-1" aria-label="Уменьшить">${icon('minus')}</button><span class="as-zoom">${Math.round(zoom * 100)} %</span><button class="icon-button" data-action="gallery-zoom" data-id="1" aria-label="Увеличить">${icon('plus')}</button><span class="ex-cmd-sep"></span>${file.type === 'image' ? `<button class="icon-button" data-action="gallery-edit" aria-label="Изменить в Альбоме" title="Изменить в Альбоме">${icon('brush')}</button>` : ''}<button class="icon-button" data-action="gallery-rotate" aria-label="Повернуть">${icon('refresh')}</button><button class="icon-button ${file.favorite ? 'is-selected' : ''}" data-action="gallery-favorite" aria-label="В избранное" aria-pressed="${Boolean(file.favorite)}">${icon('heart')}</button><button class="icon-button" data-action="gallery-wallpaper" aria-label="Сделать обоями" title="Сделать обоями">${icon('wall')}</button><button class="icon-button" data-action="gallery-download" aria-label="Скачать">${icon('download')}</button><button class="icon-button" data-action="gallery-info" aria-label="Сведения" aria-pressed="${Boolean(g.info)}">${icon('info')}</button></div></header>
    <div class="as-gallery-body"><div class="as-gallery-stage gallery-stage"><button class="as-gallery-arrow left" data-action="gallery-prev" aria-label="Предыдущее">${icon('back')}</button><div class="as-gallery-photo" style="--zoom:${zoom};--rot:${g.rotate || 0}deg">${art(file)}</div><button class="as-gallery-arrow right" data-action="gallery-next" aria-label="Следующее">${icon('chevron')}</button></div>
    ${g.info ? `<aside class="as-gallery-info"><h3>Сведения</h3><dl><div><dt>Имя</dt><dd>${esc(file.name)}</dd></div><div><dt>Тип</dt><dd>${file.type === 'art' ? 'Встроенный рисунок' : 'Изображение'}</dd></div><div><dt>Размер</dt><dd>${Math.max(1, Math.round((file.src || '').length * .75 / 1024))} КБ</dd></div><div><dt>Путь</dt><dd>${esc(api.fs.path(file.id).replace('/home/guest', 'K:'))}</dd></div></dl></aside>` : ''}</div>
    <div class="as-gallery-strip gallery-filmstrip">${images.map((f, i) => `<button class="${i === local.gallery.index ? 'selected' : ''}" data-action="gallery-select" data-id="${i}" aria-label="${esc(f.name)}">${art(f)}</button>`).join('')}</div>
  </div>`;
}
export function galleryDownload() {
  const file = imageFiles()[local.gallery.index];
  if (file.type === 'image') { const a = document.createElement('a'); a.href = file.src; a.download = file.name.endsWith('.png') ? file.name : file.name + '.png'; a.click(); }
  else api.toast('Это встроенная иллюстрация. Скачайте обои «Тихая форма».');
}
export function galleryClick(id, e, root, action, key, file) {
  if (action === 'gallery-next' || action === 'gallery-prev') { local.gallery.zoom = 1; local.gallery.rotate = 0; const count = imageFiles().length; local.gallery.index = (local.gallery.index + (action.endsWith('next') ? 1 : -1) + count) % count; api.refresh('gallery'); }
  if (action === 'gallery-select') { local.gallery.index = Number(key); local.gallery.zoom = 1; local.gallery.rotate = 0; api.refresh('gallery'); }
  if (action === 'gallery-open') { local.gallery.index = Number(key); local.gallery.grid = false; api.refresh('gallery'); }
  if (action === 'gallery-grid') { local.gallery.grid = !local.gallery.grid; api.refresh('gallery'); }
  if (action === 'gallery-info') { local.gallery.info = !local.gallery.info; api.refresh('gallery'); }
  if (action === 'gallery-zoom') { local.gallery.zoom = Math.max(.25, Math.min(4, (local.gallery.zoom || 1) * (Number(key) > 0 ? 1.25 : .8))); api.refresh('gallery'); }
  if (action === 'gallery-rotate') { local.gallery.rotate = ((local.gallery.rotate || 0) + 90) % 360; api.refresh('gallery'); }
  if (action === 'gallery-favorite') { const f = imageFiles()[local.gallery.index]; f.favorite = !f.favorite; api.persist(); api.refresh('gallery'); api.refresh('files'); }
  if (action === 'gallery-download') galleryDownload();
  if (action === 'gallery-edit') { const f = imageFiles()[local.gallery.index]; if (f?.type === 'image') api.open('paint', { fileId: f.id }); }
  if (action === 'gallery-wallpaper') { const f = imageFiles()[local.gallery.index]; if (f.type === 'image') { api.state.settings.customWallpaper = f.src; document.querySelector('#desktop').style.setProperty('--wallpaper-image', `url("${f.src.replace(/["\n\r\\]/g, '')}")`); api.persist(); api.toast('Обои изменены'); } else api.toast('Выберите изображение, чтобы установить обои'); }
}
