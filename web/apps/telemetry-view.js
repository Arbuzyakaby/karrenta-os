// KarrentaOS 6.0 — Панель «Телеметрия» для «Мозаики» (mos-tel), «Контура» (knt-tel) и AstraSky (air-tel).
import { icon, esc } from '../ui/icons.js';
import {
  initTelemetry,
  telemetrySnapshot,
  subscribeTelemetry,
  pauseTelemetry,
  resetTelemetry,
  exportTelemetryJson,
  buildSparklineSvg,
  renderCoresHtml,
  renderSubsystemsHtml,
  renderEventsHtml,
  getStatusMeta,
  formatBytes,
  formatUptime,
  formatCpuTopology,
  patchTelemetryDom,
} from '../system/telemetry.js';

const subscriptions = new WeakMap();

function rootClassFor(design) {
  if (design === 'mosaic') return 'mos-tel';
  if (design === 'material') return 'knt-tel';
  return 'air-tel';
}

function chartColorsFor(design) {
  if (design === 'mosaic') {
    return { cpu: '#245cce', ram: '#007553', fps: '#7737ab' };
  }
  return { cpu: '#4c6fff', ram: '#1fb184', fps: '#8b6bff' };
}

export function renderTelemetryView(design, api, extraControlsHtml = '') {
  const effectiveDesign = design === 'mosaic' || design === 'material' ? design : 'astrasky';
  const rootCls = rootClassFor(effectiveDesign);
  const colors = chartColorsFor(effectiveDesign);
  const snap = telemetrySnapshot(api);
  const status = getStatusMeta(snap);
  const cur = snap.server.current;

  const cpuPct = cur ? Number(cur.cpuPct) || 0 : 0;
  const cpuThreads = snap.server.cpuThreads || cur?.perCorePct?.length || 0;
  const cpuTopo = formatCpuTopology(snap.server.cpuCores, cpuThreads);
  const memPct = cur ? Number(cur.memPct) || 0 : 0;
  const heapMb = snap.client.heapUsed > 0 ? `${Math.round(snap.client.heapUsed / (1024 * 1024))} МБ` : '—';
  const latMs = Number(snap.server.http.avgLatencyMs) || 0;
  const latPct = Math.min(100, latMs * 2);

  const cpuHist = snap.server.history.map(s => Number(s.cpuPct) || 0);
  const ramHist = snap.server.history.map(s => Number(s.memPct) || 0);
  const fpsHist = snap.clientHistory.map(s => Number(s.fps) || 0);
  const fpsChartLabel = snap.server.connected && snap.server.history.some(s => Number(s.avgLatencyMs) > 0)
    ? `${snap.client.fps} FPS · ${latMs.toFixed(1)} мс`
    : `${snap.client.fps} FPS`;

  return `<section class="tel-view ${rootCls}" data-telemetry-root data-design="${esc(effectiveDesign)}" aria-label="Телеметрия системы">
    <header class="tel-head">
      <div class="tel-head-title">
        <span class="tel-head-icon" aria-hidden="true">${icon('waveform')}</span>
        <div class="tel-head-copy">
          <h2>Телеметрия</h2>
          <span class="tel-status" data-tel-status data-mode="${esc(status.mode)}">
            <i class="tel-status-dot" aria-hidden="true"></i>
            <span data-tel-status-text>${esc(status.text)}</span>
          </span>
        </div>
      </div>
      <div class="tel-actions">
        <button type="button" class="tel-btn" data-action="tel-pause" data-tel-pause-btn aria-pressed="${Boolean(snap.paused)}" aria-label="${snap.paused ? 'Продолжить сбор телеметрии' : 'Поставить сбор телеметрии на паузу'}">
          ${icon(snap.paused ? 'play' : 'pause')}<span>${snap.paused ? 'Продолжить' : 'Пауза'}</span>
        </button>
        <button type="button" class="tel-btn" data-action="tel-export" aria-label="Экспортировать снимок телеметрии в JSON">
          ${icon('download')}<span>Экспорт JSON</span>
        </button>
        <button type="button" class="tel-btn tel-btn-danger" data-action="tel-reset" aria-label="Сбросить счётчики телеметрии">
          ${icon('refresh')}<span>Сбросить</span>
        </button>
      </div>
    </header>

    <div class="tel-kpi-grid" role="region" aria-label="Ключевые показатели">
      <article class="tel-kpi tel-kpi-cpu" data-tel-kpi="cpu">
        <div class="tel-kpi-top">
          <span class="tel-kpi-label">Процессор</span>
          ${icon('waveform')}
        </div>
        <b class="tel-kpi-val" data-tel-val>${cur ? `${cpuPct.toFixed(cpuPct < 10 ? 1 : 0)}%` : '—'}</b>
        <small class="tel-kpi-sub" data-tel-sub>${esc(cpuTopo || 'Нет Rust-сервера')}</small>
        <div class="tel-bar"><i data-tel-bar style="width:${cpuPct.toFixed(1)}%"></i></div>
        <span class="tel-kpi-meta" data-tel-meta>${esc(snap.server.cpuBrand || snap.server.host || 'Локальный браузер')}</span>
      </article>

      <article class="tel-kpi tel-kpi-ram" data-tel-kpi="ram">
        <div class="tel-kpi-top">
          <span class="tel-kpi-label">Память (RAM)</span>
          ${icon('storage')}
        </div>
        <b class="tel-kpi-val" data-tel-val>${cur && cur.memTotal > 0 ? `${memPct.toFixed(0)}%` : '—'}</b>
        <small class="tel-kpi-sub" data-tel-sub>${cur && cur.memTotal > 0 ? `${esc(formatBytes(cur.memUsed))} / ${esc(formatBytes(cur.memTotal))}` : 'Системная RAM недоступна'}</small>
        <div class="tel-bar"><i data-tel-bar style="width:${memPct.toFixed(1)}%"></i></div>
        <span class="tel-kpi-meta" data-tel-meta>${cur && cur.memAvailable > 0 ? `Свободно ${esc(formatBytes(cur.memAvailable))}` : '—'}</span>
      </article>

      <article class="tel-kpi tel-kpi-server" data-tel-kpi="server">
        <div class="tel-kpi-top">
          <span class="tel-kpi-label">Сервер Rust</span>
          ${icon('layers')}
        </div>
        <b class="tel-kpi-val" data-tel-val>${snap.server.connected ? `${(snap.server.http.rps || 0).toFixed(1)} rps` : 'Офлайн'}</b>
        <small class="tel-kpi-sub" data-tel-sub>${snap.server.connected ? `RSS ${esc(formatBytes(cur?.serverRssBytes || 0))} · ${latMs.toFixed(1)} мс` : 'Статический режим'}</small>
        <div class="tel-bar"><i data-tel-bar style="width:${(snap.server.connected ? latPct : 0).toFixed(1)}%"></i></div>
        <span class="tel-kpi-meta" data-tel-meta>${snap.server.connected ? `Uptime ${esc(formatUptime(snap.server.uptimeSeconds))} · ${snap.server.http.total} запр.` : 'Подключение не обнаружено'}</span>
      </article>

      <article class="tel-kpi tel-kpi-ui" data-tel-kpi="ui">
        <div class="tel-kpi-top">
          <span class="tel-kpi-label">Интерфейс</span>
          ${icon('display')}
        </div>
        <b class="tel-kpi-val" data-tel-val>${snap.client.fps} FPS</b>
        <small class="tel-kpi-sub" data-tel-sub>${snap.client.frameMs.toFixed(1)} мс · Heap ${esc(heapMb)}</small>
        <div class="tel-bar"><i data-tel-bar style="width:${Math.min(100, (snap.client.fps / 60) * 100).toFixed(1)}%"></i></div>
        <span class="tel-kpi-meta" data-tel-meta>${snap.client.openWindows} окон · ${snap.client.knfsFiles} KNFS · ${snap.client.errors} ош.</span>
      </article>
    </div>

    <div class="tel-charts-grid" role="region" aria-label="Графики за 60 секунд">
      <div class="tel-panel tel-chart-card" role="img" aria-label="График загрузки процессора за 60 секунд">
        <div class="tel-panel-head">
          <span>CPU · 60с</span>
          <b data-tel-chart-val="cpu">${cur ? `${cpuPct.toFixed(1)}%` : '—'}</b>
        </div>
        <div class="tel-chart-box" data-tel-chart="cpu">${buildSparklineSvg(cpuHist, 100, colors.cpu, `${effectiveDesign}-cpu`)}</div>
      </div>

      <div class="tel-panel tel-chart-card" role="img" aria-label="График использования памяти за 60 секунд">
        <div class="tel-panel-head">
          <span>RAM · 60с</span>
          <b data-tel-chart-val="ram">${cur ? `${memPct.toFixed(1)}%` : '—'}</b>
        </div>
        <div class="tel-chart-box" data-tel-chart="ram">${buildSparklineSvg(ramHist, 100, colors.ram, `${effectiveDesign}-ram`)}</div>
      </div>

      <div class="tel-panel tel-chart-card" role="img" aria-label="График FPS интерфейса и задержки HTTP за 60 секунд">
        <div class="tel-panel-head">
          <span>FPS / задержка · 60с</span>
          <b data-tel-chart-val="fps">${esc(fpsChartLabel)}</b>
        </div>
        <div class="tel-chart-box" data-tel-chart="fps">${buildSparklineSvg(fpsHist, 120, colors.fps, `${effectiveDesign}-fps`)}</div>
      </div>
    </div>

    <section class="tel-panel" aria-label="Нагрузка по потокам CPU">
      <div class="tel-panel-head">
        <h3>Нагрузка по потокам CPU</h3>
        <span data-tel-cores-count>${esc(cpuTopo || '—')}</span>
      </div>
      <div class="tel-cores-grid" data-tel-cores>${renderCoresHtml(cur?.perCorePct, snap.server.cpuCores)}</div>
    </section>

    <div class="tel-split-grid">
      <section class="tel-panel" aria-label="HTTP-подсистемы">
        <div class="tel-panel-head">
          <h3>HTTP-подсистемы</h3>
          <span>${snap.server.http.total} запросов</span>
        </div>
        <div class="tel-subs-list" data-tel-subsystems>${renderSubsystemsHtml(snap.server.http.bySubsystem)}</div>
      </section>

      <section class="tel-panel" data-tel-storage aria-label="Хранилище и устройства">
        <div class="tel-panel-head">
          <h3>Хранилище и статус</h3>
          <span>${esc(snap.server.os || 'Веб-браузер')}</span>
        </div>
        <dl class="tel-storage-list">
          <div><dt>Общая папка</dt><dd data-tel-st-shared>${snap.server.connected ? `${snap.server.storage.sharedFiles} шт. · ${esc(formatBytes(snap.server.storage.sharedBytes))}` : '—'}</dd></div>
          <div><dt>Съёмные диски</dt><dd data-tel-st-drives>${snap.server.connected ? snap.server.storage.removableDrives : '—'}</dd></div>
          <div><dt>Снимки (snapshots)</dt><dd data-tel-st-snaps>${snap.server.connected ? snap.server.storage.snapshotsCount : '—'}</dd></div>
          <div><dt>KNFS локально</dt><dd data-tel-st-knfs>${snap.client.knfsFiles} шт. · ${esc(formatBytes(snap.client.knfsBytes))}</dd></div>
          <div><dt>Ошибки HTTP / UI</dt><dd data-tel-st-errors>${snap.server.http.errors} / ${snap.client.errors}</dd></div>
        </dl>
      </section>
    </div>

    ${extraControlsHtml ? `<section class="tel-panel tel-extra" aria-label="Параметры телеметрии">${extraControlsHtml}</section>` : ''}

    <section class="tel-panel tel-events-panel" aria-label="Журнал событий">
      <div class="tel-panel-head">
        <h3>Журнал событий</h3>
        <span>Последние ${Math.min(16, snap.events.length)}</span>
      </div>
      <div class="tel-events-list" data-tel-events>${renderEventsHtml(snap.events)}</div>
    </section>
  </section>`;
}

export function bindTelemetry(root, api) {
  if (!root || typeof root.querySelector !== 'function') return () => {};
  const target = root.matches?.('[data-telemetry-root]') ? root : root.querySelector('[data-telemetry-root]');
  if (!target) return () => {};

  const prev = subscriptions.get(target);
  if (prev) {
    prev();
    subscriptions.delete(target);
  }

  initTelemetry(api);
  patchTelemetryDom(target, api);

  const unsub = subscribeTelemetry(() => {
    if (!target.isConnected) {
      unsub();
      subscriptions.delete(target);
      return;
    }
    patchTelemetryDom(target, api);
  });

  subscriptions.set(target, unsub);
  return unsub;
}

export async function telemetryClick(action, api) {
  if (action === 'tel-pause') {
    pauseTelemetry();
    return true;
  }
  if (action === 'tel-export') {
    exportTelemetryJson(api);
    return true;
  }
  if (action === 'tel-reset') {
    await resetTelemetry(api);
    return true;
  }
  return false;
}
