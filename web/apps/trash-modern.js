// KarrentaOS 6.0 — Корзина для «Мозаики» (mos-trash) и «Контура» (knt-trash).
import { icon, esc, appIcon, fileArt, fileKind } from '../ui/icons.js';
import { formatBytes, fileBytes } from './files/view.js';

const KIND_LABELS = {
  folder: 'Папка',
  image: 'Изображение',
  code: 'Код',
  data: 'Данные',
  markdown: 'Markdown',
  text: 'Документ',
};

function trashSummary(deleted) {
  const bytes = deleted.reduce((sum, f) => sum + (f.type === 'folder' ? 0 : fileBytes(f)), 0);
  const count = deleted.length;
  return { count, bytes, bytesLabel: formatBytes(bytes) };
}

function renderMosaicTrash(deleted, where, size, when) {
  const { count, bytesLabel } = trashSummary(deleted);
  const items = deleted.map((f, idx) => {
    const kind = fileKind(f);
    const meta = [when(f), size(f)].filter(Boolean).join(' · ');
    return `<article class="mos-trash-tile" data-kind="${esc(kind)}" style="--i:${Math.min(idx, 12)}">
      <span class="mos-trash-strip" aria-hidden="true"></span>
      <span class="mos-trash-art">${fileArt(f)}</span>
      <div class="mos-trash-info">
        <b title="${esc(f.name)}">${esc(f.name)}</b>
        <div class="mos-trash-meta">
          <span class="mos-trash-path">${icon('folder')}${esc(where(f))}</span>
          <span class="mos-trash-kind">${esc(KIND_LABELS[kind] || 'Файл')}</span>
          ${meta ? `<span class="mos-trash-date">${esc(meta)}</span>` : ''}
        </div>
      </div>
      <button class="mos-trash-btn mos-trash-restore" data-action="trash-restore" data-id="${esc(f.id)}" aria-label="Вернуть ${esc(f.name)}">${icon('restoreItem')}<span>Вернуть</span></button>
    </article>`;
  }).join('');

  return `<div class="mos-trash">
    <header class="mos-trash-bar">
      <div class="mos-trash-brand">
        <span class="mos-trash-badge" aria-hidden="true">${appIcon('trash')}</span>
        <div class="mos-trash-heading">
          <h1>Корзина</h1>
          <p>${count ? `${count} шт. · ${esc(bytesLabel)} · можно восстановить` : 'Пусто — удалённых объектов нет'}</p>
        </div>
      </div>
      ${count ? `<div class="mos-trash-actions">
        <button class="mos-trash-btn is-accent" data-action="trash-restore-all">${icon('restoreItem')}<span>Восстановить всё</span></button>
        <button class="mos-trash-btn is-danger" data-action="trash-empty">${icon('trash')}<span>Очистить</span></button>
      </div>` : ''}
    </header>
    ${count
      ? `<section class="mos-trash-list" aria-label="Удалённые файлы">${items}</section>
         <footer class="mos-trash-status" role="status">
           <span>${count} ${count === 1 ? 'объект' : count < 5 ? 'объекта' : 'объектов'} в корзине</span>
           <b>${esc(bytesLabel)}</b>
         </footer>`
      : `<section class="mos-trash-empty" aria-label="Корзина пуста">
           <div class="mos-trash-empty-grid" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
           <span class="mos-trash-empty-glyph" aria-hidden="true">${icon('trash')}</span>
           <h2>Корзина пуста</h2>
           <p>Удалённые файлы и папки появятся здесь. Любой объект можно вернуть на исходное место.</p>
         </section>`}
  </div>`;
}

function renderKonturTrash(deleted, where, size, when) {
  const { count, bytesLabel } = trashSummary(deleted);
  const items = deleted.map((f, idx) => {
    const kind = fileKind(f);
    const meta = [when(f), size(f)].filter(Boolean).join(' · ');
    return `<article class="knt-trash-card" data-kind="${esc(kind)}" style="--i:${Math.min(idx, 12)}">
      <span class="knt-trash-badge" aria-hidden="true">${fileArt(f)}</span>
      <div class="knt-trash-info">
        <b title="${esc(f.name)}">${esc(f.name)}</b>
        <div class="knt-trash-meta">
          <span class="knt-trash-chip">${icon('folder')}${esc(where(f))}</span>
          <span class="knt-trash-sub">${esc(meta || KIND_LABELS[kind] || 'Файл')}</span>
        </div>
      </div>
      <button class="knt-trash-pill is-tonal" data-action="trash-restore" data-id="${esc(f.id)}" aria-label="Вернуть ${esc(f.name)}">${icon('restoreItem')}<span>Вернуть</span></button>
    </article>`;
  }).join('');

  return `<div class="knt-trash">
    <header class="knt-trash-banner">
      <div class="knt-trash-brand">
        <span class="knt-trash-icon" aria-hidden="true">${appIcon('trash')}</span>
        <div>
          <h1>Корзина</h1>
          <p>${count ? `${count} шт. · ${esc(bytesLabel)} · всё можно вернуть на место` : 'Ничего лишнего — корзина свободна'}</p>
        </div>
      </div>
      ${count ? `<div class="knt-trash-actions">
        <button class="knt-trash-pill is-primary" data-action="trash-restore-all">${icon('restoreItem')}<span>Восстановить всё</span></button>
        <button class="knt-trash-pill is-danger" data-action="trash-empty">${icon('trash')}<span>Очистить</span></button>
      </div>` : ''}
    </header>
    ${count
      ? `<section class="knt-trash-list" aria-label="Удалённые файлы">${items}</section>`
      : `<section class="knt-trash-empty" aria-label="Корзина пуста">
           <span class="knt-trash-empty-ring" aria-hidden="true">${icon('trash')}</span>
           <h2>Корзина пуста</h2>
           <p>Удалённые файлы появятся здесь в виде карточек. Их можно будет вернуть в исходную папку одним нажатием.</p>
         </section>`}
  </div>`;
}

export function renderTrashModern(design, { deleted = [], where, size, when }) {
  return design === 'material'
    ? renderKonturTrash(deleted, where, size, when)
    : renderMosaicTrash(deleted, where, size, when);
}
