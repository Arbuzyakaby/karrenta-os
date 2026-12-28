import { api, markDeleted } from './shared.js';
import { icon, esc, appIcon, fileArt } from '../ui/icons.js';
import { formatDateTimeLocale, translateText } from '../core/i18n.js';
import { formatBytes, fileBytes } from './files/view.js';
import { skyEmpty } from '../ui/empty.js';
import { renderTrashModern } from './trash-modern.js';

// 5.4 «Простор»: вместо таблицы — карточки с исходным местом и датой; пустая корзина — небесная иллюстрация.
export function renderTrash() {
  const deleted = api.state.files.filter(f => f.deleted && !api.state.files.find(p => p.id === f.parent)?.deleted).sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0));
  const where = f => f.parent === 'home' ? 'K:' : (api.state.files.find(p => p.id === f.parent)?.name || 'K:');
  const size = f => f.type === 'folder' ? 'Папка' : formatBytes(fileBytes(f));
  const when = f => f.deletedAt ? formatDateTimeLocale(new Date(f.deletedAt), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
  const design = api?.state?.settings?.design;
  if (design === 'mosaic' || design === 'material') return renderTrashModern(design, { deleted, where, size, when });
  return `<div class="air-trash"><header class="air-trash-head air-rise"><span class="air-trash-icon">${appIcon('trash')}</span><div><h1>Корзина</h1><p>${deleted.length ? `${deleted.length} шт. · всё можно вернуть на место` : 'Ничего лишнего.'}</p></div>${deleted.length ? `<div class="air-actions"><button class="soft-button" data-action="trash-restore-all">${icon('restoreItem')}Восстановить всё</button><button class="soft-button danger" data-action="trash-empty">${icon('trash')}Очистить</button></div>` : ''}</header>
  ${deleted.length ? `<div class="air-trash-grid">${deleted.map(f => `<article class="air-trash-card air-card"><span class="air-trash-art">${fileArt(f)}</span><div class="air-trash-text"><b title="${esc(f.name)}">${esc(f.name)}</b><small>${icon('folder')}${esc(where(f))}</small><small>${esc([when(f), size(f)].filter(Boolean).join(' · '))}</small></div><button class="soft-button" data-action="trash-restore" data-id="${esc(f.id)}" aria-label="Вернуть ${esc(f.name)}">${icon('restoreItem')}Вернуть</button></article>`).join('')}</div>` : skyEmpty({ glyph: 'trash', title: 'Корзина пуста', text: 'Удалённые файлы появятся здесь. Их можно будет вернуть на место.', tone: 'mint' })}</div>`;
}
export function trashClick(id, e, root, action, key, file) {
  if (action === 'trash-restore' && key) { markDeleted(key, false); api.persist(); api.refresh('trash'); api.refresh('files'); api.refresh('gallery'); api.toast('Файл восстановлен'); }
  if (action === 'trash-empty') { if(confirm(translateText('Удалить всё из корзины навсегда?'))) { api.fs.emptyTrash(); api.persist(); api.refresh('trash'); } }
  if (action === 'trash-restore-all') { for (const f of api.state.files.filter(f => f.deleted && !api.state.files.find(p => p.id === f.parent)?.deleted)) { try { api.fs.restore(f.id); } catch {} } api.persist(); api.refresh('trash'); api.refresh('files'); api.refresh('gallery'); api.toast('Всё восстановлено'); }
}
