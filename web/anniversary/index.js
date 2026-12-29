import { release } from '../core/release.js';
import {
  age,
  day,
  anniversaryDate,
  orbitSrc,
  orbitBitmapKey,
  pinOrbitBitmapKey,
  getCachedOrbitBitmap,
  rasterizeOrbit,
  palettes,
} from './common.js';
import { museum, museumAction, museumPage, museumChange, setComparePos } from './museum.js';
import {
  moments,
  journal,
  timeline,
  historyAction,
  historyChange,
  checkpoint,
  remember,
  writeEntry,
} from './history.js';
import { spaces, studio, automation, spaceAction, spaceForm, themeImport, runRule } from './spaces.js';
import {
  capture,
  board,
  archive,
  clocks,
  stopCapture,
  bindBoard,
  toolForm,
  toolAction,
  unzip,
  tick,
} from './tools.js';
import { shelf, shelfAction, shelfForm, setShelfQuery, wireShell } from './shell.js';

const views = {
  museum,
  moments,
  journal,
  timeline,
  spaces,
  studio,
  automate: automation,
  capture,
  board,
  archive,
  clocks,
  shelf,
};
const personal = ['journal', 'moments', 'timeline'],
  desk = ['studio', 'spaces', 'automate'];
const root = () => document.getElementById('desktop');

export function setupEdition(api) {
  const state = api.state;
  const styles = document.createElement('style');
  styles.textContent = palettes
    .map((_, i) => `#desktop .as-wall-orbit${i}{background:url("${orbitSrc(i)}") center/cover}`)
    .join('');
  document.head.append(styles);
  const d = (state.anniversary = {
    track: true,
    days: [],
    events: [],
    ideSeconds: 0,
    points: [],
    versions: [],
    keep: 7,
    capsules: [],
    journal: [],
    cards: [],
    edges: [],
    folders: [],
    active: 'base',
    spaces: [{ id: 'base', name: 'Основной', symbol: '✦' }],
    templates: [],
    rules: [],
    alarms: [],
    snooze: [],
    shelf: [],
    shortcuts: {},
    live: true,
    sound: 'default',
    festive: false,
    muted: [],
    tones: {},
    ...state.anniversary,
  });

  api.edition = {
    has: (id) => Object.hasOwn(views, id),
    render: (id) => `<div class="an an-${id}">${views[id]()}</div>`,
    launch(id, p) {
      if (id === 'museum' && p.page) museumPage(p.page);
    },
    bind,
    cleanup(id) {
      if (id === 'capture') stopCapture();
    },
    history: () =>
      release.history.map((r) => r.date + '  ' + r.version + '  ' + r.changes[0].slice(0, 100)).join('\n'),
  };

  const error = (e) => api.toast(e.message || 'Не удалось выполнить действие');

  function bindCompare(el) {
    const box = el.querySelector('.an-compare');
    if (!box || box.dataset.compareWired) return;
    box.dataset.compareWired = '1';
    const range = box.querySelector('input[type="range"]');
    const updateFromClientX = (clientX) => {
      const rect = box.getBoundingClientRect();
      if (!rect.width) return;
      const pct = setComparePos(((clientX - rect.left) / rect.width) * 100);
      box.style.setProperty('--pos', pct + '%');
      if (range) range.value = String(pct);
    };
    let dragging = false;
    box.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      dragging = true;
      try { box.setPointerCapture(e.pointerId); } catch {}
      updateFromClientX(e.clientX);
    });
    box.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      updateFromClientX(e.clientX);
    });
    const endDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      try { box.releasePointerCapture(e.pointerId); } catch {}
    };
    box.addEventListener('pointerup', endDrag);
    box.addEventListener('pointercancel', endDrag);
  }

  function bind(id, el) {
    if (id === 'board') bindBoard(el);
    if (id === 'museum') bindCompare(el);
    el.onclick = async (e) => {
      const target = e.target instanceof Element ? e.target : e.target?.parentElement;
      const b = target?.closest('[data-an]');
      if (!b) return;
      const { an: a, value: v } = b.dataset;
      try {
        if (id === 'museum') museumAction(a, v);
        else if (personal.includes(id)) historyAction(id, a, v);
        else if (desk.includes(id)) spaceAction(id, a, v);
        else if (id === 'shelf') await shelfAction(a, v);
        else await toolAction(id, a, v);
      } catch (ex) {
        error(ex);
      }
    };
    el.oninput = (e) => {
      if (!(e.target instanceof Element)) return;
      const cmp = e.target.closest('.an-compare');
      if (cmp) {
        const pct = setComparePos(e.target.value);
        cmp.style.setProperty('--pos', pct + '%');
      }
      if (id === 'shelf' && e.target.matches('[data-shelf-search]')) {
        setShelfQuery(e.target.value);
        const pos = e.target.selectionStart;
        api.refresh('shelf');
        const next = document.querySelector('.window-shelf [data-shelf-search]');
        if (next) {
          next.focus({ preventScroll: true });
          if (pos != null) next.setSelectionRange(pos, pos);
        }
        return;
      }
      if (id === 'studio') {
        const v = e.target.value;
        const out = el.querySelector(`[data-studio-out="${CSS.escape(e.target.name)}"]`);
        if (out) out.textContent = v;
        const badge = el.querySelector('.an-preview-badge');
        const win = el.querySelector('.an-preview-win');
        const dockDot = el.querySelector('.an-preview-dock i:nth-child(2)');
        const preview = el.querySelector('.an-preview');
        if (e.target.name === 'accent') {
          if (badge) badge.style.background = v;
          if (dockDot) dockDot.style.background = v;
          const code = e.target.parentElement?.querySelector('code');
          if (code) code.textContent = v;
        }
        if (e.target.name === 'rounding' && win) {
          win.style.borderRadius = v + 'px';
          if (badge) badge.style.borderRadius = Math.min(24, +v) + 'px';
        }
        if (e.target.name === 'wallpaper' && preview && v.startsWith('orbit')) {
          preview.style.backgroundImage = `url("${orbitSrc(+v.slice(5))}")`;
        }
      }
    };
    el.onchange = async (e) => {
      try {
        const t = e.target;
        if (id === 'museum') museumChange(t);
        if (id === 'timeline') historyChange(t);
        if (t.name === 'themeFile') await themeImport(t);
        if (t.name === 'unzip') await unzip(t.files[0]);
      } catch (ex) {
        error(ex);
      }
    };
    el.onsubmit = async (e) => {
      e.preventDefault();
      try {
        if (personal.includes(id)) await writeEntry(id, e.target);
        else if (desk.includes(id)) spaceForm(id, e.target, e.submitter);
        else if (id === 'shelf') shelfForm(e.target);
        else await toolForm(id, e.target);
      } catch (ex) {
        error(ex);
      }
    };
  }

  wireShell(api);

  let idle = Date.now(),
    asleep = false;
  function awake() {
    idle = Date.now();
    if (asleep) {
      asleep = false;
      root()?.classList.remove('an-asleep');
    }
  }
  for (const name of ['pointermove', 'pointerdown', 'keydown'])
    document.addEventListener(name, awake, { passive: true });

  // Isolated GPU-composited leaf layer for orbital wallpapers (pre-rasterized bitmap, zero SVG re-rasterization
  // and zero style invalidation on #desktop descendants during pointer drift).
  let orbitLayer = null,
    orbitDrift = null,
    orbitScene = null,
    orbitLive = false,
    orbitToken = 0,
    lastOrbitKey = '',
    activeOrbitIdx = 0,
    activeOrbitPalette = null,
    saverSet = false,
    driftFrame = 0,
    driftClientX = 0,
    lastDriftPx = null,
    resizeTimer = 0;

  function ensureOrbitLayer(desktopEl) {
    if (orbitLayer && orbitLayer.isConnected && desktopEl.contains(orbitLayer)) return orbitLayer;
    orbitLayer = document.createElement('div');
    orbitLayer.className = 'an-orbit-layer';
    orbitLayer.setAttribute('aria-hidden', 'true');
    orbitLayer.hidden = true;
    orbitDrift = document.createElement('div');
    orbitDrift.className = 'an-orbit-drift';
    orbitScene = document.createElement('div');
    orbitScene.className = 'an-orbit-scene';
    orbitDrift.append(orbitScene);
    orbitLayer.append(orbitDrift);
    desktopEl.prepend(orbitLayer);
    return orbitLayer;
  }

  function resetOrbitDrift() {
    if (driftFrame) {
      cancelAnimationFrame(driftFrame);
      driftFrame = 0;
    }
    lastDriftPx = null;
    if (orbitDrift) orbitDrift.style.transform = '';
  }

  function syncOrbitBitmap(desktopEl, idx, customPalette) {
    const palette = customPalette || palettes[idx] || palettes[0];
    activeOrbitIdx = idx;
    activeOrbitPalette = palette;
    const key = orbitBitmapKey(idx, palette);
    pinOrbitBitmapKey(key);
    const cached = getCachedOrbitBitmap(idx, palette);
    if (key === lastOrbitKey && orbitLayer?.dataset.raster === 'true' && cached) return;
    lastOrbitKey = key;
    const token = ++orbitToken;
    if (cached) {
      orbitScene.style.backgroundImage = `url("${cached}")`;
      orbitLayer.dataset.raster = 'true';
      return;
    }
    orbitScene.style.backgroundImage = `url("${orbitSrc(idx, palette)}")`;
    orbitLayer.dataset.raster = 'false';
    rasterizeOrbit(idx, palette).then((blobUrl) => {
      if (token !== orbitToken || desktopEl.dataset.orbitLayer !== 'true' || !orbitLayer || !orbitScene) return;
      if (blobUrl) {
        orbitScene.style.backgroundImage = `url("${blobUrl}")`;
        orbitLayer.dataset.raster = 'true';
      }
    });
  }

  document.addEventListener('kos-appearance', () => {
    const s = state.settings,
      el = root(),
      wall = el?.dataset.wallpaper || '';
    if (!el) return;
    const favicon = document.querySelector('link[rel=icon]');
    const path = s.design === 'heritage' ? './assets/museum/1.svg' : './favicon.svg';
    if (favicon?.getAttribute('href') !== path) favicon?.setAttribute('href', path);
    const reduced =
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const motion = s.motion && s.powerMode !== 'saver' && !reduced;
    const isOrbit = !s.customWallpaper && wall.startsWith('orbit');
    const live = Boolean(motion && d.live && isOrbit);
    el.classList.toggle('an-festive', !!d.festive || anniversaryDate());
    el.classList.toggle('an-classic', !!d.classic && s.design === 'heritage');
    el.classList.toggle('an-live', live);
    orbitLive = live;
    if (!live) resetOrbitDrift();
    if (isOrbit) {
      ensureOrbitLayer(el);
      el.dataset.orbitLayer = 'true';
      orbitLayer.hidden = false;
      syncOrbitBitmap(el, +wall.slice(5) || 0, d.custom || undefined);
    } else {
      pinOrbitBitmapKey(null);
      delete el.dataset.orbitLayer;
      if (orbitLayer) {
        orbitLayer.hidden = true;
        orbitLayer.dataset.raster = 'false';
      }
      lastOrbitKey = '';
      orbitToken++;
    }
    if (!saverSet) {
      el.style.setProperty('--an-saver', `url("${orbitSrc()}")`);
      saverSet = true;
    }
  });

  document.addEventListener(
    'pointermove',
    (e) => {
      if (!orbitLive || !orbitDrift || document.hidden) return;
      const el = root();
      if (!el || el.classList.contains('is-dragging') || el.classList.contains('is-resizing')) return;
      driftClientX = e.clientX;
      if (driftFrame) return;
      driftFrame = requestAnimationFrame(() => {
        driftFrame = 0;
        if (!orbitLive || !orbitDrift || document.hidden) return;
        const desktopEl = root();
        if (!desktopEl || desktopEl.classList.contains('is-dragging') || desktopEl.classList.contains('is-resizing'))
          return;
        const w = innerWidth || 1;
        const px = Math.round(((driftClientX / w - 0.5) * 0.03 * w) * 2) / 2;
        if (px === lastDriftPx) return;
        lastDriftPx = px;
        orbitDrift.style.transform = `translate3d(${px}px, 0, 0)`;
      });
    },
    { passive: true },
  );

  if (typeof addEventListener === 'function') {
    addEventListener(
      'resize',
      () => {
        const el = root();
        if (!el || el.dataset.orbitLayer !== 'true') return;
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
          const cur = root();
          if (cur?.dataset.orbitLayer === 'true' && activeOrbitPalette) {
            syncOrbitBitmap(cur, activeOrbitIdx, activeOrbitPalette);
          }
        }, 250);
      },
      { passive: true },
    );
  }

  const first = d.version !== release.version;
  remember();
  api.edition.ready = () => {
    if (!first) return;
    checkpoint(state.previousRelease ? 'При обновлении с ' + state.previousRelease : 'Начало работы');
    d.version = release.version;
    api.persist();
  };

  setTimeout(() => {
    if (state.settings.lockOnStart || document.querySelector('.lock-screen')) return;
    if (first || d.festive || anniversaryDate()) {
      const wrap = document.createElement('div');
      wrap.className = 'an-welcome-wrap';
      wrap.innerHTML = `<button type="button" class="an-welcome"><strong>KarrentaOS 6.2 «International»</strong><span>${anniversaryDate() ? 'С днём рождения, KarrentaOS!' : 'Международное обновление: 6 языков системы, обновлённая шапка Настроек и 60 FPS для обоев с орбитами.'}</span><b>Открыть Музей →</b></button><button type="button" class="an-dismiss" aria-label="Скрыть приветствие">×</button>`;
      const close = () => wrap.remove();
      wrap.querySelector('.an-dismiss').onclick = close;
      wrap.querySelector('.an-welcome').onclick = () => {
        close();
        api.open('museum', { page: 'home' });
      };
      root().append(wrap);
      setTimeout(close, 9000);
    }
  }, 700);

  let seconds = 0;
  setInterval(() => {
    tick();
    seconds++;
    const now = new Date(),
      hm = now.toTimeString().slice(0, 5);
    for (const x of d.rules)
      if (x.time === hm && x.last !== day() && !document.querySelector('.lock-screen')) {
        x.last = day();
        runRule(x);
      }
    if (d.idle && Date.now() - idle > d.idle * 60000) {
      asleep = true;
      root().classList.add('an-asleep');
    }
    if (d.track && document.visibilityState === 'visible' && document.querySelector('.window-ide.active'))
      d.ideSeconds++;
    document.querySelectorAll('[data-age]').forEach((t) => (t.textContent = age()));
    if (seconds % 60 === 0 && document.visibilityState === 'visible') {
      const counts = d.events.length + d.days.length;
      remember();
      checkpoint();
      if (counts !== d.events.length + d.days.length || document.querySelector('.window-ide.active'))
        api.persist();
    }
  }, 1000);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      if (driftFrame) {
        cancelAnimationFrame(driftFrame);
        driftFrame = 0;
      }
      remember();
      api.persist();
    }
  });

  let pending;
  document.addEventListener('input', (e) => {
    if (!(e.target instanceof Element) || !e.target.matches('[data-field="note-body"],[data-field="note-title"]')) return;
    clearTimeout(pending);
    pending = setTimeout(() => {
      remember();
      checkpoint();
    }, 3500);
  });
}
