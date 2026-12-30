import { local, formatTime, api } from './shared.js';
import { icon } from '../ui/icons.js';
import { renderMusicModern } from './music-modern.js';

// 5.2: настоящая музыка вместо гула. До 5.2 «трек» был тремя синусоидами одного аккорда, которые звучали
// непрерывно и слегка расходились по высоте — получался плывущий гул. Теперь каждый трек — генеративный
// эмбиент: свой темп, тональность и последовательность аккордов, мягкий пэд, бас, перебор с эхом и реверберацией.
// Случайность засеяна номером такта, поэтому трек звучит одинаково при каждом прослушивании.
export const tracks = [
  { title: 'Тихое утро', artist: 'Karrenta Soundscapes', duration: 240, color: 'sage', bpm: 72, root: 48, scale: 'major', chords: [0, 5, 3, 4], density: .55, bright: 1500 },
  { title: 'Между строк', artist: 'Karrenta Soundscapes', duration: 216, color: 'sand', bpm: 84, root: 50, scale: 'dorian', chords: [0, 3, 6, 4], density: .7, bright: 1900 },
  { title: 'После дождя', artist: 'Karrenta Soundscapes', duration: 288, color: 'dusk', bpm: 64, root: 45, scale: 'minor', chords: [0, 5, 2, 6], density: .42, bright: 1150 },
];
const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10] };
// Нота ступени лада: ступень может быть больше 6 или отрицательной — тогда меняется октава.
export function degreeNote(track, step, octave = 0) {
  const scale = SCALES[track.scale] || SCALES.major, i = ((step % 7) + 7) % 7;
  return track.root + scale[i] + 12 * (Math.floor(step / 7) + octave);
}
export const noteHz = midi => 440 * 2 ** ((midi - 69) / 12);
// Аккорд такта: трезвучие с септимой на ступени из последовательности трека.
export function chordAt(track, bar) {
  const base = track.chords[Math.floor(bar / 2) % track.chords.length];
  return [0, 2, 4, 6].map(k => degreeNote(track, base + k));
}
function seeded(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

let audioContext, engine = null, musicInterval;
const musicLevel = () => Math.max(.0001, (api.state.settings.volume ?? 70) / 100 * .7);

function reverbBuffer(ctx) {
  const length = Math.round(ctx.sampleRate * 3.4), buffer = ctx.createBuffer(2, length, ctx.sampleRate), random = seeded(7);
  for (let ch = 0; ch < 2; ch++) { const data = buffer.getChannelData(ch); for (let i = 0; i < length; i++) data[i] = (random() * 2 - 1) * (1 - i / length) ** 2.8; }
  return buffer;
}
function voice(ctx, out, { hz, type = 'sine', at, attack, hold, release, level, detune = 0 }) {
  const osc = ctx.createOscillator(), gain = ctx.createGain();
  osc.type = type; osc.frequency.value = hz; osc.detune.value = detune;
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(level, at + attack);
  gain.gain.setValueAtTime(level, at + attack + hold);
  gain.gain.exponentialRampToValueAtTime(.0001, at + attack + hold + release);
  osc.connect(gain).connect(out); osc.start(at); osc.stop(at + attack + hold + release + .05);
}
function startEngine(index, offset) {
  const ctx = audioContext, track = tracks[index], beat = 60 / track.bpm, eighth = beat / 2;
  const bus = ctx.createGain(); bus.gain.value = .0001; bus.gain.exponentialRampToValueAtTime(musicLevel(), ctx.currentTime + 1.6);
  const limiter = ctx.createDynamicsCompressor(); limiter.threshold.value = -16; limiter.ratio.value = 4;
  bus.connect(limiter).connect(ctx.destination);
  const reverb = ctx.createConvolver(); reverb.buffer = reverbBuffer(ctx);
  const wet = ctx.createGain(); wet.gain.value = .55; reverb.connect(wet).connect(bus);
  const delay = ctx.createDelay(2); delay.delayTime.value = beat * .75;
  const feedback = ctx.createGain(); feedback.gain.value = .32;
  const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 2400;
  delay.connect(tone).connect(feedback).connect(delay); tone.connect(bus); tone.connect(reverb);
  const pad = ctx.createBiquadFilter(); pad.type = 'lowpass'; pad.frequency.value = track.bright; pad.Q.value = .4;
  const padBus = ctx.createGain(); padBus.gain.value = .9; pad.connect(padBus); padBus.connect(bus); padBus.connect(reverb);
  const pluck = ctx.createGain(); pluck.gain.value = 1; pluck.connect(bus); pluck.connect(delay); pluck.connect(reverb);
  const bass = ctx.createGain(); bass.gain.value = 1; bass.connect(bus);
  // Шаг — восьмая доля. Позиция в треке переводится в шаг, чтобы после паузы музыка шла дальше, а не с начала.
  let step = Math.floor(offset / eighth), next = ctx.currentTime + .08, last = -1;
  const schedule = () => {
    while (next < ctx.currentTime + .5) {
      const bar = Math.floor(step / 8), inBar = step % 8, random = seeded(index * 100003 + step * 7919 + 1), chord = chordAt(track, bar);
      if (inBar === 0 && bar % 2 === 0 && bar !== last) {
        last = bar;
        const length = beat * 8;
        chord.forEach((midi, k) => {
          for (const [type, detune] of [['triangle', -6], ['sine', 7]]) voice(ctx, pad, { hz: noteHz(midi), type, at: next, attack: 2.2, hold: length - 1.6, release: 3.2, level: .028 / (1 + k * .25), detune });
        });
        voice(ctx, bass, { hz: noteHz(chord[0] - 12), type: 'sine', at: next, attack: .08, hold: length * .55, release: 2.4, level: .11 });
      }
      if (inBar === 4 && bar % 2 === 1) voice(ctx, bass, { hz: noteHz(chord[0] - 12), type: 'sine', at: next, attack: .06, hold: beat * 1.5, release: 1.6, level: .07 });
      // Перебор: ноты аккорда и пентатоники во второй-третьей октаве над корнем, чаще на сильных долях.
      const strong = inBar % 2 === 0, chance = track.density * (strong ? 1 : .45);
      if (random() < chance) {
        const pool = random() < .65 ? chord.map(n => n + 12) : (track.scale === 'major' ? [0, 1, 2, 4, 5] : [0, 2, 3, 4, 6]).map(d => degreeNote(track, d, 1));
        const midi = pool[Math.floor(random() * pool.length)] + (random() < .2 ? 12 : 0);
        const level = .05 + random() * .035;
        voice(ctx, pluck, { hz: noteHz(midi), type: 'sine', at: next, attack: .006, hold: .02, release: 1.4 + random(), level });
        voice(ctx, pluck, { hz: noteHz(midi + 12), type: 'triangle', at: next, attack: .004, hold: .01, release: .45, level: level * .22 });
      }
      // Колокольчик раз в четыре такта.
      if (inBar === 0 && bar % 4 === 3) voice(ctx, pluck, { hz: noteHz(chord[2] + 24), type: 'sine', at: next + beat * .5, attack: .01, hold: .05, release: 3.5, level: .03 });
      step++; next += eighth;
    }
  };
  schedule();
  const timer = setInterval(schedule, 120);
  return {
    bus, timer,
    volume() { bus.gain.setTargetAtTime(musicLevel(), ctx.currentTime, .3); },
    stop() { clearInterval(timer); const t = ctx.currentTime; bus.gain.cancelScheduledValues(t); bus.gain.setValueAtTime(Math.max(.0001, bus.gain.value), t); bus.gain.exponentialRampToValueAtTime(.0001, t + .45); setTimeout(() => { try { bus.disconnect(); limiter.disconnect(); } catch {} }, 600); },
  };
}
// 5.4 «Простор»: плеер во всё окно — огромная обложка на размытом фоне её цвета, плейлист выезжает панелью справа.
export function renderMusic() {
  // Плейлист: true — показан, false — скрыт, undefined — сам: виден в широком окне и прячется в узком.
  const s = local.music, t = tracks[s.track] || tracks[0], pct = (s.elapsed / Math.max(1, t.duration) * 100).toFixed(2), listOpen = s.list !== false;
  const bars = '<span class="as-eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span>';
  const total = tracks.reduce((n, x) => n + x.duration, 0);
  return renderMusicModern('mosaic', { s, t, tracks, pct, bars, total, listOpen, formatTime, icon });
  return `<div class="air-music tone-${t.color} ${s.playing ? 'is-playing' : ''} ${listOpen ? 'with-list' : ''} ${s.list === undefined ? 'auto-list' : ''}">
    <div class="air-music-aura" aria-hidden="true"><i></i><i></i><i></i></div>
    <section class="air-music-stage">
      <header class="air-music-top"><span class="air-music-state">${s.playing ? bars + 'Сейчас играет' : 'На паузе'}</span><button class="air-pill" data-action="music-list" aria-pressed="${listOpen}" aria-label="${listOpen ? 'Скрыть' : 'Показать'} плейлист">${icon('list')}<span>Плейлист</span></button></header>
      <div class="air-music-cover as-music-cover ${t.color}" aria-hidden="true"><span class="as-cover-sky"></span><span class="as-cover-orbit"></span><span class="as-cover-star"></span><b>0${s.track + 1}</b><small>Karrenta<br>Soundscapes</small></div>
      <div class="air-music-meta"><h1>${t.title}</h1><p>${t.artist}</p></div>
      <div class="air-music-progress"><input class="music-progress" type="range" min="0" max="${t.duration}" value="${s.elapsed}" data-field="music-seek" aria-label="Позиция воспроизведения" style="--fill:${pct}%"><div class="air-music-time"><span data-elapsed>${formatTime(s.elapsed)}</span><span>−${formatTime(Math.max(0, t.duration - s.elapsed))}</span></div></div>
      <div class="air-music-controls"><button class="icon-button" data-action="music-like" aria-label="Любимое" aria-pressed="${Boolean(s.liked)}">${icon('heart')}</button><button class="air-music-skip" data-action="music-prev" aria-label="Предыдущая">${icon('prev')}</button><button class="air-music-play play-button" data-action="music-play" aria-label="${s.playing ? 'Пауза' : 'Воспроизвести'}">${icon(s.playing ? 'pause' : 'play')}</button><button class="air-music-skip" data-action="music-next" aria-label="Следующая">${icon('next')}</button><button class="icon-button" data-open="settings" data-settings-section="sound" aria-label="Звук">${icon('volume')}</button></div>
    </section>
    ${listOpen ? `<aside class="air-music-list" aria-label="Плейлист">
      <header><span class="air-kicker">${icon('constellation')}Плейлист</span><h2>Небесный эмбиент</h2><p>${tracks.length} композиции · ${Math.round(total / 60)} мин</p></header>
      <ol>${tracks.map((track, i) => `<li><button class="air-track ${i === s.track ? 'selected' : ''}" data-action="music-track" data-id="${i}" aria-current="${i === s.track}"><span class="air-track-cover ${track.color}">${i === s.track && s.playing ? bars : ''}</span><span class="air-track-text"><b>${track.title}</b><small>${track.artist}</small></span><span class="air-track-time">${formatTime(track.duration)}</span></button></li>`).join('')}</ol>
      <p class="air-music-foot">${icon('sparkles')}<span>${typeof window !== 'undefined' && window.__KARRENTA_DESKTOP__?.native ? 'Сочиняется локально в KarrentaOS' : 'Сочиняется прямо в браузере'}: аккорды, перебор и эхо.</span></p>
    </aside>` : ''}
  </div>`;
}
let playToken = 0;
export async function playMusic() {
  if (local.music.playing) { stopMusic(); api.refresh('music'); return; }
  const myToken = ++playToken;
  try {
    audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
    await audioContext.resume();
    if (myToken !== playToken) return;
    engine?.stop();
    const trackIndex = ((Math.trunc(local.music.track) || 0) % tracks.length + tracks.length) % tracks.length;
    local.music.track = trackIndex;
    engine = startEngine(trackIndex, local.music.elapsed);
    local.music.playing = true;
    clearInterval(musicInterval);
    musicInterval = setInterval(() => {
      if (!local.music.playing) return;
      const cur = tracks[local.music.track] || tracks[0];
      local.music.elapsed++;
      if (local.music.elapsed >= cur.duration) { changeTrack(1); return; }
      engine?.volume();
      const slider = document.querySelector('.music-progress'); if (slider) { slider.value = local.music.elapsed; slider.style.setProperty('--fill', (local.music.elapsed / Math.max(1, cur.duration) * 100).toFixed(2) + '%'); }
      const elapsed = document.querySelector('[data-elapsed]'); if (elapsed) elapsed.textContent = formatTime(local.music.elapsed);
    }, 1000);
    api.refresh('music');
  } catch { api.toast(typeof window !== 'undefined' && window.__KARRENTA_DESKTOP__?.native ? 'Звук недоступен в этой системе' : 'Звук недоступен в этом браузере'); }
}
export function stopMusic() { playToken++; engine?.stop(); engine = null; local.music.playing = false; clearInterval(musicInterval); musicInterval = null; }
export function changeTrack(direction, absolute = false) { const wasPlaying = local.music.playing; stopMusic(); const step = Math.trunc(Number(direction)) || 0; local.music.track = ((absolute ? step : local.music.track + step) % tracks.length + tracks.length) % tracks.length; local.music.elapsed = 0; if (wasPlaying) playMusic(); else api.refresh('music'); }
export function musicClick(id, e, root, action, key, file) {
  if (action === 'music-play') playMusic();
  if (action === 'music-next') changeTrack(1);
  if (action === 'music-prev') changeTrack(-1);
  if (action === 'music-track') changeTrack(Number(key), true);
  if (action === 'music-list') { const shown = local.music.list ?? (root.querySelector('.mos-music')?.offsetWidth >= 640); local.music.list = !shown; api.refresh('music'); }
  if (action === 'music-like') { local.music.liked = !local.music.liked; api.refresh('music'); }
}
