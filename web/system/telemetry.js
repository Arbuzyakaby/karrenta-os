// KarrentaOS 6.0 — Клиентский сборщик телеметрии (FPS, JS Heap, ошибки, KNFS + Rust SSE/Poll).
// Безопасен для импорта в Node/SSR: все обращения к браузерным API защищены проверками.
import { esc } from '../ui/icons.js';
import { localeTag } from '../core/i18n.js';

const HISTORY_CAP = 60;
const EVENTS_CAP = 60;

const emptySubsystems = () => ({
  staticAssets: 0,
  bridge: 0,
  agent: 0,
  system: 0,
  calc: 0,
  workspace: 0,
  browser: 0,
  ide: 0,
});

const emptyServer = () => ({
  connected: false,
  mode: 'client',
  engine: null,
  version: null,
  uptimeSeconds: 0,
  pid: null,
  port: null,
  os: '',
  kernel: '',
  host: '',
  cpuBrand: '',
  cpuCores: 0,
  cpuThreads: 0,
  current: null,
  history: [],
  http: {
    total: 0,
    errors: 0,
    rps: 0,
    avgLatencyMs: 0,
    bySubsystem: emptySubsystems(),
  },
  storage: {
    sharedFiles: 0,
    sharedBytes: 0,
    removableDrives: 0,
    snapshotsCount: 0,
  },
  events: [],
});

const store = {
  initialized: false,
  api: null,
  paused: false,
  fps: 0,
  frameMs: 0,
  errors: 0,
  clientHistory: [],
  localEvents: [],
  server: emptyServer(),
  listeners: new Set(),
  rafId: null,
  rafLastTs: 0,
  rafFrames: 0,
  rafAccumMs: 0,
  sse: null,
  sseRetryTimer: null,
  sseRetryDelay: 2000,
  pollTimer: null,
  vitalsTimer: null,
  probeInFlight: false,
  serverUnavailable: false,
  lastProbeAt: 0,
  lastSampleTs: 0,
};

const isBrowser = () => typeof window === 'object' && typeof document === 'object';
const isHttp = () => typeof location === 'object' && /^https?:/.test(location?.protocol || '');

function isEnabled(api) {
  const s = (api || store.api)?.state?.settings;
  return s?.telemetryEnabled !== false;
}

function getIntervalMs(api) {
  const raw = Number((api || store.api)?.state?.settings?.telemetryInterval);
  if (Number.isFinite(raw) && raw >= 500 && raw <= 10000) return Math.round(raw);
  return 1000;
}

function getHeapMb() {
  try {
    const mem = typeof performance === 'object' ? performance?.memory : null;
    if (!mem || !Number.isFinite(mem.usedJSHeapSize)) return { used: 0, limit: 0, usedMb: 0 };
    const used = mem.usedJSHeapSize;
    const limit = Number.isFinite(mem.jsHeapSizeLimit) ? mem.jsHeapSizeLimit : 0;
    return { used, limit, usedMb: Math.round((used / (1024 * 1024)) * 10) / 10 };
  } catch {
    return { used: 0, limit: 0, usedMb: 0 };
  }
}

function fileSizeOf(f) {
  if (!f || f.deleted) return 0;
  if (typeof f.size === 'number' && Number.isFinite(f.size)) return Math.max(0, f.size);
  if (typeof f.content === 'string') return f.content.length;
  if (typeof f.src === 'string' && f.src.startsWith('data:')) return Math.floor(f.src.length * 0.75);
  return 0;
}

function notify() {
  for (const fn of store.listeners) {
    try { fn(store); } catch {}
  }
}

export function formatBytes(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return '0 Б';
  if (n >= 1024 ** 3) return `${(n / (1024 ** 3)).toFixed(n >= 10 * 1024 ** 3 ? 1 : 2)} ГБ`;
  if (n >= 1024 ** 2) return `${(n / (1024 ** 2)).toFixed(n >= 100 * 1024 ** 2 ? 0 : 1)} МБ`;
  if (n >= 1024) return `${(n / 1024).toFixed(n >= 100 * 1024 ? 0 : 1)} КБ`;
  return `${Math.round(n)} Б`;
}

function ruPlural(n, one, few, many) {
  const abs = Math.abs(Math.trunc(Number(n) || 0));
  const m100 = abs % 100;
  const m10 = abs % 10;
  if (m100 >= 11 && m100 <= 14) return many;
  if (m10 === 1) return one;
  if (m10 >= 2 && m10 <= 4) return few;
  return many;
}

export function formatCpuTopology(cores, threads) {
  const c = Math.max(0, Math.round(Number(cores) || 0));
  const t = Math.max(0, Math.round(Number(threads) || 0));
  if (c > 0 && t > c) {
    return `${c} ${ruPlural(c, 'ядро', 'ядра', 'ядер')} · ${t} ${ruPlural(t, 'поток', 'потока', 'потоков')}`;
  }
  if (c > 0) return `${c} ${ruPlural(c, 'ядро', 'ядра', 'ядер')}`;
  if (t > 0) return `${t} ${ruPlural(t, 'поток', 'потока', 'потоков')}`;
  return '';
}

export function formatUptime(rawSeconds) {
  const s = Math.max(0, Math.floor(Number(rawSeconds) || 0));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d} д ${h} ч`;
  if (h > 0) return `${h} ч ${m} мин`;
  if (m > 0) return `${m} мин ${sec} с`;
  return `${sec} с`;
}

function formatClock(ts) {
  try {
    const d = new Date(Number(ts) || Date.now());
    return d.toLocaleTimeString(localeTag(), { hour12: false });
  } catch {
    return '--:--:--';
  }
}

function pushLocalEvent(kind, label, detail) {
  const cleanKind = String(kind || 'info').slice(0, 48);
  const cleanLabel = String(label || '').slice(0, 180);
  if (!cleanLabel) return;
  store.localEvents.push({
    ts: Date.now(),
    kind: cleanKind,
    label: cleanLabel,
    ...(detail !== undefined ? { detail } : {}),
  });
  if (store.localEvents.length > EVENTS_CAP) {
    store.localEvents.splice(0, store.localEvents.length - EVENTS_CAP);
  }
}

export function recordEvent(kind, label, detail) {
  pushLocalEvent(kind, label, detail);
  notify();
  if (store.server.connected && isHttp() && typeof fetch === 'function' && !store.paused) {
    fetch('/system/telemetry/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: String(kind || 'info'), label: String(label || ''), detail }),
    }).catch(() => {});
  }
}

function mergeServerSnapshot(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  if (data.engine !== 'rust' && !data.current) return false;
  store.server.connected = true;
  store.server.engine = data.engine || 'rust';
  store.server.version = data.version || null;
  store.server.uptimeSeconds = Number(data.uptimeSeconds) || 0;
  store.server.pid = data.pid ?? null;
  store.server.port = data.port ?? null;
  store.server.os = String(data.os || '');
  store.server.kernel = String(data.kernel || '');
  store.server.host = String(data.host || '');
  store.server.cpuBrand = String(data.cpuBrand || '');
  store.server.cpuCores = Number(data.cpuCores) || 0;
  store.server.cpuThreads = Number(data.cpuThreads) || (Array.isArray(data.current?.perCorePct) ? data.current.perCorePct.length : 0);
  if (data.current && typeof data.current === 'object') {
    store.server.current = data.current;
  }
  if (Array.isArray(data.history)) {
    store.server.history = data.history.slice(-HISTORY_CAP);
  }
  if (data.http && typeof data.http === 'object') {
    store.server.http = {
      total: Number(data.http.total) || 0,
      errors: Number(data.http.errors) || 0,
      rps: Number(data.http.rps) || 0,
      avgLatencyMs: Number(data.http.avgLatencyMs) || 0,
      bySubsystem: { ...emptySubsystems(), ...(data.http.bySubsystem || {}) },
    };
  }
  if (data.storage && typeof data.storage === 'object') {
    store.server.storage = {
      sharedFiles: Number(data.storage.sharedFiles) || 0,
      sharedBytes: Number(data.storage.sharedBytes) || 0,
      removableDrives: Number(data.storage.removableDrives) || 0,
      snapshotsCount: Number(data.storage.snapshotsCount) || 0,
    };
  }
  if (Array.isArray(data.events)) {
    store.server.events = data.events.slice(-EVENTS_CAP);
  }
  return true;
}

function applyServerTick(sample) {
  if (!sample || typeof sample !== 'object') return;
  if (store.paused || !isEnabled(store.api)) return;
  store.server.connected = true;
  store.server.current = sample;
  if (Number.isFinite(Number(sample.uptimeSeconds))) {
    store.server.uptimeSeconds = Number(sample.uptimeSeconds);
  }
  if (Number.isFinite(Number(sample.requestsTotal))) {
    store.server.http.total = Number(sample.requestsTotal);
  }
  if (Number.isFinite(Number(sample.errorsTotal))) {
    store.server.http.errors = Number(sample.errorsTotal);
  }
  if (Number.isFinite(Number(sample.reqPerSec))) {
    store.server.http.rps = Number(sample.reqPerSec);
  }
  if (Number.isFinite(Number(sample.avgLatencyMs))) {
    store.server.http.avgLatencyMs = Number(sample.avgLatencyMs);
  }
  const hist = store.server.history;
  if (!hist.length || hist[hist.length - 1]?.ts !== sample.ts) {
    hist.push(sample);
    if (hist.length > HISTORY_CAP) hist.splice(0, hist.length - HISTORY_CAP);
  }
  notify();
}

async function fetchServerTelemetry(connectSseAfter = false) {
  if (!isBrowser() || !isHttp() || typeof fetch !== 'function') return;
  if (store.probeInFlight || store.serverUnavailable) return;
  store.probeInFlight = true;
  store.lastProbeAt = Date.now();
  try {
    const res = await fetch('/system/telemetry', { cache: 'no-store' });
    const ct = res?.headers?.get?.('content-type') || '';
    if (!res || !res.ok || !ct.includes('application/json')) {
      if (!store.server.connected) store.serverUnavailable = true;
      stopPolling();
      return;
    }
    const json = await res.json();
    if (!mergeServerSnapshot(json)) {
      if (!store.server.connected) store.serverUnavailable = true;
      stopPolling();
      return;
    }
    if (store.server.mode !== 'rust-sse') {
      store.server.mode = 'rust-poll';
    }
    notify();
    if (connectSseAfter) connectSse();
  } catch {
    if (!store.server.connected) {
      store.serverUnavailable = true;
      store.server.mode = 'client';
    }
  } finally {
    store.probeInFlight = false;
  }
}

function stopPolling() {
  if (store.pollTimer) {
    clearInterval(store.pollTimer);
    store.pollTimer = null;
  }
}

function startPolling() {
  if (store.pollTimer || store.serverUnavailable || !isBrowser() || !isHttp()) return;
  store.pollTimer = setInterval(() => {
    if (document.hidden || store.paused || !isEnabled(store.api)) return;
    if (store.server.mode === 'rust-sse' && store.server.connected) return;
    fetchServerTelemetry(false);
  }, Math.max(1500, getIntervalMs(store.api)));
}

function closeSse() {
  if (store.sseRetryTimer) {
    clearTimeout(store.sseRetryTimer);
    store.sseRetryTimer = null;
  }
  if (store.sse) {
    try { store.sse.close(); } catch {}
    store.sse = null;
  }
}

function connectSse() {
  if (!isBrowser() || !isHttp() || typeof EventSource !== 'function') return;
  if (store.serverUnavailable || store.sse) return;
  try {
    const es = new EventSource('/system/telemetry/stream');
    store.sse = es;
    es.onopen = () => {
      store.sseRetryDelay = 2000;
      store.server.connected = true;
      store.server.mode = 'rust-sse';
      stopPolling();
      notify();
    };
    es.addEventListener('tick', ev => {
      try {
        const sample = JSON.parse(ev.data);
        applyServerTick(sample);
      } catch {}
    });
    es.onerror = () => {
      closeSse();
      if (store.server.connected) {
        store.server.mode = 'rust-poll';
        startPolling();
        notify();
        const delay = store.sseRetryDelay;
        store.sseRetryDelay = Math.min(30000, store.sseRetryDelay * 2);
        store.sseRetryTimer = setTimeout(() => {
          store.sseRetryTimer = null;
          if (!store.serverUnavailable && !store.paused && isEnabled(store.api)) connectSse();
        }, delay);
      } else {
        store.serverUnavailable = true;
        store.server.mode = 'client';
      }
    };
  } catch {
    store.server.mode = store.server.connected ? 'rust-poll' : 'client';
    if (store.server.connected) startPolling();
  }
}

function startVitalsReporter() {
  if (store.vitalsTimer || !isBrowser() || !isHttp()) return;
  store.vitalsTimer = setInterval(() => {
    if (!store.server.connected || store.paused || document.hidden || !isEnabled(store.api)) return;
    if (typeof fetch !== 'function') return;
    const snap = telemetrySnapshot(store.api);
    fetch('/system/telemetry/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'vitals',
        label: `UI ${snap.client.fps} FPS · ${snap.client.openWindows} окон`,
        detail: {
          fps: snap.client.fps,
          frameMs: snap.client.frameMs,
          heapMb: Math.round((snap.client.heapUsed / (1024 * 1024)) * 10) / 10,
          openWindows: snap.client.openWindows,
          errors: snap.client.errors,
        },
      }),
    }).catch(() => {});
  }, 10000);
}

function stopRaf() {
  if (store.rafId !== null && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(store.rafId);
    store.rafId = null;
  }
  store.rafLastTs = 0;
  store.rafFrames = 0;
  store.rafAccumMs = 0;
}

function rafLoop(ts) {
  store.rafId = null;
  if (!isBrowser() || document.hidden || store.paused || !isEnabled(store.api)) return;
  if (store.rafLastTs > 0) {
    const dt = ts - store.rafLastTs;
    if (dt >= 0 && dt < 1000) {
      store.rafFrames += 1;
      store.rafAccumMs += dt;
    }
  }
  store.rafLastTs = ts;
  const interval = getIntervalMs(store.api);
  if (store.rafAccumMs >= interval) {
    const fps = store.rafFrames > 0 ? Math.min(240, Math.round((store.rafFrames * 1000) / store.rafAccumMs)) : 0;
    const frameMs = store.rafFrames > 0 ? Math.round((store.rafAccumMs / store.rafFrames) * 10) / 10 : 0;
    store.fps = fps;
    store.frameMs = frameMs;
    const heap = getHeapMb();
    store.clientHistory.push({ ts: Date.now(), fps, frameMs, heapMb: heap.usedMb });
    if (store.clientHistory.length > HISTORY_CAP) {
      store.clientHistory.splice(0, store.clientHistory.length - HISTORY_CAP);
    }
    store.rafFrames = 0;
    store.rafAccumMs = 0;
    notify();
  }
  if (typeof requestAnimationFrame === 'function') {
    store.rafId = requestAnimationFrame(rafLoop);
  }
}

function startRaf() {
  if (!isBrowser() || typeof requestAnimationFrame !== 'function') return;
  if (store.rafId !== null || document.hidden || store.paused || !isEnabled(store.api)) return;
  store.rafId = requestAnimationFrame(rafLoop);
}

export function initTelemetry(api) {
  if (api) store.api = api;
  if (!isBrowser()) return;
  if (store.initialized) {
    startRaf();
    return;
  }
  store.initialized = true;

  pushLocalEvent('system', 'Телеметрия инициализирована');

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopRaf();
    } else {
      startRaf();
      if (store.server.connected && !store.paused && isEnabled(store.api)) {
        fetchServerTelemetry(false);
      }
    }
  });

  window.addEventListener('error', ev => {
    store.errors += 1;
    const msg = ev?.message || 'Ошибка скрипта';
    pushLocalEvent('error', msg);
    notify();
  });

  window.addEventListener('unhandledrejection', ev => {
    store.errors += 1;
    const reason = ev?.reason;
    const msg = reason?.message || String(reason || 'Необработанный Promise');
    pushLocalEvent('error', msg);
    notify();
  });

  startRaf();
  if (isHttp()) {
    fetchServerTelemetry(true).then(() => {
      if (store.server.connected) {
        startVitalsReporter();
        if (store.server.mode !== 'rust-sse') startPolling();
      }
    });
  }
}

export function telemetrySnapshot(api) {
  const ctx = api || store.api;
  const st = ctx?.state || {};
  const files = Array.isArray(st.files) ? st.files : [];
  let knfsFiles = 0;
  let knfsBytes = 0;
  let deletedFiles = 0;
  for (const f of files) {
    if (f?.deleted) {
      deletedFiles += 1;
    } else {
      knfsFiles += 1;
      knfsBytes += fileSizeOf(f);
    }
  }
  const openWindows = Array.isArray(st.openWindows)
    ? st.openWindows.length
    : (isBrowser() ? document.querySelectorAll('#desktop .window:not(.minimized)').length : 0);
  const heap = getHeapMb();
  const s = st.settings || {};

  // Объединяем серверные и локальные события без дублей по ts+label
  const seen = new Set();
  const combined = [];
  for (const ev of [...(store.server.events || []), ...store.localEvents]) {
    if (!ev || !ev.label) continue;
    const key = `${ev.ts}|${ev.kind}|${ev.label}`;
    if (seen.has(key)) continue;
    seen.add(key);
    combined.push(ev);
  }
  combined.sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0));

  return {
    client: {
      fps: store.fps,
      frameMs: store.frameMs,
      heapUsed: heap.used,
      heapLimit: heap.limit,
      errors: store.errors,
      openWindows,
      knfsFiles,
      knfsBytes,
      deletedFiles,
      notesCount: Array.isArray(st.notes) ? st.notes.length : 0,
      tasksCount: Array.isArray(st.tasks) ? st.tasks.length : 0,
      eventsCount: Array.isArray(st.events) ? st.events.length : 0,
      design: s.design || 'mosaic',
      theme: s.dark ? 'dark' : (s.theme || 'light'),
    },
    server: {
      connected: store.server.connected,
      mode: store.server.connected ? store.server.mode : 'client',
      engine: store.server.engine,
      version: store.server.version,
      uptimeSeconds: store.server.uptimeSeconds,
      pid: store.server.pid,
      port: store.server.port,
      os: store.server.os,
      kernel: store.server.kernel,
      host: store.server.host,
      cpuBrand: store.server.cpuBrand,
      cpuCores: store.server.cpuCores,
      cpuThreads: store.server.cpuThreads,
      current: store.server.current,
      history: store.server.history.slice(),
      http: {
        ...store.server.http,
        bySubsystem: { ...emptySubsystems(), ...(store.server.http?.bySubsystem || {}) },
      },
      storage: { ...store.server.storage },
    },
    clientHistory: store.clientHistory.slice(),
    events: combined.slice(0, EVENTS_CAP),
    paused: store.paused,
  };
}

export function subscribeTelemetry(fn) {
  if (typeof fn !== 'function') return () => {};
  store.listeners.add(fn);
  return () => { store.listeners.delete(fn); };
}

export function pauseTelemetry(paused) {
  store.paused = typeof paused === 'boolean' ? paused : !store.paused;
  if (store.paused) {
    stopRaf();
  } else {
    startRaf();
  }
  notify();
  return store.paused;
}

export async function resetTelemetry(api) {
  store.clientHistory = [];
  store.localEvents = [];
  store.errors = 0;
  store.server.history = [];
  store.server.events = [];
  store.server.http = { total: 0, errors: 0, rps: 0, avgLatencyMs: 0, bySubsystem: emptySubsystems() };
  if (store.server.connected && isHttp() && typeof fetch === 'function') {
    try {
      await fetch('/system/telemetry', { method: 'DELETE' });
    } catch {}
  }
  pushLocalEvent('system', 'Счётчики телеметрии сброшены');
  notify();
  if (api?.toast) api.toast('Телеметрия сброшена');
}

export function exportTelemetryJson(api) {
  const snap = telemetrySnapshot(api);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const filename = `karrenta-telemetry-${stamp}.json`;
  const payload = JSON.stringify(snap, null, 2);
  if (isBrowser() && typeof Blob === 'function' && typeof URL?.createObjectURL === 'function') {
    const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    if (api?.toast) api.toast('Снимок телеметрии сохранён');
  }
  return { filename, payload };
}

export function buildSparklineSvg(values, max = 100, color = '#245cce', id = 'sp') {
  const w = 240;
  const h = 64;
  const pad = 4;
  const safeId = String(id || 'sp').replace(/[^a-zA-Z0-9_-]/g, '');
  const list = Array.isArray(values)
    ? values.map(v => (Number.isFinite(Number(v)) ? Math.max(0, Number(v)) : 0))
    : [];
  const ceiling = Number.isFinite(Number(max)) && Number(max) > 0
    ? Math.max(Number(max), ...list, 1)
    : Math.max(...list, 1);

  const grid = `<line x1="0" y1="${(h * 0.25).toFixed(1)}" x2="${w}" y2="${(h * 0.25).toFixed(1)}" class="tel-grid-line"/>`
    + `<line x1="0" y1="${(h * 0.5).toFixed(1)}" x2="${w}" y2="${(h * 0.5).toFixed(1)}" class="tel-grid-line"/>`
    + `<line x1="0" y1="${(h * 0.75).toFixed(1)}" x2="${w}" y2="${(h * 0.75).toFixed(1)}" class="tel-grid-line"/>`;

  if (!list.length) {
    return `<svg class="tel-spark-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">${grid}<line x1="0" y1="${h - pad}" x2="${w}" y2="${h - pad}" stroke="${esc(color)}" stroke-opacity=".3" stroke-width="1.5" stroke-dasharray="4 4"/></svg>`;
  }

  const pts = list.map((v, i) => {
    const x = list.length === 1 ? w : (i / (list.length - 1)) * w;
    const ratio = Math.min(1, v / ceiling);
    const y = h - pad - ratio * (h - pad * 2);
    return [x, y];
  });

  const line = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const firstX = list.length === 1 ? 0 : pts[0][0];
  const last = pts[pts.length - 1];
  const area = `${line} L${last[0].toFixed(1)},${h} L${firstX.toFixed(1)},${h} Z`;
  const gradId = `tel-g-${safeId}`;

  return `<svg class="tel-spark-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${esc(color)}" stop-opacity="0.32"/>
        <stop offset="100%" stop-color="${esc(color)}" stop-opacity="0.02"/>
      </linearGradient>
    </defs>
    ${grid}
    <path d="${area}" fill="url(#${gradId})"/>
    <path d="${line}" fill="none" stroke="${esc(color)}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    <circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="2.8" fill="${esc(color)}"/>
  </svg>`;
}

export function renderCoresHtml(perCore, physicalCores = 0) {
  const list = Array.isArray(perCore) ? perCore : [];
  if (!list.length) {
    return '<div class="tel-empty">Данные по ядрам доступны при подключении к Rust-серверу</div>';
  }
  const hasSmt = Number(physicalCores) > 0 && list.length > Number(physicalCores);
  const labelPrefix = hasSmt ? 'Поток' : 'Ядро';
  return list.map((pct, i) => {
    const v = Math.max(0, Math.min(100, Number(pct) || 0));
    const level = v >= 85 ? 'hot' : v >= 55 ? 'warm' : 'cool';
    return `<div class="tel-core tel-level-${level}">
      <div class="tel-core-head"><span>${labelPrefix} ${i + 1}</span><b>${v.toFixed(v < 10 ? 1 : 0)}%</b></div>
      <div class="tel-bar"><i style="width:${v.toFixed(1)}%"></i></div>
    </div>`;
  }).join('');
}

const SUBSYSTEM_META = [
  ['staticAssets', 'Статика'],
  ['bridge', 'Мост'],
  ['agent', 'Агент'],
  ['system', 'Система'],
  ['calc', 'Калькулятор'],
  ['workspace', 'Снимки'],
  ['browser', 'Браузер'],
  ['ide', 'Студия кода'],
];

export function renderSubsystemsHtml(bySubsystem) {
  const counts = { ...emptySubsystems(), ...(bySubsystem || {}) };
  const total = Object.values(counts).reduce((sum, n) => sum + (Number(n) || 0), 0);
  const max = Math.max(1, ...Object.values(counts).map(n => Number(n) || 0));
  return SUBSYSTEM_META.map(([key, label]) => {
    const val = Number(counts[key]) || 0;
    const pct = total > 0 ? Math.max(val > 0 ? 3 : 0, (val / max) * 100) : 0;
    return `<div class="tel-sub-row">
      <span class="tel-sub-label">${esc(label)}</span>
      <div class="tel-bar"><i style="width:${pct.toFixed(1)}%"></i></div>
      <b class="tel-sub-val">${val}</b>
    </div>`;
  }).join('');
}

export function renderEventsHtml(events) {
  const list = Array.isArray(events) ? events.slice(0, 16) : [];
  if (!list.length) {
    return '<div class="tel-empty">События пока не зафиксированы</div>';
  }
  return list.map(ev => {
    const kind = String(ev.kind || 'info');
    const kindCls = kind === 'error' ? 'is-error' : kind === 'vitals' ? 'is-vitals' : 'is-info';
    return `<div class="tel-event ${kindCls}">
      <time>${esc(formatClock(ev.ts))}</time>
      <span class="tel-event-kind">${esc(kind)}</span>
      <span class="tel-event-label">${esc(ev.label)}</span>
    </div>`;
  }).join('');
}

export function getStatusMeta(snap) {
  if (snap.paused) return { text: 'На паузе', mode: 'paused' };
  if (snap.server.connected && snap.server.mode === 'rust-sse') return { text: 'Rust SSE · 1с', mode: 'sse' };
  if (snap.server.connected && snap.server.mode === 'rust-poll') return { text: 'Rust Poll', mode: 'poll' };
  return { text: 'Клиентский режим', mode: 'client' };
}

function setText(el, selector, text) {
  const node = el.querySelector(selector);
  if (node && node.textContent !== text) node.textContent = text;
}

function setWidth(el, selector, pct) {
  const node = el.querySelector(selector);
  if (node) node.style.width = `${Math.max(0, Math.min(100, Number(pct) || 0)).toFixed(1)}%`;
}

export function patchTelemetryDom(root, api) {
  if (!root || typeof root.querySelector !== 'function') return;
  const snap = telemetrySnapshot(api);
  const status = getStatusMeta(snap);
  const cur = snap.server.current;

  const badge = root.querySelector('[data-tel-status]');
  if (badge) {
    badge.dataset.mode = status.mode;
    const labelEl = badge.querySelector('[data-tel-status-text]') || badge;
    if (labelEl.textContent !== status.text) labelEl.textContent = status.text;
  }

  const pauseBtn = root.querySelector('[data-tel-pause-btn]');
  if (pauseBtn) {
    pauseBtn.setAttribute('aria-pressed', String(Boolean(snap.paused)));
    const textEl = pauseBtn.querySelector('span');
    const target = snap.paused ? 'Продолжить' : 'Пауза';
    if (textEl && textEl.textContent !== target) textEl.textContent = target;
  }

  // KPI: CPU
  const cpuPct = cur ? Number(cur.cpuPct) || 0 : 0;
  const cpuThreads = snap.server.cpuThreads || cur?.perCorePct?.length || 0;
  const cpuTopo = formatCpuTopology(snap.server.cpuCores, cpuThreads);
  const cpuCard = root.querySelector('[data-tel-kpi="cpu"]');
  if (cpuCard) {
    setText(cpuCard, '[data-tel-val]', cur ? `${cpuPct.toFixed(cpuPct < 10 ? 1 : 0)}%` : '—');
    setText(cpuCard, '[data-tel-sub]', cpuTopo || 'Нет Rust-сервера');
    setText(cpuCard, '[data-tel-meta]', snap.server.cpuBrand || (snap.server.host ? snap.server.host : 'Локальный браузер'));
    setWidth(cpuCard, '[data-tel-bar]', cpuPct);
  }

  // KPI: RAM
  const memPct = cur ? Number(cur.memPct) || 0 : 0;
  const ramCard = root.querySelector('[data-tel-kpi="ram"]');
  if (ramCard) {
    setText(ramCard, '[data-tel-val]', cur && cur.memTotal > 0 ? `${memPct.toFixed(0)}%` : '—');
    setText(ramCard, '[data-tel-sub]', cur && cur.memTotal > 0 ? `${formatBytes(cur.memUsed)} / ${formatBytes(cur.memTotal)}` : 'Системная RAM недоступна');
    setText(ramCard, '[data-tel-meta]', cur && cur.memAvailable > 0 ? `Свободно ${formatBytes(cur.memAvailable)}` : '—');
    setWidth(ramCard, '[data-tel-bar]', memPct);
  }

  // KPI: Server Rust
  const srvCard = root.querySelector('[data-tel-kpi="server"]');
  if (srvCard) {
    setText(srvCard, '[data-tel-val]', snap.server.connected ? `${(snap.server.http.rps || 0).toFixed(1)} rps` : 'Офлайн');
    setText(srvCard, '[data-tel-sub]', snap.server.connected
      ? `RSS ${formatBytes(cur?.serverRssBytes || 0)} · ${Number(snap.server.http.avgLatencyMs || 0).toFixed(1)} мс`
      : 'Статический режим');
    setText(srvCard, '[data-tel-meta]', snap.server.connected
      ? `Uptime ${formatUptime(snap.server.uptimeSeconds)} · ${snap.server.http.total} запр.`
      : 'Подключение не обнаружено');
    const latPct = Math.min(100, (Number(snap.server.http.avgLatencyMs) || 0) * 2);
    setWidth(srvCard, '[data-tel-bar]', snap.server.connected ? latPct : 0);
  }

  // KPI: UI
  const uiCard = root.querySelector('[data-tel-kpi="ui"]');
  if (uiCard) {
    const heapMb = snap.client.heapUsed > 0 ? `${Math.round(snap.client.heapUsed / (1024 * 1024))} МБ` : '—';
    setText(uiCard, '[data-tel-val]', `${snap.client.fps} FPS`);
    setText(uiCard, '[data-tel-sub]', `${snap.client.frameMs.toFixed(1)} мс · Heap ${heapMb}`);
    setText(uiCard, '[data-tel-meta]', `${snap.client.openWindows} окон · ${snap.client.knfsFiles} KNFS · ${snap.client.errors} ош.`);
    setWidth(uiCard, '[data-tel-bar]', Math.min(100, (snap.client.fps / 60) * 100));
  }

  // Charts
  const cpuHist = snap.server.history.map(s => Number(s.cpuPct) || 0);
  const ramHist = snap.server.history.map(s => Number(s.memPct) || 0);
  const fpsHist = snap.clientHistory.map(s => Number(s.fps) || 0);
  const latHist = snap.server.history.map(s => Number(s.avgLatencyMs) || 0);

  const design = snap.client.design;
  const chartColors = design === 'mosaic'
    ? { cpu: '#245cce', ram: '#007553', fps: '#7737ab', lat: '#b74a10' }
    : { cpu: '#4c6fff', ram: '#1fb184', fps: '#8b6bff', lat: '#f29a2e' };

  const patchChart = (name, vals, max, color, labelVal) => {
    const host = root.querySelector(`[data-tel-chart="${name}"]`);
    if (host) host.innerHTML = buildSparklineSvg(vals, max, color, `${design}-${name}`);
    setText(root, `[data-tel-chart-val="${name}"]`, labelVal);
  };

  patchChart('cpu', cpuHist, 100, chartColors.cpu, cur ? `${cpuPct.toFixed(1)}%` : '—');
  patchChart('ram', ramHist, 100, chartColors.ram, cur ? `${memPct.toFixed(1)}%` : '—');
  if (snap.server.connected && latHist.some(v => v > 0)) {
    patchChart('fps', fpsHist, 120, chartColors.fps, `${snap.client.fps} FPS · ${Number(snap.server.http.avgLatencyMs || 0).toFixed(1)} мс`);
  } else {
    patchChart('fps', fpsHist, 120, chartColors.fps, `${snap.client.fps} FPS`);
  }

  // Per-core bars
  const coresCountEl = root.querySelector('[data-tel-cores-count]');
  if (coresCountEl) {
    const nextTopo = cpuTopo || '—';
    if (coresCountEl.textContent !== nextTopo) coresCountEl.textContent = nextTopo;
  }
  const coresEl = root.querySelector('[data-tel-cores]');
  if (coresEl) coresEl.innerHTML = renderCoresHtml(cur?.perCorePct, snap.server.cpuCores);

  // HTTP Subsystems
  const subsEl = root.querySelector('[data-tel-subsystems]');
  if (subsEl) subsEl.innerHTML = renderSubsystemsHtml(snap.server.http.bySubsystem);

  // Storage
  const storageEl = root.querySelector('[data-tel-storage]');
  if (storageEl) {
    setText(storageEl, '[data-tel-st-shared]', snap.server.connected
      ? `${snap.server.storage.sharedFiles} шт. · ${formatBytes(snap.server.storage.sharedBytes)}`
      : '—');
    setText(storageEl, '[data-tel-st-drives]', snap.server.connected ? String(snap.server.storage.removableDrives) : '—');
    setText(storageEl, '[data-tel-st-snaps]', snap.server.connected ? String(snap.server.storage.snapshotsCount) : '—');
    setText(storageEl, '[data-tel-st-knfs]', `${snap.client.knfsFiles} шт. · ${formatBytes(snap.client.knfsBytes)}`);
    setText(storageEl, '[data-tel-st-errors]', `${snap.server.http.errors} / ${snap.client.errors}`);
  }

  // Events
  const eventsEl = root.querySelector('[data-tel-events]');
  if (eventsEl) eventsEl.innerHTML = renderEventsHtml(snap.events);
}
