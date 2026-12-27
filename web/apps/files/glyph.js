import { icon as fallback } from '../../ui/icons.js';

// Icons by thesvg (https://thesvg.org), CC BY 4.0. Sprite with the original shapes.
const shapes = new Set('home folder file photo note desktop download code clock star search pin pc tabs sidebar back chevron up trash layout grid list plus moreV more drive upload preview details sort edit copy paste cut rename external folderPlus refresh settings close'.split(' '));
export function icon(name) {
  if (!shapes.has(name)) return fallback(name);
  return `<svg class="icon lib-glyph" viewBox="0 0 24 24" aria-hidden="true"><use href="./vendor/thesvg.svg#duotone-${name}"/><use href="./vendor/thesvg.svg#outline-${name}"/></svg>`;
}
