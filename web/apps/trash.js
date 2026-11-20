import { api, markDeleted } from './shared.js';
import { icon, esc, appIcon, fileArt } from '../ui/icons.js';
import { formatBytes, fileBytes } from './files/view.js';

export function renderTrash() {
  const deleted = api.state.files.filter(f => f.deleted && !api.state.files.find(p => p.id === f.parent)?.deleted).sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0));
  const where = f => f.parent === 'home' ? 'K:' : (api.state.files.find(p => p.id === f.parent)?.name || 'K:');
  const size = f => f.type === 'folder' ? '' : formatBytes(fileBytes(f));
  return `<div class="as-trash"><header class="as-trash-head"><span class="as-trash-icon">${appIcon('trash')}</span><div><h1>Корзина</h1><p>${deleted.length ? `${deleted.length} шт. · можно вернуть на место` : 'Ничего лишнего.'}</p></div>${deleted.length ? `<div class="as-actions"><button class="soft-button" data-action="trash-restore-all">${icon('restoreItem')}Восстановить всё</button><button class="soft-button danger" data-action="trash-empty">${icon('trash')}Очистить</button></div>` : ''}</header>
  ${deleted.length ? `<div class="as-trash-table"><div class="as-trash-row head"><span>Имя</span><span>Исходное расположение</span><span>Удалён</span><span>Размер</span><span></span></div>${deleted.map(f => `<div class="as-trash-row"><span class="as-trash-name">${fileArt(f)}<b>${esc(f.name)}</b></span><span>${esc(where(f))}</span><span>${f.deletedAt ? new Date(f.deletedAt).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—'}</span><span>${size(f)}</span><span><button class="soft-button" data-action="trash-restore" data-id="${esc(f.id)}">${icon('restoreItem')}Вернуть</button></span></div>`).join('')}</div>` : `<div class="ex-empty">${icon('trash')}<h2>Корзина пуста</h2><p>Удалённые файлы появятся здесь. Их можно будет вернуть на место.</p></div>`}</div>`;
}
export function trashClick(id, e, root, action, key, file) {
  if (action === 'trash-restore') { markDeleted(key, false); api.persist(); api.refresh('trash'); api.refresh('files'); api.refresh('gallery'); api.toast('Файл восстановлен'); }
  if (action === 'trash-empty') { if(confirm('Удалить всё из корзины навсегда?')) { api.fs.emptyTrash(); api.persist(); api.refresh('trash'); } }
  if (action === 'trash-restore-all') { for (const f of api.state.files.filter(f => f.deleted && !api.state.files.find(p => p.id === f.parent)?.deleted)) { try { api.fs.restore(f.id); } catch {} } api.persist(); api.refresh('trash'); api.refresh('files'); api.refresh('gallery'); api.toast('Всё восстановлено'); }
}
