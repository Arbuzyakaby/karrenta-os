// Калькулятор KarrentaOS 5.0 AstraSky: обычный и инженерный режимы, журнал вычислений и ввод с клавиатуры.
import { local, api } from './shared.js';
import { esc, icon } from '../ui/icons.js';

const FUNCS = { sin: Math.sin, cos: Math.cos, tan: Math.tan, ln: Math.log, log: Math.log10, sqrt: Math.sqrt, '√': Math.sqrt };
export function calculate(source) {
  const tokens = String(source).replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').match(/\d*\.?\d+|sin|cos|tan|ln|log|sqrt|√|π|e|[()+\-*/%^²]/g) || [];
  let index = 0;
  function atom() {
    const token = tokens[index++];
    if (token === '-') return -power();
    if (token === '+') return power();
    if (token === '(') { const n = expression(); if (tokens[index++] !== ')') throw new Error('Скобки'); return post(n); }
    if (token === 'π') return post(Math.PI);
    if (token === 'e') return post(Math.E);
    if (FUNCS[token]) { const arg = tokens[index] === '(' ? atom() : power(); return post(FUNCS[token](arg)); }
    if (!token || !/^(\d*\.)?\d+$/.test(token)) throw new Error('Выражение');
    return post(Number(token));
  }
  function post(n) {
    for (;;) {
      if (tokens[index] === '%') { index++; n /= 100; }
      else if (tokens[index] === '²') { index++; n *= n; }
      else return n;
    }
  }
  function power() { const base = atom(); if (tokens[index] === '^') { index++; return base ** power(); } return base; }
  function term() { let n = power(); while (['*', '/'].includes(tokens[index])) { const op = tokens[index++]; const rhs = power(); n = op === '*' ? n * rhs : n / rhs; } return n; }
  function expression() { let n = term(); while (['+', '-'].includes(tokens[index])) { const op = tokens[index++]; const rhs = term(); n = op === '+' ? n + rhs : n - rhs; } return n; }
  const result = expression();
  if (index !== tokens.length || !Number.isFinite(result)) throw new Error('Ошибка');
  return Number(result.toPrecision(12)).toString();
}
const pretty = value => String(value).replace(/\*/g, '×').replace(/\//g, '÷').replace(/(?<=\d|\))-(?=\d|\()/g, ' − ').replace(/(?<=\d|\))([+×÷^])/g, ' $1 ');
export function renderCalculator() {
  const c = local.calculator, science = c.mode === 'science';
  const basic = ['%', 'CE', 'AC', '⌫', '¹/x', 'x²', '√', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '±', '0', '.', '='];
  const sci = ['sin', 'cos', 'tan', 'π', 'ln', 'log', '^', 'e', '(', ')'];
  const kind = k => ['÷', '×', '−', '+', '^'].includes(k) ? 'op' : k === '=' ? 'eq' : /^\d$|^\.$|^±$/.test(k) ? 'num' : 'fn';
  const tape = (c.tape || []).map((t, i) => `<button class="as-calc-tape-item" data-action="calc-recall" data-id="${i}"><small>${esc(pretty(t.source))} =</small><b>${esc(t.result)}</b></button>`).join('');
  const shown = c.expression || c.result;
  return `<div class="as-calc ${science ? 'science' : ''}">
    <div class="as-calc-main">
      <header class="as-calc-head"><div class="as-seg" role="radiogroup" aria-label="Режим"><button role="radio" class="${science ? '' : 'selected'}" aria-checked="${!science}" data-action="calc-mode" data-id="basic">Обычный</button><button role="radio" class="${science ? 'selected' : ''}" aria-checked="${science}" data-action="calc-mode" data-id="science">Инженерный</button></div><button class="icon-button as-calc-tape-toggle" data-action="calc-tape" aria-label="Журнал" aria-pressed="${c.tapeOpen !== false}">${icon('clock')}</button></header>
      <div class="as-calc-display calc-display"><span class="as-calc-prev">${esc(pretty(c.history || ''))}&nbsp;</span><input aria-label="Выражение калькулятора" data-field="calc-expression" inputmode="decimal" value="${esc(pretty(shown))}" autocomplete="off" spellcheck="false" style="--len:${Math.max(8, String(shown).length)}"></div>
      ${c.memory !== undefined ? `<div class="as-calc-mem"><span>M = ${esc(c.memory)}</span></div>` : ''}
      <div class="as-calc-memkeys">${['MC', 'MR', 'M+', 'M−', 'MS'].map(k => `<button data-action="calc-mem" data-id="${k}" ${['MC', 'MR'].includes(k) && c.memory === undefined ? 'disabled' : ''}>${k}</button>`).join('')}</div>
      ${science ? `<div class="as-calc-keys sci">${sci.map(k => `<button data-action="calc-key" data-id="${k}" class="k-fn">${k}</button>`).join('')}</div>` : ''}
      <div class="as-calc-keys calc-keys">${basic.map(k => `<button data-action="calc-key" data-id="${k}" class="k-${kind(k)}">${k === '⌫' ? icon('back') : k}</button>`).join('')}</div>
    </div>
    ${c.tapeOpen !== false ? `<aside class="as-calc-tape" aria-label="Журнал вычислений"><header><h3>Журнал</h3>${tape ? `<button class="icon-button" data-action="calc-tape-clear" aria-label="Очистить журнал">${icon('trash')}</button>` : ''}</header>${tape || `<p class="as-calc-empty">${icon('sparkles')}Журнала пока нет</p>`}</aside>` : ''}
  </div>`;
}
export function calcKey(key) {
  const c = local.calculator;
  const base = () => (c.expression || (c.result === 'Ошибка' ? '0' : c.result));
  if (key === 'AC') { c.expression = ''; c.result = '0'; c.history = ''; }
  else if (key === 'CE') { c.expression = ''; c.result = '0'; }
  else if (key === '⌫') { c.expression = c.expression.replace(/(sin|cos|tan|log|ln|sqrt)$|.$/, ''); c.result = '0'; }
  else if (key === '±') { const v = base(); c.expression = v.startsWith('-') ? v.slice(1) : '-(' + v + ')'; }
  else if (key === '¹/x') c.expression = '1/(' + base() + ')';
  else if (key === 'x²') c.expression = '(' + base() + ')²';
  else if (key === '√') c.expression = c.expression ? c.expression + '√' : '√(' + base() + ')';
  else if (['sin', 'cos', 'tan', 'ln', 'log'].includes(key)) c.expression += key + '(';
  else if (key === '=') {
    try { const source = base(); c.history = source + ' ='; c.result = calculate(source); c.expression = ''; c.tape = [{ source, result: c.result }, ...(c.tape || [])].slice(0, 20); }
    catch { c.result = 'Ошибка'; c.expression = ''; }
  } else {
    if (['+', '−', '×', '÷', '%', '^'].includes(key) && !c.expression) c.expression = c.result === 'Ошибка' ? '0' : c.result;
    c.expression += key.replace('−', '-');
  }
  api.refresh('calculator');
}
export function calculatorClick(id, e, root, action, key, file) {
  const c = local.calculator;
  if (action === 'calc-key') calcKey(key);
  if (action === 'calc-mode') { c.mode = key; api.refresh('calculator'); }
  if (action === 'calc-tape') { c.tapeOpen = c.tapeOpen === false; api.refresh('calculator'); }
  if (action === 'calc-tape-clear') { c.tape = []; api.refresh('calculator'); }
  if (action === 'calc-recall') { const t = c.tape?.[Number(key)]; if (t) { c.expression = t.result; api.refresh('calculator'); } }
  if (action === 'calc-mem') {
    let value; try { value = Number(calculate(c.expression || c.result)); } catch { value = 0; }
    if (key === 'MC') delete c.memory;
    if (key === 'MR' && c.memory !== undefined) c.expression = String(c.memory);
    if (key === 'MS') c.memory = value;
    if (key === 'M+') c.memory = Number(((c.memory || 0) + value).toPrecision(12));
    if (key === 'M−') c.memory = Number(((c.memory || 0) - value).toPrecision(12));
    api.refresh('calculator');
  }
}
