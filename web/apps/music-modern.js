// KarrentaOS 7.8 — Музыка (Мозаика 7.8) с душевными заметками.
// Аудиодвижок и обработчики остаются в music.js.
import { esc, icon } from '../ui/icons.js';
import { getSoulPhrase, frogBadgeHtml } from '../core/soul.js';

const SCALE_LABELS = { major: 'Мажор', minor: 'Минор', dorian: 'Дорийский' };
const TRACK_MOODS = [
  'Мягкий свет, тёплая кружка и спокойное начало дня.',
  'Ровный ритм для сосредоточенных строк и чистых мыслей.',
  'Вечерний воздух, огни на мокром асфальте и тишина.',
];

function trackMeta(t) {
  return `${t.bpm} BPM · ${SCALE_LABELS[t.scale] || t.scale}`;
}

function artwork(prefix, s, t, isMosaic) {
  const num = `0${s.track + 1}`;
  if (isMosaic) {
    return `<div class="${prefix}-cover tone-${esc(t.color)}" aria-hidden="true">
      <span class="${prefix}-geo a"></span>
      <span class="${prefix}-geo b"></span>
      <span class="${prefix}-geo c"></span>
      <b class="${prefix}-num">${num}</b>
      <small class="${prefix}-label">Karrenta<br>Soundscapes</small>
      <span class="${prefix}-bpm">${t.bpm} BPM</span>
    </div>`;
  }
  return `<div class="${prefix}-cover tone-${esc(t.color)}" aria-hidden="true">
    <span class="${prefix}-ring r1"></span>
    <span class="${prefix}-ring r2"></span>
    <span class="${prefix}-gem"></span>
    <b class="${prefix}-num">${num}</b>
    <small class="${prefix}-label">Karrenta Soundscapes</small>
  </div>`;
}

export function renderMusicModern(_design, { s, t, tracks, pct, bars, total, listOpen, formatTime, icon: ic }) {
  const isMosaic = true;
  const prefix = 'mos-music';
  const remaining = Math.max(0, t.duration - s.elapsed);
  const stateLabel = s.playing ? `${bars}<span>Сейчас играет</span>` : '<span>На паузе</span>';

  const queueItems = tracks.map((track, i) => {
    const active = i === s.track;
    return `<li>
      <button type="button" class="${prefix}-track tone-${esc(track.color)} ${active ? 'selected' : ''}" data-action="music-track" data-id="${i}" aria-current="${active}">
        <span class="${prefix}-swatch tone-${esc(track.color)}">${active && s.playing ? bars : `<em>0${i + 1}</em>`}</span>
        <span class="${prefix}-track-text"><b>${esc(track.title)}</b><small>${esc(track.artist)}</small></span>
        <span class="${prefix}-track-time">${formatTime(track.duration)}</span>
      </button>
    </li>`;
  }).join('');

  const listPane = listOpen
    ? `<aside class="${prefix}-list" aria-label="Плейлист">
        <header>
          <span class="${prefix}-kicker">${ic('constellation')}<span>Плейлист</span></span>
          <h2>${isMosaic ? 'Эмбиент-коллекция' : 'Далее'}</h2>
          <p>${tracks.length} композиции · ${Math.round(total / 60)} мин</p>
        </header>
        <ol>${queueItems}</ol>
        <div class="${prefix}-soul">
          ${frogBadgeHtml('kos-frog-mini', 'Лягушка-мастер')}
          <p class="kos-soul-line" data-soul-cycle="music" title="Нажмите для новой тёплой фразы">${esc(TRACK_MOODS[s.track] || getSoulPhrase('music'))}</p>
        </div>
        <p class="${prefix}-foot">${ic('sparkles')}<span>${typeof window !== 'undefined' && window.__KARRENTA_DESKTOP__?.native ? 'Генерируется локально в KarrentaOS' : 'Генерируется прямо в браузере'}: аккорды, перебор и эхо.</span></p>
      </aside>`
    : '';

  return `<div class="${prefix} tone-${esc(t.color)} ${s.playing ? 'is-playing' : ''} ${listOpen ? 'with-list' : ''} ${s.list === undefined ? 'auto-list' : ''}">
    <section class="${prefix}-stage">
      <header class="${prefix}-top">
        <span class="${prefix}-state">${stateLabel}</span>
        <button type="button" class="${prefix}-list-btn" data-action="music-list" aria-pressed="${listOpen}" aria-label="${listOpen ? 'Скрыть' : 'Показать'} плейлист">${(ic || icon)('list')}<span>Плейлист</span></button>
      </header>
      <div class="${prefix}-hero">
        ${artwork(prefix, s, t, isMosaic)}
        <div class="${prefix}-meta">
          <h1>${esc(t.title)}</h1>
          <p>${esc(t.artist)}</p>
          <span class="${prefix}-chip">${esc(trackMeta(t))}</span>
        </div>
      </div>
      <div class="${prefix}-progress">
        <input class="music-progress" type="range" min="0" max="${t.duration}" value="${s.elapsed}" data-field="music-seek" aria-label="Позиция воспроизведения" style="--fill:${pct}%">
        <div class="${prefix}-time"><span data-elapsed>${formatTime(s.elapsed)}</span><span>−${formatTime(remaining)}</span></div>
      </div>
      <div class="${prefix}-controls">
        <button type="button" class="${prefix}-aux ${s.liked ? 'is-liked' : ''}" data-action="music-like" aria-label="Любимое" aria-pressed="${Boolean(s.liked)}">${ic('heart')}</button>
        <button type="button" class="${prefix}-skip" data-action="music-prev" aria-label="Предыдущая">${ic('prev')}</button>
        <button type="button" class="${prefix}-play play-button" data-action="music-play" aria-label="${s.playing ? 'Пауза' : 'Воспроизвести'}">${ic(s.playing ? 'pause' : 'play')}</button>
        <button type="button" class="${prefix}-skip" data-action="music-next" aria-label="Следующая">${ic('next')}</button>
        <button type="button" class="${prefix}-aux" data-open="settings" data-settings-section="sound" aria-label="Звук">${ic('volume')}</button>
      </div>
    </section>
    ${listPane}
  </div>`;
}
