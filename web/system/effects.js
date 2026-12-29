// Отклик интерфейса KarrentaOS 7.0 — чистые WebAudio-сигналы без DOM-вспышек и накладных волн.
let os = null, audio = null;

export function spark() {}
export function burst() {}

export function sound(kind = 'drop') {
  const s = os?.settings();
  if (!s?.uiSounds || !s.soundVolume) return;
  try {
    audio ||= new AudioContext();
    if (audio.state === 'suspended') audio.resume().catch(() => {});
    const t = audio.currentTime, gain = audio.createGain(), volume = s.soundVolume / 100 * .2;
    gain.connect(audio.destination);
    const osc = audio.createOscillator();
    osc.type = 'sine';
    const from = kind === 'tick' ? 1400 : 1050, to = kind === 'tick' ? 880 : 320;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + (kind === 'tick' ? .04 : .1));
    gain.gain.setValueAtTime(.0001, t);
    gain.gain.exponentialRampToValueAtTime(volume * (kind === 'tick' ? .45 : 1), t + .008);
    gain.gain.exponentialRampToValueAtTime(.0001, t + (kind === 'tick' ? .06 : .14));
    osc.connect(gain); osc.start(t); osc.stop(t + .16);
  } catch {}
}

export function initEffects(options) {
  os = options;
  document.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !os?.settings()?.uiSounds) return;
    if (e.target.closest?.('button:not(:disabled), [role="button"], [role="switch"]')) sound('tick');
  }, { passive: true });
  document.addEventListener('visibilitychange', () => {
    os?.desktop?.classList.toggle('tab-hidden', document.hidden);
  });
}
