// KarrentaOS 6.0 — «О системе» для «Мозаики» (mos-about) и «Контура» (knt-about).
// Содержит общий кэшированный неблокирующий запрос /system/info к локальному Rust-серверу.
import { release } from '../core/release.js';
import { icon, esc } from '../ui/icons.js';
import { brandLogo } from '../ui/brand.js';
import { formatDateLocale } from '../core/i18n.js';

const FEATURES = [
  { ico:'language',tone:'blue',title:'6 языков системы',text:'Русский, English, Беларуская, Українська, Español и Татарча — мгновенный перевод всей ОС, дат и приложений.' },
  { ico:'sliders',tone:'purple',title:'Стабильная шапка Настроек',text:'Единая высота без скачков прокрутки, чёткий контраст во всех 4 оформлениях и сохранение состояния при обновлении.' },
  { ico:'zap',tone:'amber',title:'Плавные обои с орбитами',text:'Растеризация SVG-орбит в текстуру и изолированный GPU-слой: стабильные 60 FPS без пересчёта стилей.' },
  { ico:'data',tone:'teal',title:'KNFS 2',text:'Индексированное дерево, теги, 5 цветовых меток, ссылки, история версий файлов, квота 10 МБ и fsck.' },
];

const DESIGN_LABELS = { mosaic: 'Мозаика', material: 'Контур', astrasky: 'AstraSky', heritage: 'Heritage' };

// ——— Общий кэш телеметрии /system/info ———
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
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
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
  const usedMb = info.ram_used_mb ?? info.memory_used_mb;
  const totalMb = info.ram_total_mb ?? info.memory_total_mb;
  if (Number.isFinite(Number(usedMb)) && Number.isFinite(Number(totalMb))) {
    return `${Math.round(Number(usedMb))} / ${Math.round(Number(totalMb))} МБ`;
  }
  const bytes = info.memory_bytes ?? info.rss_bytes ?? info.memory?.rss;
  if (Number.isFinite(Number(bytes))) return formatBytesHuman(bytes);
  if (typeof info.ram === 'string' && info.ram.trim()) return info.ram.trim();
  if (typeof info.memory === 'string' && info.memory.trim()) return info.memory.trim();
  return '';
}

function formatCpu(info) {
  const pct = info.cpuUsagePct ?? info.cpu_percent ?? info.cpu_usage ?? (typeof info.cpu === 'number' ? info.cpu : undefined);
  const cores = info.cpuCores ?? info.cpu_count ?? info.cores ?? info.cpus;
  const threads = info.cpuThreads ?? info.cpu_threads ?? (Array.isArray(info.perCorePct) ? info.perCorePct.length : undefined);
  const parts = [];
  if (Number.isFinite(Number(pct))) parts.push(`${Number(pct).toFixed(Number(pct) < 10 ? 1 : 0)}%`);
  if (Number.isFinite(Number(cores)) && Number(cores) > 0) {
    if (Number.isFinite(Number(threads)) && Number(threads) > Number(cores)) {
      parts.push(`${Math.round(Number(cores))} яд. / ${Math.round(Number(threads))} пот.`);
    } else {
      parts.push(`${Math.round(Number(cores))} яд.`);
    }
  } else if (Number.isFinite(Number(threads)) && Number(threads) > 0) {
    parts.push(`${Math.round(Number(threads))} пот.`);
  }
  if (!parts.length && typeof info.cpuBrand === 'string' && info.cpuBrand.trim()) parts.push(info.cpuBrand.trim());
  if (!parts.length && typeof info.cpu === 'string' && info.cpu.trim()) parts.push(info.cpu.trim());
  return parts.join(' · ');
}

export function formatSystemTelemetry(info) {
  if (!info || typeof info !== 'object') return null;
  const rawEngine = String(info.engine || info.runtime || info.server || (info.rust === false ? 'Node.js' : 'Rust')).trim() || 'Rust';
  const engine = rawEngine.toLowerCase() === 'rust' ? 'Rust' : rawEngine;
  const cpu = formatCpu(info);
  const ram = formatRam(info);
  const upRaw = info.uptimeSeconds ?? info.uptime_secs ?? info.uptime_seconds ?? info.uptime;
  const uptime = typeof upRaw === 'string' && upRaw.trim() && !/^\d+(\.\d+)?$/.test(upRaw.trim())
    ? upRaw.trim()
    : formatUptime(upRaw);
  const os = [info.os || info.platform, info.arch].filter(Boolean).join(' ');
  const rss = Number.isFinite(Number(info.serverRssBytes)) && Number(info.serverRssBytes) > 0
    ? formatBytesHuman(info.serverRssBytes)
    : '';
  const items = [
    ['Ядро', engine],
    cpu && ['CPU', cpu],
    ram && ['RAM', ram],
    rss && ['RSS', rss],
    uptime && ['Uptime', uptime],
    os && ['ОС', os],
  ].filter(Boolean);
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

function renderMosaicAbout(designName, date, telemetry) {
  const specs = [
    ['Версия', release.version],
    ['Сборка', release.build],
    ['Канал', release.channel],
    ['Оформление', designName],
    ['Выпуск', date],
    ['Данные', 'KNFS 2 · локально'],
  ];
  const featureTiles = FEATURES.map((f, i) => `
    <article class="mos-about-tile tone-${f.tone}" style="--i:${i}">
      <span class="mos-about-tile-ico" aria-hidden="true">${icon(f.ico)}</span>
      <div class="mos-about-tile-copy">
        <h2>${esc(f.title)}</h2>
        <p>${esc(f.text)}</p>
      </div>
    </article>`).join('');

  return `<div class="mos-about">
    <header class="mos-about-hero">
      <div class="mos-about-mark" aria-hidden="true">${brandLogo(52, 'color')}</div>
      <div class="mos-about-hero-copy">
        <div class="mos-about-kicker">
          <span>${esc(release.codename)}</span>
          ${release.channel ? `<em class="mos-about-channel">${esc(release.channel)}</em>` : ''}
        </div>
        <h1>KarrentaOS <span>${esc(release.label.replace(/\.0$/,''))}</span></h1>
        <p>Выпуск от ${esc(date)} · 6 языков, 4 оформления, Музей и Студия кода на Rust</p>
      </div>
    </header>
    ${telemetry ? `<section class="mos-about-telemetry" aria-label="Состояние локального сервера">
      <span class="mos-about-live-dot" aria-hidden="true"></span>
      <div class="mos-about-telemetry-text">
        <b>Локальный сервер</b>
        <span>${esc(telemetry.summary)}</span>
      </div>
      <div class="mos-about-telemetry-cells">
        ${telemetry.items.slice(0, 4).map(([k, v]) => `<div><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join('')}
      </div>
    </section>` : ''}
    <section class="mos-about-features" aria-label="Что нового">${featureTiles}</section>
    <section class="mos-about-specs" aria-label="Характеристики системы">
      <div class="mos-about-spec-grid">
        ${specs.map(([k, v]) => `<div class="mos-about-spec"><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join('')}
      </div>
    </section>
    <section class="mos-about-actions" aria-label="Быстрый переход">
      <button class="mos-about-cta tone-amber" data-action="open-whats-new">${icon('spark')}<span>Обзор 6.2</span></button>
      <button class="mos-about-cta tone-blue" data-open="files">${icon('explorer')}<span>Проводник</span></button>
      <button class="mos-about-cta tone-teal" data-open="settings" data-settings-section="telemetry">${icon('waveform')}<span>Телеметрия</span></button>
      <button class="mos-about-cta tone-purple" data-open="settings" data-settings-section="shellTheme">${icon('palette')}<span>Оформление</span></button>
    </section>
    <footer class="mos-about-foot">
      <span>© 2026 Karrenta · Выдуманная операционная система в вашем браузере</span>
      <span>Значки Проводника — <a href="https://thesvg.org/" target="_blank" rel="noopener">thesvg</a>, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a></span>
    </footer>
  </div>`;
}

function renderKonturAbout(designName, date, telemetry) {
  const specs = [
    ['Версия', release.label],
    ['Кодовое имя', release.codename],
    ['Сборка', release.build],
    ['Оформление', designName],
    ['Выпуск', date],
    ['Хранение', 'KNFS 2, на этом устройстве'],
  ];
  const featureCards = FEATURES.map((f, i) => `
    <article class="knt-about-card" style="--i:${i}">
      <span class="knt-about-ico" aria-hidden="true">${icon(f.ico)}</span>
      <h2>${esc(f.title)}</h2>
      <p>${esc(f.text)}</p>
    </article>`).join('');

  return `<div class="knt-about">
    <header class="knt-about-hero">
      <span class="knt-about-mark" aria-hidden="true">${brandLogo(56, 'color')}</span>
      <div class="knt-about-hero-copy">
        <span class="knt-about-chip">${esc(release.codename)} · ${esc(release.label)}</span>
        <h1>KarrentaOS</h1>
        <p>Выпуск от ${esc(date)}. 6 языков системы, обновлённая шапка Настроек и 60 FPS для обоев с орбитами.</p>
      </div>
    </header>
    ${telemetry ? `<section class="knt-about-telemetry" aria-label="Телеметрия ядра">
      <span class="knt-about-telemetry-ico" aria-hidden="true">${icon('waveform')}</span>
      <div>
        <b>Нативный движок</b>
        <span>${esc(telemetry.summary)}</span>
      </div>
    </section>` : ''}
    <section class="knt-about-grid" aria-label="Что нового">${featureCards}</section>
    <section class="knt-about-spec-card" aria-label="Характеристики системы">
      <h2>О системе</h2>
      <dl>
        ${specs.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}
      </dl>
    </section>
    <footer class="knt-about-foot">
      <div class="knt-about-ctas">
        <button class="knt-about-pill is-primary" data-action="open-whats-new">${icon('spark')}<span>Обзор 6.2</span></button>
        <button class="knt-about-pill is-tonal" data-open="settings" data-settings-section="shellTheme">${icon('palette')}<span>Мозаика и Контур</span></button>
        <button class="knt-about-pill is-tonal" data-open="settings" data-settings-section="telemetry">${icon('waveform')}<span>Телеметрия</span></button>
        <button class="knt-about-pill is-outlined" data-open="files">${icon('explorer')}<span>Проводник</span></button>
      </div>
      <div class="knt-about-legal">
        <small>© 2026 Karrenta · Выдуманная операционная система в вашем браузере</small>
        <small>Значки Проводника — <a href="https://thesvg.org/" target="_blank" rel="noopener">thesvg</a>, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a></small>
      </div>
    </footer>
  </div>`;
}

export function renderAboutModern(design, { api, designName } = {}) {
  ensureSystemInfo('about', api);
  const label = designName || DESIGN_LABELS[design] || DESIGN_LABELS[api?.state?.settings?.design] || 'Мозаика';
  const date = formatReleaseDate(api?.state?.settings?.language);
  const telemetry = formatSystemTelemetry(getSystemInfo());
  return design === 'material'
    ? renderKonturAbout(label, date, telemetry)
    : renderMosaicAbout(label, date, telemetry);
}
