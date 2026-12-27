import { esc, fileKind } from '../../ui/icons.js';
import { icon } from './glyph.js';
import { displayName, formatBytes, isVirtual, itemsLabel, objectsLabel, KNFS_QUOTA } from './view.js';

function tile(m, f, index) {
  const { catalog, ctx, view, api, command, art } = m;
  const folder = f.type === 'folder', image = fileKind(f) === 'image';
  const id = esc(f.id), name = esc(displayName(f,m.s)), selected = ctx.selected.has(f.id);
  const mark = f.id === api.state.desktopFolder ? 'desktop' : ({docs:'file',pictures:'photo',downloads:'download'})[f.id] || 'folder';
  const body = image ? art(f) : folder ? icon(mark) : `<p>${esc((f.content || '').slice(0,200))}</p>`;
  const meta = folder ? objectsLabel(catalog.inFolder(f.id).length) : image ? '' : formatBytes(catalog.size(f));
  return `<article class="board-cell tone-${index%6} ${image ? 'photo' : folder ? 'folder' : 'paper'} ${selected ? 'is-selected' : ''} ${ctx.cut.has(f.id) ? 'is-cut' : ''}"
      data-file-id="${id}" data-action="file-select" data-id="${id}" draggable="true" ${folder ? 'data-drop-folder="'+id+'"' : ''} role="option" aria-selected="${selected}" aria-label="${esc(f.name)}" title="${esc(f.name)}">
    ${body}
    <div class="board-caption">${view.renaming === f.id ? `<input class="ex-rename" data-rename="${id}" value="${esc(f.name)}" aria-label="Новое имя">` : '<b>'+name+'</b>'}
    <small>${meta}</small></div>
    ${command('menu','more','Действия с «'+f.name+'»',f.id)}
    <span class="ex-check">${selected ? icon('check') : ''}</span>
  </article>`;
}

function board(m) {
  const pins = m.groups.find(g=>g.kind === 'pins')?.items || [];
  const rest = m.groups.filter(g=>g.kind !== 'pins').flatMap(g=>g.items);
  const bytes = [...m.catalog.byId.values()].reduce((sum,f)=>sum+m.catalog.size(f),0);
  const show = files => files.map((f,i)=>tile(m,f,i)).join('');
  return `<div class="board-home">
    <section><h2>Папки</h2><div class="board-pins" role="listbox" aria-label="Закреплённые папки" aria-multiselectable="true">
      ${show(pins) || '<button data-action="file-nav" data-id="home">Все папки</button>'}
    </div></section>
    ${rest.length ? `<section class="board-feature"><h2>${m.groups.some(g=>g.kind === 'recent') ? 'Под рукой' : 'Избранное'}</h2><div role="listbox" aria-label="Быстрый доступ" aria-multiselectable="true">${show(rest.slice(0,2).sort((a,b)=>Number(fileKind(b)==='image')-Number(fileKind(a)==='image')))}</div></section>` : ''}
    <div class="board-places">
      <button data-action="file-nav" data-id="::pc">${icon('drive')}<span>Хранилище<small>${formatBytes(bytes)} из 5 МБ</small></span><progress value="${bytes}" max="${KNFS_QUOTA}"></progress></button>
      <button data-action="file-nav" data-id="::gallery">${icon('photo')}Галерея</button>
      <button data-open="trash">${icon('trash')}Корзина</button>
    </div>
    ${rest.length > 2 ? '<div class="board-grid" role="listbox" aria-label="Ещё файлы">'+show(rest.slice(2))+'</div>' : ''}
  </div>`;
}

function folderColumn(m) {
  const { view, catalog } = m;
  if (isVirtual(view.folder) || view.query || !m.s.explorerNavPane) return '';
  const parent = catalog.byId.get(view.folder)?.parent || 'home';
  const siblings = catalog.inFolder(parent).filter(f => f.type === 'folder');
  return `<nav class="board-siblings" aria-label="Соседние папки">
    <button data-action="file-nav" data-id="${esc(parent)}">${icon('up')}<b>${esc(m.label(parent))}</b></button>
    ${siblings.map(f=>`<button data-action="file-nav" data-id="${esc(f.id)}" data-drop-folder="${esc(f.id)}" aria-current="${f.id === view.folder ? 'page' : 'false'}">${icon('folder')}<span>${esc(f.name)}</span>${icon('chevron')}</button>`).join('')}
  </nav>`;
}

export function renderMosaic(m, parts) {
  const { view:v, s, ctx, command, groups } = m;
  const { selectionBar, tabs, pathBar, drives, preview, filter, count } = parts;
  const onHome = v.folder === '::home' && !v.query && v.filter === 'all';
  const homeBoard = onHome && v.view === 'medium';
  const links = [['::home','Обзор'],['home','Мои файлы'],['favorites','Избранное'],['recent','Недавние']];
  const body = homeBoard ? board(m) : groups.map(group => {
    if (v.view !== 'medium') return m.section(m,group,v.view);
    return `${group.name ? '<h2>'+esc(group.name)+'</h2>' : ''}<div class="board-grid" role="listbox" aria-label="${esc(m.name)}" aria-multiselectable="true">${group.items.map((f,i)=>tile(m,f,i)).join('')}</div>`;
  }).join('');
  const empty = v.query || v.filter !== 'all' ? 'Ничего не найдено' + command('reset-query','refresh','Сбросить поиск','','Сбросить') :
    isVirtual(v.folder) ? 'Здесь пока нет файлов' : 'Папка пуста' + command('new-folder','folderPlus','Создать папку','','Создать папку');
  return `<div class="lib tiled ${s.explorerCompact ? 'compact' : ''} ${s.explorerCheckboxes ? 'checks' : ''}" data-view="mosaic">
    <header class="board-top">
      <label class="lib-search">${icon('search')}<input type="search" data-field="file-search" aria-label="Поиск файлов" placeholder="Поиск по имени и тексту" value="${esc(v.query)}"></label>
      ${command('new','plus','Создать','','Создать')}
    </header>
    <nav class="board-pivots" aria-label="Разделы">${links.map(([key,title])=>`<button data-action="file-nav" data-id="${key}" aria-pressed="${v.folder===key || (key==='home'&&!isVirtual(v.folder))}">${title}</button>`).join('')}</nav>
    ${s.explorerTabs && v.tabs.length>1 ? tabs(v,m.label) : ''}
    ${onHome && !v.editingAddress ? '' : '<div class="lib-location">'+command('up','up','Уровнем выше')+pathBar(m)+command('filter-menu','sliders','Фильтр')+'</div>'}
    <div class="lib-work">
      ${folderColumn(m)}
      <main class="ex-main lib-scroll" tabindex="0" data-view="${esc(v.folder)}" ${isVirtual(v.folder) ? '' : 'data-drop-folder="'+esc(v.folder)+'"'}>
        ${v.query ? '<div class="lib-filters">'+filter+'</div>' : ''}
        ${v.folder==='::pc' && !v.query ? drives(m) : ''}
        ${body || '<div class="lib-empty">'+empty+'</div>'}
      </main>
      ${s.explorerPreviewPane || s.explorerDetailsPane ? '<aside class="lib-detail">'+preview(m)+'</aside>' : ''}
    </div>
    <footer class="lib-status">
      ${command('back','back','Назад','','',v.position ? '' : 'disabled')}${command('forward','arrowRight','Вперёд','','',v.position < v.history.length-1 ? '' : 'disabled')}
      ${s.explorerTabs && v.tabs.length===1 ? command('tab-new','tabs','Новая вкладка') : ''}
      <span aria-live="polite">${s.explorerStatusBar ? itemsLabel(count) : ''}</span>
      <div class="lib-actions" data-count="${count}">${selectionBar(v,ctx.clipboard)}</div>
    </footer>
  </div>`;
}
