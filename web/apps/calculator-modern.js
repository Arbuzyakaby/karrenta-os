// KarrentaOS 7.8 — Калькулятор (Мозаика 7.8) с душевными пасхалками.
// Вся математика, состояние и ввод остаются в calculator.js; здесь только разметка оболочки.
import { esc, icon } from '../ui/icons.js';
import { calcSoulHint } from '../core/soul.js';

function modeTabs(ctx, prefix, isMosaic) {
  const { c, modes } = ctx;
  const seg = modes.map(([id, name, short]) => {
    const active = c.mode === id;
    return `<button type="button" class="${prefix}-mode ${active ? 'selected' : ''}" aria-pressed="${active}" data-action="calc-mode" data-id="${esc(id)}" title="${esc(name)}"><span class="long">${esc(name)}</span><span class="short" aria-hidden="true">${esc(short)}</span></button>`;
  }).join('');
  const angle = c.mode === 'science'
    ? `<button type="button" class="${prefix}-angle calc-angle" data-action="calc-angle" aria-label="Углы: ${c.angle === 'deg' ? 'градусы' : 'радианы'}" title="Градусы или радианы">${c.angle === 'deg' ? 'DEG' : 'RAD'}</button>`
    : '';
  const copy = c.mode !== 'convert'
    ? `<button type="button" class="${prefix}-tool" data-action="calc-copy" aria-label="Скопировать ответ" title="Скопировать ответ">${icon('copy')}</button>`
    : '';
  const clear = c.mode !== 'convert' && c.tape?.length
    ? `<button type="button" class="${prefix}-tool" data-action="calc-tape-clear" aria-label="Очистить журнал" title="Очистить журнал">${icon('trash')}</button>`
    : '';
  return `<header class="${prefix}-head">
    <nav class="${prefix}-modes calc-modes ${isMosaic ? 'is-pivot' : 'is-seg'}" aria-label="Режим">${seg}</nav>
    <div class="${prefix}-actions">${angle}${copy}${clear}</div>
  </header>`;
}

function historyItems(ctx, cls) {
  const { c, pretty, prettyProg, groupDigits } = ctx;
  const prog = c.mode === 'programmer';
  const tape = (c.tape || []).map((t, i) => ({ ...t, i })).filter(t => (t.mode === 'programmer') === prog);
  if (!tape.length) {
    return `<div class="${cls}" aria-label="Журнал вычислений"><p>${icon('sparkles')}<span>Здесь появится журнал</span></p></div>`;
  }
  const rows = tape.slice().reverse().map(t => {
    const src = t.mode === 'programmer' ? prettyProg(t.source) : pretty(t.source);
    const res = t.mode === 'programmer' ? t.result : groupDigits(t.result);
    return `<button type="button" data-action="calc-recall" data-id="${t.i}" title="Вставить результат"><small>${esc(src)} =</small><b>${esc(res)}</b></button>`;
  }).join('');
  return `<div class="${cls}" aria-label="Журнал вычислений">${rows}</div>`;
}

function displayBlock(ctx, prefix) {
  const { c, formatBase, groupDigits, pretty, prettyProg, preview } = ctx;
  const programmer = c.mode === 'programmer';
  const shown = programmer
    ? (c.prog ? prettyProg(c.prog) : formatBase(c.progResult || 0n, c.base))
    : (c.expression ? pretty(c.expression) : groupDigits(c.result));
  const live = preview(c);
  const liveText = live === null ? '' : programmer ? '= ' + formatBase(live, c.base) : '= ' + groupDigits(live);
  const prev = programmer ? prettyProg(c.history || '') : pretty(c.history || '');
  const egg = !programmer ? calcSoulHint(c.result) : '';
  return `<section class="${prefix}-screen calc-display" aria-label="Экран калькулятора">
    ${historyItems(ctx, `${prefix}-tape`)}
    <span class="${prefix}-prev">${esc(prev)}&nbsp;</span>
    <input aria-label="Выражение калькулятора" data-field="calc-expression" inputmode="${programmer ? 'text' : 'decimal'}" value="${esc(shown)}" autocomplete="off" spellcheck="false" style="--len:${Math.max(8, String(shown).length)}">
    <output class="${prefix}-live" data-calc-live aria-live="polite">${esc(liveText)}</output>
    ${egg ? `<span class="mos-calc-egg" role="status">${esc(egg)}</span>` : ''}
  </section>`;
}

function memoryStrip(ctx, prefix) {
  const { c, groupDigits } = ctx;
  const buttons = ['MC', 'MR', 'M+', 'M−', 'MS'].map(k =>
    `<button type="button" data-action="calc-mem" data-id="${k}" ${['MC', 'MR'].includes(k) && c.memory === undefined ? 'disabled' : ''}>${k}</button>`
  ).join('');
  const note = c.memory !== undefined ? `M = ${esc(groupDigits(c.memory))}` : 'Память пуста';
  return `<div class="${prefix}-mem" aria-label="Память"><div class="${prefix}-mem-keys">${buttons}</div><span class="${prefix}-mem-val">${note}</span></div>`;
}

function baseRows(ctx, prefix) {
  const { c, bases, formatBase, preview } = ctx;
  let value = c.progResult || 0n;
  const live = preview(c);
  if (live !== null) value = live;
  const items = Object.keys(bases).map(b => {
    const selected = c.base === b;
    return `<button type="button" role="radio" aria-checked="${selected}" class="${prefix}-base base-${b} ${selected ? 'selected' : ''}" data-action="calc-base" data-id="${b}"><small>${b.toUpperCase()}</small><b>${esc(formatBase(value, b))}</b></button>`;
  }).join('');
  return `<div class="${prefix}-bases" role="radiogroup" aria-label="Система счисления">${items}</div>`;
}

function keypad(ctx, prefix, list, cls, cols) {
  const rows = Math.ceil(list.filter(k => k !== '=').length / cols) + (list.includes('=') && cls === 'prog' ? 1 : 0);
  const inner = list.map(k => ctx.key(k, ctx.c, k === '=' && cls === 'prog' ? 'wide' : '')).join('');
  return `<div class="${prefix}-keys ${cls}" style="--rows:${rows};--cols:${cols}">${inner}</div>`;
}

function converterView(ctx, prefix) {
  const { c, units: unitGroups, convert, groupDigits } = ctx;
  const v = c.conv;
  const group = unitGroups[v.cat];
  const entries = Object.entries(group.units);
  let result = '—';
  try { result = groupDigits(convert(v.value || 0, v.cat, v.from, v.to)); } catch {}
  const options = sel => entries.map(([id, [name, short]]) =>
    `<option value="${esc(id)}" ${sel === id ? 'selected' : ''}>${esc(name)} (${esc(short)})</option>`
  ).join('');
  const cats = Object.entries(unitGroups).map(([id, g]) => {
    const selected = id === v.cat;
    return `<button type="button" class="${prefix}-cat ${selected ? 'selected' : ''}" aria-pressed="${selected}" data-action="calc-conv-cat" data-id="${esc(id)}">${esc(g.name)}</button>`;
  }).join('');
  const rows = entries.filter(([id]) => id !== v.from).map(([id, [name, short]]) => {
    let n = '—';
    try { n = groupDigits(convert(v.value || 0, v.cat, v.from, id)); } catch {}
    const selected = id === v.to;
    return `<button type="button" class="${prefix}-conv-row ${selected ? 'selected' : ''}" aria-pressed="${selected}" data-action="calc-conv-to" data-id="${esc(id)}"><span>${esc(name)}</span><b data-conv-row="${esc(id)}">${esc(n)}</b><small>${esc(short)}</small></button>`;
  }).join('');

  return `<div class="${prefix}-conv">
    <nav class="${prefix}-cats" aria-label="Что переводим">${cats}</nav>
    <div class="${prefix}-conv-card">
      <label class="${prefix}-conv-tile is-from">
        <span class="${prefix}-conv-kicker">Из</span>
        <input data-field="calc-conv-value" inputmode="decimal" value="${esc(v.value)}" aria-label="Значение" autocomplete="off">
        <select data-field="calc-conv-from" aria-label="Из единицы">${options(v.from)}</select>
      </label>
      <button type="button" class="${prefix}-swap calc-swap" data-action="calc-conv-swap" aria-label="Поменять местами" title="Поменять местами">${icon('swap')}</button>
      <label class="${prefix}-conv-tile is-to">
        <span class="${prefix}-conv-kicker">В</span>
        <b data-conv-result>${esc(result)}</b>
        <select data-field="calc-conv-to" aria-label="В единицу">${options(v.to)}</select>
      </label>
    </div>
    <div class="${prefix}-conv-all" aria-label="Во всех единицах">${rows}</div>
  </div>`;
}

export function renderCalculatorModern(_design, ctx) {
  const isMosaic = true;
  const prefix = 'mos-calc';
  const { c, basicKeys, scienceKeys, progKeys } = ctx;
  const mode = c.mode;
  const tapeCount = (c.tape || []).filter(t => (t.mode === 'programmer') === (mode === 'programmer')).length;

  if (mode === 'convert') {
    return `<div class="${prefix} mode-convert">${modeTabs(ctx, prefix, isMosaic)}${converterView(ctx, prefix)}</div>`;
  }

  const pad = mode === 'programmer'
    ? baseRows(ctx, prefix) + keypad(ctx, prefix, progKeys, 'prog', 5)
    : `${memoryStrip(ctx, prefix)}${mode === 'science' ? keypad(ctx, prefix, scienceKeys, 'sci', 5) : ''}${keypad(ctx, prefix, basicKeys, 'basic', 4)}`;

  return `<div class="${prefix} mode-${esc(mode)}">
    ${modeTabs(ctx, prefix, isMosaic)}
    <div class="${prefix}-body">
      <div class="${prefix}-main">
        ${displayBlock(ctx, prefix)}
        ${pad}
      </div>
      <aside class="${prefix}-side" aria-label="Журнал">
        <header><b>Журнал</b><small>${tapeCount || 'пусто'}</small></header>
        ${historyItems(ctx, `${prefix}-history`)}
      </aside>
    </div>
  </div>`;
}
