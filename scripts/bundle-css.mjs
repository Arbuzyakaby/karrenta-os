// Prunes Kontur (.knt-*), AstraSky, Heritage, Material, and legacy 3.x/5.x CSS blocks cleanly
// (with parenthesis-aware selector and :is()/:where() pruning), minifies CSS, and bundles all
// Mosaic 7.x styles into web/styles/mosaic-7.css.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('../', import.meta.url)));
const MOSAIC_DIR = join(ROOT, 'web/styles/themes/mosaic');

const DEAD_SELECTOR = /\.knt-|\.air-|data-design\s*=\s*["']?(?:material|astrasky|heritage)|data-kontur|preview-astrasky|as-sky|as-star|as-cloud|as-aurora|as-meteor|as-wall-(?:dawn|zenith|cirrus|dusk|aurora|nebula|altitude|daycycle|petals|glass26)|\.agent-v33\b|\.tasks-v33\b|\.calendar-v3\b|\.browser-v3\b|\.bh-app\b/i;
const DEAD_LEGACY_BH = /\.bh-(?:planet|space)\b/i;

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
        : `${fn}(${args.join(',')})`;
      i = closeIdx + 1;
      continue;
    }
    out += sel[i++];
  }
  if (DEAD_SELECTOR.test(out)) return null;
  if (DEAD_LEGACY_BH.test(out) && !/\.mos-bridge\b/.test(out)) return null;
  return out;
}

function minifySelector(sel) {
  // Collapse whitespace around combinators while preserving strings and attribute brackets
  let out = '';
  let quote = '';
  let bracket = 0;
  const s = sel.replace(/\s+/g, ' ').trim();
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quote) {
      out += ch;
      if (ch === '\\' && i + 1 < s.length) { out += s[++i]; continue; }
      if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; out += ch; continue; }
    if (ch === '[') { bracket++; out += ch; continue; }
    if (ch === ']') { bracket = Math.max(0, bracket - 1); out += ch; continue; }
    if (!bracket && (ch === '>' || ch === '+' || ch === '~' || ch === ',')) {
      if (out.endsWith(' ')) out = out.slice(0, -1);
      out += ch;
      while (i + 1 < s.length && s[i + 1] === ' ') i++;
      continue;
    }
    out += ch;
  }
  return out.trim();
}

function splitDeclarations(body) {
  const decls = [];
  let quote = '';
  let paren = 0;
  let start = 0;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (quote) {
      if (ch === '\\') { i++; continue; }
      if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === '(') paren++;
    else if (ch === ')') paren = Math.max(0, paren - 1);
    else if (ch === ';' && paren === 0) {
      const part = body.slice(start, i).trim();
      if (part) decls.push(part);
      start = i + 1;
    }
  }
  const tail = body.slice(start).trim();
  if (tail) decls.push(tail);
  return decls;
}

function minifyDeclaration(decl) {
  const colon = decl.indexOf(':');
  if (colon === -1) return decl.trim();
  const prop = decl.slice(0, colon).trim();
  let val = decl.slice(colon + 1).trim();
  if (/^(?:-webkit-)?backdrop-filter$/i.test(prop)) return '';
  val = val.replace(/['"]?Roboto['"]?\s*,?\s*/gi, '');
  // Collapse whitespace outside strings
  let out = '';
  let quote = '';
  for (let i = 0; i < val.length; i++) {
    const ch = val[i];
    if (quote) {
      out += ch;
      if (ch === '\\' && i + 1 < val.length) { out += val[++i]; continue; }
      if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; out += ch; continue; }
    if (/\s/.test(ch)) {
      if (out && !out.endsWith(' ')) out += ' ';
      continue;
    }
    out += ch;
  }
  val = out.trim()
    .replace(/\s*,\s*/g, ',')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .replace(/\s*!\s*important\b/gi, '!important');
  // Shorten 0px -> 0 safely (skip custom properties and calc/min/max/clamp/var expressions)
  if (!prop.startsWith('--') && !/\b(?:calc|min|max|clamp|var)\s*\(/i.test(val)) {
    val = val.replace(/(?<![0-9.])0px\b/gi, '0');
  }
  if (!val) return '';
  return `${prop}:${val}`;
}

function minifyBody(body) {
  return splitDeclarations(body)
    .map(minifyDeclaration)
    .filter(Boolean)
    .join(';');
}

function minifyAtHeader(header) {
  return header
    .replace(/\s+/g, ' ')
    .replace(/\s*:\s*/g, ':')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .replace(/\s*,\s*/g, ',')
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
        if (!DEAD_SELECTOR.test(stmt)) res += stmt + (compact ? '' : '\n');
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
        if (inner.trim()) {
          res += compact
            ? `${minifyAtHeader(header)}{${inner}}`
            : `${header.replace(/\s+/g, ' ')}{\n${inner}}\n`;
        }
      } else if (header.startsWith('@keyframes')) {
        if (!DEAD_SELECTOR.test(header)) {
          if (compact) {
            const inner = parseBlock(brace + 1, close);
            if (inner.trim()) res += `${header.replace(/\s+/g, ' ')}{${inner}}`;
          } else {
            res += clean.slice(pos, close + 1) + '\n';
          }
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
              ? `${sels.map(minifySelector).join(',')}{${body}}`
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
    'games.css', 'ide.css', 'dock.css', 'editorial-7.css', 'desktop-app.css', 'soul-78.css',
  ];
  const parts = ['/* KarrentaOS 7.8 — Unified Mosaic 7.8 GPU-Optimized Stylesheet */\n'];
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
  const bundled = parts.filter(Boolean).join('') + '\n';
  writeFileSync(join(ROOT, 'web/styles/mosaic-7.css'), bundled, 'utf8');
  console.log(`Bundled web/styles/mosaic-7.css: ${(bundled.length / 1024).toFixed(1)} KB`);
}
