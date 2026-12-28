import { release } from '../core/release.js';
import { icon, appIcon, esc } from '../ui/icons.js';
import { brandLogo } from '../ui/brand.js';
import { formatDateLocale } from '../core/i18n.js';
import { api } from './shared.js';
import { renderAboutModern } from './about-modern.js';

// Что нового в KarrentaOS 6.2 «International».
const HIGHLIGHTS = [
  ['language','6 языков системы','Русский, English, Беларуская, Українська, Español и Татарча — мгновенный перевод всей ОС, дат и приложений.'],
  ['sliders','Стабильная шапка Настроек','Единая высота без скачков прокрутки, чёткий контраст во всех 4 оформлениях и сохранение состояния при обновлении.'],
  ['zap','Плавные обои с орбитами','Растеризация SVG-орбит в текстуру и изолированный GPU-слой: стабильные 60 FPS без пересчёта стилей.'],
  ['data','KNFS 2','Теги, 5 меток, ярлыки-ссылки, история версий файлов, квота 10 МБ, индексация и fsck.'],
];
export function renderAbout() {
  const design = api?.state?.settings?.design;
  if (design === 'mosaic' || design === 'material') return renderAboutModern(design, { api });
  const date = formatDateLocale(new Date(release.releasedAt + 'T12:00:00'), { day: 'numeric', month: 'long', year: 'numeric' }, api?.state?.settings?.language);
  return `<div class="air-about"><div class="air-about-sky" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>
    <header class="air-about-hero air-rise"><span class="air-about-icon">${brandLogo(64, 'color')}</span><div><span class="air-kicker">Что нового</span><h1>KarrentaOS <span>${esc(release.label)}</span></h1><p>${esc(release.codename)} · KNFS 2, 168 виджетов и 4 дизайн-языка.</p></div></header>
    <section class="air-about-grid" aria-label="Что нового">${HIGHLIGHTS.map(([ico, title, text], i) => `<article class="air-card air-rise" style="--i:${i + 1}"><span class="air-about-glyph">${icon(ico)}</span><b>${title}</b><small>${text}</small></article>`).join('')}</section>
    <footer class="air-about-foot"><dl><div><dt>Сборка</dt><dd>${esc(release.build)}</dd></div><div><dt>Выпуск</dt><dd>${date}</dd></div><div><dt>Файловая система</dt><dd>KNFS 2 · локально</dd></div></dl><div class="air-actions"><button class="primary-button" data-action="open-whats-new">${icon('spark')}Обзор 6.2</button><button class="soft-button" data-open="files">${icon('explorer')}Проводник</button><button class="soft-button" data-open="settings">${icon('settings')}Настройки</button></div><small>Выдуманная операционная система в вашем браузере · © 2026 Karrenta</small><small>Значки Проводника — <a href="https://thesvg.org/" target="_blank" rel="noopener">thesvg</a>, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>. SVG объединены в спрайт.</small></footer></div>`;
}
