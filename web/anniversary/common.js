import { api } from '../apps/shared.js';
import { esc, apps, icon } from '../ui/icons.js';

export const db = () => api.state.anniversary;
export const uid = () => crypto.randomUUID();
export const day = (date = new Date()) => date.toLocaleDateString('sv-SE');
export const stamp = (t) => new Date(t).toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' });

export function formatBytes(bytes) {
  const b = Math.max(0, Number(bytes) || 0);
  if (b < 1024) return `${b} Б`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(b < 10240 ? 1 : 0).replace('.', ',')} КБ`;
  return `${(b / (1024 * 1024)).toFixed(1).replace('.', ',')} МБ`;
}

export const btn = (name, label, value = '', active = false, opts = {}) => {
  const cls = ['an-btn', opts.variant ? `an-btn-${opts.variant}` : '', opts.cls || ''].filter(Boolean).join(' ');
  const glyph = opts.glyph ? icon(opts.glyph) : '';
  const aria = opts.ariaLabel ? ` aria-label="${esc(opts.ariaLabel)}"` : '';
  const title = opts.title ? ` title="${esc(opts.title)}"` : '';
  return `<button type="button" class="${cls}" data-an="${name}" data-value="${esc(value)}" ${active ? 'aria-pressed="true"' : ''}${aria}${title}>${glyph}${label ? `<span>${esc(label)}</span>` : ''}</button>`;
};

export const open = (id, title = apps[id]?.title || id, opts = {}) => {
  const glyph = opts.glyph !== false && apps[id]?.icon ? icon(apps[id].icon) : '';
  return `<button type="button" class="an-btn ${opts.cls || ''}" data-open="${esc(id)}">${glyph}<span>${esc(title)}</span></button>`;
};

export const select = (name, items, value) =>
  `<select aria-label="${esc(name)}" name="${esc(name)}">${items
    .map(([id, label]) => `<option value="${esc(id)}" ${String(id) === String(value) ? 'selected' : ''}>${esc(label)}</option>`)
    .join('')}</select>`;

export const row = (main, side = '', cls = '') =>
  `<div class="an-row ${cls}"><div class="an-row-main">${main}</div><div class="an-flex an-row-side">${side}</div></div>`;

export const field = (title, control) => `<label class="an-field"><span>${esc(title)}</span>${control}</label>`;

export const heading = (id, desc = '', actions = '') => {
  const a = apps[id] || { title: id, icon: 'spark' };
  return `<header class="an-head"><div class="an-head-title"><span class="an-head-ico">${icon(a.icon)}</span><div><h1>${esc(a.title)}</h1>${desc ? `<p class="an-sub">${esc(desc)}</p>` : ''}</div></div>${actions ? `<div class="an-head-actions an-flex">${actions}</div>` : ''}</header>`;
};

export const card = (title, body, cls = '', extra = '') =>
  `<section class="an-box ${cls}">${title || extra ? `<div class="an-box-head">${title ? `<h2>${title}</h2>` : ''}${extra ? `<div class="an-flex">${extra}</div>` : ''}</div>` : ''}${body}</section>`;

export const empty = (glyph, title, desc = '', action = '') =>
  `<div class="an-empty"><span class="an-empty-ico">${icon(glyph)}</span><b>${esc(title)}</b>${desc ? `<p>${esc(desc)}</p>` : ''}${action ? `<div class="an-flex">${action}</div>` : ''}</div>`;

export const stat = (label, value, sub = '', glyph = '') =>
  `<div class="an-stat">${glyph ? `<span class="an-stat-ico">${icon(glyph)}</span>` : ''}<div class="an-stat-body"><span class="an-stat-label">${esc(label)}</span><strong class="an-stat-val">${esc(value)}</strong>${sub ? `<small>${esc(sub)}</small>` : ''}</div></div>`;

export const chip = (text, tone = '') => `<span class="an-chip ${tone ? 'tone-' + tone : ''}">${esc(text)}</span>`;

export const fileById = (id) => api.state.files.find((f) => f.id === id && !f.deleted);

export const safeImage = (src) =>
  typeof src === 'string' &&
  /^(data:image\/(?:png|jpeg|webp|gif);base64,[a-zA-Z0-9+/=]+|\.\/assets\/[\w./-]+\.(?:webp|png|jpg|svg))$/.test(
    src,
  )
    ? src
    : '';

export const read = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

export const save = (id, message) => {
  api.persist();
  if (message) api.toast(message, id);
  if (id) api.refresh(id);
};

export const setAppearance = (patch) => {
  Object.assign(api.state.settings, patch);
  api.applySettings();
  save('settings');
};

export function task(title, due = '') {
  if (!title.trim()) return;
  api.state.tasks.unshift({ id: uid(), title: title.trim().slice(0, 180), priority: false, done: false, due });
  save('tasks', 'Задача добавлена');
  api.widgets();
}

export const check = (name, label, enabled) =>
  `<label class="an-check"><input type="checkbox" name="${name}" ${enabled ? 'checked' : ''}><span>${esc(label)}</span></label>`;

export const imageUrl = (i) => `./assets/museum/${i}.webp`;
export const birth = Date.parse('2026-10-28T00:00:00+03:00');
export const age = () => {
  const t = Math.max(0, Math.floor((Date.now() - birth) / 1000));
  return `${Math.floor(t / 86400)} дн. ${new Date(t * 1000).toISOString().slice(11, 19)}`;
};
export const anniversaryDate = () => new Date().getMonth() === 9 && new Date().getDate() === 28;

export const palettes = [
  ['#071457', '#4267f2', '#aef6ff'],
  ['#053357', '#0c9ca3', '#a6ffdf'],
  ['#633218', '#d99134', '#ffe9b7'],
  ['#625e91', '#d5bcee', '#fffdec'],
  ['#121521', '#515a71', '#e1e6f4'],
  ['#29156a', '#8961f2', '#f8b4ef'],
  ['#8d2048', '#f56b59', '#fedb9b'],
  ['#063a39', '#009672', '#92f9b9'],
  ['#341453', '#bc679a', '#f7ccb5'],
  ['#0c1028', '#4b254e', '#ffaa76'],
  ['#063566', '#2682b0', '#ffb49a'],
  ['#234678', '#8db2e4', '#e5feff'],
];

export function orbit([a, b, c], tilt = 0) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice"><defs>
    <radialGradient id="sky" cx="70%" cy="35%" r="74%"><stop stop-color="${b}"/><stop offset="1" stop-color="${a}"/></radialGradient>
    <linearGradient id="ring" x2="0.7" y2="1"><stop stop-color="${c}"/><stop offset=".24" stop-color="${b}"/><stop offset=".42" stop-color="${a}"/><stop offset=".68" stop-color="${c}"/><stop offset="1" stop-color="${b}"/></linearGradient>
    <radialGradient id="sphere" cx="28%" cy="18%" r="92%"><stop stop-color="white"/><stop offset=".28" stop-color="${c}"/><stop offset=".78" stop-color="${b}"/><stop offset="1" stop-color="${a}"/></radialGradient></defs>
    <rect width="1600" height="1000" fill="url(#sky)"/>
    <g transform="translate(1010 510) rotate(${tilt - 26})">
    ${[-1, 1]
      .map(
        (n) =>
          `<g transform="rotate(${n * 52})"><ellipse rx="590" ry="252" fill="none" stroke="url(#ring)" stroke-width="85"/>
    ${[0, 1, 2, 3, 4, 5, 6].map((k) => `<ellipse rx="${670 + k * 22}" ry="${328 + k * 14}" fill="none" stroke="${c}" opacity=".28"/>`).join('')}
    <ellipse rx="630" ry="292" fill="none" stroke="${c}" stroke-width="3"/><circle cx="${n * 470}" cy="-185" r="44" fill="url(#sphere)"/></g>`,
      )
      .join('')}
    <circle r="178" fill="url(#sphere)"/><circle cx="388" cy="128" r="27" fill="url(#sphere)"/></g></svg>`;
}
export const orbitSrc = (i = 0, p = palettes[i]) =>
  'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(orbit(p, i * 17));
