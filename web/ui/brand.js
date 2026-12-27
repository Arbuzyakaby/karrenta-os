// KarrentaOS 6.0 — Prism-K brand emblem, monochrome mark, and wordmark.

let logoUid = 0;

const SQUIRCLE_64 = 'M32 2C12 2 2 12 2 32s10 30 30 30 30-10 30-30S52 2 32 2Z';
const GLOSS_64 = 'M32 2C12.8 2 3.2 10.2 2.2 26 14 19 49 18 61.6 25 60.4 10 50.8 2 32 2Z';
const STEM_64 = 'M18.7 15h.6A4.2 4.2 0 0 1 23.5 19.2v25.6A4.2 4.2 0 0 1 19.3 49h-.6A4.2 4.2 0 0 1 14.5 44.8V19.2A4.2 4.2 0 0 1 18.7 15Z';
const WING_TOP_64 = 'M25.6 31.4 33.4 17.6a2.6 2.6 0 0 1 2.3-1.3h5.4c1.3 0 2.1 1.4 1.5 2.5L35 31.6a1.8 1.8 0 0 1-1.6.9h-6.6c-1 0-1.6-1-1.2-1.9Z';
const WING_BOT_64 = 'M26.2 33.1h6.8c.7 0 1.3.3 1.7.8l10.6 12.6c.8 1 .1 2.5-1.2 2.5h-5.8a2.8 2.8 0 0 1-2.2-1.1L25.1 35.1c-.7-.8-.1-2 1.1-2Z';
const STAR_64 = 'M49.5 8.2Q50.4 14.1 56.3 15Q50.4 15.9 49.5 21.8Q48.6 15.9 42.7 15Q48.6 14.1 49.5 8.2Z';

// Clean monochrome 24×24 SVG path string for currentColor usage.
export const BRAND_MARK_PATH =
  'M6.2 4.5h.4A1.7 1.7 0 0 1 8.3 6.2v11.6a1.7 1.7 0 0 1-1.7 1.7h-.4a1.7 1.7 0 0 1-1.7-1.7V6.2a1.7 1.7 0 0 1 1.7-1.7Z' +
  'M9.2 11.7 12.5 5.9a1.1 1.1 0 0 1 1-.6h2.2c.6 0 .9.6.6 1.1l-3.1 5.4a.8.8 0 0 1-.7.4H9.8c-.5 0-.8-.5-.6-.9Z' +
  'M9.5 12.5h2.9c.3 0 .6.1.7.4l4.4 5.5c.3.4 0 1.1-.5 1.1h-2.5a1.2 1.2 0 0 1-.9-.5L9 13.4c-.3-.4 0-.9.5-.9Z' +
  'M19.3 3.2Q19.7 5.7 22.2 6.1Q19.7 6.5 19.3 9Q18.9 6.5 16.4 6.1Q18.9 5.7 19.3 3.2Z';

export function brandLogo(size = 32, variant = 'color') {
  const safeVariant = variant === 'mono' ? 'mono' : 'color';
  const safeSize = Number.isFinite(Number(size)) && Number(size) > 0 ? Number(size) : 32;

  if (safeVariant === 'mono') {
    return `<svg class="karrenta-logo karrenta-logo-mono" width="${safeSize}" height="${safeSize}" viewBox="0 0 64 64" fill="none" aria-hidden="true" focusable="false">` +
      `<path d="${SQUIRCLE_64}" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="2.2"/>` +
      `<path d="${STEM_64}" fill="currentColor"/>` +
      `<path d="${WING_TOP_64}" fill="currentColor"/>` +
      `<path d="${WING_BOT_64}" fill="currentColor" fill-opacity="0.88"/>` +
      `<path d="${STAR_64}" fill="currentColor"/>` +
      `</svg>`;
  }

  const id = `kl${++logoUid}`;
  return `<svg class="karrenta-logo karrenta-logo-color" width="${safeSize}" height="${safeSize}" viewBox="0 0 64 64" fill="none" aria-hidden="true" focusable="false">` +
    `<defs>` +
      `<linearGradient id="${id}bg" x1="0" y1="0" x2="1" y2="1">` +
        `<stop offset="0%" stop-color="#2563eb"/>` +
        `<stop offset="52%" stop-color="#4f46e5"/>` +
        `<stop offset="100%" stop-color="#06b6d4"/>` +
      `</linearGradient>` +
      `<radialGradient id="${id}gl" cx="0.82" cy="0.2" r="0.65">` +
        `<stop offset="0%" stop-color="#67e8f9" stop-opacity="0.45"/>` +
        `<stop offset="100%" stop-color="#67e8f9" stop-opacity="0"/>` +
      `</radialGradient>` +
      `<linearGradient id="${id}wg" x1="0" y1="0" x2="1" y2="1">` +
        `<stop offset="0%" stop-color="#ffffff"/>` +
        `<stop offset="100%" stop-color="#cffafe"/>` +
      `</linearGradient>` +
    `</defs>` +
    `<path d="${SQUIRCLE_64}" fill="url(#${id}bg)"/>` +
    `<path d="${SQUIRCLE_64}" fill="url(#${id}gl)"/>` +
    `<path d="${GLOSS_64}" fill="#ffffff" fill-opacity="0.18"/>` +
    `<path d="${SQUIRCLE_64}" fill="none" stroke="#ffffff" stroke-opacity="0.28" stroke-width="1.2"/>` +
    `<path d="${STEM_64}" fill="#ffffff"/>` +
    `<path d="${WING_TOP_64}" fill="#ffffff"/>` +
    `<path d="${WING_BOT_64}" fill="url(#${id}wg)" fill-opacity="0.92"/>` +
    `<circle cx="49.5" cy="15" r="7.2" fill="#67e8f9" fill-opacity="0.28"/>` +
    `<path d="${STAR_64}" fill="#ffffff"/>` +
    `</svg>`;
}

export function brandWordmark(cls = '') {
  const extra = cls ? ` ${cls}` : '';
  return `<span class="karrenta-wordmark${extra}">${brandLogo(28, 'color')}<span>Karrenta<b>OS</b></span></span>`;
}
