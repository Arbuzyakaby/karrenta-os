import test from 'node:test';
import assert from 'node:assert/strict';
import { calculate, calculateProgrammer, formatBase, convert, groupDigits } from '../web/apps/calculator.js';

test('calculator 2.0 keeps the basics and tidies floating point', () => {
  assert.equal(calculate('0.1+0.2'), '0.3');
  assert.equal(calculate('2+3×4'), '14');
  assert.equal(calculate('(2+3)×4'), '20');
  assert.equal(calculate('2^3^2'), '512');
  assert.equal(calculate('50%'), '0.5');
  assert.equal(calculate('−5+2'), '-3');
  assert.throws(() => calculate('1÷0'), /Деление на ноль/);
  assert.throws(() => calculate('2+'), /Выражение/);
});

test('scientific mode: degrees, inverse trig, factorial, roots, implicit multiplication, ans', () => {
  assert.equal(calculate('sin(30)', { angle: 'deg' }), '0.5');
  assert.equal(calculate('cos(90)', { angle: 'deg' }), '0');
  assert.equal(calculate('asin(1)', { angle: 'deg' }), '90');
  assert.equal(calculate('sin(π/2)'), '1');
  assert.equal(calculate('5!'), '120');
  assert.throws(() => calculate('2.5!'), /Факториал/);
  assert.equal(calculate('∛(27)'), '3');
  assert.equal(calculate('abs(-4)'), '4');
  assert.equal(calculate('2π'), String(Number((2 * Math.PI).toPrecision(12))));
  assert.equal(calculate('3(4+1)'), '15');
  assert.equal(calculate('ans×2', { ans: '21' }), '42');
  assert.equal(calculate('10^(3)'), '1000');
  assert.equal(calculate('log(1000)+ln(e)'), '4');
});

test('programmer mode works in 64-bit integers across bases', () => {
  assert.equal(calculateProgrammer('FF+1', 'hex'), 256n);
  assert.equal(calculateProgrammer('1010&0110', 'bin'), 2n);
  assert.equal(calculateProgrammer('5|2', 'dec'), 7n);
  assert.equal(calculateProgrammer('6^3', 'dec'), 5n);
  assert.equal(calculateProgrammer('1<<4', 'dec'), 16n);
  assert.equal(calculateProgrammer('7/2', 'dec'), 3n);
  assert.equal(calculateProgrammer('~0', 'dec'), -1n);
  assert.throws(() => calculateProgrammer('9', 'oct'), /Цифра/);
  assert.equal(formatBase(255n, 'hex'), 'FF');
  assert.equal(formatBase(-1n, 'hex'), 'FFFF FFFF FFFF FFFF');
  assert.equal(formatBase(10n, 'bin'), '1010');
  assert.equal(formatBase(64n, 'oct'), '100');
});

test('unit converter and digit grouping', () => {
  assert.equal(convert(1, 'length', 'km', 'm'), 1000);
  assert.equal(convert(100, 'temp', 'c', 'f'), 212);
  assert.equal(convert(0, 'temp', 'c', 'k'), 273.15);
  assert.equal(convert(1, 'data', 'gb', 'mb'), 1024);
  assert.equal(convert(36, 'speed', 'kmh', 'ms'), 10);
  assert.equal(groupDigits('1234567.5'), '1 234 567,5');
  assert.equal(groupDigits('-1000'), '-1 000');
});
