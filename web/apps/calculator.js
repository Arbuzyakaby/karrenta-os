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
// 5.4 «Простор»: круглые клавиши с воздухом между ними, журнал вычислений — лента над результатом.
export function renderCalculator() {
  const c = local.calculator, science = c.mode === 'science';
  const basic = ['AC', '±', '%', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '⌫', '0', '.', '='];
  const sci = ['sin', 'cos', 'tan', 'π', 'e', 'ln', 'log', '^', 'x²', '√', '(', ')', '¹/x', 'CE'];
  const kind = k => ['÷', '×', '−', '+', '^'].includes(k) ? 'op' : k === '=' ? 'eq' : /^\d$|^\.$/.test(k) ? 'num' : 'fn';
  const label = k => k === '⌫' ? icon('back') : k;
  const aria = { '⌫': 'Стереть', '±': 'Сменить знак', AC: 'Очистить всё', CE: 'Очистить ввод' };
  const key = k => `<button data-action="calc-key" data-id="${k}" class="k-${kind(k)}" ${aria[k] ? `aria-label="${aria[k]}"` : ''}>${label(k)}</button>`;
  const tape = (c.tape || []).slice(0, 12).reverse();
  const shown = c.expression || c.result;
  return `<div class="air-calc ${science ? 'science' : ''}">
    <header class="air-calc-head"><nav class="air-seg" aria-label="Режим"><button class="${science ? '' : 'selected'}" aria-pressed="${!science}" data-action="calc-mode" data-id="basic">Обычный</button><button class="${science ? 'selected' : ''}" aria-pressed="${science}" data-action="calc-mode" data-id="science">Инженерный</button></nav>${tape.length ? `<button class="icon-button" data-action="calc-tape-clear" aria-label="Очистить журнал" title="Очистить журнал">${icon('trash')}</button>` : ''}</header>
    <section class="air-calc-screen calc-display">
      <div class="air-calc-tape" aria-label="Журнал вычислений">${tape.length ? tape.map((t, i) => `<button data-action="calc-recall" data-id="${tape.length - 1 - i}" title="Вставить результат"><small>${esc(pretty(t.source))} =</small><b>${esc(t.result)}</b></button>`).join('') : `<p>${icon('sparkles')}Здесь появится журнал</p>`}</div>
      <span class="as-calc-prev air-calc-prev">${esc(pretty(c.history || ''))}&nbsp;</span>
      <input aria-label="Выражение калькулятора" data-field="calc-expression" inputmode="decimal" value="${esc(pretty(shown))}" autocomplete="off" spellcheck="false" style="--len:${Math.max(8, String(shown).length)}">
    </section>
    <div class="air-calc-mem">${['MC', 'MR', 'M+', 'M−', 'MS'].map(k => `<button data-action="calc-mem" data-id="${k}" ${['MC', 'MR'].includes(k) && c.memory === undefined ? 'disabled' : ''}>${k}</button>`).join('')}<span>${c.memory !== undefined ? `M = ${esc(c.memory)}` : 'Память пуста'}</span></div>
    ${science ? `<div class="air-calc-keys sci">${sci.map(key).join('')}</div>` : ''}
    <div class="air-calc-keys calc-keys">${basic.map(key).join('')}</div>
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
