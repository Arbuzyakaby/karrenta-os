import { local, formatTime, api } from './shared.js';
import { icon } from '../ui/icons.js';

export const tracks = [
  { title: 'Тихое утро', artist: 'Karrenta Soundscapes', duration: 240, notes: [130.81, 164.81, 196], color: 'sage' },
  { title: 'Между строк', artist: 'Karrenta Soundscapes', duration: 216, notes: [146.83, 174.61, 220], color: 'sand' },
  { title: 'После дождя', artist: 'Karrenta Soundscapes', duration: 288, notes: [110, 138.59, 164.81], color: 'dusk' },
];
let audioContext, audioNodes = [], musicInterval;
export function renderMusic() {
  const s = local.music, t = tracks[s.track];
  const eq='<span class="music-eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span>';
  return `<div class="music-layout music-v33 tone-${t.color} ${s.playing ? 'is-playing' : ''}"><div class="music-player"><span class="music-now">${s.playing ? eq + 'Сейчас играет' : 'Пауза'}</span><div class="album-art ${t.color}"><span class="album-orbit"></span><span class="album-caption">Karrenta<br>Soundscapes</span><span class="album-number">0${s.track + 1}</span></div><div class="track-title"><div><h1>${t.title}</h1><p>${t.artist}</p></div><button class="icon-button ${s.liked ? 'favorite-active' : ''}" data-action="music-like" aria-label="Добавить в любимые">${icon('heart')}</button></div><input class="music-progress" type="range" min="0" max="${t.duration}" value="${s.elapsed}" data-field="music-seek" aria-label="Позиция воспроизведения"><div class="track-time"><span data-elapsed>${formatTime(s.elapsed)}</span><span>${formatTime(t.duration)}</span></div><div class="playback-controls"><button class="icon-button" data-action="music-prev" aria-label="Предыдущая композиция">${icon('prev')}</button><button class="play-button" data-action="music-play" aria-label="${s.playing ? 'Пауза' : 'Воспроизвести'}">${icon(s.playing ? 'pause' : 'play')}</button><button class="icon-button" data-action="music-next" aria-label="Следующая композиция">${icon('next')}</button></div></div><aside class="music-playlist"><span class="small-muted">Для вашего пространства</span><h2>Тише, пожалуйста.</h2><p>Три звуковых пейзажа,<br>чтобы услышать свои мысли.</p>${tracks.map((track, i) => `<button class="playlist-track ${i === s.track ? 'selected' : ''}" data-action="music-track" data-id="${i}"><span class="track-index">${i === s.track && s.playing ? eq : '0' + (i + 1)}</span><span><b>${track.title}</b><small>${formatTime(track.duration)}</small></span>${i === s.track ? '<span class="status-dot"></span>' : ''}</button>`).join('')}<div class="music-footnote">${icon('leaf')} Синтезированные эмбиент-композиции</div></aside></div>`;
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
