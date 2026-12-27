import { release } from '../core/release.js';
import { icon, appIcon, esc } from '../ui/icons.js';
import { brandLogo } from '../ui/brand.js';
import { localeTag } from '../core/i18n.js';
import { api } from './shared.js';
import { renderAboutModern } from './about-modern.js';

// Что нового в KarrentaOS 6.0.
const HIGHLIGHTS = [
  ['code', 'Студия кода на Rust', 'Встроенная IDE с подсветкой, поиском, форматтером, диагностикой и запуском JS/Python/Rust/HTML.'],
  ['language', 'Русский и English', 'Полная английская локализация всей системы и всех 18 приложений в разделе «Время и язык».'],
  ['gamepad', 'Игры и Браузер', 'Змейка, Тетрис, Сапёр и 2048 плюс встроенный браузер на Rust прямо в окне.'],
  ['spark', 'Новый логотип и Агент 6.0', 'Эмблема Prism-K и агент, обученный работе с IDE, браузером, играми и телеметрией.'],
];
export function renderAbout() {
  const design = api?.state?.settings?.design;
  if (design === 'mosaic' || design === 'material') return renderAboutModern(design, { api });
  const date = new Date(release.releasedAt + 'T12:00:00').toLocaleDateString(localeTag(api?.state?.settings?.language), { day: 'numeric', month: 'long', year: 'numeric' });
  return `<div class="air-about"><div class="air-about-sky" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>
    <header class="air-about-hero air-rise"><span class="air-about-icon">${brandLogo(64, 'color')}</span><div><span class="air-kicker">Что нового</span><h1>KarrentaOS <span>${esc(release.label)}</span></h1><p>${esc(release.codename)} · 18 приложений, Студия кода на Rust, русский и английский языки.</p></div></header>
    <section class="air-about-grid" aria-label="Что нового">${HIGHLIGHTS.map(([ico, title, text], i) => `<article class="air-card air-rise" style="--i:${i + 1}"><span class="air-about-glyph">${icon(ico)}</span><b>${title}</b><small>${text}</small></article>`).join('')}</section>
    <footer class="air-about-foot"><dl><div><dt>Сборка</dt><dd>${esc(release.build)}</dd></div><div><dt>Выпуск</dt><dd>${date}</dd></div><div><dt>Данные</dt><dd>на этом устройстве</dd></div></dl><div class="air-actions"><button class="primary-button" data-action="open-whats-new">${icon('spark')}Обзор 6.0</button><button class="soft-button" data-open="files">${icon('explorer')}Проводник</button><button class="soft-button" data-open="settings">${icon('settings')}Настройки</button></div><small>Выдуманная операционная система в вашем браузере · © 2026 Karrenta</small><small>Значки Проводника — <a href="https://thesvg.org/" target="_blank" rel="noopener">thesvg</a>, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>. SVG объединены в спрайт.</small></footer></div>`;
}
