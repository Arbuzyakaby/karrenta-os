// Prunes Kontur (.knt-*), AstraSky, Heritage, and legacy glass/shadow CSS blocks cleanly
// (with parenthesis-aware selector and :is()/:where() pruning) and bundles all Mosaic 7.0
// styles into web/styles/mosaic-7.css.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('../', import.meta.url)));
const MOSAIC_DIR = join(ROOT, 'web/styles/themes/mosaic');

const DEAD_SELECTOR = /\.knt-|\.air-|data-design\s*=\s*["']?(?:material|astrasky|heritage)|data-kontur|preview-astrasky|as-sky|as-star|as-cloud|as-aurora|as-meteor|as-wall-(?:dawn|zenith|cirrus|dusk|aurora|nebula|altitude|daycycle|petals|glass26)/i;

// Split a CSS selector list by top-level commas only (never inside () or [] or strings).
function splitTopLevelCommas(str) {
  const parts = [];
  let depthParen = 0;
  let depthBracket = 0;
  let quote = '';
  let start = 0;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (quote) {
      if (ch === '\\') { i++; continue; }
      if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === '(') depthParen++;
    else if (ch === ')') depthParen = Math.max(0, depthParen - 1);
    else if (ch === '[') depthBracket++;
    else if (ch === ']') depthBracket = Math.max(0, depthBracket - 1);
    else if (ch === ',' && depthParen === 0 && depthBracket === 0) {
      parts.push(str.slice(start, i).trim());
      start = i + 1;
    }
  }
  const tail = str.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

// Prune dead items inside :is(...) and :where(...) pseudo-classes cleanly.
function pruneSelector(sel) {
  // Recursively process :is(...) and :where(...)
  let out = '';
  let i = 0;
  while (i < sel.length) {
    const m = sel.slice(i).match(/^(:(?:is|where))\(/i);
    if (m) {
      const fn = m[1];
      const openIdx = i + fn.length;
      let depth = 0;
      let closeIdx = -1;
      for (let k = openIdx; k < sel.length; k++) {
        if (sel[k] === '(') depth++;
        else if (sel[k] === ')') {
          depth--;
          if (depth === 0) { closeIdx = k; break; }
        }
      }
      if (closeIdx === -1) return null;
      const inner = sel.slice(openIdx + 1, closeIdx);
      const args = splitTopLevelCommas(inner)
        .map(a => pruneSelector(a))
        .filter(Boolean);
      if (!args.length) return null;
      out += args.length === 1 && !args[0].includes(' ') && !args[0].includes('>') && !args[0].includes('+') && !args[0].includes('~')
        ? args[0]
        : `${fn}(${args.join(', ')})`;
      i = closeIdx + 1;
      continue;
    }
    out += sel[i++];
  }
  if (DEAD_SELECTOR.test(out)) return null;
  return out;
}

function minifyBody(body) {
  return body
    .replace(/-webkit-backdrop-filter\s*:[^;]+;?/gi, '')
    .replace(/backdrop-filter\s*:[^;]+;?/gi, '')
    .replace(/['"]?Roboto['"]?\s*,?\s*/gi, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*:\s*/g, ':')
    .replace(/\s*;\s*/g, ';')
    .replace(/;+$/, '')
    .trim();
}

function stripDeadBlocks(css, { compact = false } = {}) {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const n = clean.length;

  function parseBlock(start, end) {
    let res = '';
    let pos = start;
    while (pos < end) {
      while (pos < end && /\s/.test(clean[pos])) pos++;
      if (pos >= end) break;
      let brace = -1, semi = -1;
      let quote = '';
      for (let k = pos; k < end; k++) {
        const ch = clean[k];
        if (quote) { if (ch === '\\') { k++; continue; } if (ch === quote) quote = ''; continue; }
        if (ch === '"' || ch === "'") { quote = ch; continue; }
        if (ch === '{') { brace = k; break; }
        if (ch === ';') { semi = k; break; }
      }
      if (semi !== -1 && (brace === -1 || semi < brace)) {
        const stmt = clean.slice(pos, semi + 1).trim();
        if (!DEAD_SELECTOR.test(stmt)) res += stmt + '\n';
        pos = semi + 1;
        continue;
      }
      if (brace === -1) break;
      const header = clean.slice(pos, brace).trim();
      let depth = 0, close = -1;
      quote = '';
      for (let k = brace; k < end; k++) {
        const ch = clean[k];
        if (quote) { if (ch === '\\') { k++; continue; } if (ch === quote) quote = ''; continue; }
        if (ch === '"' || ch === "'") { quote = ch; continue; }
        if (ch === '{') depth++;
        else if (ch === '}') {
          depth--;
          if (depth === 0) { close = k; break; }
        }
      }
      if (close === -1) break;
      if (header.startsWith('@media') || header.startsWith('@container') || header.startsWith('@supports') || header.startsWith('@layer')) {
        const inner = parseBlock(brace + 1, close);
        if (inner.trim()) res += `${header.replace(/\s+/g, ' ')}{\n${inner}}\n`;
      } else if (header.startsWith('@keyframes')) {
        if (!DEAD_SELECTOR.test(header)) {
          const kf = clean.slice(pos, close + 1);
          res += (compact ? kf.replace(/\s+/g, ' ').replace(/\s*\{\s*/g, '{').replace(/\s*\}\s*/g, '}') : kf) + '\n';
        }
      } else {
        const sels = splitTopLevelCommas(header)
          .map(s => pruneSelector(s))
          .filter(Boolean);
        if (sels.length) {
          const rawBody = clean.slice(brace + 1, close);
          const body = compact
            ? minifyBody(rawBody)
            : rawBody
                .replace(/-webkit-backdrop-filter\s*:[^;]+;?/gi, '')
                .replace(/backdrop-filter\s*:[^;]+;?/gi, '')
                .replace(/['"]?Roboto['"]?\s*,?\s*/gi, '');
          if (body.trim()) {
            res += compact
              ? `${sels.join(',').replace(/\s+/g, ' ')}{${body}}\n`
              : `${sels.join(', ')} {${body}}\n`;
          }
        }
      }
      pos = close + 1;
    }
    return res;
  }

  return parseBlock(0, n);
}

const PROTECTED_MOSAIC = new Set(['tokens.css', 'shell.css', 'dock.css', 'editorial-7.css']);

if (process.argv.includes('--prune-mosaic')) {
  let beforeTotal = 0, afterTotal = 0;
  for (const name of readdirSync(MOSAIC_DIR)) {
    if (!name.endsWith('.css') || PROTECTED_MOSAIC.has(name)) continue;
    const p = join(MOSAIC_DIR, name);
    const raw = readFileSync(p, 'utf8');
    beforeTotal += raw.length;
    const pruned = stripDeadBlocks(raw, { compact: false });
    afterTotal += pruned.length;
    writeFileSync(p, pruned, 'utf8');
  }
  console.log(`Pruned mosaic/*.css: ${(beforeTotal / 1024).toFixed(1)} KB -> ${(afterTotal / 1024).toFixed(1)} KB`);
}

if (process.argv.includes('--bundle')) {
  const baseOrder = [
    'structure.css', 'components.css', 'desktop.css', 'settings.css',
    'explorer.css', 'apps.css', 'paint.css', 'mobile.css', 'adaptive.css', 'fit.css',
  ];
  const mosaicOrder = [
    'tokens.css', 'shell.css', 'apps.css', 'files.css', 'board.css', 'studio.css',
    'notes.css', 'tasks.css', 'calendar.css', 'focus.css', 'calculator.css',
    'music.css', 'gallery.css', 'browser.css', 'agent.css', 'terminal.css',
    'windows.css', 'trash.css', 'about.css', 'settings.css', 'telemetry.css',
    'games.css', 'ide.css', 'dock.css', 'editorial-7.css', 'desktop-app.css',
  ];
  const parts = ['/* KarrentaOS 7.0 — Unified Mosaic 7.0 GPU-Optimized Stylesheet */\n'];
  for (const f of baseOrder) {
    const raw = readFileSync(join(ROOT, 'web/styles/base', f), 'utf8');
    parts.push(stripDeadBlocks(raw, { compact: true }));
  }
  for (const f of mosaicOrder) {
    const p = join(MOSAIC_DIR, f);
    try {
      const raw = readFileSync(p, 'utf8');
      parts.push(stripDeadBlocks(raw, { compact: true }));
    } catch {}
  }
  const bundled = parts.join('\n').replace(/\n{2,}/g, '\n').trim() + '\n';
  writeFileSync(join(ROOT, 'web/styles/mosaic-7.css'), bundled, 'utf8');
  console.log(`Bundled web/styles/mosaic-7.css: ${(bundled.length / 1024).toFixed(1)} KB`);
}
