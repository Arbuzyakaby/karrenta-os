import { SchemeTonalSpot, Hct, argbFromHex, hexFromArgb } from '../vendor/material-colors.js';

const roles = [
  'primary', 'onPrimary', 'primaryContainer', 'onPrimaryContainer',
  'secondary', 'secondaryContainer', 'onSecondaryContainer', 'tertiaryContainer', 'onTertiaryContainer',
  'surface', 'surfaceContainerLowest', 'surfaceContainerLow', 'surfaceContainer', 'surfaceContainerHigh',
  'surfaceContainerHighest', 'onSurface', 'onSurfaceVariant', 'outline', 'outlineVariant',
  'error', 'onError', 'inverseSurface', 'inverseOnSurface'
];

// Tonal Spot derives accessible pairs for the selected accent, even near white or black.
export function materialColors(accent, dark, contrast) {
  const scheme = new SchemeTonalSpot(Hct.fromInt(argbFromHex(accent)), dark, contrast ? 1 : 0);
  return Object.fromEntries(roles.map(role => [role, hexFromArgb(scheme[role])]));
}

const applied = new WeakMap();
export function applyMaterial(root, settings) {
  const { design, accent, dark, contrast } = settings;
  const active = design === 'material' || design === 'mosaic';
  root.dataset.material = String(active);
  if (!active) return;
  const key = [accent, dark, contrast].join('/');
  let entry = applied.get(root);
  if (entry?.key !== key) {
    const colors = materialColors(accent, dark, contrast);
    for (const [role, value] of Object.entries(colors)) {
      root.style.setProperty('--md-sys-color-' + role.replace(/[A-Z]/g, c => '-' + c.toLowerCase()), value);
    }
    entry = { key, colors };
    applied.set(root, entry);
  }
  return entry.colors;
}
