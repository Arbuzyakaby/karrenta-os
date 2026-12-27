pub mod validation;
pub mod win32;

use axum::{
    body::Body,
    extract::{Query, Request, State},
    http::{header, HeaderMap, StatusCode},
    response::{
        sse::{Event, KeepAlive, Sse},
        IntoResponse, Response,
    },
    routing::{get, post},
    Router,
};
use base64::Engine as _;
use futures_util::StreamExt;
use notify::{EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use percent_encoding::{utf8_percent_encode, NON_ALPHANUMERIC};
use rand::RngCore;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::{HashMap, HashSet},
    convert::Infallible,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicUsize, Ordering},
        Arc,
    },
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use subtle::ConstantTimeEq;
use sysinfo::System;
use tokio::{
    fs::OpenOptions,
    io::AsyncWriteExt,
    sync::{broadcast, Mutex},
};
use tokio_util::io::ReaderStream;
use url::Url;

use validation::{
    is_text_ext, knfs_readable, numbered_name, parts, safe_directory, safe_file, type_of,
    valid_shared_name, DriveInfo, MAX_KNFS, UPLOAD_MAX,
};

pub type DrivesFn = Arc<dyn Fn() -> Vec<DriveInfo> + Send + Sync>;
pub type LaunchFn = Arc<dyn Fn(&str, &[&str]) -> Result<(), String> + Send + Sync>;
pub type DeviceRootFn = Arc<dyn Fn(&str) -> PathBuf + Send + Sync>;

pub struct BridgeState {
    pub token: String,
    pub shared: PathBuf,
    pub port: u16,
    pub platform: String,
    pub version: String,
    pub origins: HashSet<String>,
    pub drives_fn: DrivesFn,
    pub launch_fn: LaunchFn,
    pub device_root_fn: DeviceRootFn,
    drives_cache: Mutex<(Instant, Vec<DriveInfo>)>,
    events_tx: broadcast::Sender<(String, String)>,
    watcher_guard: Mutex<Option<RecommendedWatcher>>,
    listener_count: AtomicUsize,
}

impl BridgeState {
    pub fn new(shared: PathBuf, port: u16, version: String) -> Arc<Self> {
        let mut token_bytes = [0u8; 32];
        rand::rng().fill_bytes(&mut token_bytes);
        let token = hex::encode(token_bytes);
        let platform = if cfg!(windows) {
            "win32".to_string()
        } else if cfg!(target_os = "macos") {
            "darwin".to_string()
        } else {
            "linux".to_string()
        };
        Self::with_hooks(
            shared,
            port,
            version,
            token,
            platform,
            Arc::new(win32::list_drives_native),
            Arc::new(win32::launch_detached),
            Arc::new(|drive| PathBuf::from(format!("{drive}:\\"))),
        )
    }

    #[allow(clippy::too_many_arguments)]
    pub fn with_hooks(
        shared: PathBuf,
        port: u16,
        version: String,
        token: String,
        platform: String,
        drives_fn: DrivesFn,
        launch_fn: LaunchFn,
        device_root_fn: DeviceRootFn,
    ) -> Arc<Self> {
        let mut origins = HashSet::new();
        origins.insert(format!("http://127.0.0.1:{port}"));
        origins.insert(format!("http://localhost:{port}"));
        let (events_tx, _) = broadcast::channel(64);
        Arc::new(Self {
            token,
            shared,
            port,
            platform,
            version,
            origins,
            drives_fn,
            launch_fn,
            device_root_fn,
            drives_cache: Mutex::new((Instant::now() - Duration::from_secs(10), Vec::new())),
            events_tx,
            watcher_guard: Mutex::new(None),
            listener_count: AtomicUsize::new(0),
        })
    }

    pub fn port(&self) -> u16 {
        self.port
    }

    pub fn is_local_origin(&self, headers: &HeaderMap) -> bool {
        self.valid_origin(headers)
    }

    pub async fn cached_devices(&self) -> Vec<DriveInfo> {
        self.devices(false).await
    }

    fn valid_origin(&self, headers: &HeaderMap) -> bool {
        let host = headers
            .get(header::HOST)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("");
        if !self.origins.contains(&format!("http://{host}")) {
            return false;
        }
        if let Some(origin) = headers.get(header::ORIGIN).and_then(|v| v.to_str().ok()) {
            if !self.origins.contains(origin) {
                return false;
            }
        }
        if headers
            .get("sec-fetch-site")
            .and_then(|v| v.to_str().ok())
            == Some("cross-site")
        {
            return false;
        }
        true
    }

    fn valid_token(&self, supplied: Option<&str>) -> bool {
        let Some(val) = supplied else {
            return false;
        };
        let a = val.as_bytes();
        let b = self.token.as_bytes();
        a.len() == b.len() && bool::from(a.ct_eq(b))
    }

    async fn devices(&self, fresh: bool) -> Vec<DriveInfo> {
        if self.platform != "win32" {
            return Vec::new();
        }
        let mut guard = self.drives_cache.lock().await;
        if !fresh && guard.0.elapsed() < Duration::from_secs(3) {
            return guard.1.clone();
        }
        let f = self.drives_fn.clone();
        let list = tokio::task::spawn_blocking(move || f())
            .await
            .unwrap_or_default();
        guard.0 = Instant::now();
        guard.1 = list.clone();
        list
    }

    async fn ensure_watcher(self: &Arc<Self>) {
        let mut guard = self.watcher_guard.lock().await;
        if guard.is_some() {
            return;
        }
        let tx = self.events_tx.clone();
        let last_sent = Arc::new(std::sync::Mutex::new(Instant::now() - Duration::from_secs(1)));
        let watcher = notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
            if let Ok(event) = res {
                if matches!(
                    event.kind,
                    EventKind::Create(_) | EventKind::Modify(_) | EventKind::Remove(_)
                ) {
                    let mut last = last_sent.lock().unwrap();
                    if last.elapsed() >= Duration::from_millis(200) {
                        *last = Instant::now();
                        let at = SystemTime::now()
                            .duration_since(UNIX_EPOCH)
                            .map(|d| d.as_millis() as u64)
                            .unwrap_or(0);
                        let _ = tx.send(("files".to_string(), json!({ "at": at }).to_string()));
                    }
                }
            }
        });
        if let Ok(mut w) = watcher {
            let watch_target = std::fs::canonicalize(&self.shared)
                .unwrap_or_else(|_| self.shared.clone());
            if w.watch(&watch_target, RecursiveMode::Recursive).is_ok() {
                *guard = Some(w);
            }
        }
    }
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

fn err_response(status: StatusCode, msg: impl AsRef<str>) -> Response {
    let trimmed: String = msg.as_ref().chars().take(180).collect();
    json_response(status, json!({ "error": trimmed }))
}

fn check_origin(state: &BridgeState, headers: &HeaderMap) -> Result<(), Response> {
    if !state.valid_origin(headers) {
        return Err(err_response(
            StatusCode::FORBIDDEN,
            "Доступ только из локальной KarrentaOS",
        ));
    }
    Ok(())
}

fn check_auth(state: &BridgeState, headers: &HeaderMap) -> Result<(), Response> {
    check_origin(state, headers)?;
    let supplied = headers
        .get("x-karrenta-token")
        .and_then(|v| v.to_str().ok());
    if !state.valid_token(supplied) {
        return Err(err_response(
            StatusCode::UNAUTHORIZED,
            "Подключите Windows заново",
        ));
    }
    Ok(())
}

async fn read_json_body<T: for<'de> Deserialize<'de>>(req: Request) -> Result<T, Response> {
    let ct = req
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    if !ct.starts_with("application/json") {
        return Err(err_response(StatusCode::BAD_REQUEST, "Нужен JSON"));
    }
    let limit = (MAX_KNFS as f64 * 1.4) as usize + 4096;
    let bytes = axum::body::to_bytes(req.into_body(), limit)
        .await
        .map_err(|_| err_response(StatusCode::BAD_REQUEST, "Файл больше 2 МБ"))?;
    serde_json::from_slice(&bytes)
        .map_err(|_| err_response(StatusCode::BAD_REQUEST, "Некорректный JSON"))
}

async fn ensure_shared_dir(shared: &Path) -> Result<(), Response> {
    tokio::fs::create_dir_all(shared)
        .await
        .map_err(|e| err_response(StatusCode::BAD_REQUEST, e.to_string()))?;
    let meta = tokio::fs::symlink_metadata(shared)
        .await
        .map_err(|e| err_response(StatusCode::BAD_REQUEST, e.to_string()))?;
    if meta.file_type().is_symlink() {
        return Err(err_response(
            StatusCode::BAD_REQUEST,
            "Общая папка не должна быть ссылкой",
        ));
    }
    Ok(())
}

async fn receive_stream(
    req: Request,
    directory: &Path,
    original: &str,
) -> Result<(String, u64), Response> {
    let declared: Option<u64> = req
        .headers()
        .get(header::CONTENT_LENGTH)
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.parse().ok());
    let is_chunked = req
        .headers()
        .get(header::TRANSFER_ENCODING)
        .and_then(|v| v.to_str().ok())
        .map(|s| s.contains("chunked"))
        .unwrap_or(false);

    if declared.is_none() && !is_chunked {
        return Err(err_response(
            StatusCode::BAD_REQUEST,
            "Неизвестен размер файла",
        ));
    }
    if let Some(len) = declared {
        if len > UPLOAD_MAX {
            return Err(err_response(
                StatusCode::PAYLOAD_TOO_LARGE,
                "Файл больше 512 МБ",
            ));
        }
    }

    let mut chosen = None;
    for n in 1..1000u32 {
        let candidate_name = numbered_name(original, n);
        let candidate_path = directory.join(&candidate_name);
        match OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&candidate_path)
            .await
        {
            Ok(file) => {
                chosen = Some((file, candidate_name, candidate_path));
                break;
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(err_response(StatusCode::BAD_REQUEST, e.to_string())),
        }
    }

    let Some((mut file, name, path)) = chosen else {
        return Err(err_response(
            StatusCode::BAD_REQUEST,
            "Слишком много файлов с таким именем",
        ));
    };

    let mut size: u64 = 0;
    let mut stream = req.into_body().into_data_stream();
    while let Some(chunk_res) = stream.next().await {
        let chunk = match chunk_res {
            Ok(c) => c,
            Err(_) => {
                drop(file);
                let _ = tokio::fs::remove_file(&path).await;
                return Err(err_response(StatusCode::BAD_REQUEST, "Передача прервалась"));
            }
        };
        size += chunk.len() as u64;
        if size > UPLOAD_MAX {
            drop(file);
            let _ = tokio::fs::remove_file(&path).await;
            return Err(err_response(
                StatusCode::PAYLOAD_TOO_LARGE,
                "Файл больше 512 МБ",
            ));
        }
        if let Err(e) = file.write_all(&chunk).await {
            drop(file);
            let _ = tokio::fs::remove_file(&path).await;
            let msg = if e.raw_os_error() == Some(112) {
                "На диске нет места".to_string()
            } else {
                e.to_string()
            };
            return Err(err_response(StatusCode::BAD_REQUEST, msg));
        }
    }

    if let Some(expected) = declared {
        if size != expected {
            drop(file);
            let _ = tokio::fs::remove_file(&path).await;
            return Err(err_response(StatusCode::BAD_REQUEST, "Передача прервалась"));
        }
    }

    if let Err(e) = file.flush().await {
        drop(file);
        let _ = tokio::fs::remove_file(&path).await;
        return Err(err_response(StatusCode::BAD_REQUEST, e.to_string()));
    }

    Ok((name, size))
}

pub fn bridge_router(state: Arc<BridgeState>) -> Router {
    Router::new()
        .route("/bridge/session", get(handle_session))
        .route("/bridge/events", get(handle_events))
        .route("/bridge/status", get(handle_status))
        .route("/bridge/devices", get(handle_devices))
        .route("/bridge/files", get(handle_files))
        .route("/bridge/folder", post(handle_folder))
        .route("/bridge/file", get(handle_file))
        .route("/bridge/download", get(handle_download))
        .route("/bridge/upload", post(handle_upload))
        .route("/bridge/export", post(handle_export))
        .route("/bridge/device-upload", post(handle_device_upload))
        .route("/bridge/open-drive", post(handle_open_drive))
        .route("/bridge/open-url", post(handle_open_url))
        .route("/bridge/open-file", post(handle_open_file))
        .route("/bridge/open-folder", post(handle_open_folder))
        .route("/bridge/open", post(handle_open_app))
        .route(
            "/bridge/clipboard",
            get(handle_clipboard_get).post(handle_clipboard_post),
        )
        .fallback(handle_bridge_not_found)
        .with_state(state)
}

async fn handle_bridge_not_found(
    State(state): State<Arc<BridgeState>>,
    headers: HeaderMap,
) -> Response {
    if let Err(r) = check_auth(&state, &headers) {
        return r;
    }
    err_response(StatusCode::NOT_FOUND, "Действие не найдено")
}

async fn handle_session(State(state): State<Arc<BridgeState>>, headers: HeaderMap) -> Response {
    if let Err(r) = check_origin(&state, &headers) {
        return r;
    }
    json_response(
        StatusCode::OK,
        json!({
            "token": state.token,
            "platform": state.platform,
            "version": state.version,
            "protocolVersion": 3,
            "localOnly": true,
            "limits": { "upload": UPLOAD_MAX, "knfs": MAX_KNFS },
            "features": ["upload", "download", "devices", "events", "open-url"]
        }),
    )
}

async fn handle_events(
    State(state): State<Arc<BridgeState>>,
    headers: HeaderMap,
    Query(params): Query<HashMap<String, String>>,
) -> Response {
    if let Err(r) = check_origin(&state, &headers) {
        return r;
    }
    if !state.valid_token(params.get("token").map(|s| s.as_str())) {
        return err_response(StatusCode::UNAUTHORIZED, "Подключите Windows заново");
    }
    let _ = tokio::fs::create_dir_all(&state.shared).await;
    state.ensure_watcher().await;
    state.listener_count.fetch_add(1, Ordering::Relaxed);

    let mut rx = state.events_tx.subscribe();
    let version = state.version.clone();
    let state_poll = state.clone();

    let stream = async_stream(version, &mut rx, state_poll);
    Sse::new(stream)
        .keep_alive(KeepAlive::new().interval(Duration::from_secs(20)).text("ping"))
        .into_response()
}

fn async_stream(
    version: String,
    rx: &mut broadcast::Receiver<(String, String)>,
    state: Arc<BridgeState>,
) -> impl futures_util::Stream<Item = Result<Event, Infallible>> {
    let mut rx = rx.resubscribe();
    let (tx, mut out_rx) = tokio::sync::mpsc::channel::<Event>(32);

    tokio::spawn(async move {
        let hello = Event::default()
            .event("hello")
            .retry(Duration::from_secs(2))
            .data(json!({ "version": version }).to_string());
        if tx.send(hello).await.is_err() {
            state.listener_count.fetch_sub(1, Ordering::Relaxed);
            return;
        }

        let mut drive_tick = tokio::time::interval(Duration::from_secs(3));
        let mut last_drives = String::new();

        loop {
            tokio::select! {
                msg = rx.recv() => {
                    match msg {
                        Ok((ev, data)) => {
                            if tx.send(Event::default().event(ev).data(data)).await.is_err() {
                                break;
                            }
                        }
                        Err(broadcast::error::RecvError::Lagged(_)) => continue,
                        Err(broadcast::error::RecvError::Closed) => break,
                    }
                }
                _ = drive_tick.tick(), if state.platform == "win32" => {
                    let list = state.devices(true).await;
                    let key = serde_json::to_string(&list).unwrap_or_default();
                    if key != last_drives {
                        last_drives = key;
                        let ev = Event::default()
                            .event("devices")
                            .data(json!({ "devices": list }).to_string());
                        if tx.send(ev).await.is_err() {
                            break;
                        }
                    }
                }
                _ = tx.closed() => break,
            }
        }
        state.listener_count.fetch_sub(1, Ordering::Relaxed);
    });

    futures_util::stream::poll_fn(move |cx| out_rx.poll_recv(cx).map(|opt| opt.map(Ok)))
}

async fn handle_status(State(state): State<Arc<BridgeState>>, headers: HeaderMap) -> Response {
    if let Err(r) = check_auth(&state, &headers) {
        return r;
    }
    let mut sys = System::new();
    sys.refresh_memory();
    let cpus = std::thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(1);
    let release = System::os_version().unwrap_or_default();
    let host = System::host_name().unwrap_or_default();
    let total_memory = sys.total_memory();
    let free_memory = sys.available_memory();
    let uptime = System::uptime();
    let apps: Vec<&str> = if state.platform == "win32" {
        vec!["notepad", "calculator", "explorer", "settings"]
    } else {
        vec![]
    };
    json_response(
        StatusCode::OK,
        json!({
            "platform": state.platform,
            "release": release,
            "host": host,
            "cpus": cpus,
            "totalMemory": total_memory,
            "freeMemory": free_memory,
            "uptime": uptime,
            "sharedFolder": state.shared.to_string_lossy(),
            "apps": apps
        }),
    )
}

async fn handle_devices(State(state): State<Arc<BridgeState>>, headers: HeaderMap) -> Response {
    if let Err(r) = check_auth(&state, &headers) {
        return r;
    }
    let list = state.devices(false).await;
    json_response(StatusCode::OK, json!({ "devices": list }))
}

#[derive(Serialize)]
struct FileEntry {
    name: String,
    path: String,
    size: u64,
    #[serde(rename = "type")]
    mime_type: String,
    modified: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    knfs: Option<bool>,
}

async fn handle_files(
    State(state): State<Arc<BridgeState>>,
    headers: HeaderMap,
    Query(params): Query<HashMap<String, String>>,
) -> Response {
    if let Err(r) = check_auth(&state, &headers) {
        return r;
    }
    if let Err(r) = ensure_shared_dir(&state.shared).await {
        return r;
    }
    let relative = params.get("path").map(|s| s.as_str()).unwrap_or("");
    let directory = match safe_directory(relative, &state.shared).await {
        Ok(d) => d,
        Err(msg) => return err_response(StatusCode::BAD_REQUEST, msg),
    };
    let mut entries = match tokio::fs::read_dir(&directory).await {
        Ok(rd) => rd,
        Err(e) => return err_response(StatusCode::BAD_REQUEST, e.to_string()),
    };
    let mut files = Vec::new();
    while let Ok(Some(entry)) = entries.next_entry().await {
        let name = entry.file_name().to_string_lossy().to_string();
        let rel_path = if relative.is_empty() {
            name.clone()
        } else {
            format!("{relative}/{name}")
        };
        let Ok(meta) = tokio::fs::symlink_metadata(entry.path()).await else {
            continue;
        };
        if meta.file_type().is_symlink() {
            continue;
        }
        let modified = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_secs_f64() * 1000.0)
            .unwrap_or(0.0);

        if meta.is_dir() {
            if parts(&rel_path, true).is_ok() {
                files.push(FileEntry {
                    name,
                    path: rel_path,
                    size: 0,
                    mime_type: "folder".to_string(),
                    modified,
                    knfs: None,
                });
            }
        } else if valid_shared_name(&name) && meta.len() <= UPLOAD_MAX {
            if let Some(mime) = type_of(&name) {
                files.push(FileEntry {
                    name: name.clone(),
                    path: rel_path,
                    size: meta.len(),
                    mime_type: mime.to_string(),
                    modified,
                    knfs: Some(knfs_readable(&name) && meta.len() <= MAX_KNFS),
                });
            }
        }
    }
    json_response(StatusCode::OK, json!({ "path": relative, "files": files }))
}

#[derive(Deserialize)]
struct FolderBody {
    path: String,
}

async fn handle_folder(State(state): State<Arc<BridgeState>>, req: Request) -> Response {
    if let Err(r) = check_auth(&state, req.headers()) {
        return r;
    }
    if let Err(r) = ensure_shared_dir(&state.shared).await {
        return r;
    }
    let data: FolderBody = match read_json_body(req).await {
        Ok(d) => d,
        Err(r) => return r,
    };
    let pieces = match parts(&data.path, true) {
        Ok(p) if !p.is_empty() => p,
        Ok(_) => return err_response(StatusCode::BAD_REQUEST, "Укажите имя папки"),
        Err(msg) => return err_response(StatusCode::BAD_REQUEST, msg),
    };
    let parent_rel = pieces[..pieces.len() - 1].join("/");
    let parent = match safe_directory(&parent_rel, &state.shared).await {
        Ok(p) => p,
        Err(msg) => return err_response(StatusCode::BAD_REQUEST, msg),
    };
    if let Err(e) = tokio::fs::create_dir(parent.join(pieces.last().unwrap())).await {
        return err_response(StatusCode::BAD_REQUEST, e.to_string());
    }
    json_response(StatusCode::CREATED, json!({ "path": data.path }))
}

async fn handle_file(
    State(state): State<Arc<BridgeState>>,
    headers: HeaderMap,
    Query(params): Query<HashMap<String, String>>,
) -> Response {
    if let Err(r) = check_auth(&state, &headers) {
        return r;
    }
    if let Err(r) = ensure_shared_dir(&state.shared).await {
        return r;
    }
    let name = params.get("name").map(|s| s.as_str()).unwrap_or("");
    if !knfs_readable(name) {
        return err_response(
            StatusCode::BAD_REQUEST,
            "В KNFS можно забрать только текст и изображения",
        );
    }
    let (path, _) = match safe_file(name, &state.shared, MAX_KNFS).await {
        Ok(v) => v,
        Err(msg) => return err_response(StatusCode::BAD_REQUEST, msg),
    };
    let data = match tokio::fs::read(&path).await {
        Ok(d) => d,
        Err(e) => return err_response(StatusCode::BAD_REQUEST, e.to_string()),
    };
    let mime = type_of(name).unwrap_or("application/octet-stream");
    let content = if mime.starts_with("image/") {
        base64::engine::general_purpose::STANDARD.encode(&data)
    } else {
        String::from_utf8_lossy(&data).into_owned()
    };
    let short_name = name.rsplit('/').next().unwrap_or(name);
    json_response(
        StatusCode::OK,
        json!({
            "name": short_name,
            "path": name,
            "type": mime,
            "content": content
        }),
    )
}

async fn handle_download(
    State(state): State<Arc<BridgeState>>,
    headers: HeaderMap,
    Query(params): Query<HashMap<String, String>>,
) -> Response {
    if let Err(r) = check_auth(&state, &headers) {
        return r;
    }
    if let Err(r) = ensure_shared_dir(&state.shared).await {
        return r;
    }
    let name = params.get("name").map(|s| s.as_str()).unwrap_or("");
    let (path, size) = match safe_file(name, &state.shared, UPLOAD_MAX).await {
        Ok(v) => v,
        Err(msg) => return err_response(StatusCode::BAD_REQUEST, msg),
    };
    let file = match tokio::fs::File::open(&path).await {
        Ok(f) => f,
        Err(e) => return err_response(StatusCode::BAD_REQUEST, e.to_string()),
    };
    let short_name = name.rsplit('/').next().unwrap_or(name);
    let encoded_name = utf8_percent_encode(short_name, NON_ALPHANUMERIC).to_string();
    let stream = ReaderStream::new(file);
    Response::builder()
        .status(StatusCode::OK)
        .header(
            header::CONTENT_TYPE,
            type_of(name).unwrap_or("application/octet-stream"),
        )
        .header(header::CONTENT_LENGTH, size.to_string())
        .header(
            header::CONTENT_DISPOSITION,
            format!("attachment; filename*=UTF-8''{encoded_name}"),
        )
        .header(header::CACHE_CONTROL, "no-store")
        .header("x-content-type-options", "nosniff")
        .body(Body::from_stream(stream))
        .unwrap()
}

async fn handle_upload(
    State(state): State<Arc<BridgeState>>,
    Query(params): Query<HashMap<String, String>>,
    req: Request,
) -> Response {
    if let Err(r) = check_auth(&state, req.headers()) {
        return r;
    }
    if let Err(r) = ensure_shared_dir(&state.shared).await {
        return r;
    }
    let name = params.get("name").map(|s| s.as_str()).unwrap_or("");
    let prefix = params.get("path").map(|s| s.as_str()).unwrap_or("");
    let combined = match (prefix.is_empty(), name.is_empty()) {
        (true, _) => name.to_string(),
        (false, true) => prefix.to_string(),
        (false, false) => format!("{prefix}/{name}"),
    };
    let pieces = match parts(&combined, false) {
        Ok(p) => p,
        Err(msg) => return err_response(StatusCode::BAD_REQUEST, msg),
    };
    let parent_rel = pieces[..pieces.len() - 1].join("/");
    let directory = match safe_directory(&parent_rel, &state.shared).await {
        Ok(d) => d,
        Err(msg) => return err_response(StatusCode::BAD_REQUEST, msg),
    };
    match receive_stream(req, &directory, pieces.last().unwrap()).await {
        Ok((saved_name, size)) => {
            let full_path = if parent_rel.is_empty() {
                saved_name.clone()
            } else {
                format!("{parent_rel}/{saved_name}")
            };
            json_response(
                StatusCode::CREATED,
                json!({ "name": saved_name, "size": size, "path": full_path }),
            )
        }
        Err(r) => r,
    }
}

#[derive(Deserialize)]
struct ExportBody {
    name: String,
    content: Option<String>,
    encoding: Option<String>,
}

async fn handle_export(State(state): State<Arc<BridgeState>>, req: Request) -> Response {
    if let Err(r) = check_auth(&state, req.headers()) {
        return r;
    }
    if let Err(r) = ensure_shared_dir(&state.shared).await {
        return r;
    }
    let data: ExportBody = match read_json_body(req).await {
        Ok(d) => d,
        Err(r) => return r,
    };
    let pieces = match parts(&data.name, false) {
        Ok(p) => p,
        Err(msg) => return err_response(StatusCode::BAD_REQUEST, msg),
    };
    let Some(raw_content) = data.content else {
        return err_response(StatusCode::BAD_REQUEST, "Укажите содержимое файла");
    };
    let mime = type_of(&data.name).unwrap_or("");
    let is_image = mime.starts_with("image/");
    let bytes = if is_image {
        if data.encoding.as_deref() != Some("base64") {
            return err_response(
                StatusCode::BAD_REQUEST,
                "Нужен корректный base64 изображения",
            );
        }
        match base64::engine::general_purpose::STANDARD.decode(&raw_content) {
            Ok(b) => b,
            Err(_) => {
                return err_response(
                    StatusCode::BAD_REQUEST,
                    "Нужен корректный base64 изображения",
                )
            }
        }
    } else {
        raw_content.into_bytes()
    };
    if bytes.len() as u64 > MAX_KNFS {
        return err_response(StatusCode::BAD_REQUEST, "Файл больше 2 МБ");
    }
    let parent_rel = pieces[..pieces.len() - 1].join("/");
    let directory = match safe_directory(&parent_rel, &state.shared).await {
        Ok(d) => d,
        Err(msg) => return err_response(StatusCode::BAD_REQUEST, msg),
    };
    let original = pieces.last().unwrap();
    let mut rnd = [0u8; 3];
    rand::rng().fill_bytes(&mut rnd);
    let suffix = hex::encode(rnd);
    let saved_name = match original.rfind('.') {
        Some(idx) if idx > 0 => format!("{}-{}{}", &original[..idx], suffix, &original[idx..]),
        _ => format!("{original}-{suffix}"),
    };
    match OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(directory.join(&saved_name))
        .await
    {
        Ok(mut f) => {
            if let Err(e) = f.write_all(&bytes).await {
                return err_response(StatusCode::BAD_REQUEST, e.to_string());
            }
        }
        Err(e) => return err_response(StatusCode::BAD_REQUEST, e.to_string()),
    }
    let full_path = if parent_rel.is_empty() {
        saved_name.clone()
    } else {
        format!("{parent_rel}/{saved_name}")
    };
    json_response(
        StatusCode::CREATED,
        json!({ "name": saved_name, "path": full_path }),
    )
}

fn require_windows(state: &BridgeState) -> Result<(), Response> {
    if state.platform != "win32" {
        return Err(err_response(
            StatusCode::CONFLICT,
            "Эта функция доступна в Windows",
        ));
    }
    Ok(())
}

async fn handle_device_upload(
    State(state): State<Arc<BridgeState>>,
    Query(params): Query<HashMap<String, String>>,
    req: Request,
) -> Response {
    if let Err(r) = check_auth(&state, req.headers()) {
        return r;
    }
    if let Err(r) = require_windows(&state) {
        return r;
    }
    let letter = params
        .get("drive")
        .map(|s| s.to_ascii_uppercase())
        .unwrap_or_default();
    let found = state
        .devices(true)
        .await
        .into_iter()
        .find(|d| d.drive == letter);
    let Some(drive) = found else {
        return err_response(
            StatusCode::BAD_REQUEST,
            "Диск не найден. Подключите флешку ещё раз.",
        );
    };
    if drive.kind != "removable" {
        return err_response(
            StatusCode::BAD_REQUEST,
            "Писать можно только на съёмные диски",
        );
    }
    let name = params.get("name").map(|s| s.as_str()).unwrap_or("");
    if let Err(msg) = parts(name, false) {
        return err_response(StatusCode::BAD_REQUEST, msg);
    }
    let root = (state.device_root_fn)(&drive.drive).join("Karrenta Shared");
    if let Err(e) = tokio::fs::create_dir_all(&root).await {
        return err_response(StatusCode::BAD_REQUEST, e.to_string());
    }
    let dir = match safe_directory("", &root).await {
        Ok(d) => d,
        Err(msg) => return err_response(StatusCode::BAD_REQUEST, msg),
    };
    match receive_stream(req, &dir, name).await {
        Ok((saved_name, size)) => json_response(
            StatusCode::CREATED,
            json!({ "name": saved_name, "size": size, "drive": drive.drive }),
        ),
        Err(r) => r,
    }
}

#[derive(Deserialize)]
struct DriveBody {
    drive: Option<String>,
}

async fn handle_open_drive(State(state): State<Arc<BridgeState>>, req: Request) -> Response {
    if let Err(r) = check_auth(&state, req.headers()) {
        return r;
    }
    if let Err(r) = require_windows(&state) {
        return r;
    }
    let data: DriveBody = match read_json_body(req).await {
        Ok(d) => d,
        Err(r) => return r,
    };
    let letter = data.drive.unwrap_or_default().to_ascii_uppercase();
    let found = state
        .devices(true)
        .await
        .into_iter()
        .any(|d| d.drive == letter);
    if !found {
        return err_response(StatusCode::BAD_REQUEST, "Диск не найден");
    }
    let target = (state.device_root_fn)(&letter)
        .to_string_lossy()
        .to_string();
    if let Err(e) = (state.launch_fn)("explorer.exe", &[target.as_str()]) {
        return err_response(StatusCode::BAD_REQUEST, e);
    }
    json_response(StatusCode::OK, json!({ "opened": letter }))
}

#[derive(Deserialize)]
struct UrlBody {
    url: Option<String>,
}

async fn handle_open_url(State(state): State<Arc<BridgeState>>, req: Request) -> Response {
    if let Err(r) = check_auth(&state, req.headers()) {
        return r;
    }
    if let Err(r) = require_windows(&state) {
        return r;
    }
    let data: UrlBody = match read_json_body(req).await {
        Ok(d) => d,
        Err(r) => return r,
    };
    let raw = data.url.unwrap_or_default();
    let parsed = match Url::parse(&raw) {
        Ok(u) => u,
        Err(_) => return err_response(StatusCode::BAD_REQUEST, "Это не ссылка"),
    };
    if !matches!(parsed.scheme(), "http" | "https")
        || parsed.as_str().len() > 2048
        || !parsed.username().is_empty()
        || parsed.password().is_some()
    {
        return err_response(
            StatusCode::BAD_REQUEST,
            "Открываются только ссылки http и https",
        );
    }
    if let Err(e) = (state.launch_fn)("explorer.exe", &[parsed.as_str()]) {
        return err_response(StatusCode::BAD_REQUEST, e);
    }
    json_response(StatusCode::OK, json!({ "opened": parsed.as_str() }))
}

#[derive(Deserialize)]
struct PathBody {
    #[serde(default)]
    path: String,
}

async fn handle_open_file(State(state): State<Arc<BridgeState>>, req: Request) -> Response {
    open_path_inner(state, req, false).await
}

async fn handle_open_folder(State(state): State<Arc<BridgeState>>, req: Request) -> Response {
    open_path_inner(state, req, true).await
}

async fn open_path_inner(state: Arc<BridgeState>, req: Request, folder: bool) -> Response {
    if let Err(r) = check_auth(&state, req.headers()) {
        return r;
    }
    if let Err(r) = require_windows(&state) {
        return r;
    }
    if let Err(r) = ensure_shared_dir(&state.shared).await {
        return r;
    }
    let data: PathBody = match read_json_body(req).await {
        Ok(d) => d,
        Err(r) => return r,
    };
    let target = if folder {
        match safe_directory(&data.path, &state.shared).await {
            Ok(p) => p,
            Err(msg) => return err_response(StatusCode::BAD_REQUEST, msg),
        }
    } else {
        match safe_file(&data.path, &state.shared, UPLOAD_MAX).await {
            Ok((p, _)) => p,
            Err(msg) => return err_response(StatusCode::BAD_REQUEST, msg),
        }
    };
    let program = if !folder && is_text_ext(&data.path) {
        "notepad.exe"
    } else {
        "explorer.exe"
    };
    let target_str = target.to_string_lossy().to_string();
    if let Err(e) = (state.launch_fn)(program, &[target_str.as_str()]) {
        return err_response(StatusCode::BAD_REQUEST, e);
    }
    json_response(StatusCode::OK, json!({ "opened": data.path }))
}

#[derive(Deserialize)]
struct AppBody {
    app: Option<String>,
}

async fn handle_open_app(State(state): State<Arc<BridgeState>>, req: Request) -> Response {
    if let Err(r) = check_auth(&state, req.headers()) {
        return r;
    }
    if let Err(r) = require_windows(&state) {
        return r;
    }
    let data: AppBody = match read_json_body(req).await {
        Ok(d) => d,
        Err(r) => return r,
    };
    let app = data.app.unwrap_or_default();
    let shared_str = state.shared.to_string_lossy().to_string();
    let res = match app.as_str() {
        "notepad" => (state.launch_fn)("notepad.exe", &[]),
        "calculator" => (state.launch_fn)("calc.exe", &[]),
        "explorer" => (state.launch_fn)("explorer.exe", &[shared_str.as_str()]),
        "settings" => (state.launch_fn)("explorer.exe", &["ms-settings:"]),
        _ => {
            return err_response(
                StatusCode::BAD_REQUEST,
                "Приложение не поддерживается",
            )
        }
    };
    if let Err(e) = res {
        return err_response(StatusCode::BAD_REQUEST, e);
    }
    json_response(StatusCode::OK, json!({ "opened": app }))
}

async fn handle_clipboard_get(
    State(state): State<Arc<BridgeState>>,
    headers: HeaderMap,
) -> Response {
    if let Err(r) = check_auth(&state, &headers) {
        return r;
    }
    if let Err(r) = require_windows(&state) {
        return r;
    }
    match tokio::task::spawn_blocking(win32::get_clipboard_text).await {
        Ok(Ok(text)) => {
            let trimmed = text.trim_end_matches(['\r', '\n']);
            json_response(StatusCode::OK, json!({ "text": trimmed }))
        }
        Ok(Err(e)) => err_response(StatusCode::BAD_REQUEST, e),
        Err(e) => err_response(StatusCode::BAD_REQUEST, e.to_string()),
    }
}

#[derive(Deserialize)]
struct ClipboardBody {
    text: Option<String>,
}

async fn handle_clipboard_post(State(state): State<Arc<BridgeState>>, req: Request) -> Response {
    if let Err(r) = check_auth(&state, req.headers()) {
        return r;
    }
    if let Err(r) = require_windows(&state) {
        return r;
    }
    let data: ClipboardBody = match read_json_body(req).await {
        Ok(d) => d,
        Err(r) => return r,
    };
    let Some(text) = data.text else {
        return err_response(
            StatusCode::BAD_REQUEST,
            "Текст должен быть короче 100 КБ",
        );
    };
    if text.len() > 100_000 {
        return err_response(
            StatusCode::BAD_REQUEST,
            "Текст должен быть короче 100 КБ",
        );
    }
    match tokio::task::spawn_blocking(move || win32::set_clipboard_text(&text)).await {
        Ok(Ok(())) => json_response(StatusCode::OK, json!({ "copied": true })),
        Ok(Err(e)) => err_response(StatusCode::BAD_REQUEST, e),
        Err(e) => err_response(StatusCode::BAD_REQUEST, e.to_string()),
    }
}
