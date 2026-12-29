// KarrentaOS 7.0 — Sharp architectural Monolith-K brand emblem and wordmark.

export const BRAND_MARK_PATH =
  'M5 4h3.2v16H5V4Zm5.2 8 6.4-8H20l-6.2 7.8L20.4 20h-3.6l-6.6-8Z';

export function brandLogo(size = 32, variant = 'color') {
  const safeSize = Number.isFinite(Number(size)) && Number(size) > 0 ? Number(size) : 32;
  if (variant === 'mono') {
    return `<svg class="karrenta-logo karrenta-logo-mono" width="${safeSize}" height="${safeSize}" viewBox="0 0 64 64" fill="none" aria-hidden="true" focusable="false">` +
      `<rect x="2" y="2" width="60" height="60" stroke="currentColor" stroke-width="4"/>` +
      `<path d="M16 14h8v36h-8V14Zm11 18 15-18h9L36 31.8 52 50h-9.2L27 32Z" fill="currentColor"/>` +
      `</svg>`;
  }
  return `<svg class="karrenta-logo karrenta-logo-color" width="${safeSize}" height="${safeSize}" viewBox="0 0 64 64" fill="none" aria-hidden="true" focusable="false">` +
    `<rect width="64" height="64" fill="#0A0A0A"/>` +
    `<path d="M15 14h8v36h-8V14Zm11 18 15-18h9L35.5 31.8 51.5 50h-9.2L26 32Z" fill="#FAFAFA"/>` +
    `<rect x="48" y="14" width="8" height="8" fill="#EF4444"/>` +
    `</svg>`;
}

export function brandWordmark(cls = '') {
  const extra = cls ? ` ${cls}` : '';
  return `<span class="karrenta-wordmark${extra}">${brandLogo(28, 'color')}<span>KARRENTA<b>OS</b></span></span>`;
}
