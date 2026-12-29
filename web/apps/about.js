import { api } from './shared.js';
import { renderAboutModern } from './about-modern.js';

export function renderAbout() {
  return renderAboutModern('mosaic', { api });
}
