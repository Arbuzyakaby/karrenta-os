import { api, markDeleted } from './shared.js';
import { formatDateTimeLocale, translateText } from '../core/i18n.js';
import { formatBytes, fileBytes } from './files/view.js';
import { renderTrashModern } from './trash-modern.js';

// 5.4 «Простор»: вместо таблицы — карточки с исходным местом и датой; пустая корзина — небесная иллюстрация.
export function renderTrash() {
  const deleted = api.state.files.filter(f => f.deleted && !api.state.files.find(p => p.id === f.parent)?.deleted).sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0));
  const where = f => f.parent === 'home' ? 'K:' : (api.state.files.find(p => p.id === f.parent)?.name || 'K:');
  const size = f => f.type === 'folder' ? 'Папка' : formatBytes(fileBytes(f));
  const when = f => f.deletedAt ? formatDateTimeLocale(new Date(f.deletedAt), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
  return renderTrashModern('mosaic', { deleted, where, size, when });
}
export function trashClick(id, e, root, action, key, file) {
  if (action === 'trash-restore' && key) { markDeleted(key, false); api.persist(); api.refresh('trash'); api.refresh('files'); api.refresh('gallery'); api.toast('Файл восстановлен'); }
  if (action === 'trash-empty') { if(confirm(translateText('Удалить всё из корзины навсегда?'))) { api.fs.emptyTrash(); api.persist(); api.refresh('trash'); } }
  if (action === 'trash-restore-all') { for (const f of api.state.files.filter(f => f.deleted && !api.state.files.find(p => p.id === f.parent)?.deleted)) { try { api.fs.restore(f.id); } catch {} } api.persist(); api.refresh('trash'); api.refresh('files'); api.refresh('gallery'); api.toast('Всё восстановлено'); }
}
