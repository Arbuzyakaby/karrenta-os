//! Native system telemetry & health monitor router.

use axum::{
    body::{to_bytes, Body},
    extract::{Request, State},
    http::{header, HeaderMap, StatusCode},
    middleware::Next,
    response::{
        sse::{Event, KeepAlive, Sse},
        IntoResponse, Response,
    },
    routing::{get, post},
    Router,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::VecDeque,
    convert::Infallible,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc,
    },
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use sysinfo::{Pid, ProcessesToUpdate, System};
use tokio::sync::{broadcast, mpsc, RwLock};

use crate::bridge::BridgeState;

const HISTORY_CAP: usize = 60;
const EVENTS_CAP: usize = 60;
const BROADCAST_CAP: usize = 16;
const MAX_EVENT_BODY: usize = 16 * 1024;
const MAX_EVENT_DETAIL_BYTES: usize = 8 * 1024;

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct TelemetrySample {
    pub ts: u64,
    pub uptime_seconds: u64,
    pub cpu_pct: f64,
    pub per_core_pct: Vec<f64>,
    pub mem_used: u64,
    pub mem_total: u64,
    pub mem_available: u64,
    pub mem_pct: f64,
    pub swap_used: u64,
    pub swap_total: u64,
    pub server_rss_bytes: u64,
    pub server_cpu_pct: f64,
    pub requests_total: u64,
    pub errors_total: u64,
    pub req_per_sec: f64,
    pub avg_latency_ms: f64,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SubsystemCounts {
    pub static_assets: u64,
    pub bridge: u64,
    pub agent: u64,
    pub system: u64,
    pub calc: u64,
    pub workspace: u64,
    pub browser: u64,
    pub ide: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TelemetryEvent {
    pub ts: u64,
    pub kind: String,
    pub label: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<Value>,
}

#[derive(Debug, Clone, Default)]
struct HostMeta {
    os: String,
    kernel: String,
    host: String,
    cpu_brand: String,
    cpu_cores: usize,
    cpu_threads: usize,
}

#[derive(Debug, Deserialize)]
struct EventPayload {
    kind: String,
    label: String,
    #[serde(default)]
    detail: Option<Value>,
}

pub struct HttpMetrics {
    pub requests_total: AtomicU64,
    pub errors_total: AtomicU64,
    pub total_latency_us: AtomicU64,
    pub static_hits: AtomicU64,
    pub bridge_hits: AtomicU64,
    pub agent_hits: AtomicU64,
    pub system_hits: AtomicU64,
    pub calc_hits: AtomicU64,
    pub workspace_hits: AtomicU64,
    pub browser_hits: AtomicU64,
    pub ide_hits: AtomicU64,
    last_sample_requests: AtomicU64,
    last_sample_ms: AtomicU64,
}

impl Default for HttpMetrics {
    fn default() -> Self {
        Self::new()
    }
}

impl HttpMetrics {
    pub fn new() -> Self {
        Self {
            requests_total: AtomicU64::new(0),
            errors_total: AtomicU64::new(0),
            total_latency_us: AtomicU64::new(0),
            static_hits: AtomicU64::new(0),
            bridge_hits: AtomicU64::new(0),
            agent_hits: AtomicU64::new(0),
            system_hits: AtomicU64::new(0),
            calc_hits: AtomicU64::new(0),
            workspace_hits: AtomicU64::new(0),
            browser_hits: AtomicU64::new(0),
            ide_hits: AtomicU64::new(0),
            last_sample_requests: AtomicU64::new(0),
            last_sample_ms: AtomicU64::new(now_ms()),
        }
    }

    pub fn record_subsystem(&self, path: &str) {
        if path.starts_with("/system/calc") {
            self.calc_hits.fetch_add(1, Ordering::Relaxed);
        } else if path.starts_with("/system/snapshots") || path.starts_with("/system/workspace") {
            self.workspace_hits.fetch_add(1, Ordering::Relaxed);
        } else if path.starts_with("/system") {
            self.system_hits.fetch_add(1, Ordering::Relaxed);
        } else if path.starts_with("/agent") {
            self.agent_hits.fetch_add(1, Ordering::Relaxed);
        } else if path.starts_with("/bridge") {
            self.bridge_hits.fetch_add(1, Ordering::Relaxed);
        } else if path.starts_with("/browser") {
            self.browser_hits.fetch_add(1, Ordering::Relaxed);
        } else if path.starts_with("/ide") {
            self.ide_hits.fetch_add(1, Ordering::Relaxed);
        } else {
            self.static_hits.fetch_add(1, Ordering::Relaxed);
        }
    }

    pub fn record(&self, path: &str, status: u16, latency_us: u64) {
        self.requests_total.fetch_add(1, Ordering::Relaxed);
        if status >= 400 {
            self.errors_total.fetch_add(1, Ordering::Relaxed);
        }
        self.total_latency_us
            .fetch_add(latency_us, Ordering::Relaxed);
        self.record_subsystem(path);
    }

    pub fn snapshot_and_reset_rps(&self) -> (u64, u64, f64, f64) {
        let now = now_ms();
        let total = self.requests_total.load(Ordering::Relaxed);
        let errors = self.errors_total.load(Ordering::Relaxed);
        let latency_us = self.total_latency_us.load(Ordering::Relaxed);

        let prev_req = self.last_sample_requests.swap(total, Ordering::Relaxed);
        let prev_ms = self.last_sample_ms.swap(now, Ordering::Relaxed);
        let elapsed_s = (now.saturating_sub(prev_ms) as f64 / 1000.0).max(0.001);
        let delta = total.saturating_sub(prev_req);
        let rps = round2(delta as f64 / elapsed_s);
        let avg_latency_ms = if total > 0 {
            round2((latency_us as f64 / total as f64) / 1000.0)
        } else {
            0.0
        };
        (total, errors, rps, avg_latency_ms)
    }

    pub fn totals(&self) -> (u64, u64, f64) {
        let total = self.requests_total.load(Ordering::Relaxed);
        let errors = self.errors_total.load(Ordering::Relaxed);
        let latency_us = self.total_latency_us.load(Ordering::Relaxed);
        let avg_latency_ms = if total > 0 {
            round2((latency_us as f64 / total as f64) / 1000.0)
        } else {
            0.0
        };
        (total, errors, avg_latency_ms)
    }

    pub fn subsystems(&self) -> SubsystemCounts {
        SubsystemCounts {
            static_assets: self.static_hits.load(Ordering::Relaxed),
            bridge: self.bridge_hits.load(Ordering::Relaxed),
            agent: self.agent_hits.load(Ordering::Relaxed),
            system: self.system_hits.load(Ordering::Relaxed),
            calc: self.calc_hits.load(Ordering::Relaxed),
            workspace: self.workspace_hits.load(Ordering::Relaxed),
            browser: self.browser_hits.load(Ordering::Relaxed),
            ide: self.ide_hits.load(Ordering::Relaxed),
        }
    }

    pub fn reset(&self) {
        self.requests_total.store(0, Ordering::Relaxed);
        self.errors_total.store(0, Ordering::Relaxed);
        self.total_latency_us.store(0, Ordering::Relaxed);
        self.static_hits.store(0, Ordering::Relaxed);
        self.bridge_hits.store(0, Ordering::Relaxed);
        self.agent_hits.store(0, Ordering::Relaxed);
        self.system_hits.store(0, Ordering::Relaxed);
        self.calc_hits.store(0, Ordering::Relaxed);
        self.workspace_hits.store(0, Ordering::Relaxed);
        self.browser_hits.store(0, Ordering::Relaxed);
        self.ide_hits.store(0, Ordering::Relaxed);
        self.last_sample_requests.store(0, Ordering::Relaxed);
        self.last_sample_ms.store(now_ms(), Ordering::Relaxed);
    }
}

pub struct SystemState {
    pub bridge: Arc<BridgeState>,
    pub workspace_root: Option<PathBuf>,
    pub started_at: Instant,
    pub http: HttpMetrics,
    history: RwLock<VecDeque<TelemetrySample>>,
    latest: RwLock<Option<TelemetrySample>>,
    events: RwLock<VecDeque<TelemetryEvent>>,
    meta: RwLock<HostMeta>,
    tx: broadcast::Sender<TelemetrySample>,
}

impl SystemState {
    pub fn new(bridge: Arc<BridgeState>) -> Arc<Self> {
        Self::build(bridge, None)
    }

    pub fn new_with_root(bridge: Arc<BridgeState>, workspace_root: PathBuf) -> Arc<Self> {
        Self::build(bridge, Some(workspace_root))
    }

    fn build(bridge: Arc<BridgeState>, workspace_root: Option<PathBuf>) -> Arc<Self> {
        let (tx, _) = broadcast::channel(BROADCAST_CAP);
        let cpu_threads = std::thread::available_parallelism()
            .map(|n| n.get())
            .unwrap_or(0);
        let initial_sys = System::new();
        let cpu_cores = initial_sys
            .physical_core_count()
            .filter(|&n| n > 0)
            .unwrap_or(cpu_threads);
        let initial_meta = HostMeta {
            os: System::long_os_version()
                .or_else(System::name)
                .unwrap_or_default(),
            kernel: System::kernel_version().unwrap_or_default(),
            host: System::host_name().unwrap_or_default(),
            cpu_brand: String::new(),
            cpu_cores,
            cpu_threads,
        };
        let state = Arc::new(Self {
            bridge,
            workspace_root,
            started_at: Instant::now(),
            http: HttpMetrics::new(),
            history: RwLock::new(VecDeque::with_capacity(HISTORY_CAP)),
            latest: RwLock::new(None),
            events: RwLock::new(VecDeque::with_capacity(EVENTS_CAP)),
            meta: RwLock::new(initial_meta),
            tx,
        });

        if let Ok(handle) = tokio::runtime::Handle::try_current() {
            let weak = Arc::downgrade(&state);
            handle.spawn(async move {
                run_sampler(weak).await;
            });
        }

        state
    }

    pub async fn record_sample(&self, sample: TelemetrySample) {
        {
            let mut history = self.history.write().await;
            if history.len() >= HISTORY_CAP {
                history.pop_front();
            }
            history.push_back(sample.clone());
        }
        {
            let mut latest = self.latest.write().await;
            *latest = Some(sample.clone());
        }
        let _ = self.tx.send(sample);
    }

    pub async fn push_event(&self, event: TelemetryEvent) -> usize {
        let mut events = self.events.write().await;
        if events.len() >= EVENTS_CAP {
            events.pop_front();
        }
        events.push_back(event);
        events.len()
    }

    pub async fn reset(&self) {
        self.history.write().await.clear();
        self.events.write().await.clear();
        *self.latest.write().await = None;
        self.http.reset();
    }

    async fn current_sample(&self) -> TelemetrySample {
        if let Some(sample) = self.latest.read().await.clone() {
            let (total, errors, avg_latency_ms) = self.http.totals();
            let mut s = sample;
            s.uptime_seconds = self.started_at.elapsed().as_secs();
            s.requests_total = total;
            s.errors_total = errors;
            s.avg_latency_ms = avg_latency_ms;
            return s;
        }
        let (total, errors, rps, avg_latency_ms) = self.http.snapshot_and_reset_rps();
        let own_pid = Pid::from_u32(std::process::id());
        let uptime_seconds = self.started_at.elapsed().as_secs();
        let (sample, brand, cores, threads) = tokio::task::spawn_blocking(move || {
            let mut sys = System::new();
            sys.refresh_memory();
            sys.refresh_cpu_all();
            sys.refresh_processes(ProcessesToUpdate::Some(&[own_pid]), true);
            let s = build_sample(
                &sys,
                own_pid,
                uptime_seconds,
                total,
                errors,
                rps,
                avg_latency_ms,
            );
            let brand = sys
                .cpus()
                .first()
                .map(|c| c.brand().trim().to_string())
                .unwrap_or_default();
            let threads = sys.cpus().len();
            let cores = sys
                .physical_core_count()
                .filter(|&n| n > 0)
                .unwrap_or(threads);
            (s, brand, cores, threads)
        })
        .await
        .unwrap_or_else(|_| (TelemetrySample::default(), String::new(), 0, 0));

        if !brand.is_empty() || cores > 0 || threads > 0 {
            let mut meta = self.meta.write().await;
            if !brand.is_empty() {
                meta.cpu_brand = brand;
            }
            if cores > 0 {
                meta.cpu_cores = cores;
            }
            if threads > 0 {
                meta.cpu_threads = threads;
            }
        }
        sample
    }
}

async fn run_sampler(weak_state: std::sync::Weak<SystemState>) {
    let own_pid = Pid::from_u32(std::process::id());

    // Pass 1: allocate one persistent sysinfo::System and warm up CPU counters.
    let sys_opt = tokio::task::spawn_blocking(move || {
        let mut sys = System::new();
        sys.refresh_cpu_all();
        sys.refresh_memory();
        sys.refresh_processes(ProcessesToUpdate::Some(&[own_pid]), true);
        let brand = sys
            .cpus()
            .first()
            .map(|c| c.brand().trim().to_string())
            .unwrap_or_default();
        let threads = sys.cpus().len();
        let cores = sys
            .physical_core_count()
            .filter(|&n| n > 0)
            .unwrap_or(threads);
        (sys, brand, cores, threads)
    })
    .await;

    let Ok((mut sys, brand, cores, threads)) = sys_opt else {
        return;
    };

    if let Some(state) = weak_state.upgrade() {
        let mut meta = state.meta.write().await;
        if !brand.is_empty() {
            meta.cpu_brand = brand;
        }
        if cores > 0 {
            meta.cpu_cores = cores;
        }
        if threads > 0 {
            meta.cpu_threads = threads;
        }
    } else {
        return;
    }

    tokio::time::sleep(Duration::from_millis(250)).await;

    // Pass 2: initial accurate CPU sample immediately available.
    if let Some(state) = weak_state.upgrade() {
        let (total, errors, rps, avg_latency_ms) = state.http.snapshot_and_reset_rps();
        let uptime_seconds = state.started_at.elapsed().as_secs();
        let Ok((returned_sys, sample)) = tokio::task::spawn_blocking(move || {
            sys.refresh_cpu_usage();
            sys.refresh_memory();
            sys.refresh_processes(ProcessesToUpdate::Some(&[own_pid]), true);
            let sample = build_sample(
                &sys,
                own_pid,
                uptime_seconds,
                total,
                errors,
                rps,
                avg_latency_ms,
            );
            (sys, sample)
        })
        .await
        else {
            return;
        };
        sys = returned_sys;
        state.record_sample(sample).await;
    } else {
        return;
    }

    let mut ticker = tokio::time::interval(Duration::from_secs(1));
    ticker.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
    ticker.tick().await; // consume immediate tick

    loop {
        ticker.tick().await;
        let Some(state) = weak_state.upgrade() else {
            break;
        };
        let (total, errors, rps, avg_latency_ms) = state.http.snapshot_and_reset_rps();
        let uptime_seconds = state.started_at.elapsed().as_secs();
        let Ok((returned_sys, sample)) = tokio::task::spawn_blocking(move || {
            sys.refresh_cpu_usage();
            sys.refresh_memory();
            sys.refresh_processes(ProcessesToUpdate::Some(&[own_pid]), true);
            let sample = build_sample(
                &sys,
                own_pid,
                uptime_seconds,
                total,
                errors,
                rps,
                avg_latency_ms,
            );
            (sys, sample)
        })
        .await
        else {
            break;
        };
        sys = returned_sys;
        state.record_sample(sample).await;
    }
}

fn build_sample(
    sys: &System,
    own_pid: Pid,
    uptime_seconds: u64,
    requests_total: u64,
    errors_total: u64,
    req_per_sec: f64,
    avg_latency_ms: f64,
) -> TelemetrySample {
    let cpu_pct = round2(sys.global_cpu_usage() as f64).clamp(0.0, 100.0);
    let per_core_pct = sys
        .cpus()
        .iter()
        .map(|c| round2(c.cpu_usage() as f64).clamp(0.0, 100.0))
        .collect::<Vec<_>>();
    let mem_used = sys.used_memory();
    let mem_total = sys.total_memory();
    let mem_available = sys.available_memory();
    let mem_pct = if mem_total > 0 {
        round2((mem_used as f64 / mem_total as f64) * 100.0).clamp(0.0, 100.0)
    } else {
        0.0
    };
    let swap_used = sys.used_swap();
    let swap_total = sys.total_swap();
    let (server_rss_bytes, server_cpu_pct) = sys
        .process(own_pid)
        .map(|p| (p.memory(), round2(p.cpu_usage() as f64).max(0.0)))
        .unwrap_or((0, 0.0));

    TelemetrySample {
        ts: now_ms(),
        uptime_seconds,
        cpu_pct,
        per_core_pct,
        mem_used,
        mem_total,
        mem_available,
        mem_pct,
        swap_used,
        swap_total,
        server_rss_bytes,
        server_cpu_pct,
        requests_total,
        errors_total,
        req_per_sec,
        avg_latency_ms,
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn round2(v: f64) -> f64 {
    if v.is_finite() {
        (v * 100.0).round() / 100.0
    } else {
        0.0
    }
}

fn sanitize_text(input: &str, max_chars: usize) -> String {
    input
        .chars()
        .filter(|c| !c.is_control() || *c == ' ')
        .take(max_chars)
        .collect::<String>()
        .trim()
        .to_string()
}

fn json_response(status: StatusCode, value: Value) -> Response {
    Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, "application/json; charset=utf-8")
        .header(header::CACHE_CONTROL, "no-store")
        .header("x-content-type-options", "nosniff")
        .body(Body::from(value.to_string()))
        .unwrap()
}

fn check_local_origin(bridge: &BridgeState, headers: &HeaderMap) -> Result<(), Response> {
    if !bridge.is_local_origin(headers) {
        return Err(json_response(
            StatusCode::FORBIDDEN,
            json!({ "error": "Доступ только из локальной KarrentaOS" }),
        ));
    }
    Ok(())
}

fn dir_stats(root: &Path) -> (u64, u64) {
    let mut files = 0u64;
    let mut bytes = 0u64;
    let mut stack = vec![root.to_path_buf()];
    while let Some(dir) = stack.pop() {
        let Ok(entries) = std::fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let Ok(meta) = std::fs::symlink_metadata(entry.path()) else {
                continue;
            };
            if meta.file_type().is_symlink() {
                continue;
            }
            if meta.is_dir() {
                stack.push(entry.path());
            } else if meta.is_file() {
                files += 1;
                bytes = bytes.saturating_add(meta.len());
            }
        }
    }
    (files, bytes)
}

fn count_snapshots(workspace_root: Option<&Path>) -> u64 {
    let Some(root) = workspace_root else {
        return 0;
    };
    let dir = root.join(".karrenta-snapshots");
    let Ok(entries) = std::fs::read_dir(dir) else {
        return 0;
    };
    entries
        .flatten()
        .filter(|e| {
            e.file_name().to_string_lossy().ends_with(".json")
                && e.file_type().map(|t| t.is_file()).unwrap_or(false)
        })
        .count() as u64
}

pub async fn telemetry_middleware(
    State(state): State<Arc<SystemState>>,
    req: Request,
    next: Next,
) -> Response {
    let path = req.uri().path().to_string();
    if path == "/system/telemetry/stream"
        || (path == "/system/telemetry" && req.method() == axum::http::Method::DELETE)
    {
        if path == "/system/telemetry/stream" {
            state.http.record_subsystem(&path);
        }
        return next.run(req).await;
    }
    let started = Instant::now();
    let resp = next.run(req).await;
    let elapsed_us = started.elapsed().as_micros().min(u64::MAX as u128) as u64;
    state.http.record(&path, resp.status().as_u16(), elapsed_us);
    resp
}

pub fn system_router(state: Arc<SystemState>) -> Router {
    Router::new()
        .route("/system/health", get(handle_health))
        .route("/system/info", get(handle_info))
        .route(
            "/system/telemetry",
            get(handle_telemetry).delete(handle_clear_telemetry),
        )
        .route("/system/telemetry/stream", get(handle_telemetry_stream))
        .route("/system/telemetry/event", post(handle_telemetry_event))
        .with_state(state)
}

async fn handle_health(State(state): State<Arc<SystemState>>) -> Response {
    json_response(
        StatusCode::OK,
        json!({
            "ok": true,
            "engine": "rust",
            "version": state.bridge.version,
            "uptimeSeconds": state.started_at.elapsed().as_secs()
        }),
    )
}

async fn handle_info(State(state): State<Arc<SystemState>>, headers: HeaderMap) -> Response {
    if let Err(resp) = check_local_origin(&state.bridge, &headers) {
        return resp;
    }

    let shared_path = state.bridge.shared.clone();
    let (shared_files, shared_bytes) =
        tokio::task::spawn_blocking(move || dir_stats(&shared_path))
            .await
            .unwrap_or((0, 0));

    let drives = state.bridge.cached_devices().await;
    let removable_drives = drives.into_iter().filter(|d| d.kind == "removable").count();
    let current = state.current_sample().await;
    let meta = state.meta.read().await.clone();
    let history_samples = state.history.read().await.len();

    json_response(
        StatusCode::OK,
        json!({
            "engine": "rust",
            "version": state.bridge.version,
            "uptimeSeconds": state.started_at.elapsed().as_secs(),
            "pid": std::process::id(),
            "port": state.bridge.port(),
            "os": meta.os,
            "kernel": meta.kernel,
            "host": meta.host,
            "cpuBrand": meta.cpu_brand,
            "cpuCores": meta.cpu_cores,
            "cpuThreads": meta.cpu_threads,
            "cpuUsagePct": current.cpu_pct,
            "perCorePct": current.per_core_pct,
            "totalMemory": current.mem_total,
            "availableMemory": current.mem_available,
            "usedMemory": current.mem_used,
            "serverRssBytes": current.server_rss_bytes,
            "serverCpuPct": current.server_cpu_pct,
            "requestsTotal": current.requests_total,
            "errorsTotal": current.errors_total,
            "reqPerSec": current.req_per_sec,
            "avgLatencyMs": current.avg_latency_ms,
            "historySamples": history_samples,
            "sharedFiles": shared_files,
            "sharedBytes": shared_bytes,
            "removableDrives": removable_drives
        }),
    )
}

async fn handle_telemetry(State(state): State<Arc<SystemState>>, headers: HeaderMap) -> Response {
    if let Err(resp) = check_local_origin(&state.bridge, &headers) {
        return resp;
    }

    let shared_path = state.bridge.shared.clone();
    let ws_root = state.workspace_root.clone();
    let (shared_files, shared_bytes, snapshots_count) = tokio::task::spawn_blocking(move || {
        let (f, b) = dir_stats(&shared_path);
        let snaps = count_snapshots(ws_root.as_deref());
        (f, b, snaps)
    })
    .await
    .unwrap_or((0, 0, 0));

    let drives = state.bridge.cached_devices().await;
    let removable_drives = drives.into_iter().filter(|d| d.kind == "removable").count();
    let current = state.current_sample().await;
    let meta = state.meta.read().await.clone();
    let history: Vec<TelemetrySample> = state.history.read().await.iter().cloned().collect();
    let events: Vec<TelemetryEvent> = state.events.read().await.iter().cloned().collect();
    let (total, errors, avg_latency_ms) = state.http.totals();
    let by_subsystem = state.http.subsystems();

    json_response(
        StatusCode::OK,
        json!({
            "engine": "rust",
            "version": state.bridge.version,
            "uptimeSeconds": state.started_at.elapsed().as_secs(),
            "pid": std::process::id(),
            "port": state.bridge.port(),
            "os": meta.os,
            "kernel": meta.kernel,
            "host": meta.host,
            "cpuBrand": meta.cpu_brand,
            "cpuCores": meta.cpu_cores,
            "cpuThreads": meta.cpu_threads,
            "current": current,
            "history": history,
            "http": {
                "total": total,
                "errors": errors,
                "rps": current.req_per_sec,
                "avgLatencyMs": avg_latency_ms,
                "bySubsystem": by_subsystem
            },
            "storage": {
                "sharedFiles": shared_files,
                "sharedBytes": shared_bytes,
                "removableDrives": removable_drives,
                "snapshotsCount": snapshots_count
            },
            "events": events
        }),
    )
}

async fn handle_telemetry_stream(
    State(state): State<Arc<SystemState>>,
    headers: HeaderMap,
) -> Response {
    if let Err(resp) = check_local_origin(&state.bridge, &headers) {
        return resp;
    }

    let initial = state.current_sample().await;
    let mut rx = state.tx.subscribe();
    let (tx, mut out_rx) = mpsc::channel::<Event>(16);

    tokio::spawn(async move {
        let initial_data = serde_json::to_string(&initial).unwrap_or_else(|_| "{}".into());
        if tx
            .send(
                Event::default()
                    .event("tick")
                    .retry(Duration::from_secs(2))
                    .data(initial_data),
            )
            .await
            .is_err()
        {
            return;
        }
        loop {
            tokio::select! {
                msg = rx.recv() => {
                    match msg {
                        Ok(sample) => {
                            let data = serde_json::to_string(&sample).unwrap_or_else(|_| "{}".into());
                            if tx.send(Event::default().event("tick").data(data)).await.is_err() {
                                break;
                            }
                        }
                        Err(broadcast::error::RecvError::Lagged(_)) => continue,
                        Err(broadcast::error::RecvError::Closed) => break,
                    }
                }
                _ = tx.closed() => break,
            }
        }
    });

    let stream = futures_util::stream::poll_fn(move |cx| {
        out_rx
            .poll_recv(cx)
            .map(|opt| opt.map(Ok::<Event, Infallible>))
    });

    let mut resp = Sse::new(stream)
        .keep_alive(KeepAlive::new().interval(Duration::from_secs(15)).text("ping"))
        .into_response();
    resp.headers_mut()
        .insert(header::CACHE_CONTROL, "no-cache".parse().unwrap());
    resp.headers_mut()
        .insert("x-accel-buffering", "no".parse().unwrap());
    resp
}

async fn handle_telemetry_event(
    State(state): State<Arc<SystemState>>,
    headers: HeaderMap,
    req: Request,
) -> Response {
    if let Err(resp) = check_local_origin(&state.bridge, &headers) {
        return resp;
    }

    let Ok(bytes) = to_bytes(req.into_body(), MAX_EVENT_BODY).await else {
        return json_response(
            StatusCode::PAYLOAD_TOO_LARGE,
            json!({ "error": "Слишком большой размер события (макс. 16 КБ)" }),
        );
    };

    let Ok(payload) = serde_json::from_slice::<EventPayload>(&bytes) else {
        return json_response(
            StatusCode::BAD_REQUEST,
            json!({ "error": "Неверный формат JSON события" }),
        );
    };

    let kind = sanitize_text(&payload.kind, 48);
    let label = sanitize_text(&payload.label, 180);
    if kind.is_empty() || label.is_empty() {
        return json_response(
            StatusCode::BAD_REQUEST,
            json!({ "error": "Поля kind и label обязательны" }),
        );
    }

    let detail = payload.detail.filter(|v| {
        serde_json::to_vec(v)
            .map(|b| b.len() <= MAX_EVENT_DETAIL_BYTES)
            .unwrap_or(false)
    });

    let count = state
        .push_event(TelemetryEvent {
            ts: now_ms(),
            kind,
            label,
            detail,
        })
        .await;

    json_response(StatusCode::OK, json!({ "ok": true, "count": count }))
}

async fn handle_clear_telemetry(
    State(state): State<Arc<SystemState>>,
    headers: HeaderMap,
) -> Response {
    if let Err(resp) = check_local_origin(&state.bridge, &headers) {
        return resp;
    }
    state.reset().await;
    json_response(StatusCode::OK, json!({ "ok": true }))
}
