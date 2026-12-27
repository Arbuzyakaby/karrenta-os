// Альбом 2.0 — разметка. Слева направо: панель команд, строка параметров инструмента, лента инструментов,
// холст, панель «Цвет и слои», строка состояния. Меню и диалоги рисуются поверх, внутри окна.
import { icon, esc } from '../../ui/icons.js';
import { TOOL, PRESETS, BACKGROUNDS, BLENDS, PALETTE, EFFECTS, FONTS, MAX_LAYERS, optionKey, zoomLabel } from './engine.js';

const btn = (action, glyph, label, { id = '', on = false, disabled = false, text = false, cls = '', kbd = '' } = {}) =>
  `<button class="${text ? 'pa-btn' : 'icon-button pa-ibtn'} ${on ? 'on' : ''} ${cls}" data-extra="${action}" ${id !== '' ? `data-id="${esc(id)}"` : ''} ${disabled ? 'disabled' : ''} aria-label="${esc(label)}" title="${esc(label + (kbd ? ` (${kbd})` : ''))}" ${on ? 'aria-pressed="true"' : ''}>${icon(glyph)}${text ? `<span>${esc(label)}</span>` : ''}</button>`;
const range = (field, label, value, min, max, unit = '') => `<label class="pa-opt pa-range"><span>${label}</span><input type="range" min="${min}" max="${max}" value="${value}" data-pa-input="${field}" aria-label="${label}"><output data-pa-out="${field}">${value}${unit}</output></label>`;

export function toolControls(P) {
  const tool = TOOL[P.tool], key = optionKey(P.tool), o = P.options[key] || {};
  let controls = '';
  if (tool.group === 'paint') controls = range('size', 'Размер', o.size, 1, 200, ' px') + range('opacity', 'Плотность', o.opacity, 1, 100, ' %') + (P.tool === 'spray' || P.tool === 'pencil' || P.tool === 'marker' ? '' : range('hardness', 'Жёсткость', o.hardness, 0, 100, ' %')) + (P.tool === 'spray' ? '' : range('smoothing', 'Сглаживание', o.smoothing, 0, 100, ' %'));
  if (tool.group === 'shape') controls = range('size', 'Толщина', o.size, 1, 80, ' px') + range('opacity', 'Плотность', o.opacity, 1, 100, ' %') + (P.tool === 'line' || P.tool === 'arrow' ? '' : `<div class="pa-opt pa-seg" role="radiogroup" aria-label="Вид фигуры">${[['stroke', 'Контур'], ['fill', 'Заливка'], ['both', 'Контур и заливка']].map(([v, l]) => `<button role="radio" aria-checked="${o.mode === v}" class="${o.mode === v ? 'on' : ''}" data-extra="pa-opt" data-id="mode=${v}">${l}</button>`).join('')}</div>`);
  if (tool.group === 'fill') controls = range('tolerance', 'Допуск', o.tolerance, 0, 100, ' %') + range('opacity', 'Плотность', o.opacity, 1, 100, ' %');
  if (tool.group === 'text') controls = range('size', 'Кегль', o.size, 8, 240, ' px') + `<label class="pa-opt"><span>Шрифт</span><select data-pa-input="font" aria-label="Шрифт">${Object.entries(FONTS).map(([k, [name]]) => `<option value="${k}" ${o.font === k ? 'selected' : ''}>${name}</option>`).join('')}</select></label><button class="pa-btn ${o.bold ? 'on' : ''}" data-extra="pa-opt" data-id="bold=${!o.bold}" aria-pressed="${Boolean(o.bold)}"><b>Ж</b><span>Жирный</span></button>` + range('opacity', 'Плотность', o.opacity, 1, 100, ' %');
  return controls;
}
function optionsBar(P) {
  const tool = TOOL[P.tool], controls = toolControls(P);
  return `<div class="pa-options" role="group" aria-label="Параметры инструмента"><span class="pa-tool-name">${icon(tool.icon)}<b>${tool.label}</b></span>${controls}<span class="pa-hint">${esc(tool.hint)}</span></div>`;
}
function toolRail(P) {
  const groups = [['brush', 'pencil', 'marker', 'spray', 'eraser'], ['fill', 'picker'], ['line', 'rect', 'ellipse', 'arrow', 'text'], ['move', 'hand']];
  return `<nav class="pa-tools" role="toolbar" aria-orientation="vertical" aria-label="Инструменты">${groups.map(g => g.map(id => { const t = TOOL[id]; return `<button class="pa-tool ${P.tool === id ? 'on' : ''}" data-extra="pa-tool" data-id="${id}" aria-pressed="${P.tool === id}" aria-label="${t.label}" title="${t.label} (${t.key.toUpperCase()})">${icon(t.icon)}</button>`; }).join('')).join('<span class="pa-rail-sep"></span>')}
    <span class="pa-rail-grow"></span>
    <div class="pa-chips" aria-label="Цвета"><label class="pa-chip primary" title="Основной цвет"><input type="color" value="${esc(P.primary)}" data-pa-input="primary" aria-label="Основной цвет"></label><label class="pa-chip secondary" title="Второй цвет — заливка фигур"><input type="color" value="${esc(P.secondary)}" data-pa-input="secondary" aria-label="Второй цвет"></label><button class="pa-swap" data-extra="pa-swap" aria-label="Поменять цвета местами" title="Поменять цвета (X)">${icon('swap')}</button></div>
  </nav>`;
}
function panel(P, doc) {
  const layer = doc.layers[doc.active];
  const layers = doc.layers.map((l, i) => ({ l, i })).reverse().map(({ l, i }) => `<div class="pa-layer ${i === doc.active ? 'on' : ''} ${l.visible ? '' : 'hidden-layer'}" data-layer-index="${i}"><button class="pa-eye" data-extra="pa-eye" data-id="${i}" aria-label="${l.visible ? 'Скрыть' : 'Показать'} слой ${esc(l.name)}" aria-pressed="${l.visible}">${icon(l.visible ? 'eye' : 'eyeOff')}</button><button class="pa-layer-main" data-extra="pa-layer" data-id="${i}" aria-pressed="${i === doc.active}" title="Дважды щёлкните, чтобы переименовать"><canvas class="pa-thumb" data-thumb="${i}" width="56" height="40" aria-hidden="true"></canvas><span><b>${esc(l.name)}</b><small>${l.opacity < 100 ? l.opacity + ' %' : ''}${l.blend !== 'source-over' ? (l.opacity < 100 ? ' · ' : '') + esc((BLENDS.find(b => b[0] === l.blend) || [, ''])[1]) : ''}</small></span></button></div>`).join('');
  return `<aside class="pa-panel" aria-label="Цвет и слои">
    <section class="pa-section pa-colors"><header><h3>Цвет</h3>${btn('pa-swap', 'swap', 'Поменять местами', { kbd: 'X' })}</header>
      <div class="pa-color-row"><label class="pa-big-chip" style="--c:${esc(P.primary)}"><input type="color" value="${esc(P.primary)}" data-pa-input="primary" aria-label="Основной цвет"><span>Основной</span></label><label class="pa-big-chip second" style="--c:${esc(P.secondary)}"><input type="color" value="${esc(P.secondary)}" data-pa-input="secondary" aria-label="Второй цвет"><span>Второй</span></label><input class="pa-hex" data-pa-input="hex" value="${esc(P.primary)}" maxlength="7" spellcheck="false" aria-label="Код основного цвета"></div>
      <div class="pa-palette">${PALETTE.map(c => `<button style="--c:${c}" data-extra="pa-color" data-id="${c}" class="${P.primary === c ? 'on' : ''}" aria-label="Цвет ${c}" title="${c} · правая кнопка — второй цвет"></button>`).join('')}</div>
      ${P.recent.length ? `<div class="pa-recent"><small>Недавние</small><div>${P.recent.map(c => `<button style="--c:${c}" data-extra="pa-color" data-id="${c}" aria-label="Цвет ${c}" title="${c}"></button>`).join('')}</div></div>` : ''}
    </section>
    <section class="pa-section pa-layers"><header><h3>Слои<small>${doc.layers.length}</small></h3>${btn('pa-layer-add', 'plus', 'Новый слой', { disabled: doc.layers.length >= MAX_LAYERS, kbd: 'Ctrl+Shift+N' })}</header>
      <div class="pa-layer-list" role="list">${layers}</div>
      <div class="pa-layer-props"><label class="pa-range"><span>Непрозрачность</span><input type="range" min="0" max="100" value="${layer.opacity}" data-pa-input="layer-opacity" aria-label="Непрозрачность слоя"><output data-pa-out="layer-opacity">${layer.opacity} %</output></label><label class="pa-blend"><span>Наложение</span><select data-pa-input="layer-blend" aria-label="Режим наложения">${BLENDS.map(([v, l]) => `<option value="${v}" ${layer.blend === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
      <div class="pa-layer-actions">${btn('pa-layer-dup', 'copy', 'Копия слоя', { disabled: doc.layers.length >= MAX_LAYERS })}${btn('pa-layer-up', 'chevronUp', 'Выше', { disabled: doc.active >= doc.layers.length - 1 })}${btn('pa-layer-down', 'chevronDown', 'Ниже', { disabled: doc.active <= 0 })}${btn('pa-layer-merge', 'merge', 'Объединить с нижним', { disabled: doc.active <= 0, kbd: 'Ctrl+E' })}${btn('pa-layer-rename', 'rename', 'Переименовать')}${btn('pa-layer-delete', 'trash', 'Удалить слой', { disabled: doc.layers.length <= 1, cls: 'danger' })}</div>
    </section>
  </aside>`;
}
const MENUS = {
  file: () => [['pa-save-copy', 'copy', 'Сохранить копию в Галерею'], ['pa-download', 'download', 'Скачать PNG', 'png'], ['pa-download', 'download', 'Скачать JPEG', 'jpeg'], '-', ['pa-wallpaper', 'wall', 'Поставить на обои']],
  image: () => [['pa-flip', 'flipH', 'Отразить по горизонтали', 'x'], ['pa-flip', 'flipV', 'Отразить по вертикали', 'y'], '-', ['pa-rotate', 'rotateLeft', 'Повернуть влево', '-1'], ['pa-rotate', 'rotateRight', 'Повернуть вправо', '1'], '-', ['pa-resize', 'maximize', 'Размер холста…'], ['pa-clear', 'trash', 'Очистить слой', '', 'Delete']],
  effects: () => [...EFFECTS.map(([f, l]) => ['pa-effect', 'sparkles', l, f]), '-', ['pa-hint-effects', 'info', 'Эффект меняет только текущий слой', '', '', true]],
  zoom: () => [['pa-zoom-set', 'maximize', 'По размеру окна', 'fit', 'Ctrl+0'], ['pa-zoom-set', 'search', '50 %', '.5'], ['pa-zoom-set', 'search', '100 %', '1', 'Ctrl+1'], ['pa-zoom-set', 'search', '200 %', '2'], ['pa-zoom-set', 'search', '400 %', '4']],
};
export function menu(P) {
  if (!P.menu || !MENUS[P.menu.id]) return '';
  return `<div class="pa-menu" role="menu" style="left:${P.menu.x}px;top:${P.menu.y}px">${MENUS[P.menu.id]().map(item => item === '-' ? '<hr>' : `<button class="pa-menu-item" role="menuitem" data-extra="${item[0]}" ${item[3] ? `data-id="${esc(item[3])}"` : ''} ${item[5] ? 'disabled' : ''}>${icon(item[1])}<span>${esc(item[2])}</span>${item[4] ? `<kbd>${item[4]}</kbd>` : ''}</button>`).join('')}</div>`;
}
export function dialog(P, doc, images) {
  const d = P.dialog; if (!d) return '';
  const foot = (primary, label) => `<footer><button type="button" class="soft-button" data-extra="pa-dialog-close">Отмена</button><button type="submit" class="primary-button">${icon(primary)}${label}</button></footer>`;
  let body = '';
  if (d === 'new') body = `<form class="pa-dialog" data-pa-form="new" aria-label="Новый рисунок"><h3>Новый рисунок</h3>
    <div class="pa-presets" role="radiogroup">${PRESETS.map(([id, name, w, h]) => `<label class="pa-preset"><input type="radio" name="preset" value="${id}" ${id === (P.preset || 'album') ? 'checked' : ''} data-w="${w}" data-h="${h}"><span class="pa-preset-art" style="--ar:${w}/${h}"></span><b>${name}</b><small>${w} × ${h}</small></label>`).join('')}</div>
    <div class="pa-size-row"><label>Ширина<input type="number" name="w" min="16" max="4096" value="${PRESETS.find(p => p[0] === (P.preset || 'album'))[2]}" data-pa-size="w"></label><span>×</span><label>Высота<input type="number" name="h" min="16" max="4096" value="${PRESETS.find(p => p[0] === (P.preset || 'album'))[3]}" data-pa-size="h"></label></div>
    <div class="pa-bg-row" role="radiogroup" aria-label="Фон">${BACKGROUNDS.map(([id, name, c]) => `<label class="pa-bg"><input type="radio" name="bg" value="${id}" ${id === (P.background || 'white') ? 'checked' : ''}><span style="--c:${c || 'transparent'}" class="${c ? '' : 'clear'}"></span>${name}</label>`).join('')}</div>
    ${doc?.dirty ? `<p class="pa-note">${icon('info')}Нынешний рисунок не сохранён в Галерею. Сохраните его, если он нужен.</p>` : ''}${foot('plus', 'Создать')}</form>`;
  if (d === 'open') body = `<form class="pa-dialog wide" data-pa-form="open" aria-label="Открыть изображение"><h3>Открыть изображение</h3>
    <label class="pa-check"><input type="checkbox" data-pa-input="as-layer" ${P.openAsLayer ? 'checked' : ''}>Добавить новым слоем в нынешний рисунок</label>
    <div class="pa-open-grid">${images.length ? images.map(f => `<button type="button" class="pa-open-item" data-extra="pa-open-file" data-id="${esc(f.id)}"><img src="${esc(f.src)}" alt="" loading="lazy" draggable="false"><span>${esc(f.name)}</span></button>`).join('') : `<p class="pa-note">${icon('photo')}В Галерее пока нет изображений.</p>`}</div>
    <footer><button type="button" class="soft-button" data-extra="pa-upload">${icon('upload')}С компьютера…</button><span class="pa-grow"></span><button type="button" class="soft-button" data-extra="pa-dialog-close">Отмена</button></footer><input type="file" accept="image/*" hidden data-pa-file></form>`;
  if (d === 'resize') body = `<form class="pa-dialog" data-pa-form="resize" aria-label="Размер холста"><h3>Размер холста</h3><p class="pa-note">${icon('info')}Рисунок остаётся по центру. Лишнее обрезается, новое место прозрачное.</p><div class="pa-size-row"><label>Ширина<input type="number" name="w" min="16" max="4096" value="${doc.w}"></label><span>×</span><label>Высота<input type="number" name="h" min="16" max="4096" value="${doc.h}"></label></div>${foot('check', 'Применить')}</form>`;
  if (d === 'rename') body = `<form class="pa-dialog" data-pa-form="rename" aria-label="Имя слоя"><h3>Имя слоя</h3><input class="pa-text" name="name" maxlength="60" value="${esc(doc.layers[doc.active].name)}" required>${foot('check', 'Сохранить')}</form>`;
  return `<div class="pa-dialog-backdrop" data-extra="pa-dialog-backdrop">${body}</div>`;
}

export function renderAlbum(P, doc, images = []) {
  if (!doc) return `<div class="pa pa-loading"><div class="ex-empty">${icon('brush')}<h2>Открываю Альбом…</h2></div></div>`;
  const title = (doc.name || 'Без названия') + (doc.dirty ? ' •' : '');
  return `<div class="pa ${P.panel ? 'with-panel' : ''} ${P.drawer ? 'with-drawer' : ''}" data-tool="${P.tool}" style="--pa-primary:${esc(P.primary)};--pa-secondary:${esc(P.secondary)}">
    <header class="pa-bar app-toolbar" role="toolbar" aria-label="Альбом">
      <button class="icon-button sidebar-toggle ${P.panel ? 'on' : ''}" data-extra="pa-panel" aria-pressed="${P.panel}" aria-label="${P.panel ? 'Скрыть' : 'Показать'} цвет и слои" title="Цвет и слои">${icon('sidebar')}</button>
      <span class="pa-sep"></span>
      ${btn('pa-new', 'filePlus', 'Новый', { text: true, kbd: 'Ctrl+N' })}${btn('pa-open', 'folder', 'Открыть', { text: true, kbd: 'Ctrl+O' })}${btn('pa-save', 'save', 'Сохранить', { text: true, kbd: 'Ctrl+S', cls: doc.dirty ? 'accent' : '' })}${btn('pa-menu', 'more', 'Ещё: копия, скачать, обои', { id: 'file' })}
      <span class="pa-sep"></span>
      ${btn('pa-undo', 'undo', doc.history.canUndo ? `Отменить: ${doc.history.label(doc.history.undoStack).toLowerCase()}` : 'Отменить', { disabled: !doc.history.canUndo, kbd: 'Ctrl+Z', cls: 'pa-undo' })}${btn('pa-redo', 'redo', doc.history.canRedo ? `Вернуть: ${doc.history.label(doc.history.redoStack).toLowerCase()}` : 'Вернуть', { disabled: !doc.history.canRedo, kbd: 'Ctrl+Y', cls: 'pa-redo' })}
      <span class="pa-sep"></span>
      <button class="pa-btn pa-drop" data-extra="pa-menu" data-id="image" aria-haspopup="menu">${icon('photo')}<span>Изображение</span>${icon('chevronDown')}</button><button class="pa-btn pa-drop" data-extra="pa-menu" data-id="effects" aria-haspopup="menu">${icon('sparkles')}<span>Эффекты</span>${icon('chevronDown')}</button>
      <span class="pa-grow"></span>
      ${btn('pa-zoom', 'zoomOut', 'Уменьшить', { id: '-1', kbd: 'Ctrl+−' })}<button class="pa-zoom-label" data-extra="pa-menu" data-id="zoom" aria-haspopup="menu" title="Масштаб">${zoomLabel(P.zoom || 1)}</button>${btn('pa-zoom', 'zoomIn', 'Увеличить', { id: '1', kbd: 'Ctrl+=' })}${btn('pa-grid', 'grid', 'Сетка', { on: P.grid, kbd: "Ctrl+'" })}
    </header>
    ${optionsBar(P)}
    <div class="pa-body">
      ${toolRail(P)}
      <div class="pa-stage" tabindex="0" aria-label="Холст ${doc.w} × ${doc.h}"><div class="pa-sheet ${P.grid ? 'with-grid' : ''} ${(P.zoom || 1) >= 3 ? 'pixelated' : ''}" style="--w:${doc.w};--h:${doc.h};--z:${P.zoom || 1}"><canvas class="pa-canvas" width="${doc.w}" height="${doc.h}"></canvas><i class="pa-grid-layer" aria-hidden="true"></i><i class="pa-cursor" hidden aria-hidden="true"></i></div></div>
      ${panel(P, doc)}
    </div>
    <footer class="pa-status"><span class="pa-title" title="${esc(title)}">${esc(title)}</span><span>${doc.w} × ${doc.h}</span><span data-pa-coords></span><span class="pa-grow"></span><span>${esc(doc.layers[doc.active].name)}</span><span>${zoomLabel(P.zoom || 1)}</span></footer>
    ${menu(P)}${dialog(P, doc, images)}
  </div>`;
}
