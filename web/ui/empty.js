// Пустой экран Мозаики 7.0 — плоский редакционный блок 0 px с чёткой рамкой.
import { icon } from './icons.js';

export function skyEmpty({ glyph = 'spark', title = '', text = '', actions = '' } = {}) {
  return `<div class="mos-empty-state">
    <span class="mos-empty-ico" aria-hidden="true">${icon(glyph)}</span>
    ${title ? `<h3>${title}</h3>` : ''}
    ${text ? `<p>${text}</p>` : ''}
    ${actions ? `<div class="mos-empty-actions">${actions}</div>` : ''}
  </div>`;
}
