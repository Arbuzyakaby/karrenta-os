import { esc, icon } from '../ui/icons.js';
import { formatDateLocale, formatDateTimeLocale, translateText } from '../core/i18n.js';
import { release } from '../core/release.js';
import { local } from '../apps/shared.js';
import { tracks } from '../apps/music.js';
import { focusRemaining } from '../apps/focus/clock.js';
import { telemetrySnapshot } from './telemetry.js';
import { arrange, sizes } from '../anniversary/layout.js';
import { age, day, uid, safeImage, imageUrl, formatBytes } from '../anniversary/common.js';
import { minimizeOthers } from './window-manager.js';
import { closeOverlay } from './overlays.js';
import { rect, point } from './scale.js';

const groups = { mosaic: 'Мозаика', material: 'Контур', astrasky: 'AstraSky', heritage: 'Heritage' };
let group = 'mosaic';
let api,
  layer,
  dialog,
  edit = false,
  drag = false,
  raf = 0,
  chosen = 'agenda',
  size = 'M',
  tone = 0;

const catalogue = {
  agenda: ['Мой день', 'calendar', 'calendar', 'Дата, ближайшие встречи и мини-календарь'],
  pulse: ['Пульс', 'settings', 'zap', 'Круговые датчики CPU, RAM, FPS и статус KNFS 2'],
  dial: ['Мировое время', 'clocks', 'clock', 'Точный аналоговый циферблат и мировые города'],
  sprint: ['Интервал', 'focus', 'timer', 'Кольцо фокуса с живым обратным отсчётом'],
  list: ['Следующий шаг', 'tasks', 'checklist', 'Интерактивный список дел с полосой прогресса'],
  paper: ['Листок', 'notes', 'note', 'Живые заметки прямо на рабочем столе'],
  player: ['В эфире', 'music', 'music', 'Виниловый плеер с эквалайзером и треками'],
  roll: ['Фотолента', 'gallery', 'photo', 'Полнокадровое слайд-шоу из Галереи'],
  dna: ['История KOS', 'museum', 'spark', 'Счётчик эпохи и галерея поколений KarrentaOS'],
  memory: ['В этот день', 'moments', 'star', 'Воспоминания из Дневника и Моментов'],
  launch: ['Сценарии', 'automate', 'zap', 'Мгновенный запуск автоматизаций в один клик'],
  pinboard: ['На Полке', 'shelf', 'explorer', 'Цвета, ссылки, файлы и фрагменты с Полки'],
  mail: ['До открытия', 'moments', 'lock', 'Обратный отсчёт до запечатанных капсул времени'],
  recent: ['В работе', 'files', 'file', 'Недавние файлы и квота хранилища KNFS 2'],
};

const old = {
  clock: 'dial',
  date: 'agenda',
  week: 'agenda',
  upcoming: 'agenda',
  reminder: 'agenda',
  focus: 'sprint',
  tasks: 'list',
  notes: 'paper',
  quicknote: 'paper',
  system: 'pulse',
  progress: 'list',
  music: 'player',
  photo: 'roll',
  favorites: 'recent',
  quote: 'memory',
};

const valid = (t) => Object.hasOwn(catalogue, t);
const button = (a, label, v = '', attr = '') =>
  `<button type="button" data-nw="${a}" data-key="${esc(v)}" ${attr} ${attr.includes('aria-label=') ? attr.replace(/^.*aria-label=/, 'title=') : ''}>${label}</button>`;
const list = () => api.state.widgets.items;
const make = (type, size, x = 0, y = 0) => ({ id: uid(), type, size, x, y, tone: 0 });

function ensure() {
  const s = api.state;
  if (!s.widgets)
    s.widgets = {
      edition: 26,
      items:
        innerWidth < 700
          ? [make('agenda', 'M')]
          : [make('agenda', 'M'), make('sprint', 'S', 1, 1), make('pulse', 'S', 0, 1)],
    };
  if (s.widgets.edition !== 26) {
    s.widgets.items = s.widgets.items
      .map((i) => ({ ...i, type: old[i.type] || i.type, tone: 0, x: Math.floor(i.x / 2), y: Math.floor(i.y / 2) }))
      .filter((i) => valid(i.type));
    s.widgets.edition = 26;
  }
}

function geometry() {
  const r = rect(layer),
    mobile = r.width < 620,
    gap = mobile ? 10 : 14;
  const width = r.width - (mobile ? 0 : 105),
    cols = Math.max(2, Math.floor(width / 168)),
    cell = Math.min(174, Math.floor((width + gap) / cols) - gap);
  const step = Math.max(112, mobile ? Math.min(cell, Math.floor((r.height - gap) / 2)) : cell) + gap;
  return { cols, step, gap, rows: Math.max(1, Math.floor((r.height + gap) / step)), r };
}

const pad = (n) => String(n).padStart(2, '0');
const timeIn = (tz) => formatDateTimeLocale(new Date(), { hour: '2-digit', minute: '2-digit', timeZone: tz });
const isDayIn = (tz) => {
  const h = Number(new Date().toLocaleTimeString('en-US', { hour: '2-digit', hour12: false, timeZone: tz }));
  return h >= 6 && h < 20;
};
const empty = (text, app, glyph = 'plus') =>
  button('open', `${icon(glyph)}<span>${esc(text)}</span>`, app, 'class="nw-empty-btn"');

function svgRing(pct, label, sub = '', sizePx = 76) {
  const r = 30,
    c = 2 * Math.PI * r,
    clamped = Math.max(0, Math.min(100, Number(pct) || 0)),
    offset = c * (1 - clamped / 100);
  return `<div class="nw-ring" style="--ring-sz:${sizePx}px">
    <svg viewBox="0 0 72 72" aria-hidden="true">
      <circle class="nw-ring-track" cx="36" cy="36" r="${r}"/>
      <circle class="nw-ring-fill" cx="36" cy="36" r="${r}" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"/>
    </svg>
    <div class="nw-ring-text"><b>${esc(label)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</div>
  </div>`;
}

function analogClockSvg(h, m) {
  const ticks = Array.from({ length: 12 }, (_, i) => {
    const major = i % 3 === 0;
    return `<line x1="36" y1="${major ? 6 : 8}" x2="36" y2="${major ? 12 : 11}" transform="rotate(${i * 30} 36 36)" class="${major ? 'major' : 'minor'}"/>`;
  }).join('');
  return `<svg class="nw-clock-svg" viewBox="0 0 72 72" aria-hidden="true">
    <circle class="nw-clock-face" cx="36" cy="36" r="33"/>
    ${ticks}
    <line class="nw-hand-h" x1="36" y1="36" x2="36" y2="19" transform="rotate(${(h % 12) * 30 + m * 0.5} 36 36)"/>
    <line class="nw-hand-m" x1="36" y1="36" x2="36" y2="12" transform="rotate(${m * 6} 36 36)"/>
    <circle class="nw-clock-pin" cx="36" cy="36" r="2.6"/>
  </svg>`;
}

function miniCalendar(now) {
  const year = now.getFullYear(),
    month = now.getMonth(),
    today = now.getDate();
  const first = (new Date(year, month, 1).getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < first; i++) cells.push('<i></i>');
  for (let d = 1; d <= days; d++) cells.push(`<span class="${d === today ? 'today' : ''}">${d}</span>`);
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    formatDateLocale(new Date(Date.UTC(2021, 0, 4 + i)), { weekday: 'narrow', timeZone: 'UTC' }).toUpperCase(),
  );
  return `<div class="nw-minical">${weekdays.map((w) => `<b>${esc(w)}</b>`).join('')}${cells.join('')}</div>`;
}

function body(type, sz, id) {
  const s = api.state,
    d = s.anniversary,
    now = new Date(),
    limit = sz === 'L' ? 5 : sz === 'M' ? 3 : 2;

  switch (type) {
    case 'agenda': {
      const events = s.events
        .filter((e) => e.date >= day())
        .sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
      const monthName = formatDateLocale(now, { month: 'long' });
      const weekday = formatDateLocale(now, { weekday: sz === 'S' ? 'short' : 'long' });
      const datePoster = `<div class="nw-date-hero"><span class="nw-wd">${esc(weekday)}</span><b>${now.getDate()}</b><span class="nw-mo">${esc(monthName)}</span></div>`;
      if (sz === 'S') {
        const next = events[0];
        return `${datePoster}${next ? `<div class="nw-badge-line">${esc(next.time || 'Сегодня')} · ${esc(next.title)}</div>` : `<div class="nw-badge-line muted">Свободный день</div>`}`;
      }
      const evHtml =
        events
          .slice(0, sz === 'L' ? 4 : 3)
          .map((x) =>
            button(
              'open',
              `<span class="nw-ev-bar"></span><span class="nw-ev-time">${esc(x.date === day() ? x.time || 'Весь день' : x.date.slice(5))}</span><span class="nw-ev-name">${esc(x.title)}</span>`,
              'calendar',
              'class="nw-ev-row"',
            ),
          )
          .join('') || empty('Новое событие', 'calendar');
      if (sz === 'M') return `<div class="nw-split">${datePoster}<div class="nw-list-col">${evHtml}</div></div>`;
      return `<div class="nw-agenda-l"><div class="nw-split">${datePoster}${miniCalendar(now)}</div><div class="nw-list-col">${evHtml}</div></div>`;
    }

    case 'dial': {
      const zone = s.settings.clockZone,
        localTime = timeIn(zone === 'local' ? undefined : zone);
      const [h = 0, m = 0] = (localTime.match(/\d+/g) || []).map(Number);
      const cities = [
        ['Лондон', 'Europe/London'],
        ['Токио', 'Asia/Tokyo'],
        ['Нью-Йорк', 'America/New_York'],
        ['Минск', 'Europe/Minsk'],
      ];
      if (sz === 'S') {
        return `<div class="nw-dial-s">${analogClockSvg(h, m)}<b class="nw-time-sm">${localTime}</b></div>`;
      }
      if (sz === 'M') {
        return `<div class="nw-split">${analogClockSvg(h, m)}<div class="nw-dial-info"><b class="nw-time-md">${localTime}</b><div class="nw-cities">${cities
          .slice(0, 2)
          .map(
            ([n, z]) =>
              `<div class="nw-city">${icon(isDayIn(z) ? 'sun' : 'moon')}<span>${n}</span><b>${timeIn(z)}</b></div>`,
          )
          .join('')}</div></div></div>`;
      }
      return `<div class="nw-dial-l"><div class="nw-dial-hero">${analogClockSvg(h, m)}<div><b class="nw-time-lg">${localTime}</b><small>${formatDateLocale(now, { weekday: 'long', day: 'numeric', month: 'long' })}</small></div></div><div class="nw-cities-grid">${cities
        .map(
          ([n, z]) =>
            `<div class="nw-city-card">${icon(isDayIn(z) ? 'sun' : 'moon')}<span>${n}</span><b>${timeIn(z)}</b></div>`,
        )
        .join('')}</div></div>`;
    }

    case 'pulse': {
      const snap = telemetrySnapshot(),
        cur = snap.server.current;
      const cpu = cur?.cpuPct != null ? Math.round(cur.cpuPct) : null;
      const ram = cur?.memPct != null ? Math.round(cur.memPct) : null;
      const fps = snap.client.fps != null ? Math.round(snap.client.fps) : 60;
      const bar = (k, v, unit = '%', max = 100) => {
        const pct = v == null ? 0 : Math.min(100, Math.round((v / max) * 100));
        const lvl = pct > 82 ? 'hot' : pct > 60 ? 'warm' : 'ok';
        return `<div class="nw-bar-row"><span class="nw-bar-k">${k}</span><div class="nw-bar-track"><i class="lvl-${lvl}" style="width:${pct}%"></i></div><b>${v == null ? '—' : v + unit}</b></div>`;
      };
      if (sz === 'S') {
        return `<div class="nw-pulse-s">${svgRing(cpu ?? fps, cpu != null ? cpu + '%' : fps, cpu != null ? 'CPU' : 'FPS', 74)}<div class="nw-badge-line">FPS ${fps}${ram != null ? ` · RAM ${ram}%` : ''}</div></div>`;
      }
      if (sz === 'M') {
        return `<div class="nw-bars">${bar('CPU', cpu)}${bar('RAM', ram)}${bar('FPS', fps, '', 120)}</div>`;
      }
      const q = api.fs?.quota ? api.fs.quota() : null;
      return `<div class="nw-pulse-l"><div class="nw-gauges">${svgRing(cpu ?? 0, cpu != null ? cpu + '%' : '—', 'CPU', 86)}${svgRing(ram ?? 0, ram != null ? ram + '%' : '—', 'RAM', 86)}</div><div class="nw-bars">${bar('FPS', fps, '', 120)}${q ? bar('KNFS 2', q.percent, '%') : ''}</div></div>`;
    }

    case 'sprint': {
      const f = s.focus,
        t = focusRemaining(f),
        total = Math.max(1, Number(f.duration) || 1500),
        pct = Math.round(((total - t) / total) * 100),
        clock = `${pad(Math.floor(t / 60))}:${pad(t % 60)}`;
      const playBtn = button(
        'focus',
        `${icon(f.endAt ? 'pause' : 'play')}<span>${f.endAt ? 'Пауза' : 'Старт'}</span>`,
        '',
        'class="nw-play-pill"',
      );
      if (sz === 'S') {
        return `<div class="nw-sprint-s">${svgRing(pct, clock, f.endAt ? 'Идёт' : 'Фокус', 76)}${button('focus', icon(f.endAt ? 'pause' : 'play'), '', 'class="nw-fab" aria-label="' + (f.endAt ? 'Пауза' : 'Старт') + '"')}</div>`;
      }
      if (sz === 'M') {
        return `<div class="nw-split">${svgRing(pct, pct + '%', 'Готово', 78)}<div class="nw-sprint-col"><b class="nw-time-md">${clock}</b><small>${f.endAt ? 'Сеанс активен' : 'Готов к фокусу'}</small>${playBtn}</div></div>`;
      }
      return `<div class="nw-sprint-l">${svgRing(pct, clock, `${pct}% завершено`, 124)}<div class="nw-sprint-actions">${playBtn}${button('open', `${icon('timer')}<span>Открыть Фокус</span>`, 'focus', 'class="nw-ghost-pill"')}</div></div>`;
    }

    case 'paper': {
      const text = list().find((x) => x.id === id)?.memo || '';
      return `<div class="nw-paper-wrap"><textarea data-memo="${esc(id)}" aria-label="Текст листка" placeholder="Запишите мысль прямо здесь…">${esc(text)}</textarea>${sz !== 'S' ? `<span class="nw-paper-foot">${text.length} симв.</span>` : ''}</div>`;
    }

    case 'list': {
      const total = s.tasks.length;
      const done = s.tasks.filter((x) => x.done).length;
      const openTasks = s.tasks.filter((x) => !x.done);
      const pct = total ? Math.round((done / total) * 100) : 0;
      const head =
        sz !== 'S'
          ? `<div class="nw-list-head"><span>Выполнено ${done} из ${total}</span><div class="nw-bar-track"><i style="width:${pct}%"></i></div></div>`
          : '';
      const rows =
        openTasks
          .slice(0, limit)
          .map((x) =>
            button(
              'done',
              `<span class="nw-chk"></span><span class="nw-item-t">${esc(x.title)}</span>${x.priority ? icon('starFill') : ''}`,
              x.id,
              'class="nw-item-row"',
            ),
          )
          .join('') || empty('Добавить дело', 'tasks');
      return `<div class="nw-list-col">${head}${rows}</div>`;
    }

    case 'player': {
      const track = tracks[local.music.track] || { title: 'Тишина', artist: 'KarrentaOS' };
      const playing = Boolean(local.music.playing);
      const eq = `<span class="nw-eq ${playing ? 'playing' : ''}" aria-hidden="true"><i></i><i></i><i></i><i></i></span>`;
      const disc = `<div class="nw-disc ${playing ? 'spinning' : ''}"><span></span></div>`;
      const ctrls = `<div class="nw-transport">${button('music', icon('prev'), 'prev', 'class="nw-tbtn" aria-label="Назад"')}${button('music', icon(playing ? 'pause' : 'play'), playing ? 'pause' : 'play', 'class="nw-tbtn main" aria-label="' + (playing ? 'Пауза' : 'Играть') + '"')}${button('music', icon('next'), 'next', 'class="nw-tbtn" aria-label="Вперёд"')}</div>`;
      if (sz === 'S') {
        return `<div class="nw-player-s"><div class="nw-player-top">${disc}${button('music', icon(playing ? 'pause' : 'play'), playing ? 'pause' : 'play', 'class="nw-tbtn main" aria-label="' + (playing ? 'Пауза' : 'Играть') + '"')}</div><div class="nw-track-meta"><b>${esc(track.title)}</b><small>${esc(track.artist || 'Karrenta')}</small></div></div>`;
      }
      if (sz === 'M') {
        return `<div class="nw-split">${disc}<div class="nw-player-col"><div class="nw-track-meta"><div class="nw-track-row"><b>${esc(track.title)}</b>${eq}</div><small>${esc(track.artist || 'Karrenta')}</small></div>${ctrls}</div></div>`;
      }
      const nextTrack = tracks[(local.music.track + 1) % tracks.length];
      return `<div class="nw-player-l"><div class="nw-player-hero">${disc}<div class="nw-track-meta"><b>${esc(track.title)}</b><small>${esc(track.artist || 'Karrenta')}</small>${eq}</div></div>${ctrls}${nextTrack ? `<div class="nw-badge-line muted">Далее: ${esc(nextTrack.title)}</div>` : ''}</div>`;
    }

    case 'roll': {
      const pictures = s.files.filter((f) => !f.deleted && f.type === 'image' && safeImage(f.src));
      if (!pictures.length) return empty('Открыть Галерею', 'gallery', 'photo');
      const idx = Math.floor(Date.now() / 15000) % pictures.length;
      const f = pictures[idx];
      return `<div class="nw-photo-frame">${button(
        'open',
        `<img src="${esc(f.src)}" alt="${esc(f.name)}"><span class="nw-photo-cap"><b>${esc(f.name)}</b><small>${idx + 1} / ${pictures.length}</small></span>`,
        'gallery',
        'class="nw-photo-btn"',
      )}</div>`;
    }

    case 'dna': {
      const i = (Math.floor(Date.now() / 30000) % 6) + 1;
      const daysCount = age().split(' ')[0];
      const relDate = release.history.find((x) => x.version === i + '.0.0')?.date || '2026';
      if (sz === 'S') {
        return `<div class="nw-dna-s"><b class="nw-big-num">${daysCount}</b><span>дней с 1.0</span><small>${esc(release.label.replace(/\.0$/, ''))}</small></div>`;
      }
      if (sz === 'M') {
        return `<div class="nw-split"><div class="nw-dna-col"><b class="nw-big-num">${daysCount} дн.</b><small>С 28.10.2026</small><span class="nw-badge-line">Поколение ${i}.0</span></div><img class="nw-dna-img" src="${imageUrl(i)}" alt="KarrentaOS ${i}.0"></div>`;
      }
      return `<div class="nw-dna-l"><img class="nw-dna-banner" src="${imageUrl(i)}" alt="KarrentaOS ${i}.0"><div class="nw-dna-foot"><div><b class="nw-big-num">${daysCount} дн.</b><small>Эпоха ${i}.0 · ${esc(relDate)}</small></div>${button('open', `${icon('spark')}<span>Музей</span>`, 'museum', 'class="nw-play-pill"')}</div></div>`;
    }

    case 'memory': {
      const hits = [...d.events, ...d.journal].filter((x) => day(new Date(x.at || x.date)).slice(5) === day().slice(5));
      if (!hits.length) return empty('Записать день', 'journal', 'note');
      return `<div class="nw-list-col">${hits
        .slice(0, limit)
        .map((x) =>
          button(
            'open',
            `${icon(x.at ? 'starFill' : 'note')}<span class="nw-item-t">${esc(x.title)}</span>${x.mood ? `<small class="nw-tag-mini">${esc(x.mood)}</small>` : ''}`,
            x.at ? 'moments' : 'journal',
            'class="nw-item-row"',
          ),
        )
        .join('')}</div>`;
    }

    case 'mail': {
      const upcoming = [...d.capsules].sort((a, b) => a.date - b.date).filter((x) => !x.notified);
      const item = upcoming[0];
      if (!item) return empty('Создать капсулу', 'moments', 'lock');
      const daysLeft = Math.max(0, Math.ceil((item.date - Date.now()) / 86400000));
      if (sz === 'S') {
        return `<div class="nw-dna-s"><b class="nw-big-num">${daysLeft}</b><span>дней до открытия</span><small>${esc(item.title)}</small></div>`;
      }
      return `<div class="nw-mail-body"><div class="nw-mail-hero"><span class="nw-mail-days"><b>${daysLeft}</b><small>дн.</small></span><div class="nw-track-meta"><b>${esc(item.title)}</b><small>${formatDateLocale(new Date(item.date))}</small></div></div>${sz === 'L' && upcoming.length > 1 ? `<div class="nw-list-col">${upcoming.slice(1, 4).map((c) => button('open', `${icon('lock')}<span class="nw-item-t">${esc(c.title)}</span>`, 'moments', 'class="nw-item-row"')).join('')}</div>` : ''}</div>`;
    }

    case 'pinboard': {
      if (!d.shelf.length) return empty('Открыть Полку', 'shelf', 'explorer');
      return `<div class="nw-list-col">${d.shelf
        .slice(0, limit)
        .map((x) => {
          const f = s.files.find((fl) => fl.id === x.file && !fl.deleted);
          const raw = (x.text || f?.name || 'Файл').trim();
          const isColor = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(raw);
          const isUrl = /^https?:\/\//i.test(raw);
          const lead = isColor
            ? `<i class="nw-swatch" style="background:${esc(raw)}"></i>`
            : icon(f ? 'file' : isUrl ? 'globe' : 'clipboard');
          return button('open', `${lead}<span class="nw-item-t">${esc(raw.slice(0, 54))}</span>`, 'shelf', 'class="nw-item-row"');
        })
        .join('')}</div>`;
    }

    case 'launch': {
      if (!d.rules.length) return empty('Создать сценарий', 'automate', 'zap');
      return `<div class="nw-launch-grid">${d.rules
        .slice(0, limit)
        .map((x) =>
          button(
            'rule',
            `<span class="nw-launch-ico">${icon('play')}</span><span class="nw-item-t">${esc(x.name)}</span>${x.time ? `<small class="nw-tag-mini">${esc(x.time)}</small>` : ''}`,
            x.id,
            'class="nw-launch-btn"',
          ),
        )
        .join('')}</div>`;
    }

    case 'recent': {
      const docs = s.files
        .filter((f) => !f.deleted && f.type === 'text')
        .sort((a, b) => (b.updated || 0) - (a.updated || 0));
      const q = sz === 'L' && api.fs?.quota ? api.fs.quota() : null;
      const quotaBar = q
        ? `<div class="nw-list-head"><span>KNFS 2 · ${formatBytes(q.used)} / ${formatBytes(q.limit)}</span><div class="nw-bar-track"><i style="width:${q.percent}%"></i></div></div>`
        : '';
      if (!docs.length) return quotaBar + empty('Открыть Проводник', 'files', 'folder');
      return `<div class="nw-list-col">${quotaBar}${docs
        .slice(0, limit)
        .map((f) =>
          button(
            'file',
            `${icon('file')}<span class="nw-item-t">${esc(f.name)}</span>${f.tags?.length ? `<small class="nw-tag-mini">#${esc(f.tags[0])}</small>` : ''}`,
            f.id,
            'class="nw-item-row"',
          ),
        )
        .join('')}</div>`;
    }
  }
}

function tile(it, style, preview = false) {
  const { type, size, id } = it,
    [title, app, glyph] = catalogue[type],
    design = Object.hasOwn(groups, it.design) ? it.design : api.state.settings.design;
  const headerBtn = button(
    'open',
    `<span class="nw-t-ico">${icon(glyph)}</span><span class="nw-t-txt">${esc(title)}</span>`,
    app,
    'class="nw-title"',
  );
  const content = `<div class="nw-content">${body(type, size, id)}</div>`;
  const layout =
    design === 'mosaic'
      ? `${content}<div class="nw-mos-foot">${headerBtn}</div><i class="nw-cut" aria-hidden="true"></i>`
      : design === 'material'
        ? `<div class="nw-knt-head">${headerBtn}</div>${content}`
        : design === 'heritage'
          ? `<div class="nw-etched">${headerBtn}</div>${content}`
          : `<div class="nw-sky-head">${headerBtn}</div>${content}`;
  return `<article class="nw-tile nw-${type}" data-wid="${esc(id)}" data-group="${esc(design)}" data-size="${esc(size)}" data-tone="${Number(it.tone) || 0}" style="${style}" aria-label="${esc(title)}" ${preview ? 'inert' : edit ? 'tabindex="0"' : ''}>
    <div class="nw-inside" ${edit ? 'inert' : ''}>${layout}</div>
    ${preview ? '' : edit ? `<div class="nw-tools">${button('resize', esc(size), id, 'aria-label="Изменить размер"')}${button('cycle', '◇', id, 'aria-label="Сменить оформление"')}${button('tone', '◐', id, 'aria-label="Цвет"')}${button('remove', '×', id, 'aria-label="Удалить"')}</div>` : button('edit', '···', id, 'class="nw-more" aria-label="Настроить виджет"')}
  </article>`;
}

function place(items, priority) {
  const g = geometry();
  return arrange(items, g.cols, g.rows, priority);
}

function commit(items, priority) {
  const map = place(items, priority);
  if (map.size !== items.length) throw Error('Мало места. Уменьшите виджет или уберите один из добавленных.');
  api.state.widgets.items = items.map((it) => {
    const { x, y } = map.get(it.id);
    return { ...it, x, y };
  });
  api.state.settings.widgets = true;
  api.persist();
  renderWidgetLayer();
}

export const widgetApi = {
  list() {
    ensure();
    return {
      items: list().map(({ id, type, size, x, y }) => ({ id, type, size, x, y, title: catalogue[type]?.[0] })),
      types: Object.entries(catalogue).map(([id, [title]]) => ({ id, title, sizes: Object.keys(sizes) })),
    };
  },
  add(type, size = 'S', design = 'auto') {
    type = old[type] || type;
    if (!valid(type) || !Object.hasOwn(sizes, size)) throw Error('Проверьте виджет и размер');
    layer.hidden = false;
    const it = { ...make(type, size), tone, design };
    commit([...list(), it]);
    return list().at(-1);
  },
  update(id, patch = {}) {
    const it = list().find((x) => x.id === id);
    if (!it) throw Error('Виджет не найден');
    const next = { ...it };
    for (const key of ['x', 'y', 'tone'])
      if (Number.isFinite(patch[key])) next[key] = Math.max(0, Math.round(patch[key]));
    if (Object.hasOwn(sizes, patch.size)) next.size = patch.size;
    commit(
      list().map((x) => (x === it ? next : x)),
      id,
    );
    return list().find((x) => x.id === id);
  },
  remove(id) {
    api.state.widgets.items = list().filter((x) => x.id !== id);
    api.persist();
    renderWidgetLayer();
    return { id, removed: true };
  },
};

export function scheduleWidgets() {
  if (!api || raf) return;
  raf = requestAnimationFrame(() => {
    raf = 0;
    renderWidgetLayer();
  });
}

export function renderWidgetLayer() {
  if (!layer || drag || (layer.contains(document.activeElement) && document.activeElement.matches('textarea')))
    return;
  ensure();
  layer.hidden = !edit && api.state.settings.widgets === false;
  if (layer.hidden) return;
  const { step, gap } = geometry(),
    map = place(list());
  layer.innerHTML =
    list()
      .map((it) => {
        const p = map.get(it.id);
        if (!p || !valid(it.type)) return '';
        return tile(
          it,
          `right:${p.x * step}px;top:${p.y * step}px;width:${p.w * step - gap}px;height:${p.h * step - gap}px`,
        );
      })
      .join('') +
    (edit
      ? `<div class="nw-controls">${button('gallery', '+ Виджет')}${button('reset', 'Сбросить')}${button('finish', 'Готово')}</div>`
      : '');
}

function editing(value) {
  if (value && !edit) minimizeOthers(null);
  edit = value;
  document.getElementById('desktop').classList.toggle('nw-edit', value);
  if (value) api.state.settings.widgets = true;
  renderWidgetLayer();
}

function gallery() {
  if (dialog?.open) return;
  group = api.state.settings.design;
  tone = 0;
  dialog = document.createElement('dialog');
  dialog.className = 'nw-modal an';
  dialog.setAttribute('closedby', 'any');
  dialog.setAttribute('aria-labelledby', 'nw-gallery-title');
  dialog.innerHTML = `<div class="an-line"><div class="an-flex"><h1 id="nw-gallery-title">Виджеты</h1><span class="an-chip tone-accent">14 видов · 3 стиля</span></div>${button('close', 'Закрыть', '', 'class="an-btn"')}</div>
  <nav class="nw-groups" aria-label="Группы оформления">${Object.entries(groups)
    .filter(([id]) => id !== 'heritage')
    .map(([id, title]) => button('group', `<i class="nw-sample"></i><span>${title}</span>`, id))
    .join('')}</nav>
  <div class="nw-browser"><div class="nw-catalog"><input type="search" placeholder="Найти виджет…" aria-label="Найти виджет">
  ${Object.entries(catalogue)
    .map(([k, [title, , glyph]]) => button('choose', icon(glyph) + '<span>' + title + '</span>', k))
    .join('')}</div>
  <div class="nw-detail"></div></div>`;
  document.getElementById('desktop').append(dialog);
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const outside = (ev) => {
      const r = dialog.getBoundingClientRect();
      return ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
    };
    let pressed = false;
    dialog.addEventListener('pointerdown', (ev) => {
      pressed = outside(ev);
    });
    dialog.addEventListener('pointerup', (ev) => {
      if (pressed && outside(ev)) dialog.close();
    });
  }
  dialog.onclose = () => {
    dialog.remove();
    dialog = null;
  };
  dialog.querySelector('input').oninput = (e) => {
    const q = e.target.value.toLowerCase();
    dialog
      .querySelectorAll('[data-nw=choose]')
      .forEach((b) => (b.hidden = !catalogue[b.dataset.key].join(' ').toLowerCase().includes(q)));
  };
  preview();
  dialog.showModal();
}

const SIZE_LABELS = { S: 'S · 1×1', M: 'M · 2×1', L: 'L · 2×2' };

function preview() {
  dialog.dataset.group = group;
  dialog
    .querySelectorAll('[data-nw=group]')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.key === group)));
  const [title, , , desc] = catalogue[chosen],
    [w, h] = sizes[size];
  dialog
    .querySelectorAll('[data-nw=choose]')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.key === chosen)));
  dialog.querySelector('.nw-detail').innerHTML =
    `<div class="nw-stage">${tile({ id: 'demo', type: chosen, size, tone, design: group }, `width:${w * 172 - 12}px;height:${h * 172 - 12}px`, true)}</div>
  <div class="nw-detail-meta"><h2>${esc(title)}</h2><p class="an-sub">${esc(desc)}</p></div>
  <div class="an-flex">${Object.keys(sizes)
    .map((k) => button('size', SIZE_LABELS[k], k, `class="an-btn" aria-pressed="${k === size}"`))
    .join('')}${button('palette', `◐ Тон ${tone + 1}/4`, '', 'class="an-btn"')}${button('add', '+ На рабочий стол', '', 'class="an-btn an-btn-primary"')}</div>
  <output role="status"></output>`;
}

async function handle(a, k) {
  const it = list().find((i) => i.id === k),
    s = api.state;
  switch (a) {
    case 'gallery':
      closeOverlay();
      gallery();
      break;
    case 'edit':
      closeOverlay();
      editing(true);
      break;
    case 'finish':
      editing(false);
      api.persist();
      break;
    case 'close':
      dialog?.close();
      break;
    case 'group':
      group = k;
      tone = 0;
      preview();
      break;
    case 'choose':
      chosen = k;
      preview();
      break;
    case 'size':
      size = k;
      preview();
      break;
    case 'palette':
      tone = (tone + 1) % 4;
      preview();
      break;
    case 'add':
      widgetApi.add(chosen, size, group);
      dialog?.close();
      editing(true);
      break;
    case 'reset':
      if (confirm(translateText('Вернуть исходные виджеты? Текущие листки будут удалены.'))) {
        delete s.widgets;
        ensure();
        s.settings.widgets = true;
        api.persist();
        renderWidgetLayer();
      }
      break;
    case 'cycle': {
      const names = Object.keys(groups).filter((id) => id !== 'heritage');
      it.design = names[(names.indexOf(it.design || s.settings.design) + 1) % names.length];
      api.persist();
      renderWidgetLayer();
      break;
    }
    case 'resize':
      widgetApi.update(k, { size: { S: 'M', M: 'L', L: 'S' }[it.size] });
      break;
    case 'tone':
      widgetApi.update(k, { tone: (it.tone + 1) % 4 });
      break;
    case 'remove':
      if (!it.memo || confirm(translateText('Удалить листок вместе с текстом?'))) widgetApi.remove(k);
      break;
    case 'open':
      api.open(k, k === 'settings' ? { section: 'telemetry' } : {});
      break;
    case 'file':
      api.open('notes', { noteId: api.fs.ensureNote(k).id });
      break;
    case 'rule':
      (await import('../anniversary/spaces.js')).runRule(s.anniversary.rules.find((x) => x.id === k));
      break;
    case 'music':
      await api.music.control(k);
      renderWidgetLayer();
      break;
    case 'done': {
      const t = s.tasks.find((t) => t.id === k);
      if (t) {
        t.done = true;
        api.persist();
        api.refresh('tasks');
        renderWidgetLayer();
      }
      break;
    }
    case 'focus': {
      const f = s.focus;
      f.remaining = focusRemaining(f) || f.duration;
      f.endAt = f.endAt ? null : Date.now() + 1000 * f.remaining;
      api.persist();
      api.refresh('focus');
      renderWidgetLayer();
      break;
    }
  }
}

export function initWidgets(value) {
  api = value;
  layer = document.getElementById('desktop-widgets');
  ensure();
  const fail = (e) => {
    if (dialog?.open) dialog.querySelector('output').textContent = e.message;
    else api.toast(e.message);
  };
  document.addEventListener('click', (e) => {
    if (!(e.target instanceof Element)) return;
    const b = e.target.closest('[data-nw],[data-w-action]');
    if (!b) return;
    handle(b.dataset.nw || b.dataset.wAction, b.dataset.key).catch(fail);
  });
  document.addEventListener('an-widgets', gallery);
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.altKey && e.code === 'KeyW' && !document.querySelector('.lock-screen')) {
      e.preventDefault();
      gallery();
    }
    if (!edit || dialog?.open) return;
    if (e.key === 'Escape') editing(false);
    if (!(e.target instanceof Element)) return;
    const el = e.target.closest('[data-wid]'),
      step = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [1, 0], ArrowRight: [-1, 0] }[e.key];
    if (!step || !el) return;
    e.preventDefault();
    const id = el.dataset.wid,
      it = list().find((x) => x.id === id);
    try {
      widgetApi.update(id, { x: it.x + step[0], y: it.y + step[1] });
      layer.querySelector(`[data-wid="${CSS.escape(id)}"]`)?.focus();
    } catch (ex) {
      fail(ex);
    }
  });
  layer.oninput = (e) => {
    const item = list().find((x) => x.id === e.target.dataset.memo);
    if (item) {
      item.memo = e.target.value;
      const foot = e.target.parentElement?.querySelector('.nw-paper-foot');
      if (foot) foot.textContent = item.memo.length + ' симв.';
      api.persist();
    }
  };
  layer.oncontextmenu = (e) => {
    e.preventDefault();
    e.stopPropagation();
    editing(true);
  };
  layer.onpointerdown = (e) => {
    const el = e.target.closest('[data-wid]');
    if (!el || e.target.closest('button,textarea') || e.button !== 0) return;
    if (!edit) {
      const t = setTimeout(() => editing(true), 480);
      addEventListener('pointerup', () => clearTimeout(t), { once: true });
      return;
    }
    const id = el.dataset.wid,
      start = point(e),
      it = list().find((x) => x.id === id),
      { step } = geometry();
    drag = true;
    let frame = 0,
      last = null;
    el.style.willChange = 'transform';
    el.setPointerCapture(e.pointerId);
    el.onpointermove = (m) => {
      last = m;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (!last) return;
        const p = point(last);
        el.style.transform = `translate3d(${Math.round(p.x - start.x)}px, ${Math.round(p.y - start.y)}px, 0)`;
      });
    };
    el.onpointerup = (m) => {
      cancelAnimationFrame(frame);
      drag = false;
      el.style.willChange = '';
      el.style.transform = '';
      const p = point(m);
      try {
        widgetApi.update(id, {
          x: it.x + Math.round((start.x - p.x) / step),
          y: it.y + Math.round((p.y - start.y) / step),
        });
      } catch (ex) {
        fail(ex);
        renderWidgetLayer();
      }
    };
    el.onpointercancel = () => {
      cancelAnimationFrame(frame);
      drag = false;
      el.style.willChange = '';
      el.style.transform = '';
      renderWidgetLayer();
    };
  };
  new ResizeObserver(scheduleWidgets).observe(layer);
  setInterval(() => {
    if (edit || layer.hidden || document.hidden) return;
    for (const el of layer.querySelectorAll(
      '.nw-sprint,.nw-dial,.nw-pulse,.nw-roll,.nw-player,.nw-dna,.nw-mail,.nw-agenda',
    )) {
      if (el.contains(document.activeElement)) continue;
      const it = list().find((x) => x.id === el.dataset.wid);
      if (!it) continue;
      const pane = el.querySelector('.nw-content'),
        html = body(it.type, it.size, it.id);
      if (pane && pane.dataset.stamp !== html && it.type !== 'roll') {
        pane.innerHTML = html;
        pane.dataset.stamp = html;
      } else if (pane && it.type === 'roll' && Math.floor(Date.now() / 15000) !== Number(pane.dataset.rollTick)) {
        pane.innerHTML = html;
        pane.dataset.rollTick = String(Math.floor(Date.now() / 15000));
      }
    }
  }, 1000);
  renderWidgetLayer();
}
