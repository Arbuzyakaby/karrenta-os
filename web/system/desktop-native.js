// KarrentaOS 7.6 «Град Греха» — Эксклюзивный мост и интерфейс десктопного приложения Windows.
// Полностью неактивен в веб-версии и на Vercel; включается только внутри KarrentaOS.exe.
import { esc, icon } from '../ui/icons.js';
import { openDesktopOobe } from './desktop-oobe.js';

let onSpotlight = null;

export const desktopState = {
  native: Boolean(typeof window !== 'undefined' && window.__KARRENTA_DESKTOP__?.native),
  checked: false,
  version: typeof window !== 'undefined' ? (window.__KARRENTA_DESKTOP__?.version || '') : '',
  config: {
    alwaysOnTop: false,
    fullscreen: false,
    opacity: 100,
    minimizeToTray: true,
    clipboardWatch: true,
    dwmDark: false,
    dwmRedBorder: true,
    autostart: false,
  },
  power: {
    onAc: true,
    hasBattery: false,
    charging: false,
    batteryPercent: null,
    batteryLifeSeconds: null,
    saverMode: false,
    source: 'unavailable',
  },
  clipboard: [],
  shelfOpen: false,
  shelfFilter: 'all',
  capturing: false,
  update: {
    state: 'idle',
    repo: 'Arbuzyakaby/karrenta-os',
    progressPct: 0,
    downloadedBytes: 0,
    totalBytes: 0,
    info: null,
    error: null,
    checkedAt: null,
  },
  oobe: {
    completed: true,
    profileName: 'Гость',
    autoSaveProgress: true,
  },
  progress: {
    exists: false,
    verified: true,
    savedAt: null,
    revision: 0,
    label: '',
    sizeBytes: 0,
    snapshotsCount: 0,
    snapshots: [],
    saving: false,
  },
  security: {
    level: 'maximum',
    score: 100,
    protections: {},
    stats: { verifiedRequests: 0, blockedRequests: 0, rateLimitedRequests: 0, auditEvents: 0 },
  },
};

let currentApi = null;
let sse = null;
let powerTimer = null;
let progressTimer = null;
let lastSavedRevision = -1;

export function isDesktopApp() {
  return Boolean(desktopState.native);
}

async function apiJson(path, options = {}) {
  const res = await fetch(path, {
    cache: 'no-store',
    headers: { 'content-type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok && data.ok !== false, status: res.status, data };
}

export async function updateDesktopConfig(patch) {
  if (!isDesktopApp()) return null;
  const res = await apiJson('/desktop/config', {
    method: 'POST',
    body: JSON.stringify(patch),
  });
  if (res.ok && res.data?.config) {
    Object.assign(desktopState.config, res.data.config);
    renderDesktopTrayWidgets();
    currentApi?.refresh?.('settings');
  }
  return res;
}

export async function setDesktopAutostart(enabled) {
  if (!isDesktopApp()) return null;
  const res = await apiJson('/desktop/autostart', {
    method: 'POST',
    body: JSON.stringify({ enabled: Boolean(enabled) }),
  });
  if (res.ok) {
    desktopState.config.autostart = Boolean(res.data?.enabled);
    currentApi?.toast?.(desktopState.config.autostart
      ? 'Автозапуск с Windows включён'
      : 'Автозапуск с Windows выключен');
    currentApi?.refresh?.('settings');
  } else {
    currentApi?.toast?.(res.data?.error || 'Не удалось изменить автозапуск');
  }
  return res;
}

export async function desktopWindowAction(action) {
  if (!isDesktopApp()) return null;
  const res = await apiJson('/desktop/window', {
    method: 'POST',
    body: JSON.stringify({ action }),
  });
  if (res.ok && action === 'fullscreen-toggle') {
    desktopState.config.fullscreen = !desktopState.config.fullscreen;
    renderDesktopTrayWidgets();
    currentApi?.refresh?.('settings');
  }
  if (res.ok && action === 'topmost-toggle') {
    desktopState.config.alwaysOnTop = !desktopState.config.alwaysOnTop;
    renderDesktopTrayWidgets();
    currentApi?.refresh?.('settings');
  }
  return res;
}

export async function captureWindowsScreen({ hideSelf = true } = {}) {
  if (!isDesktopApp() || desktopState.capturing) return null;
  desktopState.capturing = true;
  currentApi?.refresh?.('settings');
  try {
    const res = await apiJson('/desktop/screenshot', {
      method: 'POST',
      body: JSON.stringify({ hideSelf }),
    });
    if (!res.ok || !res.data?.dataUrl) {
      currentApi?.toast?.(res.data?.error || 'Не удалось сделать снимок экрана Windows');
      return null;
    }
    const { filename, dataUrl, width, height } = res.data;
    if (currentApi?.state?.files) {
      const photosFolder = currentApi.state.files.find(
        f => !f.deleted && f.type === 'folder' && /фото|изображ|снимк|picture|photo/i.test(f.name)
      );
      const id = 'snap-' + Date.now();
      currentApi.state.files.unshift({
        id,
        name: filename,
        type: 'image',
        parent: photosFolder?.id || currentApi.state.desktopFolder || 'root',
        src: dataUrl,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        meta: `${width}×${height} · Windows Snap`,
      });
      currentApi.persist?.();
      currentApi.refresh?.('gallery');
      currentApi.refresh?.('files');
      currentApi.desktop?.();
      currentApi.open?.('gallery', { index: 0 });
      currentApi.toast?.(`Снимок экрана ${width}×${height} сохранён в Галерею`);
    }
    return res.data;
  } finally {
    desktopState.capturing = false;
    currentApi?.refresh?.('settings');
  }
}

export async function checkDesktopUpdates({ silent = false } = {}) {
  if (!isDesktopApp()) return null;
  desktopState.update.state = 'checking';
  desktopState.update.error = null;
  currentApi?.refresh?.('settings');
  try {
    const res = await apiJson('/desktop/update/check', { method: 'POST' });
    if (res.data?.update) Object.assign(desktopState.update, res.data.update);
    if (!res.ok) {
      desktopState.update.state = 'error';
      desktopState.update.error = res.data?.error || 'Не удалось проверить обновления';
      if (!silent) currentApi?.toast?.(desktopState.update.error);
    } else if (desktopState.update.info?.available) {
      currentApi?.toast?.(`Доступно обновление KarrentaOS ${desktopState.update.info.latestVersion} — откройте Настройки → Десктоп Windows`);
    } else if (!silent) {
      currentApi?.toast?.(`Установлена актуальная версия KarrentaOS ${desktopState.version || '7.6.0'}`);
    }
    currentApi?.refresh?.('settings');
    return res;
  } catch {
    desktopState.update.state = 'error';
    desktopState.update.error = 'Нет связи с GitHub Releases';
    if (!silent) currentApi?.toast?.(desktopState.update.error);
    currentApi?.refresh?.('settings');
    return null;
  }
}

export async function installDesktopUpdate() {
  if (!isDesktopApp()) return null;
  desktopState.update.state = 'downloading';
  desktopState.update.progressPct = 0;
  desktopState.update.error = null;
  currentApi?.refresh?.('settings');
  const res = await apiJson('/desktop/update/install', { method: 'POST' });
  if (!res.ok) {
    desktopState.update.state = 'error';
    desktopState.update.error = res.data?.error || 'Не удалось запустить обновление';
    currentApi?.toast?.(desktopState.update.error);
    currentApi?.refresh?.('settings');
  } else {
    currentApi?.toast?.('Загрузка обновления KarrentaOS… Приложение перезапустится автоматически');
  }
  return res;
}

export async function refreshClipboardHistory() {
  if (!isDesktopApp()) return;
  const res = await apiJson('/desktop/clipboard');
  if (res.ok && Array.isArray(res.data?.items)) {
    desktopState.clipboard = res.data.items;
    renderClipboardShelf();
    renderDesktopTrayWidgets();
  }
}

export async function clipboardShelfAction(action, payload = {}) {
  if (!isDesktopApp()) return;
  const res = await apiJson('/desktop/clipboard', {
    method: 'POST',
    body: JSON.stringify({ action, ...payload }),
  });
  if (res.ok && Array.isArray(res.data?.items)) {
    desktopState.clipboard = res.data.items;
    renderClipboardShelf();
    renderDesktopTrayWidgets();
  }
}

export function toggleClipboardShelf(force) {
  if (!isDesktopApp()) return;
  desktopState.shelfOpen = typeof force === 'boolean' ? force : !desktopState.shelfOpen;
  if (desktopState.shelfOpen) {
    void refreshClipboardHistory();
  }
  renderClipboardShelf();
}

function formatPowerShort(p) {
  if (!p || p.source === 'unavailable') return '';
  if (!p.hasBattery) return 'AC';
  const pct = p.batteryPercent ?? 100;
  return `${p.charging ? '⚡' : ''}${pct}%`;
}

export function formatPowerDetailed(p) {
  if (!p || p.source === 'unavailable') return 'Питание Windows недоступно';
  if (!p.hasBattery) return 'Питание от сети (стационарный ПК)';
  const pct = p.batteryPercent ?? 0;
  const status = p.charging ? 'Заряжается' : p.onAc ? 'От сети' : 'От батареи';
  const mins = p.batteryLifeSeconds ? Math.round(p.batteryLifeSeconds / 60) : null;
  const rem = mins && mins > 0 && !p.onAc ? ` · ~${Math.floor(mins / 60)}ч ${mins % 60}м` : '';
  return `${pct}% · ${status}${p.saverMode ? ' · Экономия' : ''}${rem}`;
}

async function pollPower() {
  if (!isDesktopApp()) return;
  try {
    const res = await apiJson('/desktop/power');
    if (res.ok && res.data?.power) {
      desktopState.power = res.data.power;
      renderDesktopTrayWidgets();
    }
  } catch { /* ignore */ }
}

function syncDwmWithTheme() {
  if (!isDesktopApp() || !currentApi?.state?.settings) return;
  const dark = Boolean(currentApi.state.settings.dark);
  if (desktopState.config.dwmDark !== dark) {
    desktopState.config.dwmDark = dark;
    void apiJson('/desktop/config', {
      method: 'POST',
      body: JSON.stringify({ dwmDark: dark, dwmRedBorder: desktopState.config.dwmRedBorder }),
    });
  }
}

function ensureSignatureBadge() {
  const sig = document.querySelector('.desktop-signature');
  if (!sig || sig.querySelector('.kd-desktop-pill')) return;
  const pill = document.createElement('b');
  pill.className = 'kd-desktop-pill';
  pill.textContent = 'DESKTOP';
  pill.title = 'KarrentaOS 7.6 «Град Греха» — Windows Desktop';
  sig.append(pill);
}

export function renderDesktopTrayWidgets() {
  if (!isDesktopApp() || typeof document === 'undefined') return;
  const tray = document.querySelector('#dock .kd-tray');
  if (!tray) return;

  let group = tray.querySelector('#kd-desktop-strip');
  if (!group) {
    group = document.createElement('div');
    group.id = 'kd-desktop-strip';
    group.className = 'kd-desktop-strip';
    tray.prepend(group);
  }

  const clipCount = desktopState.clipboard.length;
  const powerShort = formatPowerShort(desktopState.power);
  const topOn = desktopState.config.alwaysOnTop;

  group.innerHTML = `
    <button type="button" class="kd-tray-btn kd-desk-btn ${desktopState.shelfOpen ? 'is-active' : ''}" data-desktop-action="shelf" title="Живая Полка буфера Windows (Alt+S)" aria-label="Живая Полка буфера">
      ${icon('copy')}${clipCount ? `<b class="kd-badge">${clipCount > 9 ? '9+' : clipCount}</b>` : ''}
    </button>
    <button type="button" class="kd-tray-btn kd-desk-btn" data-desktop-action="snap" title="Снимок экрана Windows → Галерея" aria-label="Снимок экрана Windows">
      ${icon('camera')}
    </button>
    <button type="button" class="kd-tray-btn kd-desk-btn ${topOn ? 'is-pinned' : ''}" data-desktop-action="topmost" title="Поверх всех окон (Ctrl+Shift+P)" aria-label="Поверх всех окон" aria-pressed="${topOn}">
      ${icon('pin')}
    </button>
    ${powerShort ? `<button type="button" class="kd-desk-power" data-desktop-action="open-desktop-settings" title="${esc(formatPowerDetailed(desktopState.power))}">${esc(powerShort)}</button>` : ''}
  `;
}

function ensureShelfElement() {
  let el = document.getElementById('kos-clipboard-shelf');
  if (!el) {
    el = document.createElement('aside');
    el.id = 'kos-clipboard-shelf';
    el.className = 'kos-clip-shelf';
    el.setAttribute('aria-label', 'Живая Полка буфера Windows');
    document.getElementById('desktop')?.append(el);
  }
  return el;
}

const KIND_LABELS = {
  color: 'Цвет',
  url: 'Ссылка',
  code: 'Код',
  text: 'Текст',
};

function formatClipTime(ts) {
  try {
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return '';
  }
}

export function renderClipboardShelf() {
  if (!isDesktopApp() || typeof document === 'undefined') return;
  const el = ensureShelfElement();
  el.classList.toggle('is-open', desktopState.shelfOpen);
  el.hidden = !desktopState.shelfOpen;
  if (!desktopState.shelfOpen) return;

  const filter = desktopState.shelfFilter;
  const items = desktopState.clipboard.filter(item => {
    if (filter === 'pinned') return item.pinned;
    if (filter === 'all') return true;
    return item.kind === filter;
  });

  const filters = [
    ['all', 'Все'],
    ['pinned', 'Закреп.'],
    ['url', 'Ссылки'],
    ['color', 'Цвета'],
    ['code', 'Код'],
  ];

  el.innerHTML = `
    <header class="kcs-head">
      <div>
        <span class="kcs-kicker">WINDOWS DESKTOP · ALT+S</span>
        <h2>Живая Полка буфера</h2>
      </div>
      <button type="button" class="kcs-close" data-shelf-action="close" aria-label="Закрыть">${icon('close')}</button>
    </header>
    <div class="kcs-filters" role="tablist">
      ${filters.map(([id, label]) => `<button type="button" role="tab" aria-selected="${filter === id}" class="kcs-tab ${filter === id ? 'is-active' : ''}" data-shelf-filter="${id}">${label}</button>`).join('')}
    </div>
    <div class="kcs-list">
      ${items.length ? items.map(item => `
        <article class="kcs-card ${item.pinned ? 'is-pinned' : ''}">
          <div class="kcs-card-meta">
            <span class="kcs-kind kind-${esc(item.kind)}">${esc(KIND_LABELS[item.kind] || 'Текст')}</span>
            ${item.kind === 'color' ? `<span class="kcs-swatch" style="background:${esc(item.text)}"></span>` : ''}
            <time>${esc(formatClipTime(item.ts))}</time>
          </div>
          <pre class="kcs-body">${esc(item.preview)}${item.text.length > 160 ? '…' : ''}</pre>
          <div class="kcs-actions">
            <button type="button" data-shelf-action="copy" data-clip-id="${item.id}">Копировать</button>
            <button type="button" data-shelf-action="note" data-clip-id="${item.id}">В Блокнот</button>
            <button type="button" data-shelf-action="agent" data-clip-id="${item.id}">Агенту</button>
            <button type="button" data-shelf-action="pin" data-clip-id="${item.id}" title="Закрепить">${item.pinned ? 'Открепить' : 'Закрепить'}</button>
            <button type="button" class="is-danger" data-shelf-action="delete" data-clip-id="${item.id}" aria-label="Удалить">${icon('close')}</button>
          </div>
        </article>
      `).join('') : `<div class="kcs-empty">
        <b>Буфер пока пуст</b>
        <p>Скопируй любой текст, ссылку, код или #HEX-цвет в любом приложении Windows — он мгновенно появится здесь.</p>
      </div>`}
    </div>
    <footer class="kcs-foot">
      <button type="button" class="kcs-watch-btn ${desktopState.config.clipboardWatch ? 'is-on' : ''}" data-shelf-action="toggle-watch">
        ${desktopState.config.clipboardWatch ? 'Перехват: ВКЛ' : 'Перехват: ВЫКЛ'}
      </button>
      <button type="button" data-shelf-action="clear">Очистить</button>
    </footer>
  `;
}

async function connectEvents() {
  if (sse || typeof EventSource !== 'function') return;
  try {
    await ((typeof window !== 'undefined' && window.__KARRENTA_SESSION_READY__) || Promise.resolve());
  } catch { /* proceed even if session promise rejected */ }
  if (sse) return;
  sse = new EventSource('/desktop/events');
  sse.addEventListener('desktop', ev => {
    try {
      const msg = JSON.parse(ev.data);
      if (msg.type === 'hotkey' && msg.payload?.action === 'spotlight') {
        if (typeof onSpotlight === 'function') onSpotlight();
        else currentApi?.desk?.shell?.('launcher');
      } else if (msg.type === 'tray' && msg.payload?.action === 'screenshot') {
        void captureWindowsScreen({ hideSelf: true });
      } else if (msg.type === 'clipboard' && msg.payload?.id) {
        desktopState.clipboard = [
          msg.payload,
          ...desktopState.clipboard.filter(i => i.id !== msg.payload.id),
        ].slice(0, 50);
        renderClipboardShelf();
        renderDesktopTrayWidgets();
      } else if (msg.type === 'topmost') {
        desktopState.config.alwaysOnTop = Boolean(msg.payload?.alwaysOnTop);
        renderDesktopTrayWidgets();
        currentApi?.refresh?.('settings');
      } else if (msg.type === 'fullscreen') {
        desktopState.config.fullscreen = Boolean(msg.payload?.fullscreen);
        currentApi?.refresh?.('settings');
      } else if (msg.type === 'autostart') {
        desktopState.config.autostart = Boolean(msg.payload?.enabled);
        currentApi?.refresh?.('settings');
      } else if (msg.type === 'config' && msg.payload) {
        Object.assign(desktopState.config, msg.payload);
        renderDesktopTrayWidgets();
        currentApi?.refresh?.('settings');
      } else if (msg.type === 'update' && msg.payload) {
        Object.assign(desktopState.update, msg.payload);
        currentApi?.refresh?.('settings');
      }
    } catch { /* ignore malformed SSE */ }
  });
}

function bindGlobalListeners() {
  document.addEventListener('click', e => {
    if (!isDesktopApp()) return;
    const el = e.target instanceof Element ? e.target : null;
    if (!el) return;

    const deskBtn = el.closest('[data-desktop-action]');
    if (deskBtn) {
      const act = deskBtn.dataset.desktopAction;
      if (act === 'shelf') toggleClipboardShelf();
      else if (act === 'snap') void captureWindowsScreen({ hideSelf: true });
      else if (act === 'topmost') void desktopWindowAction('topmost-toggle');
      else if (act === 'open-desktop-settings') currentApi?.open?.('settings', { section: 'desktopApp' });
      return;
    }

    const filterBtn = el.closest('[data-shelf-filter]');
    if (filterBtn) {
      desktopState.shelfFilter = filterBtn.dataset.shelfFilter || 'all';
      renderClipboardShelf();
      return;
    }

    const shelfBtn = el.closest('[data-shelf-action]');
    if (shelfBtn) {
      const act = shelfBtn.dataset.shelfAction;
      const clipId = Number(shelfBtn.dataset.clipId);
      const item = desktopState.clipboard.find(i => i.id === clipId);
      if (act === 'close') { toggleClipboardShelf(false); return; }
      if (act === 'toggle-watch') {
        void updateDesktopConfig({ clipboardWatch: !desktopState.config.clipboardWatch }).then(() => renderClipboardShelf());
        return;
      }
      if (act === 'clear') { void clipboardShelfAction('clear'); return; }
      if (act === 'pin' && clipId) { void clipboardShelfAction('pin', { id: clipId }); return; }
      if (act === 'delete' && clipId) { void clipboardShelfAction('delete', { id: clipId }); return; }
      if (act === 'copy' && item) {
        void clipboardShelfAction('copy', { id: item.id });
        currentApi?.toast?.('Скопировано в буфер Windows');
        return;
      }
      if (act === 'note' && item && currentApi?.state?.notes) {
        const noteId = 'note-clip-' + Date.now();
        currentApi.state.notes.unshift({
          id: noteId,
          title: 'Из буфера: ' + item.preview.slice(0, 32),
          body: item.text,
          updated: Date.now(),
        });
        currentApi.persist?.();
        currentApi.open?.('notes', { noteId });
        toggleClipboardShelf(false);
        currentApi.toast?.('Создана заметка из Полки буфера');
        return;
      }
      if (act === 'agent' && item) {
        toggleClipboardShelf(false);
        currentApi?.open?.('agent', { prompt: 'Разбери этот фрагмент из буфера обмена:\n\n' + item.text.slice(0, 2000) });
      }
    }
  });

  document.addEventListener('keydown', e => {
    if (!isDesktopApp()) return;
    if (e.key === 'F11') {
      e.preventDefault();
      void desktopWindowAction('fullscreen-toggle');
    } else if (e.altKey && !e.ctrlKey && !e.shiftKey && e.code === 'KeyS') {
      e.preventDefault();
      toggleClipboardShelf();
    } else if (e.ctrlKey && e.shiftKey && e.code === 'KeyP') {
      e.preventDefault();
      void desktopWindowAction('topmost-toggle');
    } else if (e.key === 'Escape' && desktopState.shelfOpen) {
      toggleClipboardShelf(false);
    }
  });

  document.addEventListener('input', e => {
    if (!isDesktopApp()) return;
    const el = e.target instanceof HTMLInputElement ? e.target : null;
    if (!el || !el.matches('[data-desktop-opacity]')) return;
    const val = Math.max(45, Math.min(100, Number(el.value) || 100));
    desktopState.config.opacity = val;
    const out = document.querySelector('[data-desktop-opacity-val]');
    if (out) out.textContent = `${val}%`;
    void updateDesktopConfig({ opacity: val });
  });

  document.addEventListener('kos-appearance', syncDwmWithTheme);

  // Re-attach desktop tray controls whenever Dock re-renders.
  const dock = document.getElementById('dock');
  if (dock && typeof MutationObserver === 'function') {
    const obs = new MutationObserver(() => {
      if (isDesktopApp() && !dock.querySelector('#kd-desktop-strip')) {
        renderDesktopTrayWidgets();
      }
    });
    obs.observe(dock, { childList: true, subtree: false });
  }
}

export async function refreshSecurityStatus() {
  if (!isDesktopApp()) return null;
  const res = await apiJson('/system/security/status');
  if (res.ok && res.data) {
    desktopState.security = {
      level: res.data.level || 'maximum',
      score: res.data.score ?? 100,
      protections: res.data.protections || {},
      stats: res.data.stats || desktopState.security.stats,
    };
    currentApi?.refresh?.('settings');
  }
  return res;
}

export async function refreshDesktopProgress() {
  if (!isDesktopApp()) return null;
  const [meta, snaps] = await Promise.all([
    apiJson('/desktop/progress'),
    apiJson('/desktop/progress/snapshots'),
  ]);
  if (meta.ok && meta.data) {
    desktopState.progress.exists = Boolean(meta.data.exists);
    desktopState.progress.verified = meta.data.verified !== false;
    desktopState.progress.savedAt = meta.data.savedAt || null;
    desktopState.progress.revision = meta.data.revision || 0;
    desktopState.progress.label = meta.data.label || '';
    desktopState.progress.sizeBytes = meta.data.sizeBytes || 0;
    desktopState.progress.snapshotsCount = meta.data.snapshotsCount || 0;
  }
  if (snaps.ok && Array.isArray(snaps.data?.snapshots)) {
    desktopState.progress.snapshots = snaps.data.snapshots;
    desktopState.progress.snapshotsCount = snaps.data.snapshots.length;
  }
  currentApi?.refresh?.('settings');
  return meta;
}

export async function saveDesktopProgress({ label = 'Автосохранение', createSnapshot = false, silent = false, keepalive = false } = {}) {
  if (!isDesktopApp() || !currentApi?.state || desktopState.progress.saving) return null;
  desktopState.progress.saving = true;
  try {
    const payload = JSON.parse(JSON.stringify(currentApi.state));
    const res = await apiJson('/desktop/progress', {
      method: 'POST',
      keepalive: Boolean(keepalive),
      body: JSON.stringify({ payload, label, createSnapshot }),
    });
    if (res.ok && res.data) {
      desktopState.progress.exists = true;
      desktopState.progress.verified = true;
      desktopState.progress.savedAt = res.data.savedAt || Date.now();
      desktopState.progress.revision = res.data.revision || (currentApi.state.revision || 1);
      desktopState.progress.label = res.data.label || label;
      desktopState.progress.sizeBytes = res.data.sizeBytes || 0;
      desktopState.progress.snapshotsCount = res.data.snapshotsCount ?? desktopState.progress.snapshotsCount;
      lastSavedRevision = currentApi.state.revision || 0;
      if (createSnapshot) {
        const snaps = await apiJson('/desktop/progress/snapshots');
        if (snaps.ok && Array.isArray(snaps.data?.snapshots)) {
          desktopState.progress.snapshots = snaps.data.snapshots;
        }
      }
      if (!silent) {
        currentApi?.toast?.(createSnapshot ? `Снимок прогресса «${label}» сохранён (HMAC-SHA256 ✓)` : 'Прогресс сохранён на диск');
      }
      currentApi?.refresh?.('settings');
    } else if (!silent) {
      currentApi?.toast?.(res.data?.error || 'Не удалось сохранить прогресс');
    }
    return res;
  } finally {
    desktopState.progress.saving = false;
  }
}

export async function restoreDesktopSnapshot(id) {
  if (!isDesktopApp() || !id) return null;
  const res = await apiJson('/desktop/progress/restore', {
    method: 'POST',
    body: JSON.stringify({ id }),
  });
  if (!res.ok || !res.data?.payload) {
    currentApi?.toast?.(res.data?.error || 'Не удалось восстановить снимок прогресса');
    return res;
  }
  const next = res.data.payload;
  if (currentApi?.installBackup) {
    try {
      await currentApi.installBackup(next, currentApi.state.revision);
      return res;
    } catch { /* fallback below */ }
  }
  Object.assign(currentApi.state, next);
  currentApi.persist?.();
  location.reload();
  return res;
}

async function completeOobe(patch) {
  const res = await apiJson('/desktop/oobe', {
    method: 'POST',
    body: JSON.stringify(patch),
  });
  if (res.ok && res.data?.oobe) {
    Object.assign(desktopState.oobe, res.data.oobe);
  }
  return res;
}

export function launchDesktopOobe() {
  if (!isDesktopApp() || !currentApi) return;
  openDesktopOobe(currentApi, {
    desktopState,
    saveDesktopProgress,
    updateDesktopConfig,
    setDesktopAutostart,
    completeOobe,
  });
}

export async function initDesktopNative(osApi, opts = {}) {
  currentApi = osApi;
  onSpotlight = typeof opts.openSpotlight === 'function' ? opts.openSpotlight : null;
  if (typeof fetch !== 'function' || !/^https?:$/.test(location?.protocol || '')) return;
  try {
    const res = await apiJson('/desktop/status');
    desktopState.checked = true;
    if (!res.ok || !res.data?.desktop) {
      desktopState.native = false;
      return;
    }
    desktopState.native = true;
    desktopState.version = res.data.version || desktopState.version;
    if (res.data.config) Object.assign(desktopState.config, res.data.config);
    if (res.data.power) Object.assign(desktopState.power, res.data.power);

    document.documentElement.dataset.desktopApp = 'windows';
    ensureSignatureBadge();
    bindGlobalListeners();
    syncDwmWithTheme();
    await Promise.all([
      refreshClipboardHistory(),
      refreshSecurityStatus(),
    ]);
    renderDesktopTrayWidgets();
    void connectEvents();

    // Load OOBE state & saved disk progress (auto-restore if IndexedDB was empty or port changed).
    const [oobeRes, progRes] = await Promise.all([
      apiJson('/desktop/oobe'),
      refreshDesktopProgress(),
    ]);
    if (oobeRes.ok && oobeRes.data?.oobe) {
      Object.assign(desktopState.oobe, oobeRes.data.oobe);
    }
    if (progRes?.ok && progRes.data?.exists && progRes.data?.verified && progRes.data?.payload) {
      const localRev = Number(osApi?.state?.revision || 0);
      const diskRev = Number(progRes.data.revision || 0);
      if (diskRev > localRev || (localRev === 0 && diskRev >= 1)) {
        Object.assign(osApi.state, progRes.data.payload);
        osApi.persist?.();
        osApi.applySettings?.();
        osApi.desktop?.();
        osApi.widgets?.();
        osApi.toast?.('Прогресс восстановлен с диска (HMAC-SHA256 ✓)');
      }
      lastSavedRevision = Number(osApi?.state?.revision || 0);
    }

    // Show initial setup wizard (OOBE) on first desktop launch.
    if (desktopState.oobe.completed === false) {
      setTimeout(() => launchDesktopOobe(), 180);
    }

    // Periodic automatic progress save to disk when state revision changes.
    if (!progressTimer) {
      progressTimer = setInterval(() => {
        if (!desktopState.oobe.autoSaveProgress || !currentApi?.state) return;
        const rev = Number(currentApi.state.revision || 0);
        if (rev > lastSavedRevision) {
          void saveDesktopProgress({ label: 'Автосохранение', createSnapshot: false, silent: true });
        }
      }, 15000);
    }
    window.addEventListener('pagehide', () => {
      if (desktopState.oobe.autoSaveProgress && currentApi?.state) {
        void saveDesktopProgress({ label: 'Сохранение при выходе', createSnapshot: false, silent: true, keepalive: true });
      }
    });

    if (!powerTimer) powerTimer = setInterval(pollPower, 30000);
    setTimeout(() => { void checkDesktopUpdates({ silent: true }); }, 4000);
    osApi?.refresh?.('settings');
  } catch {
    desktopState.checked = true;
  }
}
