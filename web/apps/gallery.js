import { activeFiles, local, api } from './shared.js';
import { icon, esc } from '../ui/icons.js';
import { formatDateLocale } from '../core/i18n.js';
import { art } from './files/index.js';
import { renderGalleryModern } from './gallery-modern.js';

export function imageFiles() { return activeFiles().filter(f => ['image', 'art'].includes(f.type)); }
// 5.4 «Простор»: сетка с большими промежутками и плавающей панелью действий у выбранного снимка;
// в просмотре панель инструментов и лента миниатюр парят над снимком отдельными островками.
export function renderGallery() {
  const images = imageFiles(); local.gallery.index = Math.min(local.gallery.index, Math.max(0, images.length - 1));
  const file = images[local.gallery.index], g = local.gallery;
  const favs = images.filter(f => f.favorite).length;
  return renderGalleryModern('mosaic', { images, file, g, favs, esc, icon, art, api });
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
