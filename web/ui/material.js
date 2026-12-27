import { SchemeTonalSpot, Hct, argbFromHex, hexFromArgb } from '../vendor/material-colors.js';

const roles = [
  'primary', 'onPrimary', 'primaryContainer', 'onPrimaryContainer',
  'secondary', 'secondaryContainer', 'onSecondaryContainer', 'tertiaryContainer', 'onTertiaryContainer',
  'surface', 'surfaceContainerLowest', 'surfaceContainerLow', 'surfaceContainer', 'surfaceContainerHigh',
  'surfaceContainerHighest', 'onSurface', 'onSurfaceVariant', 'outline', 'outlineVariant',
  'error', 'onError', 'inverseSurface', 'inverseOnSurface'
];

const surfaceContainerRoles = [
  'surfaceContainerLowest', 'surfaceContainerLow', 'surfaceContainer',
  'surfaceContainerHigh', 'surfaceContainerHighest'
];

const grayHex = hex => hexFromArgb(Hct.from(0, 0, Hct.fromInt(argbFromHex(hex)).tone).toInt());
const tintHex = (hex, hue, chroma) => hexFromArgb(Hct.from(hue, chroma, Hct.fromInt(argbFromHex(hex)).tone).toInt());

// Derives accessible Material 3 color pairs for 5 HCT schemes and 3 contrast levels.
export function materialColors(accent, dark, contrast, options = {}) {
  const contrastLevel = contrast === true || options?.contrast === 'high' ? 1 : options?.contrast === 'medium' ? 0.5 : 0;
  const schemeName = options?.scheme || 'tonal';
  const surfaceTone = options?.surfaceTone || 'soft';
  const baseHct = Hct.fromInt(argbFromHex(accent));
  let baseSeed = baseHct;
  if (schemeName === 'vibrant') baseSeed = Hct.from(baseHct.hue, Math.max(baseHct.chroma, 76), baseHct.tone);
  else if (schemeName === 'neutral') baseSeed = Hct.from(baseHct.hue, Math.min(baseHct.chroma, 14), baseHct.tone);
  else if (schemeName === 'monochrome') baseSeed = Hct.from(baseHct.hue, 0, baseHct.tone);

  const scheme = new SchemeTonalSpot(baseSeed, dark, contrastLevel);
  const out = Object.fromEntries(roles.map(role => [role, hexFromArgb(scheme[role])]));

  if (schemeName === 'expressive') {
    const secScheme = new SchemeTonalSpot(Hct.from((baseHct.hue + 240) % 360, Math.max(baseHct.chroma, 48), baseHct.tone), dark, contrastLevel);
    const terScheme = new SchemeTonalSpot(Hct.from((baseHct.hue + 120) % 360, Math.max(baseHct.chroma, 52), baseHct.tone), dark, contrastLevel);
    out.secondaryContainer = hexFromArgb(secScheme.secondaryContainer);
    out.onSecondaryContainer = hexFromArgb(secScheme.onSecondaryContainer);
    out.tertiaryContainer = hexFromArgb(terScheme.tertiaryContainer);
    out.onTertiaryContainer = hexFromArgb(terScheme.onTertiaryContainer);
  } else if (schemeName === 'vibrant') {
    const terScheme = new SchemeTonalSpot(Hct.from((baseHct.hue + 60) % 360, Math.max(baseHct.chroma, 76), baseHct.tone), dark, contrastLevel);
    out.tertiaryContainer = hexFromArgb(terScheme.tertiaryContainer);
    out.onTertiaryContainer = hexFromArgb(terScheme.onTertiaryContainer);
  } else if (schemeName === 'monochrome') {
    for (const role of roles) out[role] = grayHex(out[role]);
  }

  if (surfaceTone === 'tinted' && schemeName !== 'monochrome') {
    const tintSeed = Hct.from(baseHct.hue, Math.min(24, Math.max(10, baseHct.chroma * 0.45)), baseHct.tone);
    for (const role of surfaceContainerRoles) {
      out[role] = tintHex(out[role], tintSeed.hue, tintSeed.chroma);
    }
  } else if (surfaceTone === 'clean') {
    out.surface = grayHex(out.surface);
    out.surfaceContainerLowest = grayHex(out.surfaceContainerLowest);
  }

  return out;
}

const applied = new WeakMap();
export function applyMaterial(root, settings) {
  const { design, accent, dark, contrast, konturScheme, konturContrast, konturSurfaceTone } = settings;
  const active = design === 'material' || design === 'mosaic';
  root.dataset.material = String(active);
  if (!active) return;
  const key = [accent, dark, contrast, konturScheme, konturContrast, konturSurfaceTone].join('/');
  let entry = applied.get(root);
  if (entry?.key !== key) {
    const colors = materialColors(accent, dark, contrast, {
      scheme: konturScheme,
      contrast: konturContrast,
      surfaceTone: konturSurfaceTone,
    });
    for (const [role, value] of Object.entries(colors)) {
      root.style.setProperty('--md-sys-color-' + role.replace(/[A-Z]/g, c => '-' + c.toLowerCase()), value);
    }
    entry = { key, colors };
    applied.set(root, entry);
  }
  return entry.colors;
}
