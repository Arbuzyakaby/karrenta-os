import { icon } from './glyph.js';
import { esc } from '../../ui/icons.js';
import { isVirtual } from './view.js';

function destination(model, id, glyph, title = model.label(id)) {
  return `<button data-action="file-nav" data-id="${esc(id)}" title="${esc(title)}" aria-label="${esc(title)}"
    ${model.view.folder === id ? 'aria-current="page"' : ''} ${isVirtual(id) ? '' : 'data-drop-folder="'+esc(id)+'"'}>
    ${icon(glyph)}<span>${esc(title)}</span></button>`;
}

function places(m) {
  return destination(m,'::home','home') + destination(m,'home','folder') + destination(m,'recent','clock') +
    destination(m,'favorites','star') + destination(m,'::gallery','photo') +
    (m.s.explorerShowDrives ? destination(m,'::pc','drive','Диски') : '');
}

function viewSwitch(m, style) {
  return '<div class="lib-switch">' + [['medium','grid','Сетка'],['list','list','Список']].map(([id,glyph,label]) =>
    m.command('view',glyph,label,id,'',`aria-pressed="${id === 'list' ? ['list','details','content'].includes(style) : !['list','details','content'].includes(style)}"`)).join('') + '</div>';
}

export function contour(m) {
  const { view, catalog, ctx, section } = m;
  const pinned = ctx.pinned.filter(id => catalog.byId.has(id));
  const tree = (folder, depth, seen) => catalog.inFolder(folder).filter(f => f.type === 'folder' && !seen.has(f.id)).map(f => {
    seen.add(f.id);
    const open = view.expanded.includes(f.id);
    const more = catalog.inFolder(f.id).some(child => child.type === 'folder');
    return `<div class="lib-branch" style="--level:${Math.min(depth,4)}">
      ${more ? m.command('tree',open ? 'chevronDown' : 'chevron',open ? 'Свернуть' : 'Развернуть',f.id,'','aria-expanded="'+open+'"') : ''}
      ${destination(m,f.id,'folder',f.name)}</div>
      ${more && open ? tree(f.id,depth+1,seen) : ''}`;
  }).join('');
  const nav = `<nav class="lib-rail" aria-label="Расположения">
    ${m.command('new','plus','Создать','','Создать')}${places(m)}
    ${pinned.length ? '<h2>Закреплено</h2>'+pinned.map(id=>destination(m,id,'pin')).join('') : ''}
    <h2>Папки</h2>${tree('home',0,new Set())}
    <button data-open="trash">${icon('trash')}<span>Корзина</span></button></nav>`;
  const style = view.view === 'medium' && !view.explicitLayout ? 'list' : view.view;
  return { nav, switcher:viewSwitch(m,style), content:m.groups.map(group => section(m,group,style)).join('') };
}
