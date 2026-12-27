import { icon } from '../../ui/icons.js';

const PRESETS = [
  ['focus', 25, 'Фокус', 'timer'],
  ['long', 50, 'Глубокая работа', 'brain'],
  ['break', 5, 'Перерыв', 'sun'],
];

function renderMosaicFocus({ f, left, done, hours, clockStr }) {
  const status = f.endAt ? 'Идёт, даже если свернуть окно' : left === 0 ? 'Сессия завершена' : 'Одна задача за раз';
  const headline = f.mode === 'break' ? 'Время отдохнуть' : f.mode === 'long' ? 'Глубокая работа' : 'Фокус-сессия';
  const cta = f.endAt ? 'Пауза' : left === 0 ? 'Ещё одна сессия' : 'Начать';
  return `<div class="mos-focus mode-${f.mode} ${f.endAt ? 'running' : ''}">
    <nav class="mos-focus-pivots" aria-label="Режим таймера">
      ${PRESETS.map(([id, minutes, name]) => `<button aria-pressed="${f.mode === id}" data-extra="focus-preset" data-id="${id}" class="${f.mode === id ? 'selected' : ''}">${name} <span>${minutes}</span></button>`).join('')}
    </nav>
    <div class="mos-focus-stage">
      <section class="mos-focus-tile" data-focus-progress style="--progress:${done * 360}deg;--elapsed:${done * 100}%">
        <span class="mos-focus-kicker">${icon(f.mode === 'break' ? 'sun' : f.mode === 'long' ? 'brain' : 'timer')}<span>${headline}</span></span>
        <div class="mos-focus-clock" data-focus-clock>${clockStr}</div>
        <p class="mos-focus-status">${status}</p>
        <div class="mos-focus-bar" aria-hidden="true"></div>
      </section>
      <div class="mos-focus-actions">
        <button class="mos-focus-btn mos-focus-reset" data-extra="focus-reset" aria-label="Сбросить" title="Сбросить">${icon('refresh')}<span>Сбросить</span></button>
        <button class="mos-focus-btn mos-focus-go" data-extra="focus-toggle">${icon(f.endAt ? 'pause' : 'play')}<span>${cta}</span></button>
        <button class="mos-focus-btn mos-focus-plans" data-open="tasks" aria-label="Мои планы" title="Мои планы">${icon('checklist')}<span>Планы</span></button>
      </div>
      <div class="mos-focus-stats">
        <div class="mos-stat mos-stat-a"><b>${f.sessions}</b><small>сессий завершено</small></div>
        <div class="mos-stat mos-stat-b"><b>${hours}</b><small>часов в фокусе</small></div>
        <div class="mos-stat mos-stat-c"><b>${f.duration / 60}</b><small>минут в сессии</small></div>
      </div>
    </div>
  </div>`;
}

function renderKonturFocus({ f, left, done, hours, clockStr }) {
  const status = f.endAt ? 'Идёт, даже если свернуть окно' : left === 0 ? 'Сессия завершена' : 'Выберите одну важную вещь';
  const headline = f.mode === 'break' ? 'Время отдохнуть' : 'Одна задача за раз';
  const cta = f.endAt ? 'Пауза' : left === 0 ? 'Ещё одна сессия' : 'Начать';
  return `<div class="knt-focus mode-${f.mode} ${f.endAt ? 'running' : ''}">
    <header class="knt-focus-head">
      <h1>${headline}</h1>
      <nav class="knt-focus-seg" aria-label="Режим таймера">
        ${PRESETS.map(([id, minutes, name, ico]) => `<button aria-pressed="${f.mode === id}" data-extra="focus-preset" data-id="${id}" class="${f.mode === id ? 'selected' : ''}">${icon(ico)}<span>${name}<small>${minutes} мин</small></span></button>`).join('')}
      </nav>
    </header>
    <section class="knt-focus-card">
      <div class="knt-focus-dial" data-focus-progress style="--progress:${done * 360}deg;--elapsed:${done * 100}%">
        <svg viewBox="0 0 220 220" aria-hidden="true">
          <circle cx="110" cy="110" r="96" class="track"/>
          <circle cx="110" cy="110" r="96" class="bar" pathLength="100" style="stroke-dasharray:${(done * 100).toFixed(2)} 100"/>
        </svg>
        <div class="knt-dial-center">
          <span data-focus-clock>${clockStr}</span>
          <small>${status}</small>
        </div>
      </div>
      <div class="knt-focus-actions">
        <button class="knt-focus-circle" data-extra="focus-reset" aria-label="Сбросить" title="Сбросить">${icon('refresh')}</button>
        <button class="knt-focus-go" data-extra="focus-toggle">${icon(f.endAt ? 'pause' : 'play')}<span>${cta}</span></button>
        <button class="knt-focus-circle" data-open="tasks" aria-label="Мои планы" title="Мои планы">${icon('checklist')}</button>
      </div>
    </section>
    <div class="knt-focus-stats">
      <div class="knt-stat"><b>${f.sessions}</b><small>сессий</small></div>
      <div class="knt-stat"><b>${hours}</b><small>часов фокуса</small></div>
      <div class="knt-stat"><b>${f.duration / 60}</b><small>минут в сессии</small></div>
    </div>
  </div>`;
}

export function renderFocusModern(design, ctx) {
  return design === 'mosaic' ? renderMosaicFocus(ctx) : renderKonturFocus(ctx);
}
