// KarrentaOS 7.8 «How Welcome is Your Love» — «О системе» (Мозаика 7.8).
import { release } from '../core/release.js';
import { icon, esc } from '../ui/icons.js';
import { brandLogo } from '../ui/brand.js';
import { formatDateLocale } from '../core/i18n.js';
import { getSoulPhrase, getSoulState, frogBadgeHtml } from '../core/soul.js';

const FEATURES = [
  { ico: 'heart', tone: 'red', title: 'How Welcome is Your Love', text: 'Больше души в каждом приложении: живые фразы, тёплые мелочи и бережное настроение 7.8.' },
  { ico: 'zap', tone: 'ink', title: 'Меньше JS — больше Rust', text: 'Словари i18n переведены в JSON (−1,7 МБ JS), а движок души и фразы работают нативно в Rust.' },
  { ico: 'sparkles', tone: 'red', title: 'Лягушка-мастер', text: 'Наш SVG-талисман с гаечным ключом живёт на рабочем столе, в приложениях, обоях и Галерее.' },
  { ico: 'grid', tone: 'ink', title: 'Мозаика 7.8', text: 'Строгие 0 px углы, 4 собственных шрифта Karrenta, 11 языков и автономный KarrentaOS.exe.' },
];

const sysCache = { state: 'idle', data: null, waiters: new Set() };

export function getSystemInfo() {
  return sysCache.data;
}

export function ensureSystemInfo(refreshTarget, apiObj) {
  if (sysCache.state === 'ready' || sysCache.state === 'unavailable') return;
  if (typeof window !== 'object' || typeof fetch !== 'function') return;
  if (typeof location !== 'object' || !/^https?:/.test(location?.protocol || '')) return;
  if (refreshTarget && typeof apiObj?.refresh === 'function') {
    sysCache.waiters.add([refreshTarget, apiObj.refresh]);
  }
  if (sysCache.state === 'pending') return;
  sysCache.state = 'pending';
  fetch('/system/info', { cache: 'no-store' })
    .then(res => (res && res.ok ? res.json() : null))
    .then(json => {
      if (json && typeof json === 'object' && !Array.isArray(json)) {
        sysCache.data = json;
        sysCache.state = 'ready';
        const callbacks = [...sysCache.waiters];
        sysCache.waiters.clear();
        for (const [target, refresh] of callbacks) {
          try { refresh(target); } catch {}
        }
      } else {
        sysCache.state = 'unavailable';
        sysCache.waiters.clear();
      }
    })
    .catch(() => {
      sysCache.state = 'unavailable';
      sysCache.waiters.clear();
    });
}

function formatUptime(rawSeconds) {
  const s = Math.max(0, Math.floor(Number(rawSeconds)));
  if (!Number.isFinite(s)) return '';
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  if (d > 0) return `${d} д ${h} ч`;
  if (h > 0) return `${h} ч ${m} мин`;
  if (m > 0) return `${m} мин ${sec} с`;
  return `${sec} с`;
}

function formatBytesHuman(bytes) {
  const b = Number(bytes);
  if (!Number.isFinite(b) || b < 0) return '';
  const gb = b / (1024 ** 3);
  if (gb >= 1) return `${gb.toFixed(gb >= 10 ? 0 : 1)} ГБ`;
  const mb = b / (1024 ** 2);
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} МБ`;
}

function formatRam(info) {
  if (Number.isFinite(Number(info.usedMemory)) && Number.isFinite(Number(info.totalMemory)) && Number(info.totalMemory) > 0) {
    return `${formatBytesHuman(info.usedMemory)} / ${formatBytesHuman(info.totalMemory)}`;
  }
  const mb = info.ram_mb ?? info.memory_mb ?? info.rss_mb ?? info.memory_rss_mb ?? info.memory?.rss_mb;
  if (Number.isFinite(Number(mb))) return `${Number(mb) < 10 ? Number(mb).toFixed(1) : Math.round(Number(mb))} МБ`;
  const bytes = info.memory_bytes ?? info.rss_bytes ?? info.memory?.rss;
  if (Number.isFinite(Number(bytes))) return formatBytesHuman(bytes);
  return '';
}

function formatCpu(info) {
  const pct = info.cpuUsagePct ?? info.cpu_percent ?? info.cpu_usage ?? (typeof info.cpu === 'number' ? info.cpu : undefined);
  const cores = info.cpuCores ?? info.cpu_count ?? info.cores ?? info.cpus;
  const threads = info.cpuThreads ?? info.cpu_threads ?? (Array.isArray(info.perCorePct) ? info.perCorePct.length : undefined);
  const parts = [];
  if (Number.isFinite(Number(pct))) parts.push(`${Number(pct).toFixed(Number(pct) < 10 ? 1 : 0)}%`);
  if (Number.isFinite(Number(cores)) && Number(cores) > 0) {
    if (Number.isFinite(Number(threads)) && Number(threads) > Number(cores)) parts.push(`${Math.round(Number(cores))} яд. / ${Math.round(Number(threads))} пот.`);
    else parts.push(`${Math.round(Number(cores))} яд.`);
  }
  return parts.join(' · ');
}

export function formatSystemTelemetry(info) {
  if (!info || typeof info !== 'object') return null;
  const rawEngine = String(info.engine || info.runtime || info.server || (info.rust === false ? 'Node.js' : 'Rust')).trim() || 'Rust';
  const engine = rawEngine.toLowerCase() === 'rust' ? 'Rust' : rawEngine;
  const cpu = formatCpu(info);
  const ram = formatRam(info);
  const upRaw = info.uptimeSeconds ?? info.uptime_secs ?? info.uptime_seconds ?? info.uptime;
  const uptime = typeof upRaw === 'string' && upRaw.trim() && !/^\d+(\.\d+)?$/.test(upRaw.trim()) ? upRaw.trim() : formatUptime(upRaw);
  const os = [info.os || info.platform, info.arch].filter(Boolean).join(' ');
  const rss = Number.isFinite(Number(info.serverRssBytes)) && Number(info.serverRssBytes) > 0 ? formatBytesHuman(info.serverRssBytes) : '';
  const items = [['Ядро', engine], cpu && ['CPU', cpu], ram && ['RAM', ram], rss && ['RSS', rss], uptime && ['Uptime', uptime], os && ['ОС', os]].filter(Boolean);
  if (!items.length) return null;
  const summary = [engine, cpu && `CPU ${cpu}`, ram && `RAM ${ram}`, uptime && `Uptime ${uptime}`].filter(Boolean).join(' · ');
  return { engine, cpu, ram, uptime, os, items, summary };
}

function formatReleaseDate(lang) {
  try {
    return formatDateLocale(new Date(release.releasedAt + 'T12:00:00'), { day: 'numeric', month: 'long', year: 'numeric' }, lang);
  } catch {
    return release.releasedAt;
  }
}

export function renderAboutModern(_design, { api } = {}) {
  ensureSystemInfo('about', api);
  const date = formatReleaseDate(api?.state?.settings?.language);
  const telemetry = formatSystemTelemetry(getSystemInfo());
  const specs = [
    ['Версия', release.version],
    ['Сборка', release.build],
    ['Канал', release.channel],
    ['Студия', 'Karrenta Nova Studios'],
    ['Город', 'Минск'],
    ['Оформление', 'Мозаика 7.8'],
    ['Шрифты', 'Karrenta Sans / Radius / Display / Mono'],
    ['Выпуск', date],
    ['Данные', 'KNFS 2 + Rust Soul'],
  ];
  const soul = getSoulState();
  const aboutPhrase = getSoulPhrase('about');
  const featureTiles = FEATURES.map((f, i) => `
    <article class="mos-about-tile tone-${f.tone}" style="--i:${i}">
      <span class="mos-about-tile-ico" aria-hidden="true">${icon(f.ico)}</span>
      <div class="mos-about-tile-copy">
        <b>${esc(f.title)}</b>
        <small>${esc(f.text)}</small>
      </div>
    </article>`).join('');
  const telemetryBlock = telemetry ? `
    <section class="mos-about-telemetry" aria-label="Сервер и система">
      <div class="mos-about-sec-head"><span class="mos-about-live-dot" aria-hidden="true"></span><h2>СЕРВЕР И ТЕЛЕМЕТРИЯ</h2><span>${esc(telemetry.engine)}</span></div>
      <div class="mos-about-tel-grid">
        ${telemetry.items.map(([k, v]) => `<div class="mos-about-tel-cell"><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join('')}
      </div>
    </section>` : '';

  return `<div class="mos-about">
    <figure class="mos-about-banner">
      <img src="./assets/banner-7.8.svg" alt="KarrentaOS 7.8 — How Welcome is Your Love" decoding="async">
    </figure>
    <header class="mos-about-hero">
      <div class="mos-about-brand">
        <span class="mos-about-mark" aria-hidden="true">${brandLogo(56, 'color')}</span>
        <div class="mos-about-title">
          <span class="mos-about-kicker">KARRENTAOS · ${esc(release.codename.toUpperCase())}</span>
          <h1>KarrentaOS <em>${esc(release.label)}</em></h1>
          <p>Эту псевдо-ОС разрабатывает небольшая команда разработчиков из Минска.</p>
        </div>
      </div>
      <div class="mos-about-cta">
        <button class="mos-btn mos-btn-primary" data-action="open-fonts">${icon('type')}Шрифты 7.0</button>
        <button class="mos-btn" data-open="files">${icon('explorer')}Проводник</button>
        <button class="mos-btn" data-open="settings">${icon('settings')}Настройки</button>
      </div>
    </header>
    <section class="mos-about-soul" aria-label="Душа системы">
      ${frogBadgeHtml('kos-frog-about', 'Лягушка-мастер')}
      <div class="mos-about-soul-copy">
        <span class="mos-about-kicker">ДУША 7.8 · ЛЯГУШКА-МАСТЕР</span>
        <p class="kos-soul-line" data-soul-cycle="about" title="Нажмите для новой тёплой фразы">${esc(aboutPhrase)}</p>
      </div>
      <button type="button" class="mos-btn mos-btn-primary mos-love-btn" data-soul-love="1">${icon('heart')}<span>Послать тепло</span><b data-soul-love-count>${soul.loveTotal}</b></button>
    </section>
    <section class="mos-about-features" aria-label="Что нового">${featureTiles}</section>
    ${telemetryBlock}
    <section class="mos-about-specs" aria-label="Характеристики">
      <div class="mos-about-sec-head"><h2>ХАРАКТЕРИСТИКИ</h2><span>KNFS 2</span></div>
      <dl class="mos-about-dl">${specs.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
    </section>
    <footer class="mos-about-foot">
      <span>KarrentaOS ${esc(release.label)} · Karrenta Nova Studios · Небольшая команда разработчиков из Минска</span>
    </footer>
  </div>`;
}
