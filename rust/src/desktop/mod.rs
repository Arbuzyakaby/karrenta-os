//! Desktop-exclusive backend API (`/desktop/*`) for KarrentaOS 7.2 Windows App.
//!
//! When running inside `KarrentaOS.exe` (native Rust + WebView2), `DesktopState` is connected
//! to the native window/tray/hotkey loop via an unbounded channel (`DesktopCommand`) and streams
//! real-time events (global hotkeys, live Windows clipboard shelf captures, tray actions) over SSE.
//!
//! When running as headless `karrenta-server.exe` (browser/web mode), `DesktopState::new_headless()`
//! cleanly reports `desktop: false` so web users never see desktop-only UI or errors.

pub mod progress;
pub mod updater;
pub mod win32_native;

use axum::{
    extract::State,
    http::StatusCode,
    response::{
        sse::{Event, KeepAlive, Sse},
        IntoResponse,
    },
    routing::{get, post},
    Json, Router,
};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::VecDeque,
    convert::Infallible,
    path::PathBuf,
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc,
    },
    time::Duration,
};
use tokio::sync::{broadcast, mpsc, RwLock};

use updater::UpdateProgress;
use win32_native::PowerStatus;

const CLIPBOARD_HISTORY_CAP: usize = 50;
const EVENT_BUS_CAP: usize = 64;

/// Commands sent from the Axum HTTP API to the native `tao`/`wry` UI thread.
#[derive(Debug, Clone)]
pub enum DesktopCommand {
    SetAlwaysOnTop(bool),
    SetFullscreen(bool),
    SetOpacity(u8),
    SetDwmTheme { dark: bool, red_border: bool },
    SetMinimizeToTray(bool),
    ShowWindow,
    HideWindow,
    ToggleWindow,
    Quit,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipboardItem {
    pub id: u64,
    pub kind: String, // "text" | "url" | "color" | "code"
    pub text: String,
    pub preview: String,
    pub ts: i64,
    pub pinned: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopConfig {
    pub always_on_top: bool,
    pub fullscreen: bool,
    pub opacity: u8,
    pub minimize_to_tray: bool,
    pub clipboard_watch: bool,
    pub dwm_dark: bool,
    pub dwm_red_border: bool,
    pub autostart: bool,
}

impl Default for DesktopConfig {
    fn default() -> Self {
        Self {
            always_on_top: false,
            fullscreen: false,
            opacity: 100,
            minimize_to_tray: true,
            clipboard_watch: true,
            dwm_dark: false,
            dwm_red_border: true,
            autostart: win32_native::is_autostart_enabled(),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopSseEvent {
    #[serde(rename = "type")]
    pub kind: String,
    pub payload: Value,
    pub ts: i64,
}

pub struct DesktopState {
    pub is_native: bool,
    pub version: String,
    pub install_root: Option<PathBuf>,
    pub config: RwLock<DesktopConfig>,
    pub clipboard: RwLock<VecDeque<ClipboardItem>>,
    pub updater: RwLock<UpdateProgress>,
    next_clip_id: AtomicU64,
    cmd_tx: Option<mpsc::UnboundedSender<DesktopCommand>>,
    events: broadcast::Sender<DesktopSseEvent>,
}

impl DesktopState {
    pub fn new_headless(version: String) -> Arc<Self> {
        let (events, _) = broadcast::channel(EVENT_BUS_CAP);
        Arc::new(Self {
            is_native: false,
            version,
            install_root: None,
            config: RwLock::new(DesktopConfig::default()),
            clipboard: RwLock::new(VecDeque::with_capacity(CLIPBOARD_HISTORY_CAP)),
            updater: RwLock::new(UpdateProgress::default()),
            next_clip_id: AtomicU64::new(1),
            cmd_tx: None,
            events,
        })
    }

    pub fn new_native(
        version: String,
        install_root: PathBuf,
        cmd_tx: mpsc::UnboundedSender<DesktopCommand>,
    ) -> Arc<Self> {
        let (events, _) = broadcast::channel(EVENT_BUS_CAP);
        Arc::new(Self {
            is_native: true,
            version,
            install_root: Some(install_root),
            config: RwLock::new(DesktopConfig::default()),
            clipboard: RwLock::new(VecDeque::with_capacity(CLIPBOARD_HISTORY_CAP)),
            updater: RwLock::new(UpdateProgress::default()),
            next_clip_id: AtomicU64::new(1),
            cmd_tx: Some(cmd_tx),
            events,
        })
    }

    pub fn send_cmd(&self, cmd: DesktopCommand) {
        if let Some(tx) = &self.cmd_tx {
            let _ = tx.send(cmd);
        }
    }

    pub fn emit_event(&self, kind: &str, payload: Value) {
        let _ = self.events.send(DesktopSseEvent {
            kind: kind.to_string(),
            payload,
            ts: Utc::now().timestamp_millis(),
        });
    }

    pub async fn push_clipboard_text(&self, raw: String) -> Option<ClipboardItem> {
        let trimmed = raw.trim().to_string();
        if trimmed.is_empty() {
            return None;
        }
        // Cap individual clipboard entry at 32 KB
        let text: String = trimmed.chars().take(32_768).collect();
        let mut history = self.clipboard.write().await;
        if history.front().map(|i| i.text.as_str()) == Some(text.as_str()) {
            return None;
        }
        // Remove older unpinned duplicate
        if let Some(pos) = history.iter().position(|i| i.text == text && !i.pinned) {
            history.remove(pos);
        }
        let kind = classify_clipboard_text(&text);
        let preview = text.chars().take(160).collect::<String>();
        let item = ClipboardItem {
            id: self.next_clip_id.fetch_add(1, Ordering::Relaxed),
            kind: kind.to_string(),
            text,
            preview,
            ts: Utc::now().timestamp_millis(),
            pinned: false,
        };
        history.push_front(item.clone());
        while history.len() > CLIPBOARD_HISTORY_CAP {
            if let Some(idx) = history.iter().rposition(|i| !i.pinned) {
                history.remove(idx);
            } else {
                break;
            }
        }
        drop(history);
        self.emit_event("clipboard", serde_json::to_value(&item).unwrap_or(Value::Null));
        Some(item)
    }
}

pub fn classify_clipboard_text(text: &str) -> &'static str {
    let t = text.trim();
    if is_hex_color(t) {
        return "color";
    }
    if (t.starts_with("http://") || t.starts_with("https://")) && !t.contains(char::is_whitespace) {
        return "url";
    }
    if t.contains('\n')
        && (t.contains("fn ")
            || t.contains("function ")
            || t.contains("const ")
            || t.contains("import ")
            || t.contains("=>")
            || t.contains('{'))
    {
        return "code";
    }
    "text"
}

fn is_hex_color(s: &str) -> bool {
    let Some(hex) = s.strip_prefix('#') else {
        return false;
    };
    matches!(hex.len(), 3 | 4 | 6 | 8) && hex.bytes().all(|b| b.is_ascii_hexdigit())
}

pub fn desktop_router(state: Arc<DesktopState>) -> Router {
    Router::new()
        .route("/desktop/status", get(get_status))
        .route("/desktop/config", get(get_config).post(update_config))
        .route("/desktop/power", get(get_power))
        .route("/desktop/autostart", get(get_autostart).post(set_autostart))
        .route("/desktop/window", post(window_action))
        .route("/desktop/screenshot", post(take_screenshot))
        .route("/desktop/clipboard", get(get_clipboard).post(clipboard_action))
        .route("/desktop/update/status", get(get_update_status))
        .route("/desktop/update/check", post(check_update_route))
        .route("/desktop/update/install", post(install_update_route))
        .route("/desktop/oobe", get(get_oobe_route).post(save_oobe_route))
        .route("/desktop/progress", get(get_progress_route).post(save_progress_route))
        .route("/desktop/progress/snapshots", get(list_snapshots_route))
        .route("/desktop/progress/restore", post(restore_snapshot_route))
        .route("/desktop/events", get(events_sse))
        .with_state(state)
}

async fn get_status(State(state): State<Arc<DesktopState>>) -> impl IntoResponse {
    let cfg = state.config.read().await.clone();
    let power: PowerStatus = if state.is_native {
        win32_native::get_power_status()
    } else {
        PowerStatus::default()
    };
    let clip_count = state.clipboard.read().await.len();
    Json(json!({
        "desktop": state.is_native,
        "platform": std::env::consts::OS,
        "arch": std::env::consts::ARCH,
        "version": state.version,
        "runtime": if state.is_native { "rust-webview2" } else { "web" },
        "hotkeys": {
            "toggleWindow": "Ctrl+Alt+K",
            "spotlight": "Ctrl+Alt+Space"
        },
        "config": cfg,
        "power": power,
        "clipboardCount": clip_count,
    }))
}

async fn get_config(State(state): State<Arc<DesktopState>>) -> impl IntoResponse {
    let cfg = state.config.read().await.clone();
    Json(json!({ "ok": true, "desktop": state.is_native, "config": cfg }))
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ConfigPatch {
    always_on_top: Option<bool>,
    fullscreen: Option<bool>,
    opacity: Option<u8>,
    minimize_to_tray: Option<bool>,
    clipboard_watch: Option<bool>,
    dwm_dark: Option<bool>,
    dwm_red_border: Option<bool>,
}

async fn update_config(
    State(state): State<Arc<DesktopState>>,
    Json(patch): Json<ConfigPatch>,
) -> impl IntoResponse {
    let mut cfg = state.config.write().await;
    if let Some(v) = patch.always_on_top {
        cfg.always_on_top = v;
        state.send_cmd(DesktopCommand::SetAlwaysOnTop(v));
    }
    if let Some(v) = patch.fullscreen {
        cfg.fullscreen = v;
        state.send_cmd(DesktopCommand::SetFullscreen(v));
    }
    if let Some(v) = patch.opacity {
        let clamped = v.clamp(45, 100);
        cfg.opacity = clamped;
        state.send_cmd(DesktopCommand::SetOpacity(clamped));
    }
    if let Some(v) = patch.minimize_to_tray {
        cfg.minimize_to_tray = v;
        state.send_cmd(DesktopCommand::SetMinimizeToTray(v));
    }
    if let Some(v) = patch.clipboard_watch {
        cfg.clipboard_watch = v;
    }
    let mut dwm_changed = false;
    if let Some(v) = patch.dwm_dark {
        cfg.dwm_dark = v;
        dwm_changed = true;
    }
    if let Some(v) = patch.dwm_red_border {
        cfg.dwm_red_border = v;
        dwm_changed = true;
    }
    if dwm_changed {
        state.send_cmd(DesktopCommand::SetDwmTheme {
            dark: cfg.dwm_dark,
            red_border: cfg.dwm_red_border,
        });
    }
    let snapshot = cfg.clone();
    drop(cfg);
    state.emit_event("config", serde_json::to_value(&snapshot).unwrap_or(Value::Null));
    Json(json!({ "ok": true, "config": snapshot }))
}

async fn get_power(State(state): State<Arc<DesktopState>>) -> impl IntoResponse {
    let power = if state.is_native {
        win32_native::get_power_status()
    } else {
        PowerStatus::default()
    };
    Json(json!({ "ok": true, "desktop": state.is_native, "power": power }))
}

async fn get_autostart(State(state): State<Arc<DesktopState>>) -> impl IntoResponse {
    let enabled = win32_native::is_autostart_enabled();
    state.config.write().await.autostart = enabled;
    Json(json!({ "ok": true, "enabled": enabled }))
}

#[derive(Debug, Deserialize)]
struct AutostartBody {
    enabled: bool,
}

async fn set_autostart(
    State(state): State<Arc<DesktopState>>,
    Json(body): Json<AutostartBody>,
) -> impl IntoResponse {
    if !state.is_native {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "ok": false, "error": "Автозапуск доступен только в десктоп-приложении" })),
        );
    }
    match win32_native::set_autostart_enabled(body.enabled) {
        Ok(enabled) => {
            state.config.write().await.autostart = enabled;
            state.emit_event("autostart", json!({ "enabled": enabled }));
            (StatusCode::OK, Json(json!({ "ok": true, "enabled": enabled })))
        }
        Err(err) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "ok": false, "error": err })),
        ),
    }
}

#[derive(Debug, Deserialize)]
struct WindowActionBody {
    action: String,
}

async fn window_action(
    State(state): State<Arc<DesktopState>>,
    Json(body): Json<WindowActionBody>,
) -> impl IntoResponse {
    if !state.is_native {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "ok": false, "error": "Управление окном доступно только в десктопе" })),
        );
    }
    match body.action.as_str() {
        "show" => state.send_cmd(DesktopCommand::ShowWindow),
        "hide" => state.send_cmd(DesktopCommand::HideWindow),
        "toggle" => state.send_cmd(DesktopCommand::ToggleWindow),
        "fullscreen-toggle" => {
            let mut cfg = state.config.write().await;
            cfg.fullscreen = !cfg.fullscreen;
            let next = cfg.fullscreen;
            drop(cfg);
            state.send_cmd(DesktopCommand::SetFullscreen(next));
            state.emit_event("fullscreen", json!({ "fullscreen": next }));
        }
        "topmost-toggle" => {
            let mut cfg = state.config.write().await;
            cfg.always_on_top = !cfg.always_on_top;
            let next = cfg.always_on_top;
            drop(cfg);
            state.send_cmd(DesktopCommand::SetAlwaysOnTop(next));
            state.emit_event("topmost", json!({ "alwaysOnTop": next }));
        }
        "quit" => state.send_cmd(DesktopCommand::Quit),
        other => {
            return (
                StatusCode::BAD_REQUEST,
                Json(json!({ "ok": false, "error": format!("Неизвестное действие: {other}") })),
            );
        }
    }
    (StatusCode::OK, Json(json!({ "ok": true })))
}

#[derive(Debug, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct ScreenshotBody {
    #[serde(default)]
    hide_self: bool,
}

async fn take_screenshot(
    State(state): State<Arc<DesktopState>>,
    body: Option<Json<ScreenshotBody>>,
) -> impl IntoResponse {
    if !state.is_native {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "ok": false, "error": "Снимок экрана Windows доступен только в десктоп-приложении" })),
        );
    }
    let hide_self = body.map(|b| b.hide_self).unwrap_or(false);
    if hide_self {
        state.send_cmd(DesktopCommand::HideWindow);
        tokio::time::sleep(Duration::from_millis(240)).await;
    }

    let capture = tokio::task::spawn_blocking(win32_native::capture_primary_screen_png).await;

    if hide_self {
        state.send_cmd(DesktopCommand::ShowWindow);
    }

    match capture {
        Ok(Ok(shot)) => {
            let b64 = BASE64.encode(&shot.png_bytes);
            let data_url = format!("data:image/png;base64,{b64}");
            let ts = Utc::now().format("%Y-%m-%d_%H-%M-%S");
            let filename = format!("Снимок_Windows_{ts}.png");
            (
                StatusCode::OK,
                Json(json!({
                    "ok": true,
                    "filename": filename,
                    "width": shot.width,
                    "height": shot.height,
                    "bytes": shot.png_bytes.len(),
                    "dataUrl": data_url,
                })),
            )
        }
        Ok(Err(err)) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "ok": false, "error": err })),
        ),
        Err(err) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "ok": false, "error": format!("Ошибка захвата экрана: {err}") })),
        ),
    }
}

async fn get_clipboard(State(state): State<Arc<DesktopState>>) -> impl IntoResponse {
    let items: Vec<ClipboardItem> = state.clipboard.read().await.iter().cloned().collect();
    let watch = state.config.read().await.clipboard_watch;
    Json(json!({
        "ok": true,
        "desktop": state.is_native,
        "watch": watch,
        "items": items,
    }))
}

#[derive(Debug, Deserialize)]
struct ClipboardActionBody {
    action: String,
    id: Option<u64>,
    text: Option<String>,
}

async fn clipboard_action(
    State(state): State<Arc<DesktopState>>,
    Json(body): Json<ClipboardActionBody>,
) -> impl IntoResponse {
    match body.action.as_str() {
        "pin" => {
            if let Some(id) = body.id {
                let mut hist = state.clipboard.write().await;
                if let Some(item) = hist.iter_mut().find(|i| i.id == id) {
                    item.pinned = !item.pinned;
                }
            }
        }
        "delete" => {
            if let Some(id) = body.id {
                let mut hist = state.clipboard.write().await;
                hist.retain(|i| i.id != id);
            }
        }
        "clear" => {
            let mut hist = state.clipboard.write().await;
            hist.retain(|i| i.pinned);
        }
        "copy" | "write" => {
            let text = if let Some(t) = body.text {
                Some(t)
            } else if let Some(id) = body.id {
                state
                    .clipboard
                    .read()
                    .await
                    .iter()
                    .find(|i| i.id == id)
                    .map(|i| i.text.clone())
            } else {
                None
            };
            if let Some(t) = text {
                let _ = crate::bridge::win32::set_clipboard_text(&t);
            }
        }
        _ => {
            return (
                StatusCode::BAD_REQUEST,
                Json(json!({ "ok": false, "error": "Неизвестное действие буфера" })),
            );
        }
    }
    let items: Vec<ClipboardItem> = state.clipboard.read().await.iter().cloned().collect();
    (StatusCode::OK, Json(json!({ "ok": true, "items": items })))
}

async fn get_update_status(State(state): State<Arc<DesktopState>>) -> impl IntoResponse {
    let up = state.updater.read().await.clone();
    Json(json!({ "ok": true, "update": up }))
}

async fn check_update_route(State(state): State<Arc<DesktopState>>) -> impl IntoResponse {
    match updater::check_for_updates(&state).await {
        Ok(up) => (StatusCode::OK, Json(json!({ "ok": true, "update": up }))),
        Err(err) => {
            let up = state.updater.read().await.clone();
            (
                StatusCode::BAD_GATEWAY,
                Json(json!({ "ok": false, "error": err, "update": up })),
            )
        }
    }
}

async fn install_update_route(State(state): State<Arc<DesktopState>>) -> impl IntoResponse {
    if !state.is_native {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "ok": false, "error": "Автоустановка доступна только в KarrentaOS.exe" })),
        );
    }
    let st = Arc::clone(&state);
    tokio::spawn(async move {
        if let Err(err) = updater::download_and_apply_update(Arc::clone(&st)).await {
            let mut up = st.updater.write().await;
            up.state = "error".to_string();
            up.error = Some(err);
            let snap = up.clone();
            drop(up);
            st.emit_event("update", serde_json::to_value(&snap).unwrap_or(Value::Null));
        }
    });
    (StatusCode::ACCEPTED, Json(json!({ "ok": true, "started": true })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct OobePostReq {
    completed: Option<bool>,
    reset: Option<bool>,
    profile_name: Option<String>,
    auto_save_progress: Option<bool>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ProgressSaveReq {
    payload: Value,
    label: Option<String>,
    #[serde(default)]
    create_snapshot: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ProgressRestoreReq {
    id: String,
}

async fn get_oobe_route(State(state): State<Arc<DesktopState>>) -> impl IntoResponse {
    if !state.is_native {
        return (
            StatusCode::OK,
            Json(json!({ "ok": true, "oobe": { "completed": true } })),
        );
    }
    let dir = progress::profile_dir(state.install_root.as_deref());
    let oobe = progress::load_oobe(&dir);
    (StatusCode::OK, Json(json!({ "ok": true, "oobe": oobe })))
}

async fn save_oobe_route(
    State(state): State<Arc<DesktopState>>,
    Json(req): Json<OobePostReq>,
) -> impl IntoResponse {
    if !state.is_native {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "ok": false, "error": "Доступно только в десктопном приложении KarrentaOS" })),
        );
    }
    let dir = progress::profile_dir(state.install_root.as_deref());
    let mut oobe = progress::load_oobe(&dir);
    if req.reset == Some(true) {
        oobe.completed = false;
        oobe.completed_at = None;
    } else if let Some(done) = req.completed {
        oobe.completed = done;
        if done {
            oobe.completed_at = Some(Utc::now().timestamp_millis());
        }
    }
    if let Some(name) = req.profile_name {
        let trimmed = name.trim();
        if !trimmed.is_empty() {
            oobe.profile_name = trimmed.chars().take(60).collect();
        }
    }
    if let Some(auto) = req.auto_save_progress {
        oobe.auto_save_progress = auto;
    }
    oobe.version = state.version.clone();
    match progress::save_oobe(&dir, &oobe) {
        Ok(()) => (StatusCode::OK, Json(json!({ "ok": true, "oobe": oobe }))),
        Err(err) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "ok": false, "error": err })),
        ),
    }
}

async fn get_progress_route(State(state): State<Arc<DesktopState>>) -> impl IntoResponse {
    if !state.is_native {
        return (
            StatusCode::OK,
            Json(json!({ "ok": true, "exists": false })),
        );
    }
    let dir = progress::profile_dir(state.install_root.as_deref());
    match progress::load_progress(&dir) {
        Ok(Some((env, verified, size_bytes))) => {
            let snapshots_count = progress::list_snapshots(&dir).len();
            (
                StatusCode::OK,
                Json(json!({
                    "ok": true,
                    "exists": true,
                    "verified": verified,
                    "savedAt": env.saved_at,
                    "revision": env.revision,
                    "label": env.label,
                    "sizeBytes": size_bytes,
                    "snapshotsCount": snapshots_count,
                    "payload": if verified { Some(env.payload) } else { None },
                })),
            )
        }
        Ok(None) => (
            StatusCode::OK,
            Json(json!({ "ok": true, "exists": false, "verified": true, "snapshotsCount": 0 })),
        ),
        Err(err) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "ok": false, "error": err })),
        ),
    }
}

async fn save_progress_route(
    State(state): State<Arc<DesktopState>>,
    Json(req): Json<ProgressSaveReq>,
) -> impl IntoResponse {
    if !state.is_native {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "ok": false, "error": "Сохранение на диск доступно только в десктопном приложении" })),
        );
    }
    let dir = progress::profile_dir(state.install_root.as_deref());
    match progress::save_progress(&dir, req.payload, req.label, req.create_snapshot) {
        Ok((env, size_bytes, snapshots_count)) => (
            StatusCode::OK,
            Json(json!({
                "ok": true,
                "savedAt": env.saved_at,
                "revision": env.revision,
                "label": env.label,
                "sizeBytes": size_bytes,
                "verified": true,
                "snapshotsCount": snapshots_count,
            })),
        ),
        Err(err) => (
            StatusCode::BAD_REQUEST,
            Json(json!({ "ok": false, "error": err })),
        ),
    }
}

async fn list_snapshots_route(State(state): State<Arc<DesktopState>>) -> impl IntoResponse {
    if !state.is_native {
        return (StatusCode::OK, Json(json!({ "ok": true, "snapshots": [] })));
    }
    let dir = progress::profile_dir(state.install_root.as_deref());
    let snapshots = progress::list_snapshots(&dir);
    (
        StatusCode::OK,
        Json(json!({ "ok": true, "snapshots": snapshots })),
    )
}

async fn restore_snapshot_route(
    State(state): State<Arc<DesktopState>>,
    Json(req): Json<ProgressRestoreReq>,
) -> impl IntoResponse {
    if !state.is_native {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "ok": false, "error": "Доступно только в десктопном приложении" })),
        );
    }
    let dir = progress::profile_dir(state.install_root.as_deref());
    match progress::restore_snapshot(&dir, &req.id) {
        Ok((env, verified)) => (
            StatusCode::OK,
            Json(json!({
                "ok": true,
                "verified": verified,
                "savedAt": env.saved_at,
                "revision": env.revision,
                "label": env.label,
                "payload": env.payload,
            })),
        ),
        Err(err) => (
            StatusCode::BAD_REQUEST,
            Json(json!({ "ok": false, "error": err })),
        ),
    }
}

async fn events_sse(
    State(state): State<Arc<DesktopState>>,
) -> Sse<impl futures_util::Stream<Item = Result<Event, Infallible>>> {
    let rx = state.events.subscribe();
    let stream = async_stream_from_broadcast(rx);
    Sse::new(stream).keep_alive(KeepAlive::new().interval(Duration::from_secs(20)))
}

fn async_stream_from_broadcast(
    rx: broadcast::Receiver<DesktopSseEvent>,
) -> impl futures_util::Stream<Item = Result<Event, Infallible>> {
    futures_util::stream::unfold(rx, |mut rx| async move {
        loop {
            match rx.recv().await {
                Ok(ev) => {
                    let data = serde_json::to_string(&ev).unwrap_or_else(|_| "{}".to_string());
                    return Some((Ok(Event::default().event("desktop").data(data)), rx));
                }
                Err(broadcast::error::RecvError::Lagged(_)) => continue,
                Err(broadcast::error::RecvError::Closed) => return None,
            }
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classifies_clipboard_kinds() {
        assert_eq!(classify_clipboard_text("#EF4444"), "color");
        assert_eq!(classify_clipboard_text("#0a0a0a"), "color");
        assert_eq!(classify_clipboard_text("https://karrenta.os/docs"), "url");
        assert_eq!(
            classify_clipboard_text("const x = 1;\nfunction run() { return x; }"),
            "code"
        );
        assert_eq!(classify_clipboard_text("Привет, KarrentaOS 7.2"), "text");
    }

    #[test]
    fn generates_mosaic_icon_dimensions() {
        let rgba = win32_native::generate_mosaic_icon_rgba(32);
        assert_eq!(rgba.len(), 32 * 32 * 4);
    }

    #[tokio::test]
    async fn clipboard_history_deduplicates_and_caps() {
        let state = DesktopState::new_headless("7.2.0".to_string());
        assert!(state.push_clipboard_text("hello".to_string()).await.is_some());
        assert!(state.push_clipboard_text("hello".to_string()).await.is_none());
        assert!(state.push_clipboard_text("#EF4444".to_string()).await.is_some());
        let list = state.clipboard.read().await;
        assert_eq!(list.len(), 2);
        assert_eq!(list[0].kind, "color");
        assert_eq!(list[1].text, "hello");
    }
}
