import { local, api } from './shared.js';
import { esc } from '../ui/icons.js';

export function calculate(source) {
  const tokens = source.replace(/×/g, '*').replace(/÷/g, '/').match(/\d*\.?\d+|[()+\-*/%]/g) || [];
  let index = 0;
  function atom() {
    const token = tokens[index++];
    if (token === '-') return -atom();
    if (token === '+') return atom();
    if (token === '(') { const n = expression(); if (tokens[index++] !== ')') throw new Error('Скобки'); return n; }
    if (!token || !/^(\d*\.)?\d+$/.test(token)) throw new Error('Выражение');
    let n = Number(token);
    while (tokens[index] === '%') { index++; n /= 100; }
    return n;
  }
  function term() { let n = atom(); while (['*', '/'].includes(tokens[index])) { const op = tokens[index++]; const rhs = atom(); n = op === '*' ? n * rhs : n / rhs; } return n; }
  function expression() { let n = term(); while (['+', '-'].includes(tokens[index])) { const op = tokens[index++]; const rhs = term(); n = op === '+' ? n + rhs : n - rhs; } return n; }
  const result = expression();
  if (index !== tokens.length || !Number.isFinite(result)) throw new Error('Ошибка');
  return Number(result.toPrecision(12)).toString();
}
export function renderCalculator() {
  const c = local.calculator;
  const keys = ['AC', '±', '%', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '⌫', '0', '.', '='];
  const tape = (c.tape || []).map((t, i) => `<button class="calc-tape-item" data-action="calc-recall" data-id="${i}"><small>${esc(t.source)} =</small><b>${esc(t.result)}</b></button>`).join('');
  return `<div class="calculator-layout calc-v33"><aside class="calc-tape" aria-label="История вычислений"><h3>История</h3>${tape || '<p class="small-muted">Здесь появятся результаты.</p>'}</aside><div class="calc-main"><div class="calc-display"><span>${esc(c.history || 'Немного ясности в цифрах')}</span><input aria-label="Выражение калькулятора" data-field="calc-expression" inputmode="decimal" value="${esc(c.expression || c.result)}" autocomplete="off"></div><div class="calc-keys">${keys.map(k => `<button data-action="calc-key" data-id="${k}" class="${['÷','×','−','+'].includes(k) ? 'operator' : k === '=' ? 'equals' : ['AC', '±', '%', '⌫'].includes(k) ? 'utility' : ''}">${k}</button>`).join('')}</div></div></div>`;
}
export function calcKey(key) {
  const c = local.calculator;
  if (key === 'AC') { c.expression = ''; c.result = '0'; c.history = ''; }
  else if (key === '⌫') { c.expression = c.expression.slice(0, -1); c.result = '0'; }
  else if (key === '±') { c.expression = c.expression.startsWith('-') ? c.expression.slice(1) : '-' + (c.expression || c.result); }
  else if (key === '=') { try { const source = c.expression || c.result; c.history = source + ' ='; c.result = calculate(source); c.expression = ''; c.tape = [{ source, result: c.result }, ...(c.tape || [])].slice(0, 12); } catch { c.result = 'Ошибка'; c.expression = ''; } }
  else { if (['+', '−', '×', '÷', '%'].includes(key) && !c.expression) c.expression = c.result === 'Ошибка' ? '0' : c.result; c.expression += key.replace('−', '-'); }
  api.refresh('calculator');
}
export function calculatorClick(id, e, root, action, key, file) {
  if (action === 'calc-key') calcKey(key);
  if (action === 'calc-recall') { const t = local.calculator.tape?.[Number(key)]; if (t) { local.calculator.expression = t.result; api.refresh('calculator'); } }
}
