// Калькулятор 2.0 (KarrentaOS 5.4.1): четыре режима — Обычный, Научный, Программист и Конвертер единиц.
// Живой предпросмотр ответа, градусы и радианы, неявное умножение (2π, 3(4+1)), ans, журнал и память,
// которые переживают перезагрузку. Клавиши растягиваются под окно любой высоты: от 300 px до всего экрана.
import { local, api } from './shared.js';
import { esc, icon } from '../ui/icons.js';
import { renderCalculatorModern } from './calculator-modern.js';

// ---------- Вычисления ----------
const TRIG = new Set(['sin', 'cos', 'tan']), ARC = new Set(['asin', 'acos', 'atan']);
const FUNCS = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
  ln: Math.log, log: Math.log10, sqrt: Math.sqrt, '√': Math.sqrt, cbrt: Math.cbrt, '∛': Math.cbrt, abs: Math.abs, exp: Math.exp,
};
const TOKEN = /\d*\.?\d+(?:e[+-]?\d+)?|asin|acos|atan|sin|cos|tan|sqrt|cbrt|abs|exp|ln|log|ans|√|∛|π|e|[()+\-*/%^²!]/g;
function factorial(n) {
  if (!Number.isInteger(n) || n < 0 || n > 170) throw new Error('Факториал');
  let r = 1; for (let i = 2; i <= n; i++) r *= i; return r;
}
// Красивое число: 12 значащих цифр, без хвоста 0.1 + 0.2 = 0.30000000000000004.
export const tidy = n => {
  if (!Number.isFinite(n)) throw new Error('Ошибка');
  if (Object.is(n, -0) || Math.abs(n) < 1e-15) return '0';
  return Number(n.toPrecision(12)).toString();
};
export function calculate(source, { angle = 'rad', ans = 0 } = {}) {
  const text = String(source).replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/\s+/g, '').replace(/,/g, '.');
  const tokens = text.match(TOKEN) || [];
  if (tokens.join('') !== text) throw new Error('Выражение');
  const k = angle === 'deg' ? Math.PI / 180 : 1;
  let index = 0;
  const starts = t => t !== undefined && (t === '(' || t === 'π' || t === 'e' || t === 'ans' || FUNCS[t] || /^(\d*\.)?\d/.test(t));
  function atom() {
    const token = tokens[index++];
    if (token === '-') return -power();
    if (token === '+') return power();
    if (token === '(') { const n = expression(); if (tokens[index] === ')') index++; return post(n); }
    if (token === 'π') return post(Math.PI);
    if (token === 'e') return post(Math.E);
    if (token === 'ans') return post(Number(ans) || 0);
    if (FUNCS[token]) {
      let arg = tokens[index] === '(' ? atom() : power();
      if (TRIG.has(token)) arg *= k;
      let value = FUNCS[token](arg);
      if (ARC.has(token)) value /= k;
      if (TRIG.has(token) && Math.abs(value) < 1e-12) value = 0;
      return post(value);
    }
    if (!token || !/^(\d*\.)?\d+(e[+-]?\d+)?$/.test(token)) throw new Error('Выражение');
    return post(Number(token));
  }
  function post(n) {
    for (;;) {
      if (tokens[index] === '%') { index++; n /= 100; }
      else if (tokens[index] === '²') { index++; n *= n; }
      else if (tokens[index] === '!') { index++; n = factorial(n); }
      else return n;
    }
  }
  function power() { const base = atom(); if (tokens[index] === '^') { index++; return base ** power(); } return base; }
  function term() {
    let n = power();
    for (;;) {
      if (['*', '/'].includes(tokens[index])) { const op = tokens[index++]; const rhs = power(); if (op === '/' && rhs === 0) throw new Error('Деление на ноль'); n = op === '*' ? n * rhs : n / rhs; }
      else if (starts(tokens[index])) n *= power(); // неявное умножение: 2π, 3(4+1), 2sin(30)
      else return n;
    }
  }
  function expression() { let n = term(); while (['+', '-'].includes(tokens[index])) { const op = tokens[index++]; const rhs = term(); n = op === '+' ? n + rhs : n - rhs; } return n; }
  if (!tokens.length) throw new Error('Выражение');
  const result = expression();
  if (index !== tokens.length) throw new Error('Выражение');
  return tidy(result);
}

// ---------- Программист: целые 64 бита, четыре системы счисления ----------
export const BASES = { hex: 16, dec: 10, oct: 8, bin: 2 };
const DIGITS = '0123456789ABCDEF';
const wrap = v => BigInt.asIntN(64, v);
export function formatBase(value, base) {
  const radix = BASES[base]; let v = BigInt(value);
  if (radix === 10) return v.toString();
  if (v < 0n) v = BigInt.asUintN(64, v);
  const s = v.toString(radix).toUpperCase();
  const size = radix === 2 ? 4 : radix === 16 ? 4 : 3;
  return s.replace(new RegExp(`\\B(?=(.{${size}})+(?!.))`, 'g'), ' ');
}
export function calculateProgrammer(source, base = 'dec') {
  const radix = BASES[base];
  const text = String(source).replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/\s+/g, '').toUpperCase();
  const tokens = text.match(/[0-9A-F]+|<<|>>|[()+\-*/%&|^~]/g) || [];
  if (tokens.join('') !== text || !tokens.length) throw new Error('Выражение');
  let i = 0;
  const num = t => {
    if (![...t].every(ch => DIGITS.indexOf(ch) > -1 && DIGITS.indexOf(ch) < radix)) throw new Error('Цифра');
    return wrap([...t].reduce((acc, ch) => acc * BigInt(radix) + BigInt(DIGITS.indexOf(ch)), 0n));
  };
  function primary() {
    const t = tokens[i++];
    if (t === '(') { const v = or(); if (tokens[i] === ')') i++; return v; }
    if (t === '-') return wrap(-primary());
    if (t === '~') return wrap(~primary());
    if (!t || !/^[0-9A-F]+$/.test(t)) throw new Error('Выражение');
    return num(t);
  }
  function mul() { let v = primary(); while (['*', '/', '%'].includes(tokens[i])) { const op = tokens[i++], r = primary(); if (op !== '*' && r === 0n) throw new Error('Деление на ноль'); v = wrap(op === '*' ? v * r : op === '/' ? v / r : v % r); } return v; }
  function add() { let v = mul(); while (['+', '-'].includes(tokens[i])) { const op = tokens[i++], r = mul(); v = wrap(op === '+' ? v + r : v - r); } return v; }
  function shift() { let v = add(); while (['<<', '>>'].includes(tokens[i])) { const op = tokens[i++], r = add(); if (r < 0n || r > 63n) throw new Error('Сдвиг'); v = wrap(op === '<<' ? v << r : v >> r); } return v; }
  function and() { let v = shift(); while (tokens[i] === '&') { i++; v = wrap(v & shift()); } return v; }
  function xor() { let v = and(); while (tokens[i] === '^') { i++; v = wrap(v ^ and()); } return v; }
  function or() { let v = xor(); while (tokens[i] === '|') { i++; v = wrap(v | xor()); } return v; }
  const v = or();
  if (i !== tokens.length) throw new Error('Выражение');
  return v;
}

// ---------- Конвертер единиц ----------
export const UNITS = {
  length: { name: 'Длина', icon: 'ruler', units: { mm: ['Миллиметр', 'мм', 1e-3], cm: ['Сантиметр', 'см', 1e-2], m: ['Метр', 'м', 1], km: ['Километр', 'км', 1e3], in: ['Дюйм', 'дюйм', 0.0254], ft: ['Фут', 'фут', 0.3048], yd: ['Ярд', 'ярд', 0.9144], mi: ['Миля', 'миля', 1609.344], nmi: ['Морская миля', 'м. миля', 1852] } },
  mass: { name: 'Масса', icon: 'scale', units: { mg: ['Миллиграмм', 'мг', 1e-6], g: ['Грамм', 'г', 1e-3], kg: ['Килограмм', 'кг', 1], t: ['Тонна', 'т', 1e3], oz: ['Унция', 'унц', 0.028349523125], lb: ['Фунт', 'фунт', 0.45359237] } },
  temp: { name: 'Температура', icon: 'sun', units: { c: ['Цельсий', '°C'], f: ['Фаренгейт', '°F'], k: ['Кельвин', 'K'] } },
  area: { name: 'Площадь', icon: 'layout', units: { cm2: ['Кв. сантиметр', 'см²', 1e-4], m2: ['Кв. метр', 'м²', 1], sotka: ['Сотка', 'сот.', 100], ha: ['Гектар', 'га', 1e4], km2: ['Кв. километр', 'км²', 1e6], ft2: ['Кв. фут', 'фут²', 0.09290304], acre: ['Акр', 'акр', 4046.8564224] } },
  volume: { name: 'Объём', icon: 'drop', units: { ml: ['Миллилитр', 'мл', 1e-3], l: ['Литр', 'л', 1], m3: ['Куб. метр', 'м³', 1e3], pt: ['Пинта (США)', 'пинта', 0.473176473], gal: ['Галлон (США)', 'галлон', 3.785411784] } },
  speed: { name: 'Скорость', icon: 'gauge', units: { ms: ['Метров в секунду', 'м/с', 1], kmh: ['Километров в час', 'км/ч', 1 / 3.6], mph: ['Миль в час', 'миль/ч', 0.44704], kn: ['Узел', 'уз', 1852 / 3600] } },
  time: { name: 'Время', icon: 'clock', units: { ms: ['Миллисекунда', 'мс', 1e-3], s: ['Секунда', 'с', 1], min: ['Минута', 'мин', 60], h: ['Час', 'ч', 3600], d: ['Сутки', 'сут', 86400], wk: ['Неделя', 'нед', 604800], yr: ['Год', 'год', 31557600] } },
  data: { name: 'Данные', icon: 'storage', units: { bit: ['Бит', 'бит', 1 / 8], b: ['Байт', 'Б', 1], kb: ['Килобайт', 'КБ', 1024], mb: ['Мегабайт', 'МБ', 1024 ** 2], gb: ['Гигабайт', 'ГБ', 1024 ** 3], tb: ['Терабайт', 'ТБ', 1024 ** 4] } },
};
const toKelvin = { c: v => v + 273.15, f: v => (v - 32) * 5 / 9 + 273.15, k: v => v };
const fromKelvin = { c: v => v - 273.15, f: v => (v - 273.15) * 9 / 5 + 32, k: v => v };
export function convert(value, cat, from, to) {
  const group = UNITS[cat]; if (!group?.units[from] || !group.units[to]) throw new Error('Единицы');
  const n = Number(value); if (!Number.isFinite(n)) throw new Error('Число');
  if (cat === 'temp') return Number(fromKelvin[to](toKelvin[from](n)).toPrecision(10));
  return Number((n * group.units[from][2] / group.units[to][2]).toPrecision(10));
}

// ---------- Состояние ----------
const MODES = [['basic', 'Обычный', '123'], ['science', 'Научный', 'f(x)'], ['programmer', 'Программист', 'HEX'], ['convert', 'Конвертер', '⇄']];
function saved() { return (api.state.calculator ||= {}); }
function persist() {
  const c = local.calculator;
  api.state.calculator = { mode: c.mode, angle: c.angle, base: c.base, tape: (c.tape || []).slice(0, 30), memory: c.memory, conv: c.conv };
  api.persist?.();
}
function state() {
  const c = local.calculator;
  if (!c.ready) {
    const s = saved();
    Object.assign(c, { mode: s.mode || c.mode || 'basic', angle: s.angle || 'deg', base: s.base || 'dec', tape: s.tape || c.tape || [], memory: s.memory ?? c.memory, conv: { cat: 'length', from: 'km', to: 'mi', value: '1', ...(s.conv || {}) }, prog: '', progResult: 0n, ready: true });
    if (!MODES.some(([id]) => id === c.mode)) c.mode = 'basic';
  }
  c.expression ??= ''; c.result ??= '0';
  return c;
}
// Группы разрядов через тонкий пробел: 1 234 567,89 читается с первого взгляда.
export function groupDigits(value) {
  const s = String(value); if (!/^-?\d+(\.\d+)?$/.test(s)) return s;
  const [int, frac] = s.split('.');
  return int.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + (frac ? ',' + frac : '');
}
const pretty = value => String(value).replace(/\*/g, '×').replace(/\//g, '÷').replace(/(?<=\d|\)|π)-(?=\d|\(|[a-zπ√∛])/g, ' − ').replace(/(?<=\d|\)|π|!|²)([+×÷^])/g, ' $1 ');
const prettyProg = value => String(value).replace(/\*/g, '×').replace(/\//g, '÷').replace(/&/g, ' AND ').replace(/\|/g, ' OR ').replace(/\^/g, ' XOR ').replace(/~/g, 'NOT ').replace(/<</g, ' << ').replace(/>>/g, ' >> ').replace(/(?<=[0-9A-F)])([+×÷%-])/g, ' $1 ').replace(/\s+/g, ' ').trim();
function preview(c) {
  if (c.mode === 'programmer') { try { return c.prog ? calculateProgrammer(c.prog, c.base) : null; } catch { return null; } }
  if (!c.expression || /^-?[\d.]+$/.test(c.expression)) return null;
  try { return calculate(c.expression, { angle: c.angle, ans: c.result }); } catch { return null; }
}

// ---------- Отрисовка ----------
const OPS = ['÷', '×', '−', '+', '^', 'xʸ', 'mod', 'AND', 'OR', 'XOR', 'NOT', '<<', '>>'];
const kind = k => OPS.includes(k) ? 'op' : k === '=' ? 'eq' : /^[\dA-F]$|^\.$/.test(k) ? 'num' : 'fn';
const ARIA = { '⌫': 'Стереть', '±': 'Сменить знак', AC: 'Очистить всё', CE: 'Очистить ввод', 'xʸ': 'Степень', 'x²': 'Квадрат', '¹/x': 'Обратное число', 'n!': 'Факториал', '|x|': 'Модуль', '10ˣ': 'Десять в степени', 'eˣ': 'Экспонента', '√': 'Квадратный корень', '∛': 'Кубический корень' };
function key(k, c, extra = '') {
  const label = k === '⌫' ? icon('back') : k;
  const disabled = c.mode === 'programmer' && /^[\dA-F]$/.test(k) && DIGITS.indexOf(k) >= BASES[c.base];
  return `<button data-action="calc-key" data-id="${esc(k)}" class="k-${kind(k)} ${/^[A-Z]{2,3}$/.test(k) && k !== 'AC' ? 'k-word' : ''} ${extra}" ${ARIA[k] ? `aria-label="${ARIA[k]}" title="${ARIA[k]}"` : ''} ${disabled ? 'disabled' : ''}>${label}</button>`;
}
const keys = (list, c, cls, cols) => `<div class="air-calc-keys ${cls}" style="--rows:${Math.ceil(list.filter(k => k !== '=').length / cols) + (list.includes('=') && cls === 'prog' ? 1 : 0)};--cols:${cols}">${list.map(k => key(k, c, k === '=' && cls === 'prog' ? 'wide' : '')).join('')}</div>`;
const BASIC = ['AC', '±', '%', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '⌫', '0', '.', '='];
const SCIENCE = ['sin', 'cos', 'tan', 'π', 'e', 'asin', 'acos', 'atan', 'ln', 'log', 'x²', 'xʸ', '√', '∛', 'n!', '(', ')', '|x|', '10ˣ', '¹/x'];
const PROG = ['A', 'B', 'C', 'AND', 'AC', 'D', 'E', 'F', 'OR', '⌫', '7', '8', '9', 'XOR', '÷', '4', '5', '6', 'NOT', '×', '1', '2', '3', '<<', '−', '(', '0', ')', '>>', '+', '='];

function tapeList(c, cls) {
  // У Программиста свой журнал: шестнадцатеричные ответы не смешиваются с обычными.
  const prog = c.mode === 'programmer';
  const tape = (c.tape || []).map((t, i) => ({ ...t, i })).filter(t => (t.mode === 'programmer') === prog);
  if (!tape.length) return `<div class="${cls}" aria-label="Журнал вычислений"><p>${icon('sparkles')}Здесь появится журнал</p></div>`;
  return `<div class="${cls}" aria-label="Журнал вычислений">${tape.map(t => `<button data-action="calc-recall" data-id="${t.i}" title="Вставить результат"><small>${esc(t.mode === 'programmer' ? prettyProg(t.source) : pretty(t.source))} =</small><b>${esc(t.mode === 'programmer' ? t.result : groupDigits(t.result))}</b></button>`).slice().reverse().join('')}</div>`;
}
function head(c) {
  const seg = MODES.map(([id, name, short]) => `<button class="${c.mode === id ? 'selected' : ''}" aria-pressed="${c.mode === id}" data-action="calc-mode" data-id="${id}" title="${name}"><span class="long">${name}</span><span class="short" aria-hidden="true">${short}</span></button>`).join('');
  const angle = c.mode === 'science' ? `<button class="air-pill calc-angle" data-action="calc-angle" aria-label="Углы: ${c.angle === 'deg' ? 'градусы' : 'радианы'}" title="Градусы или радианы">${c.angle === 'deg' ? 'DEG' : 'RAD'}</button>` : '';
  const copy = c.mode !== 'convert' ? `<button class="icon-button" data-action="calc-copy" aria-label="Скопировать ответ" title="Скопировать ответ">${icon('copy')}</button>` : '';
  const clear = c.mode !== 'convert' && c.tape?.length ? `<button class="icon-button" data-action="calc-tape-clear" aria-label="Очистить журнал" title="Очистить журнал">${icon('trash')}</button>` : '';
  return `<header class="air-calc-head"><nav class="air-seg calc-modes" aria-label="Режим">${seg}</nav><div class="air-calc-actions">${angle}${copy}${clear}</div></header>`;
}
function screen(c) {
  const programmer = c.mode === 'programmer';
  const shown = programmer ? (c.prog ? prettyProg(c.prog) : formatBase(c.progResult || 0n, c.base)) : (c.expression ? pretty(c.expression) : groupDigits(c.result));
  const live = preview(c);
  const liveText = live === null ? '' : programmer ? '= ' + formatBase(live, c.base) : '= ' + groupDigits(live);
  return `<section class="air-calc-screen calc-display">
    ${tapeList(c, 'air-calc-tape')}
    <span class="air-calc-prev">${esc(programmer ? prettyProg(c.history || '') : pretty(c.history || ''))}&nbsp;</span>
    <input aria-label="Выражение калькулятора" data-field="calc-expression" inputmode="${programmer ? 'text' : 'decimal'}" value="${esc(shown)}" autocomplete="off" spellcheck="false" style="--len:${Math.max(8, String(shown).length)}">
    <output class="air-calc-live" data-calc-live aria-live="polite">${esc(liveText)}</output>
  </section>`;
}
function memory(c) {
  return `<div class="air-calc-mem">${['MC', 'MR', 'M+', 'M−', 'MS'].map(k => `<button data-action="calc-mem" data-id="${k}" ${['MC', 'MR'].includes(k) && c.memory === undefined ? 'disabled' : ''}>${k}</button>`).join('')}<span>${c.memory !== undefined ? `M = ${esc(groupDigits(c.memory))}` : 'Память пуста'}</span></div>`;
}
function bases(c) {
  let value = c.progResult || 0n; const live = preview(c); if (live !== null) value = live;
  return `<div class="air-calc-bases" role="radiogroup" aria-label="Система счисления">${Object.keys(BASES).map(b => `<button role="radio" aria-checked="${c.base === b}" class="${c.base === b ? 'selected' : ''}" data-action="calc-base" data-id="${b}"><small>${b.toUpperCase()}</small><b>${esc(formatBase(value, b))}</b></button>`).join('')}</div>`;
}
function converter(c) {
  const v = c.conv, group = UNITS[v.cat], units = Object.entries(group.units);
  let result = ''; try { result = groupDigits(convert(v.value || 0, v.cat, v.from, v.to)); } catch { result = '—'; }
  const options = sel => units.map(([id, [name, short]]) => `<option value="${id}" ${sel === id ? 'selected' : ''}>${esc(name)} (${esc(short)})</option>`).join('');
  const rows = units.filter(([id]) => id !== v.from).map(([id, [name, short]]) => { let n = '—'; try { n = groupDigits(convert(v.value || 0, v.cat, v.from, id)); } catch {} return `<button class="${id === v.to ? 'selected' : ''}" data-action="calc-conv-to" data-id="${id}"><span>${esc(name)}</span><b data-conv-row="${id}">${esc(n)}</b><small>${esc(short)}</small></button>`; }).join('');
  return `<div class="air-calc-conv">
    <nav class="air-calc-cats" aria-label="Что переводим">${Object.entries(UNITS).map(([id, g]) => `<button class="air-pill ${id === v.cat ? 'selected' : ''}" aria-pressed="${id === v.cat}" data-action="calc-conv-cat" data-id="${id}">${esc(g.name)}</button>`).join('')}</nav>
    <div class="air-calc-conv-card">
      <label class="air-calc-conv-from"><input data-field="calc-conv-value" inputmode="decimal" value="${esc(v.value)}" aria-label="Значение" autocomplete="off"><select data-field="calc-conv-from" aria-label="Из единицы">${options(v.from)}</select></label>
      <button class="icon-button air-round calc-swap" data-action="calc-conv-swap" aria-label="Поменять местами" title="Поменять местами">${icon('swap')}</button>
      <label class="air-calc-conv-to"><b data-conv-result>${esc(result)}</b><select data-field="calc-conv-to" aria-label="В единицу">${options(v.to)}</select></label>
    </div>
    <div class="air-calc-conv-all" aria-label="Во всех единицах">${rows}</div>
  </div>`;
}
export function renderCalculator() {
  const c = state(), mode = c.mode;
  const design = api?.state?.settings?.design;
  if (['mosaic', 'material'].includes(design)) {
    return renderCalculatorModern(design, {
      c,
      modes: MODES,
      bases: BASES,
      units: UNITS,
      digits: DIGITS,
      basicKeys: BASIC,
      scienceKeys: SCIENCE,
      progKeys: PROG,
      ops: OPS,
      aria: ARIA,
      kind,
      key,
      keys,
      tapeList,
      preview,
      formatBase,
      convert,
      groupDigits,
      pretty,
      prettyProg,
    });
  }
  if (mode === 'convert') return `<div class="air-calc mode-convert">${head(c)}${converter(c)}</div>`;
  const pad = mode === 'programmer' ? bases(c) + keys(PROG, c, 'prog', 5) : `${memory(c)}${mode === 'science' ? keys(SCIENCE, c, 'sci', 5) : ''}${keys(BASIC, c, 'basic', 4)}`;
  return `<div class="air-calc mode-${mode}">
    ${head(c)}
    <div class="air-calc-body"><div class="air-calc-main">${screen(c)}${pad}</div>
    <aside class="air-calc-side"><header><b>Журнал</b><small>${(c.tape || []).filter(t => (t.mode === 'programmer') === (c.mode === 'programmer')).length || 'пусто'}</small></header>${tapeList(c, 'air-calc-history')}</aside></div>
  </div>`;
}

// ---------- Ввод ----------
function remember(c, source, result) { c.tape = [{ source, result: String(result), mode: c.mode }, ...(c.tape || [])].slice(0, 30); persist(); }
function progKey(c, k) {
  const ops = { AND: '&', OR: '|', XOR: '^', NOT: '~', '<<': '<<', '>>': '>>', '÷': '/', '×': '*', '−': '-', '+': '+' };
  if (k === 'AC') { c.prog = ''; c.progResult = 0n; c.history = ''; }
  else if (k === '⌫') c.prog = c.prog.replace(/(<<|>>|.)$/, '');
  else if (k === '=') {
    if (!c.prog) return;
    try { const v = calculateProgrammer(c.prog, c.base); c.history = c.prog + ' ='; c.progResult = v; remember(c, c.prog, formatBase(v, c.base)); c.prog = ''; }
    catch (e) { api.toast?.(e.message === 'Деление на ноль' ? 'Делить на ноль нельзя' : 'Не получилось посчитать'); }
  } else if (ops[k]) { if (!c.prog && k !== 'NOT') c.prog = formatBase(c.progResult || 0n, c.base).replace(/\s/g, ''); c.prog += ops[k]; }
  else c.prog += k;
}
const FN_KEYS = { sin: 'sin(', cos: 'cos(', tan: 'tan(', asin: 'asin(', acos: 'acos(', atan: 'atan(', ln: 'ln(', log: 'log(', '∛': '∛(', '|x|': 'abs(', '10ˣ': '10^(', 'eˣ': 'exp(' };
export function calcKey(k) {
  const c = state();
  if (c.mode === 'programmer') { progKey(c, k); api.refresh('calculator'); return; }
  const base = () => (c.expression || (c.result === 'Ошибка' ? '0' : c.result));
  if (k === 'AC') { c.expression = ''; c.result = '0'; c.history = ''; }
  else if (k === 'CE') { c.expression = ''; }
  else if (k === '⌫') c.expression = c.expression.replace(/(asin|acos|atan|sin|cos|tan|log|ln|abs|exp|sqrt|cbrt|ans)\($|(asin|acos|atan|sin|cos|tan|log|ln|abs|exp|ans)$|.$/, '');
  else if (k === '±') { const v = base(); c.expression = v.startsWith('-(') && v.endsWith(')') ? v.slice(2, -1) : v.startsWith('-') && /^-[\d.]+$/.test(v) ? v.slice(1) : /^[\d.]+$/.test(v) ? '-' + v : '-(' + v + ')'; }
  else if (k === '¹/x') c.expression = '1/(' + base() + ')';
  else if (k === 'x²') c.expression = /^[\d.]+$|\)$/.test(base()) ? base() + '²' : '(' + base() + ')²';
  else if (k === 'n!') c.expression = /^[\d.]+$|\)$/.test(base()) ? base() + '!' : '(' + base() + ')!';
  else if (k === 'xʸ') { if (!c.expression) c.expression = base(); c.expression += '^'; }
  else if (k === '√') c.expression = c.expression ? c.expression + '√(' : '√(' + base() + ')';
  else if (FN_KEYS[k]) c.expression += FN_KEYS[k];
  else if (k === '=') {
    const source = base();
    try { c.result = calculate(source, { angle: c.angle, ans: c.result }); c.history = source + ' ='; c.expression = ''; remember(c, source, c.result); }
    catch (e) { c.history = source + ' ='; c.result = 'Ошибка'; c.expression = ''; api.toast?.(e.message === 'Деление на ноль' ? 'Делить на ноль нельзя' : e.message === 'Факториал' ? 'Факториал — только для целых от 0 до 170' : 'Проверьте выражение'); }
  } else {
    if (['+', '−', '×', '÷', '%', '^'].includes(k) && !c.expression) c.expression = c.result === 'Ошибка' ? '0' : c.result;
    c.expression += k.replace('−', '-');
  }
  api.refresh('calculator');
}
function copy(text) { try { navigator.clipboard?.writeText(text); api.toast?.('Ответ скопирован'); } catch {} }
export function calculatorClick(id, e, root, action, k) {
  const c = state();
  if (action === 'calc-key') calcKey(k);
  if (action === 'calc-mode') { c.mode = k; c.history = ''; persist(); api.refresh('calculator'); }
  if (action === 'calc-angle') { c.angle = c.angle === 'deg' ? 'rad' : 'deg'; persist(); api.refresh('calculator'); }
  if (action === 'calc-copy') copy(c.mode === 'programmer' ? formatBase(preview(c) ?? c.progResult ?? 0n, c.base).replace(/\s/g, '') : String(preview(c) ?? c.result));
  if (action === 'calc-tape-clear') { c.tape = []; persist(); api.refresh('calculator'); }
  if (action === 'calc-recall') { const t = c.tape?.[Number(k)]; if (t) { if (c.mode === 'programmer' && t.mode === 'programmer') c.prog += t.result.replace(/\s/g, ''); else if (c.mode !== 'programmer') c.expression += t.result; api.refresh('calculator'); } }
  if (action === 'calc-base') {
    let value = c.progResult || 0n; const live = preview(c); if (live !== null) value = live;
    c.base = k; c.progResult = value; c.prog = ''; persist(); api.refresh('calculator');
  }
  if (action === 'calc-mem') {
    let value; try { value = Number(calculate(c.expression || c.result, { angle: c.angle, ans: c.result })); } catch { value = 0; }
    if (k === 'MC') delete c.memory;
    if (k === 'MR' && c.memory !== undefined) c.expression += String(c.memory);
    if (k === 'MS') c.memory = value;
    if (k === 'M+') c.memory = Number(tidy((c.memory || 0) + value));
    if (k === 'M−') c.memory = Number(tidy((c.memory || 0) - value));
    persist(); api.refresh('calculator');
  }
  if (action === 'calc-conv-cat') { const units = Object.keys(UNITS[k].units); c.conv = { ...c.conv, cat: k, from: units[k === 'temp' ? 0 : 1] || units[0], to: units[k === 'temp' ? 1 : 2] || units[1] }; persist(); api.refresh('calculator'); }
  if (action === 'calc-conv-swap') { c.conv = { ...c.conv, from: c.conv.to, to: c.conv.from }; persist(); api.refresh('calculator'); }
  if (action === 'calc-conv-to') { c.conv.to = k; persist(); api.refresh('calculator'); }
}
// Поля: выражение, значение и единицы конвертера. Набор не перерисовывает окно — обновляются только ответы.
export function calculatorInput(field, el, root) {
  const c = state();
  if (field === 'calc-expression') {
    if (c.mode === 'programmer') c.prog = el.value.toUpperCase().replace(/\bAND\b/g, '&').replace(/\bXOR\b/g, '^').replace(/\bOR\b/g, '|').replace(/\bNOT\b/g, '~').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/[^0-9A-F()+\-*/%&|^~<>]/g, '');
    else c.expression = el.value.replace(/−/g, '-').replace(/×/g, '*').replace(/÷/g, '/').replace(/[\s ]/g, '').replace(/,/g, '.').replace(/[^0-9.()+\-*/%^²!πe√∛a-z]/gi, '');
    const live = preview(c), out = root.querySelector('[data-calc-live]');
    if (out) out.textContent = live === null ? '' : '= ' + (c.mode === 'programmer' ? formatBase(live, c.base) : groupDigits(live));
    if (c.mode === 'programmer') root.querySelectorAll('[data-action="calc-base"]').forEach(b => { const v = live ?? c.progResult ?? 0n; b.querySelector('b').textContent = formatBase(v, b.dataset.id); });
  }
  if (field === 'calc-conv-value') {
    c.conv.value = el.value.replace(/\s/g, '').replace(',', '.'); persist();
    const v = c.conv; const set = (sel, unit) => { const node = root.querySelector(sel); if (!node) return; try { node.textContent = groupDigits(convert(v.value || 0, v.cat, v.from, unit)); } catch { node.textContent = '—'; } };
    set('[data-conv-result]', v.to);
    Object.keys(UNITS[v.cat].units).forEach(u => set(`[data-conv-row="${u}"]`, u));
  }
  if (field === 'calc-conv-from' || field === 'calc-conv-to') { c.conv[field === 'calc-conv-from' ? 'from' : 'to'] = el.value; persist(); api.refresh('calculator'); }
}
// Клавиатура: Enter — ответ, Esc — сброс; вне поля цифры и знаки нажимают клавиши.
export function calculatorKeydown(e) {
  const c = state(); if (c.mode === 'convert') return;
  if (e.key === 'Enter') { e.preventDefault(); calcKey('='); return; }
  if (e.key === 'Escape') { e.preventDefault(); calcKey('AC'); return; }
  if (e.target.matches?.('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return;
  const map = { '*': '×', '/': '÷', '-': '−', Backspace: '⌫', Delete: 'AC', ',': '.' };
  const k = map[e.key] || e.key;
  const allowed = c.mode === 'programmer' ? /^[0-9A-Fa-f()+×÷−⌫]$|^AC$|^⌫$/ : /^[0-9.()+×÷−%^⌫]$|^AC$|^⌫$/;
  if (allowed.test(k)) { e.preventDefault(); calcKey(c.mode === 'programmer' ? k.toUpperCase() : k); }
}
