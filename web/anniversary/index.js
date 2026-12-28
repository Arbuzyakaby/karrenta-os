import { release } from '../core/release.js';
import { age, day, anniversaryDate, orbitSrc, palettes } from './common.js';
import { museum, museumAction, museumPage, museumChange } from './museum.js';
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
import { shelf, shelfAction, shelfForm, wireShell } from './shell.js';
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
  function bind(id, el) {
    if (id === 'board') bindBoard(el);
    el.onclick = async (e) => {
      const b = e.target.closest('[data-an]');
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
      if (e.target.closest('.an-compare')) e.target.parentElement.style.setProperty('--pos', e.target.value + '%');
      if (id === 'studio') {
        const preview = el.querySelector('.an-preview span'),
          v = e.target.value;
        if (e.target.name === 'accent') preview.style.backgroundColor = v;
        if (e.target.name === 'rounding') preview.style.borderRadius = v + 'px';
        if (e.target.name === 'wallpaper' && v.startsWith('orbit'))
          preview.parentElement.style.backgroundImage = `url("${orbitSrc(+v.slice(5))}")`;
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
  let idle = Date.now();
  function awake() {
    idle = Date.now();
    root().classList.remove('an-asleep');
  }
  for (const name of ['pointermove', 'pointerdown', 'keydown'])
    document.addEventListener(name, awake, { passive: true });
  document.addEventListener('kos-appearance', () => {
    const s = state.settings,
      el = root(),
      wall = el.dataset.wallpaper;
    const favicon = document.querySelector('link[rel=icon]');
    const path = s.design === 'heritage' ? './assets/museum/1.svg' : './favicon.svg';
    if (favicon?.getAttribute('href') !== path) favicon?.setAttribute('href', path);
    const motion = s.motion && s.powerMode !== 'saver' && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.classList.toggle('an-festive', !!d.festive || anniversaryDate());
    el.classList.toggle('an-classic', !!d.classic && s.design === 'heritage');
    el.classList.toggle('an-live', motion && d.live && wall.startsWith('orbit'));
    if (!s.customWallpaper && wall.startsWith('orbit'))
      el.style.setProperty('--wallpaper-image', `url("${orbitSrc(+wall.slice(5), d.custom || undefined)}")`);
    el.style.setProperty('--an-saver', `url("${orbitSrc()}")`);
  });
  document.addEventListener('pointermove', (e) => {
    if (root().classList.contains('an-live'))
      root().style.setProperty('--an-drift', (e.clientX / innerWidth - 0.5) * 3 + '%');
  });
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
      const el = document.createElement('button');
      el.className = 'an-welcome';
      el.innerHTML = `<strong>KarrentaOS 26.12</strong><span>${anniversaryDate() ? 'С днём рождения, KarrentaOS!' : 'Два месяца. Целая история.'}</span><b>Открыть Музей →</b>`;
      const dismiss = document.createElement('button');
      dismiss.type = 'button';
      dismiss.className = 'an-dismiss';
      dismiss.setAttribute('aria-label', 'Скрыть приветствие');
      dismiss.textContent = '×';
      dismiss.onclick = () => {
        el.remove();
        dismiss.remove();
      };
      root().append(dismiss);
      setTimeout(() => dismiss.remove(), 9000);
      el.onclick = () => {
        dismiss.remove();
        el.remove();
        api.open('museum', { page: 'home' });
      };
      root().append(el);
      setTimeout(() => el.remove(), 9000);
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
    if (d.idle && Date.now() - idle > d.idle * 60000) root().classList.add('an-asleep');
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
      remember();
      api.persist();
    }
  });
  let pending;
  document.addEventListener('input', (e) => {
    if (!e.target.matches('[data-field="note-body"],[data-field="note-title"]')) return;
    clearTimeout(pending);
    pending = setTimeout(() => {
      remember();
      checkpoint();
    }, 3500);
  });
}
