import { release } from '../core/release.js';
import { icon, appIcon, esc } from '../ui/icons.js';

// Что нового в KarrentaOS 6.0.
const HIGHLIGHTS = [
  ['palette', 'Три оформления', 'Выберите Мозаику, Контур или AstraSky на главной странице Настроек.'],
  ['grid', 'Плитки', 'В Мозаике меню приложений показывает дату, число записей и оставшихся дел.'],
  ['explorer', 'Быстрый доступ', 'В Проводнике у закреплённых папок появились цветные плитки.'],
  ['timer', 'Время фокуса', 'Таймер учитывает полную длительность каждой новой рабочей сессии.'],
];
export function renderAbout() {
  const date = new Date(release.releasedAt + 'T12:00:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
  return `<div class="air-about"><div class="air-about-sky" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>
    <header class="air-about-hero air-rise">${appIcon('about', 'air-about-icon')}<div><span class="air-kicker">Что нового</span><h1>KarrentaOS <span>${esc(release.label)}</span></h1><p>Предварительная версия. Оформление приложений ещё в работе.</p></div></header>
    <section class="air-about-grid" aria-label="Что нового">${HIGHLIGHTS.map(([ico, title, text], i) => `<article class="air-card air-rise" style="--i:${i + 1}"><span class="air-about-glyph">${icon(ico)}</span><b>${title}</b><small>${text}</small></article>`).join('')}</section>
    <footer class="air-about-foot"><dl><div><dt>Сборка</dt><dd>${esc(release.build)}</dd></div><div><dt>Выпуск</dt><dd>${date}</dd></div><div><dt>Данные</dt><dd>на этом устройстве</dd></div></dl><div class="air-actions"><button class="soft-button" data-open="files">${icon('explorer')}Проводник</button><button class="primary-button" data-open="settings">${icon('settings')}Настройки</button></div><small>Выдуманная операционная система в вашем браузере · © 2026 Karrenta</small><small>Значки Проводника — <a href="https://thesvg.org/" target="_blank" rel="noopener">thesvg</a>, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>. SVG объединены в спрайт.</small></footer></div>`;
}
