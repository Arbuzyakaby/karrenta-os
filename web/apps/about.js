import { release } from '../core/release.js';
import { icon, appIcon, esc } from '../ui/icons.js';

// 5.4 «Простор»: окно «О системе» — витрина выпуска: версия, сборка и главное из этого обновления.
const HIGHLIGHTS = [
  ['sparkles', 'Простор', 'Больше воздуха во всех окнах: шире поля, выше строки, меньше линий.'],
  ['layers', 'Островки', 'Панели инструментов парят над содержимым отдельными плашками.'],
  ['note', 'Чистый лист', 'Блокнот прячет всё, кроме текста. Выход — Esc.'],
  ['cloud', 'Обои «Высота»', 'Бескрайнее небо и одно облако — фон для спокойной работы.'],
];
export function renderAbout() {
  const date = new Date(release.releasedAt + 'T12:00:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
  return `<div class="air-about"><div class="air-about-sky" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>
    <header class="air-about-hero air-rise">${appIcon('about', 'air-about-icon')}<div><span class="air-kicker">${esc(release.codename)} · Простор</span><h1>KarrentaOS <span>${esc(release.version)}</span></h1><p>Ясного неба над вашими делами.</p></div></header>
    <section class="air-about-grid" aria-label="Что нового">${HIGHLIGHTS.map(([ico, title, text], i) => `<article class="air-card air-rise" style="--i:${i + 1}"><span class="air-about-glyph">${icon(ico)}</span><b>${title}</b><small>${text}</small></article>`).join('')}</section>
    <footer class="air-about-foot"><dl><div><dt>Сборка</dt><dd>${esc(release.build)}</dd></div><div><dt>Выпуск</dt><dd>${date}</dd></div><div><dt>Данные</dt><dd>на этом устройстве</dd></div></dl><div class="air-actions"><button class="soft-button" data-open="files">${icon('explorer')}Проводник</button><button class="primary-button" data-open="settings">${icon('settings')}Настройки</button></div><small>Выдуманная операционная система в вашем браузере · © 2026 Karrenta</small></footer></div>`;
}
