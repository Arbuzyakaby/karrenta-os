import { local, formatTime, api } from './shared.js';
import { icon } from '../ui/icons.js';

export const tracks = [
  { title: 'Тихое утро', artist: 'Karrenta Soundscapes', duration: 240, notes: [130.81, 164.81, 196], color: 'sage' },
  { title: 'Между строк', artist: 'Karrenta Soundscapes', duration: 216, notes: [146.83, 174.61, 220], color: 'sand' },
  { title: 'После дождя', artist: 'Karrenta Soundscapes', duration: 288, notes: [110, 138.59, 164.81], color: 'dusk' },
];
let audioContext, audioNodes = [], musicInterval;
export function renderMusic() {
  const s = local.music, t = tracks[s.track], pct = (s.elapsed / t.duration * 100).toFixed(2);
  const bars = '<span class="as-eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span>';
  const total = tracks.reduce((n, x) => n + x.duration, 0);
  return `<div class="as-music tone-${t.color} ${s.playing ? 'is-playing' : ''}">
    <section class="as-music-stage">
      <div class="as-music-cover ${t.color}" aria-hidden="true"><span class="as-cover-sky"></span><span class="as-cover-orbit"></span><span class="as-cover-star"></span><b>0${s.track + 1}</b><small>Karrenta<br>Soundscapes</small></div>
      <div class="as-music-meta"><span class="as-music-state">${s.playing ? bars + 'Сейчас играет' : 'На паузе'}</span><h1>${t.title}</h1><p>${t.artist}</p></div>
      <div class="as-music-progress"><input class="music-progress" type="range" min="0" max="${t.duration}" value="${s.elapsed}" data-field="music-seek" aria-label="Позиция воспроизведения" style="--fill:${pct}%"><div class="as-music-time"><span data-elapsed>${formatTime(s.elapsed)}</span><span>−${formatTime(Math.max(0, t.duration - s.elapsed))}</span></div></div>
      <div class="as-music-controls"><button class="icon-button" data-action="music-like" aria-label="Любимое" aria-pressed="${Boolean(s.liked)}">${icon(s.liked ? 'heart' : 'heart')}</button><button class="as-music-skip" data-action="music-prev" aria-label="Предыдущая">${icon('prev')}</button><button class="as-music-play play-button" data-action="music-play" aria-label="${s.playing ? 'Пауза' : 'Воспроизвести'}">${icon(s.playing ? 'pause' : 'play')}</button><button class="as-music-skip" data-action="music-next" aria-label="Следующая">${icon('next')}</button><button class="icon-button" data-open="settings" data-settings-section="sound" aria-label="Звук">${icon('volume')}</button></div>
    </section>
    <aside class="as-music-list">
      <header><span class="as-music-badge">${icon('constellation')}Плейлист</span><h2>Небесный эмбиент</h2><p>${tracks.length} композиции · ${Math.round(total / 60)} мин</p><button class="primary-button" data-action="music-play">${icon(s.playing ? 'pause' : 'play')}${s.playing ? 'Пауза' : 'Слушать'}</button></header>
      <ol>${tracks.map((track, i) => `<li><button class="as-track ${i === s.track ? 'selected' : ''}" data-action="music-track" data-id="${i}"><span class="as-track-n">${i === s.track && s.playing ? bars : String(i + 1).padStart(2, '0')}</span><span class="as-track-cover ${track.color}"></span><span class="as-track-text"><b>${track.title}</b><small>${track.artist}</small></span><span class="as-track-time">${formatTime(track.duration)}</span></button></li>`).join('')}</ol>
      <p class="as-music-foot">${icon('sparkles')}Синтезируется прямо в браузере. Громкость — в Настройках → Звук.</p>
    </aside>
  </div>`;
}
export async function playMusic() {
  if (local.music.playing) { stopMusic(); api.refresh('music'); return; }
  try {
    audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
    await audioContext.resume();
    audioNodes.forEach(n => { try { n.stop(); } catch {} }); audioNodes = [];
    const master = audioContext.createGain(); master.gain.value = .0001; master.gain.exponentialRampToValueAtTime(Math.max(.0001, api.state.settings.volume / 100 * .12), audioContext.currentTime + 1.8); master.connect(audioContext.destination);
    tracks[local.music.track].notes.forEach((frequency, i) => {
      const oscillator = audioContext.createOscillator(); oscillator.type = 'sine'; oscillator.frequency.value = frequency; oscillator.detune.value = i * 3 - 3;
      const gain = audioContext.createGain(); gain.gain.value = 1 / (i + 1);
      oscillator.connect(gain); gain.connect(master); oscillator.start(); audioNodes.push(oscillator);
    });
    local.music.playing = true;
    clearInterval(musicInterval);
    musicInterval = setInterval(() => {
      if (!local.music.playing) return;
      local.music.elapsed++;
      if (local.music.elapsed >= tracks[local.music.track].duration) { changeTrack(1); return; }
      master.gain.setTargetAtTime(Math.max(.0001, api.state.settings.volume / 100 * .12), audioContext.currentTime, .3);
      const slider = document.querySelector('.music-progress'); if (slider) slider.value = local.music.elapsed;
      const elapsed = document.querySelector('[data-elapsed]'); if (elapsed) elapsed.textContent = formatTime(local.music.elapsed);
    }, 1000);
    api.refresh('music');
  } catch { api.toast('Звук недоступен в этом браузере'); }
}
export function stopMusic() { audioNodes.forEach(n => { try { n.stop(); } catch {} }); audioNodes = []; local.music.playing = false; clearInterval(musicInterval); }
export function changeTrack(direction, absolute = false) { const wasPlaying = local.music.playing; stopMusic(); local.music.track = absolute ? direction : (local.music.track + direction + tracks.length) % tracks.length; local.music.elapsed = 0; if (wasPlaying) playMusic(); else api.refresh('music'); }
export function musicClick(id, e, root, action, key, file) {
  if (action === 'music-play') playMusic();
  if (action === 'music-next') changeTrack(1);
  if (action === 'music-prev') changeTrack(-1);
  if (action === 'music-track') changeTrack(Number(key), true);
  if (action === 'music-like') { local.music.liked = !local.music.liked; api.refresh('music'); }
}
