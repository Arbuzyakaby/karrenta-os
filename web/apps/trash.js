import { api, markDeleted } from './shared.js';
import { icon, esc } from '../ui/icons.js';

export function renderTrash() {
  const deleted = api.state.files.filter(f => f.deleted && !api.state.files.find(p => p.id === f.parent)?.deleted);
  return `<div class="trash-layout"><div class="trash-heading"><div><h1>Корзина</h1><p>${deleted.length ? 'Передумать — тоже можно.' : 'Ничего лишнего.'}</p></div>${deleted.length ? '<button class="soft-button" data-action="trash-empty">Очистить корзину</button>' : ''}</div>${deleted.length ? `<div class="trash-list">${deleted.map(f => `<div>${icon(f.type === 'folder' ? 'folder' : 'file')}<span>${esc(f.name)}</span><button class="soft-button" data-action="trash-restore" data-id="${f.id}">${icon('restore')}Восстановить</button></div>`).join('')}</div>` : `<div class="app-empty">${icon('trash')}<h2>Корзина пуста</h2><p>Удалённые файлы появятся здесь.<br>Их можно будет вернуть на место.</p></div>`}</div>`;
}
export function trashClick(id, e, root, action, key, file) {
  if (action === 'trash-restore') { markDeleted(key, false); api.persist(); api.refresh('trash'); api.refresh('files'); api.refresh('gallery'); api.toast('Файл восстановлен'); }
  if (action === 'trash-empty') { if(confirm('Удалить всё из корзины навсегда?')) api.fs.emptyTrash(); }
}
