import { activeFiles, local, api } from './shared.js';
import { icon, esc } from '../ui/icons.js';
import { art } from './files/index.js';

export function imageFiles() { return activeFiles().filter(f => ['image', 'art'].includes(f.type)); }
export function renderGallery() {
  const images = imageFiles(); local.gallery.index = Math.min(local.gallery.index, Math.max(0, images.length - 1));
  const file = images[local.gallery.index];
  if (!file) return `<div class="app-empty">${icon('photo')}<h2>Ваша галерея</h2><p>Загрузите изображение в файловом менеджере.</p><button data-open="files" class="soft-button">Открыть файлы</button></div>`;
  return `<div class="gallery-layout"><div class="gallery-toolbar app-toolbar"><span>${esc(file.name)}</span><div><button class="icon-button ${file.favorite ? 'favorite-active' : ''}" data-action="gallery-favorite" aria-label="В избранное">${icon('heart')}</button><button class="icon-button" data-action="gallery-wallpaper" aria-label="Установить обои">${icon('desktop')}</button><button class="icon-button" data-action="gallery-download" aria-label="Скачать изображение">${icon('download')}</button></div></div><div class="gallery-stage"><button class="gallery-arrow left" data-action="gallery-prev" aria-label="Предыдущее изображение">${icon('back')}</button>${art(file)}<button class="gallery-arrow right" data-action="gallery-next" aria-label="Следующее изображение">${icon('chevron')}</button></div><div class="gallery-filmstrip">${images.map((f, i) => `<button class="${i === local.gallery.index ? 'selected' : ''}" data-action="gallery-select" data-id="${i}" aria-label="${esc(f.name)}">${art(f)}</button>`).join('')}<span>${local.gallery.index + 1} / ${images.length}</span></div></div>`;
}
export function galleryDownload() {
  const file = imageFiles()[local.gallery.index];
  if (file.type === 'image') { const a = document.createElement('a'); a.href = file.src; a.download = file.name.endsWith('.png') ? file.name : file.name + '.png'; a.click(); }
  else api.toast('Это встроенная иллюстрация. Скачайте обои «Тихая форма».');
}
export function galleryClick(id, e, root, action, key, file) {
  if (action === 'gallery-next' || action === 'gallery-prev') { const count = imageFiles().length; local.gallery.index = (local.gallery.index + (action.endsWith('next') ? 1 : -1) + count) % count; api.refresh('gallery'); }
  if (action === 'gallery-select') { local.gallery.index = Number(key); api.refresh('gallery'); }
  if (action === 'gallery-favorite') { const f = imageFiles()[local.gallery.index]; f.favorite = !f.favorite; api.persist(); api.refresh('gallery'); api.refresh('files'); }
  if (action === 'gallery-download') galleryDownload();
  if (action === 'gallery-wallpaper') { const f = imageFiles()[local.gallery.index]; if (f.type === 'image') { api.state.settings.customWallpaper = f.src; document.querySelector('#desktop').style.setProperty('--wallpaper-image', `url("${f.src.replace(/["\n\r\\]/g, '')}")`); api.persist(); api.toast('Обои изменены'); } else api.toast('Выберите изображение, чтобы установить обои'); }
}
