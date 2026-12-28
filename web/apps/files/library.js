import { icon } from './glyph.js';
import { esc, fileKind } from '../../ui/icons.js';
import { itemsLabel, objectsLabel, displayName, typeLabel, formatBytes, stamp, dateLabel, PLACES, isVirtual, KNFS_QUOTA } from './view.js';
import { collections } from './catalog.js';
import { renderMosaic } from './mosaic.js';
import { contour } from './layouts.js';

export function command(action, glyph, hint, key = '', text = '', attrs = '') {
  return `<button type="button" class="lib-btn" data-action="file-${action}" data-id="${esc(key)}" title="${esc(hint)}" aria-label="${esc(hint)}" ${attrs}>${icon(glyph)}${text ? '<span>'+esc(text)+'</span>' : ''}</button>`;
}
const enabled = yes => yes ? '' : 'disabled';

export function selectionBar(view, clipboard) {
  const count = view.selected.length;
  if (!count) return (clipboard ? command('paste','paste','Вставить','','Вставить',enabled(!isVirtual(view.folder))) : '') +
    command('sort-menu','sort','Сортировка и группировка') + command('view-menu','layout','Вид папки') +
    command('pane','details','Сведения','details') + command('more-menu','more','Другие действия');
  const first = view.selected[0];
  return command('clear-selection','close','Отменить выделение') + `<b>${count}</b>` +
    (count === 1 ? command('open','external','Открыть',first) + command('rename','rename','Переименовать',first) : '') +
    command('copy','copy','Копировать') + command('cut','cut','Вырезать') +
    command('delete-selected','trash','В корзину') + command('menu','more','Действия с выбранным',first);
}

function tabs(view, label) {
  const strip = view.tabs.map((tab,i) => {
    const title = label(i === view.tab ? view.folder : tab.folder);
    return `<div class="lib-tab ${i === view.tab ? 'current' : ''}"><button data-action="file-tab" data-id="${i}" aria-pressed="${i === view.tab}">${esc(title)}</button>${view.tabs.length > 1 ? command('tab-close','close','Закрыть вкладку ' + title,i) : ''}</div>`;
  }).join('');
  return `<nav class="lib-tabs" aria-label="Вкладки">${strip}${command('tab-new','plus','Новая вкладка')}</nav>`;
}

function pathBar({ catalog, view, api }) {
  const parts = catalog.path(view.folder);
  const trail = parts.map(({ id,name }) => `<button data-action="file-nav" data-id="${esc(id)}" ${isVirtual(id) ? '' : 'data-drop-folder="'+esc(id)+'"'}>${esc(name)}</button>`).join(icon('chevron'));
  const address = isVirtual(view.folder) ? PLACES[view.folder][0] : api.fs.path(view.folder).replace('/home/guest','K:');
  return view.editingAddress ? `<input data-field="file-address" value="${esc(address)}" aria-label="Адрес" spellcheck="false">` :
    `<div class="lib-path">${trail}${command('address-edit','edit','Ввести путь')}</div>`;
}

function drives({ catalog, ctx }) {
  const bytes = [...catalog.byId.values()].reduce((sum,f) => sum + catalog.size(f),0);
  return `<div class="lib-drives">
    <button data-action="file-nav" data-id="home" data-drop-folder="home">${icon('drive')}<span>Мои файлы · KNFS 2<small>${formatBytes(bytes)} из ${formatBytes(KNFS_QUOTA)}</small><progress value="${bytes}" max="${KNFS_QUOTA}"></progress></span></button>
    <button data-open="windows">${icon('pc')}<span>Мост Windows<small>${ctx.bridgeConnected ? 'Подключён' : 'Подключить'}</small></span></button>
    ${ctx.devices.map(d => `<button data-open="windows">${icon('usb')}<span>${esc(d.label || d.drive)}<small>Свободно ${formatBytes(d.free || 0)}</small></span></button>`).join('')}
  </div>`;
}

export function preview({ api, view, catalog, art }) {
  const files = view.selected.map(id => catalog.byId.get(id)).filter(Boolean);
  const f = files[0], image = f && fileKind(f) === 'image';
  const heading = api.state.settings.explorerPreviewPane ? 'Просмотр' : 'Сведения';
  const head = `<header>${heading}${command('pane','close','Скрыть панель',api.state.settings.explorerPreviewPane ? 'preview' : 'details')}</header>`;
  if (files.length !== 1) return head + `<p>${files.length ? 'Выбрано ' + itemsLabel(files.length) : 'Выберите файл или папку'}</p>`;
  const sample = image ? art(f) : f.type === 'text' && api.state.settings.explorerPreviewPane ?
    `<pre>${esc((f.content || '').slice(0,2000))}</pre>` : icon(f.type === 'folder' ? 'folder' : 'file');
  return `${head}<div class="lib-sample">${sample}</div><h3>${esc(f.name)}</h3><p>${esc(typeLabel(f))}${f.readonly ? ' · Только чтение' : ''}</p>
    <p>${f.type === 'folder' ? objectsLabel(catalog.inFolder(f.id).length) : formatBytes(catalog.size(f))}${f.version ? ' · v' + f.version : ''}</p>
    ${f.tags?.length ? `<p>${f.tags.map(t => '#' + esc(t)).join(' ')}</p>` : ''}
    <p>${dateLabel(stamp(f),true)}</p>${command('open','external','Открыть',f.id,'Открыть')}`;
}

function fileRow(model, f, i, style) {
  const { catalog, view, ctx, art, api } = model, s = api.state.settings;
  const folder = f.type === 'folder', image = fileKind(f) === 'image';
  const subtype = f.id === api.state.desktopFolder ? 'desktop' : ({downloads:'download',docs:'file',pictures:'photo'})[f.id];
  const glyph = image ? art(f) : icon(folder ? subtype || 'folder' : f.type === 'link' ? 'link' : fileKind(f) === 'code' ? 'code' : 'note');
  const name = displayName(f,s), id = esc(f.id);
  const summary = folder ? objectsLabel(catalog.inFolder(f.id).length) : formatBytes(catalog.size(f));
  const tagText = f.tags?.length ? ' · ' + f.tags.slice(0, 2).map(t => '#' + t).join(' ') : '';
  const lockText = f.readonly ? ' · 🔒' : '';
  const subtitle = (view.query ? model.label(f.parent) : folder ? summary : typeLabel(f)) + tagText + lockText;
  const selected = ctx.selected.has(f.id);
  const field = view.renaming === f.id ? `<input class="ex-rename" data-rename="${id}" value="${esc(f.name)}" aria-label="Новое имя">` : `<b>${esc(name)}</b>`;
  return `<article class="lib-file tone-${i%6} ${folder ? 'folder' : image ? 'photo' : 'document'} ${selected ? 'is-selected' : ''} ${ctx.cut.has(f.id) ? 'is-cut' : ''}"
      data-file-id="${id}" data-action="file-select" data-id="${id}" draggable="true" ${folder ? 'data-drop-folder="'+id+'"' : ''} role="option" aria-selected="${selected}" aria-label="${esc(f.name)}" title="${esc(f.name)}">
    <span class="lib-symbol">${glyph}</span><div class="lib-filename">${field}<small>${esc(subtitle)}</small></div>
    ${style === 'content' && f.type === 'text' ? '<p>'+esc((f.content || '').slice(0,140))+'</p>' : ''}
    <time>${dateLabel(stamp(f))}</time><span class="lib-bytes">${folder ? '' : summary}</span>
    ${command('favorite',f.favorite ? 'starFill' : 'star', f.favorite ? 'Убрать из избранного' : 'В избранное',f.id,'','aria-pressed="'+Boolean(f.favorite)+'"')}
    ${command('menu','moreV','Действия с «'+f.name+'»',f.id)}
    <span class="ex-check">${selected ? icon('check') : ''}</span></article>`;
}

export function section(model, group, style) {
  const title = group.name ? `<h2>${esc(group.name)} <small>${group.items.length}</small></h2>` : '';
  const headers = style === 'details' ? '<div class="lib-columns">' +
    [['name','Имя'],['modified','Изменено'],['size','Размер']].map(([key,title]) =>
      `<button data-action="file-sort" data-id="${key}">${title}${model.view.sort === key ? icon(model.view.dir === 'asc' ? 'chevronUp' : 'chevronDown') : ''}</button>`).join('') + '</div>' : '';
  return `<section class="lib-section ${group.kind}">${title}${headers}<div class="lib-items layout-${style}" role="listbox" aria-label="${esc(group.name || model.name)}" aria-multiselectable="true">${group.items.map((f,i)=>fileRow(model,f,i,style)).join('')}</div></section>`;
}

export function renderLibrary(api, view, catalog, ctx, art) {
  const s = api.state.settings, isMosaic = s.design === 'mosaic';
  const label = id => isVirtual(id) ? PLACES[id][0] : id === 'home' ? 'Мои файлы' : catalog.byId.get(id)?.name || 'Папка';
  const groups = collections(catalog,view,s,ctx.pinned);
  const shown = new Set(groups.flatMap(g => g.items.map(f => f.id)));
  view.selected = view.selected.filter(id => shown.has(id));
  ctx.selected = new Set(view.selected);
  const model = { command, section, api, view, catalog, ctx, art, label, name:label(view.folder), groups, s };
  const filter = [['all','Все'],['folders','Папки'],['docs','Документы'],['images','Фото']].map(([id,title]) =>
    `<button data-action="file-filter" data-id="${id}" aria-pressed="${view.filter === id}">${title}</button>`).join('');
  if (isMosaic) return renderMosaic(model, { selectionBar, tabs, pathBar, drives, preview, filter, count:shown.size });
  const mode = contour(model);
  const panes = s.explorerDetailsPane || s.explorerPreviewPane;
  const empty = view.query || view.filter !== 'all' ? `Ничего не найдено${command('reset-query','refresh','Сбросить поиск','','Сбросить')}` :
    isVirtual(view.folder) ? 'Здесь пока ничего нет' : `Папка пуста${command('new-folder','folderPlus','Создать папку','','Создать папку')}`;
  return `<div class="lib tonal ${s.explorerCompact ? 'compact' : ''} ${s.explorerCheckboxes ? 'checks' : ''} ${view.drawer ? 'drawer' : ''}" data-view="${s.design}" data-nav="${s.explorerNavPane !== false}">
    ${view.drawer ? '<button class="lib-shade" data-action="file-drawer" aria-label="Закрыть навигацию"></button>' : ''}
    ${s.explorerNavPane !== false || view.drawer ? mode.nav : ''}
    <div class="lib-body">
      <header class="lib-top">
        ${command('drawer','sidebar','Навигация')}${command('back','back','Назад','','',enabled(view.position > 0))}
        ${command('forward','chevron','Вперёд','','',enabled(view.position < view.history.length-1))}
        ${command('up','up','Уровнем выше','','',enabled(view.folder !== '::home'))}
        <label class="lib-search">${icon('search')}<input type="search" data-field="file-search" aria-label="Поиск файлов" placeholder="Поиск по имени и тексту" value="${esc(view.query)}" autocomplete="off"></label>
        ${s.explorerTabs !== false && view.tabs.length === 1 ? command('tab-new','tabs','Новая вкладка') : ''}
        ${command('new','plus','Создать','','Создать')}
      </header>
      ${s.explorerTabs !== false && view.tabs.length > 1 ? tabs(view,label) : ''}
      <div class="lib-location">${pathBar(model)}<div class="lib-actions" data-count="${shown.size}">${selectionBar(view,ctx.clipboard)}</div></div>
      <div class="lib-work">
        <main class="ex-main lib-scroll" tabindex="0" data-view="${esc(view.folder)}" ${isVirtual(view.folder) ? '' : 'data-drop-folder="'+esc(view.folder)+'"'}>
          <div class="lib-heading"><h1>${view.query ? 'Результаты' : esc(model.name)}</h1>${mode.switcher}</div>
          <div class="lib-filters">${filter}</div>
          ${view.folder === '::pc' && !view.query ? drives(model) : ''}
          ${mode.content || '<div class="lib-empty">'+empty+'</div>'}
        </main>
        ${panes ? '<aside class="lib-detail">'+preview(model)+'</aside>' : ''}
      </div>
      ${s.explorerStatusBar !== false ? `<footer class="lib-status"><span aria-live="polite">${itemsLabel(shown.size)}</span>${command('refresh','refresh','Обновить')}${command('pane','preview','Просмотр','preview')}${command('options','settings','Параметры Проводника')}</footer>` : ''}
    </div>
  </div>`;
}
