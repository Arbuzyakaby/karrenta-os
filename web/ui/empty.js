// 5.4 «Простор»: пустые состояния с небольшой небесной иллюстрацией вместо серого значка.
// Иллюстрация нарисована кодом: ореол, пунктирная орбита, два облака и искры. Цвета берутся из темы,
// поэтому она одинаково живёт днём и ночью. Значок приложения висит в центре на «эфирной» плашке.
import { esc, icon } from './icons.js';

const sparkle = (x, y, r) => `<path class="ae-star" d="M${x} ${y - r}l${r * .28} ${r * .72} ${r * .72} ${r * .28}-${r * .72} ${r * .28}-${r * .28} ${r * .72}-${r * .28}-${r * .72}-${r * .72}-${r * .28} ${r * .72}-${r * .28}Z"/>`;
const SCENE = `<svg class="air-empty-art" viewBox="0 0 220 140" aria-hidden="true" focusable="false">
  <circle class="ae-halo" cx="110" cy="66" r="60"/>
  <circle class="ae-orbit" cx="110" cy="66" r="44"/>
  <path class="ae-cloud ae-cloud-far" d="M26 104h40a11 11 0 0 0 .6-22 15 15 0 0 0-28.4-4.2A13 13 0 0 0 26 104Z"/>
  <path class="ae-cloud ae-cloud-near" d="M132 118h56a15 15 0 0 0 1-30 21 21 0 0 0-40-6.5A18 18 0 0 0 132 118Z"/>
  ${sparkle(46, 34, 7)}${sparkle(178, 40, 5)}${sparkle(168, 18, 3.4)}${sparkle(62, 58, 3)}
</svg>`;

// tone: azure | violet | rose | mint | sun — оттенок ореола и искр.
export function skyEmpty({ glyph = 'sparkles', title, text = '', actions = '', tone = 'azure', cls = '' }) {
  return `<div class="air-empty tone-${tone} ${cls}"><div class="air-empty-scene">${SCENE}<span class="air-empty-badge">${icon(glyph)}</span></div><h2>${esc(title)}</h2>${text ? `<p>${esc(text)}</p>` : ''}${actions ? `<div class="air-empty-actions">${actions}</div>` : ''}</div>`;
}
