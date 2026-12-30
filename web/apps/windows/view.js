import { renderWindowsModern } from './modern.js';

export function renderWindowsView(api, w, opts = {}) {
  return renderWindowsModern('mosaic', api, w, opts);
}
