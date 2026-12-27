import { icon, esc } from '../../ui/icons.js';
import { TOOLS, TOOL, BLENDS, MAX_LAYERS, PALETTE, optionKey, zoomLabel } from './engine.js';
import { toolControls, menu, dialog } from './view.js';

export const brushPresets = {
  fine: ['Тонкая', 4, 100, 100, 45],
  ink: ['Тушь', 16, 95, 92, 75],
  wash: ['Акварель', 48, 34, 20, 50]
};
export function applyBrush(state, key) {
  const preset = brushPresets[key];
  if (!preset) return;
  const [, size, opacity, hardness, smoothing] = preset;
  Object.assign(state.options.brush, { size, opacity, hardness, smoothing });
  state.tool = 'brush';
}

const action = (cmd, glyph, label, id = '', text = false, extra = '') =>
  `<button type="button" class="art-btn ${cmd === 'pa-menu' ? 'art-menu' : cmd}" data-extra="${cmd}" data-id="${esc(String(id))}" title="${esc(label)}" aria-label="${esc(label)}" ${extra}>${icon(glyph)}${text ? `<span>${esc(label)}</span>` : ''}</button>`;

function tools(P) {
  return `<nav class="art-tools" aria-label="Инструменты">${TOOLS.map(t =>
    action('pa-tool', t.icon, t.label, t.id, false, `data-group="${t.group}" aria-pressed="${P.tool === t.id}" aria-keyshortcuts="${t.key}"`)
  ).join('')}</nav>`;
}
function swatches(colors, current) {
  return colors.map(c => `<button style="--swatch:${esc(c)}" aria-pressed="${current === c}" data-extra="pa-color" data-id="${esc(c)}" aria-label="Цвет ${esc(c)}" title="${esc(c)} · правой кнопкой — второй цвет"></button>`).join('');
}
function colorInput(P, id, label) {
  return `<label class="art-color" style="background:var(--pa-${id})" title="${label}"><input type="color" data-pa-input="${id}" aria-label="${label}" value="${esc(P[id])}"></label>`;
}
function colors(P) {
  return `<div class="art-colors">${colorInput(P,'primary','Основной цвет')}${action('pa-swap','swap','Поменять цвета')}${colorInput(P,'secondary','Второй цвет')}
    <input class="pa-hex" data-pa-input="hex" maxlength="7" value="${esc(P.primary)}" aria-label="Код цвета"></div>
    <div class="art-swatches">${swatches(PALETTE,P.primary)}</div>
    ${P.recent.length ? `<h3>Последние</h3><div class="art-swatches">${swatches(P.recent,P.primary)}</div>` : ''}`;
}
function layers(doc) {
  const layer = doc.layers[doc.active], bottom = !doc.active, top = doc.active === doc.layers.length - 1;
  const full = doc.layers.length >= MAX_LAYERS;
  const controls = [
    ['add','plus','Добавить',full],['dup','copy','Копия',full],['up','chevronUp','Выше',top],
    ['down','chevronDown','Ниже',bottom],['merge','merge','Объединить с нижним',bottom],
    ['rename','rename','Переименовать'],['delete','trash','Удалить',doc.layers.length === 1]
  ];
  return `<div class="art-layer-actions">${controls.map(([id,g,l,d]) => action('pa-layer-'+id,g,l,'',false,d?'disabled':'')).join('')}</div>
    <label class="pa-range"><span>Непрозрачность</span><input type="range" min="0" max="100" data-pa-input="layer-opacity" value="${layer.opacity}"><output data-pa-out="layer-opacity">${layer.opacity} %</output></label>
    <select data-pa-input="layer-blend" aria-label="Наложение">${BLENDS.map(([id,name]) => `<option value="${id}" ${layer.blend === id?'selected':''}>${name}</option>`).join('')}</select>
    ${doc.layers.map((l,i) => `<div class="art-layer" data-active="${doc.active === i}">
      <button class="pa-layer-main" data-extra="pa-layer" data-id="${i}" aria-pressed="${doc.active === i}"><canvas data-thumb="${i}" width="80" height="56"></canvas><span>${esc(l.name)}</span></button>
      ${action('pa-eye',l.visible?'eye':'eyeOff',(l.visible?'Скрыть ':'Показать ')+l.name,i)}</div>`).reverse().join('')}`;
}

function inspector(P, doc) {
  const tab = P.inspector || 'tool', t = TOOL[P.tool];
  const sections = [['tool','sliders','Настройки'],['color','palette','Цвет'],['layers','layers','Слои']];
  let content;
  if (tab === 'layers') content = layers(doc);
  else if (tab === 'color') content = colors(P);
  else content = `<h3>${icon(t.icon)}${t.label}</h3>
    ${t.group === 'paint' && t.id !== 'eraser' ? '<canvas class="art-sample" width="424" height="104" aria-label="Образец штриха"></canvas>' : ''}
    ${t.id === 'brush' ? `<div class="art-presets">${Object.entries(brushPresets).map(([id,[label]]) => `<button data-extra="pa-brush" data-id="${id}">${label}</button>`).join('')}</div>` : ''}
    ${toolControls(P)}<p>${esc(t.hint)}</p>`;
  return `<aside class="art-inspector" aria-label="Параметры рисунка"><nav>${sections.map(([id,g,l]) => action('pa-inspect',g,l,id,true,`aria-pressed="${tab === id}"`)).join('')}</nav>
    <div class="art-scroll" data-section="${tab}">${content}</div></aside>`;
}

function commands(P, doc) {
  return `<header class="art-commands">
    ${action('pa-new','filePlus','Новый') }${action('pa-open','folder','Открыть')}
    ${action('pa-menu','more','Копия и экспорт','file')}
    <i></i>${action('pa-undo','undo','Отменить','',false,doc.history.canUndo?'':'disabled')}${action('pa-redo','redo','Вернуть','',false,doc.history.canRedo?'':'disabled')}
    <i></i>${action('pa-menu','photo','Холст','image',true)}${action('pa-menu','sparkles','Эффекты','effects',true)}
    <div class="art-gap"></div>${action('pa-studio-panel','sliders','Параметры и слои')}
    ${action('pa-save','save','Сохранить','',true)}</header>`;
}
function surface(P,doc) {
  return `<div class="pa-stage" tabindex="0" aria-label="Холст ${doc.w} × ${doc.h}">
    <div class="pa-sheet ${P.grid?'with-grid':''} ${P.zoom>=3?'pixelated':''}" style="--w:${doc.w};--h:${doc.h};--z:${P.zoom || 1}">
      <canvas class="pa-canvas" width="${doc.w}" height="${doc.h}"></canvas><i class="pa-grid-layer" aria-hidden="true"></i><i class="pa-cursor" hidden aria-hidden="true"></i>
    </div></div>`;
}

export function renderStudio(P, doc, images, design) {
  const mosaic = design === 'mosaic';
  const title = (doc.name || 'Без названия') + (doc.dirty ? ' •' : '');
  const palette = `<div class="art-palette">${colorInput(P,'primary','Основной цвет')}${action('pa-inspect','palette','Палитра','color')}<div class="art-swatches">${swatches(PALETTE,P.primary)}</div></div>`;
  return `<div class="pa studio ${mosaic?'art-board':'art-paper'} ${P.studioHidden?'art-hidden':''} ${P.studioDrawer?'art-drawer':''}" data-tool="${P.tool}" style="--pa-primary:${esc(P.primary)};--pa-secondary:${esc(P.secondary)}">
    ${commands(P,doc)}
    <div class="art-work">${mosaic?tools(P):''}<div class="art-center">
      ${mosaic?'':palette}${surface(P,doc)}${mosaic?palette:tools(P)}
    </div><button class="art-dismiss" data-extra="pa-studio-panel" aria-label="Закрыть панель"></button>${inspector(P,doc)}</div>
    <footer class="art-foot"><span class="pa-title">${esc(title)}</span><small>${doc.w} × ${doc.h}</small><small data-pa-coords></small><div class="art-gap"></div>
      ${action('pa-inspect','layers','Слои','layers',true)}
      ${action('pa-grid','grid','Сетка','',false,`aria-pressed="${P.grid}"`)}
      ${action('pa-zoom','zoomOut','Уменьшить','-1')}<button class="pa-zoom-label" data-extra="pa-menu" data-id="zoom" title="Масштаб">${zoomLabel(P.zoom || 1)}</button>${action('pa-zoom','zoomIn','Увеличить','1')}
      ${action('pa-zoom-set','maximize','По размеру окна','fit')}</footer>
    ${menu(P)}${dialog(P,doc,images)}</div>`;
}

// Kept separate from the drawing and undo buffers, including while dragging a slider.
export function previewStroke(root, P) {
  const canvas = root.querySelector('.art-sample');
  if (!canvas) return;
  const o = P.options[optionKey(P.tool)], ctx = canvas.getContext('2d');
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.strokeStyle = P.primary;
  ctx.lineWidth = Math.min(60, o.size * 1.4);
  ctx.lineCap = 'round';
  ctx.globalAlpha = o.opacity / 100;
  ctx.filter = 'blur(' + ((100 - o.hardness) / 12) + 'px)';
  ctx.beginPath();
  ctx.moveTo(40,66);
  ctx.bezierCurveTo(155,-32,208,142,384,36);
  ctx.stroke();
}
