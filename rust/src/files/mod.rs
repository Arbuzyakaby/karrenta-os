//! KarrentaOS 7.3 — Нативный файловый движок Проводника на Rust (/system/files/*).
//! Предоставляет быстрый просмотр, поиск, предпросмотр и файловые операции
//! с локальными дисками и рабочим пространством KarrentaOS.

use axum::{
    body::Body,
    extract::{Query, State},
    http::{header, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::{
    fs,
    path::{Component, Path, PathBuf},
    sync::Arc,
    time::UNIX_EPOCH,
};

use crate::bridge::BridgeState;

#[derive(Clone)]
pub struct FilesState {
    pub workspace_root: PathBuf,
    pub bridge: Arc<BridgeState>,
}

impl FilesState {
    pub fn new(workspace_root: PathBuf, bridge: Arc<BridgeState>) -> Arc<Self> {
        Arc::new(Self {
            workspace_root,
            bridge,
        })
    }
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct FileEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub size: u64,
    pub modified: u64,
    pub ext: String,
    pub kind: String,
    pub hidden: bool,
    pub readonly: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DriveInfo {
    pub id: String,
    pub label: String,
    pub path: String,
    pub kind: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Crumb {
    pub name: String,
    pub path: String,
}

#[derive(Deserialize)]
pub struct ListQuery {
    pub path: Option<String>,
    pub sort: Option<String>,
    pub dir: Option<String>,
    pub q: Option<String>,
    pub show_hidden: Option<bool>,
}

#[derive(Deserialize)]
pub struct StatQuery {
    pub path: String,
}

#[derive(Deserialize)]
pub struct SearchQuery {
    pub path: Option<String>,
    pub q: String,
    pub limit: Option<usize>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MkdirReq {
    pub parent: String,
    pub name: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TouchReq {
    pub parent: String,
    pub name: String,
    pub content: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RenameReq {
    pub path: String,
    pub new_name: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransferReq {
    pub from: String,
    pub to_dir: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeleteReq {
    pub path: String,
}

pub fn files_router(state: Arc<FilesState>) -> Router {
    Router::new()
        .route("/system/files/info", get(get_info))
        .route("/system/files/list", get(list_dir))
        .route("/system/files/stat", get(stat_entry))
        .route("/system/files/preview", get(preview_entry))
        .route("/system/files/search", get(search_entries))
        .route("/system/files/mkdir", post(create_dir))
        .route("/system/files/touch", post(create_file))
        .route("/system/files/rename", post(rename_entry))
        .route("/system/files/copy", post(copy_entry))
        .route("/system/files/move", post(move_entry))
        .route("/system/files/delete", post(delete_entry))
        .with_state(state)
}

fn classify_ext(ext: &str) -> &'static str {
    match ext {
        "js" | "mjs" | "cjs" | "ts" | "tsx" | "jsx" | "css" | "html" | "htm" | "py" | "rs"
        | "go" | "c" | "cpp" | "h" | "sh" | "ps1" | "bat" | "cmd" => "code",
        "json" | "csv" | "toml" | "yaml" | "yml" | "xml" | "sql" => "data",
        "md" | "markdown" => "markdown",
        "png" | "jpg" | "jpeg" | "webp" | "svg" | "gif" | "bmp" | "ico" => "image",
        "mp3" | "wav" | "flac" | "ogg" | "m4a" => "audio",
        "zip" | "tar" | "gz" | "7z" | "rar" => "archive",
        _ => "text",
    }
}

fn validate_single_name(name: &str) -> Result<String, &'static str> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err("Имя не может быть пустым");
    }
    if trimmed.len() > 200 {
        return Err("Имя слишком длинное");
    }
    if trimmed == "." || trimmed == ".." {
        return Err("Недопустимое имя");
    }
    if trimmed
        .chars()
        .any(|c| matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|') || c.is_control())
    {
        return Err("Имя содержит недопустимые символы");
    }
    Ok(trimmed.to_string())
}

fn resolve_target_path(workspace_root: &Path, raw: Option<&str>) -> PathBuf {
    let s = raw.unwrap_or("").trim();
    if s.is_empty() || s == "." || s == "workspace" {
        return workspace_root.to_path_buf();
    }
    let p = PathBuf::from(s);
    if p.is_absolute() {
        p
    } else {
        workspace_root.join(p)
    }
}

fn normalize_lexical(path: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for comp in path.components() {
        match comp {
            Component::Prefix(p) => out.push(p.as_os_str()),
            Component::RootDir => out.push(comp.as_os_str()),
            Component::CurDir => {}
            Component::ParentDir => {
                out.pop();
            }
            Component::Normal(seg) => out.push(seg),
        }
    }
    out
}

fn normalize_windows_path_string(path: &Path) -> String {
    let resolved = fs::canonicalize(path).unwrap_or_else(|_| normalize_lexical(path));
    let raw = resolved.to_string_lossy().replace('/', "\\");
    let stripped = raw
        .strip_prefix(r"\\?\UNC\")
        .map(|s| format!(r"\\{s}"))
        .or_else(|| raw.strip_prefix(r"\\?\").map(|s| s.to_string()))
        .unwrap_or(raw);
    stripped.trim_end_matches('\\').to_ascii_lowercase()
}

fn system_drive_prefix() -> String {
    if let Ok(drv) = std::env::var("SystemDrive") {
        let d = drv.trim().trim_end_matches('\\').to_ascii_lowercase();
        if d.len() == 2 && d.ends_with(':') {
            return d;
        }
    }
    if let Ok(root) = std::env::var("SystemRoot") {
        let r = root.trim().replace('/', "\\").to_ascii_lowercase();
        if r.len() >= 2 && r.as_bytes()[1] == b':' {
            return r[..2].to_string();
        }
    }
    "c:".to_string()
}

fn is_dangerous_delete_target(target: &Path, workspace_root: &Path) -> bool {
    let resolved = fs::canonicalize(target).unwrap_or_else(|_| normalize_lexical(target));
    if resolved.parent().is_none() {
        return true;
    }
    if let (Ok(ct), Ok(cw)) = (fs::canonicalize(target), fs::canonicalize(workspace_root)) {
        if ct == cw {
            return true;
        }
    }
    // Never allow deleting a drive root or protected OS directories
    let depth = resolved
        .components()
        .filter(|c| matches!(c, Component::Normal(_)))
        .count();
    if depth == 0 {
        return true;
    }

    let trimmed = normalize_windows_path_string(target);
    let sys_drive = system_drive_prefix();

    // Protect both root and all subdirectories of critical OS directories
    for sub in [
        "windows",
        "program files",
        "program files (x86)",
        "programdata",
        "system volume information",
        "$recycle.bin",
        "recovery",
        "boot",
    ] {
        let protected = format!("{sys_drive}\\{sub}");
        let prefix = format!("{protected}\\");
        if trimmed == protected || trimmed.starts_with(&prefix) {
            return true;
        }
    }

    // Protect the Users root directory itself (without blocking user subfolders/temp)
    if trimmed == format!("{sys_drive}\\users") {
        return true;
    }

    if let Ok(home) = std::env::var("USERPROFILE").or_else(|_| std::env::var("HOME")) {
        let home_norm = normalize_windows_path_string(Path::new(&home));
        if trimmed == home_norm {
            return true;
        }
    }
    false
}

fn epoch_ms(meta: &fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn build_entry(path: &Path) -> Option<FileEntry> {
    let meta = fs::metadata(path).ok()?;
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| path.to_string_lossy().to_string());
    let is_dir = meta.is_dir();
    let ext = if is_dir {
        String::new()
    } else {
        path.extension()
            .map(|e| e.to_string_lossy().to_lowercase())
            .unwrap_or_default()
    };
    let kind = if is_dir {
        "folder".to_string()
    } else {
        classify_ext(&ext).to_string()
    };
    let hidden = name.starts_with('.');
    Some(FileEntry {
        name,
        path: path.to_string_lossy().to_string(),
        is_dir,
        size: if is_dir { 0 } else { meta.len() },
        modified: epoch_ms(&meta),
        ext,
        kind,
        hidden,
        readonly: meta.permissions().readonly(),
    })
}

fn build_crumbs(path: &Path) -> Vec<Crumb> {
    let mut crumbs = Vec::new();
    let mut acc = PathBuf::new();
    for comp in path.components() {
        match comp {
            Component::Prefix(p) => {
                acc.push(p.as_os_str());
            }
            Component::RootDir => {
                acc.push(comp.as_os_str());
                let label = acc.to_string_lossy().to_string();
                crumbs.push(Crumb {
                    name: label.clone(),
                    path: label,
                });
            }
            Component::Normal(seg) => {
                acc.push(seg);
                crumbs.push(Crumb {
                    name: seg.to_string_lossy().to_string(),
                    path: acc.to_string_lossy().to_string(),
                });
            }
            _ => {}
        }
    }
    crumbs
}

fn discover_drives() -> Vec<DriveInfo> {
    let mut drives = Vec::new();
    #[cfg(windows)]
    {
        for letter in b'A'..=b'Z' {
            let root = format!("{}:\\", letter as char);
            let p = Path::new(&root);
            if p.exists() {
                drives.push(DriveInfo {
                    id: format!("drive-{}", (letter as char).to_ascii_lowercase()),
                    label: format!("Локальный диск ({}:)", letter as char),
                    path: root,
                    kind: if letter == b'C' {
                        "system".to_string()
                    } else {
                        "local".to_string()
                    },
                });
            }
        }
    }
    #[cfg(not(windows))]
    {
        drives.push(DriveInfo {
            id: "drive-root".to_string(),
            label: "Корневой том (/)".to_string(),
            path: "/".to_string(),
            kind: "system".to_string(),
        });
    }
    drives
}

fn discover_quick_places(workspace_root: &Path) -> Vec<DriveInfo> {
    let mut places = vec![DriveInfo {
        id: "workspace".to_string(),
        label: "KarrentaOS".to_string(),
        path: workspace_root.to_string_lossy().to_string(),
        kind: "workspace".to_string(),
    }];
    let shared = workspace_root.join("Karrenta Shared");
    if shared.is_dir() {
        places.push(DriveInfo {
            id: "shared".to_string(),
            label: "Karrenta Shared".to_string(),
            path: shared.to_string_lossy().to_string(),
            kind: "folder".to_string(),
        });
    }
    if let Ok(home) = std::env::var("USERPROFILE").or_else(|_| std::env::var("HOME")) {
        let hp = PathBuf::from(&home);
        for (id, sub, label) in [
            ("win-desktop", "Desktop", "Рабочий стол ПК"),
            ("win-docs", "Documents", "Документы ПК"),
            ("win-downloads", "Downloads", "Загрузки ПК"),
            ("win-pictures", "Pictures", "Изображения ПК"),
        ] {
            let candidate = hp.join(sub);
            if candidate.is_dir() {
                places.push(DriveInfo {
                    id: id.to_string(),
                    label: label.to_string(),
                    path: candidate.to_string_lossy().to_string(),
                    kind: "windows".to_string(),
                });
            }
        }
    }
    places
}

async fn get_info(State(state): State<Arc<FilesState>>) -> impl IntoResponse {
    Json(json!({
        "ok": true,
        "engine": "rust",
        "version": state.bridge.version,
        "workspaceRoot": state.workspace_root.to_string_lossy(),
        "quick": discover_quick_places(&state.workspace_root),
        "drives": discover_drives(),
    }))
}

async fn list_dir(
    State(state): State<Arc<FilesState>>,
    Query(q): Query<ListQuery>,
) -> impl IntoResponse {
    let target = resolve_target_path(&state.workspace_root, q.path.as_deref());
    let read = match fs::read_dir(&target) {
        Ok(r) => r,
        Err(err) => {
            return (
                StatusCode::BAD_REQUEST,
                Json(json!({
                    "ok": false,
                    "engine": "rust",
                    "error": format!("Не удалось открыть папку: {err}"),
                    "path": target.to_string_lossy(),
                })),
            );
        }
    };

    let needle = q.q.as_deref().unwrap_or("").trim().to_lowercase();
    let show_hidden = q.show_hidden.unwrap_or(false);
    let mut entries: Vec<FileEntry> = Vec::new();
    for item in read.flatten() {
        let p = item.path();
        if let Some(entry) = build_entry(&p) {
            if !show_hidden && entry.hidden {
                continue;
            }
            if !needle.is_empty() && !entry.name.to_lowercase().contains(&needle) {
                continue;
            }
            entries.push(entry);
        }
    }

    let sort_key = q.sort.as_deref().unwrap_or("name");
    let desc = q.dir.as_deref() == Some("desc");
    entries.sort_by(|a, b| {
        let folder_ord = b.is_dir.cmp(&a.is_dir);
        if folder_ord != std::cmp::Ordering::Equal {
            return folder_ord;
        }
        let ord = match sort_key {
            "size" => a.size.cmp(&b.size),
            "modified" => a.modified.cmp(&b.modified),
            "type" => a.kind.cmp(&b.kind).then_with(|| a.ext.cmp(&b.ext)),
            _ => a.name.to_lowercase().cmp(&b.name.to_lowercase()),
        };
        if desc {
            ord.reverse()
        } else {
            ord
        }
    });

    let parent = target
        .parent()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();
    let crumbs = build_crumbs(&target);
    let total_size: u64 = entries.iter().map(|e| e.size).sum();

    (
        StatusCode::OK,
        Json(json!({
            "ok": true,
            "engine": "rust",
            "path": target.to_string_lossy(),
            "parent": parent,
            "crumbs": crumbs,
            "count": entries.len(),
            "totalSize": total_size,
            "entries": entries,
        })),
    )
}

async fn stat_entry(
    State(state): State<Arc<FilesState>>,
    Query(q): Query<StatQuery>,
) -> impl IntoResponse {
    let target = resolve_target_path(&state.workspace_root, Some(&q.path));
    let Some(entry) = build_entry(&target) else {
        return (
            StatusCode::NOT_FOUND,
            Json(json!({ "ok": false, "engine": "rust", "error": "Объект не найден" })),
        );
    };

    let mut preview: Option<String> = None;
    let mut child_count: Option<usize> = None;
    if entry.is_dir {
        if let Ok(rd) = fs::read_dir(&target) {
            child_count = Some(rd.count());
        }
    } else if matches!(entry.kind.as_str(), "text" | "code" | "markdown" | "data")
        && entry.size <= 512 * 1024
    {
        if let Ok(bytes) = fs::read(&target) {
            let slice = if bytes.len() > 8192 {
                &bytes[..8192]
            } else {
                &bytes[..]
            };
            preview = Some(String::from_utf8_lossy(slice).to_string());
        }
    }

    (
        StatusCode::OK,
        Json(json!({
            "ok": true,
            "engine": "rust",
            "entry": entry,
            "childCount": child_count,
            "preview": preview,
            "imagePreview": entry.kind == "image" && entry.size > 0 && entry.size <= 8 * 1024 * 1024,
        })),
    )
}

async fn preview_entry(
    State(state): State<Arc<FilesState>>,
    Query(q): Query<StatQuery>,
) -> Response {
    const MAX_PREVIEW_BYTES: u64 = 8 * 1024 * 1024;
    let target = resolve_target_path(&state.workspace_root, Some(&q.path));
    let Ok(meta) = fs::metadata(&target) else {
        return Response::builder()
            .status(StatusCode::NOT_FOUND)
            .body(Body::from("Not found"))
            .unwrap();
    };
    if !meta.is_file() || meta.len() == 0 || meta.len() > MAX_PREVIEW_BYTES {
        return Response::builder()
            .status(StatusCode::BAD_REQUEST)
            .body(Body::from("Preview unavailable"))
            .unwrap();
    }
    let ext = target
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    let mime = match ext.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "bmp" => "image/bmp",
        "ico" => "image/x-icon",
        "svg" => "image/svg+xml",
        _ => {
            return Response::builder()
                .status(StatusCode::UNSUPPORTED_MEDIA_TYPE)
                .body(Body::from("Unsupported preview format"))
                .unwrap();
        }
    };
    match tokio::fs::read(&target).await {
        Ok(bytes) => {
            let mut builder = Response::builder()
                .status(StatusCode::OK)
                .header(header::CONTENT_TYPE, mime)
                .header(header::CACHE_CONTROL, "private, max-age=60")
                .header("x-content-type-options", "nosniff");
            if ext == "svg" {
                builder = builder.header(
                    "content-security-policy",
                    "default-src 'none'; style-src 'unsafe-inline'; sandbox",
                );
            }
            builder.body(Body::from(bytes)).unwrap()
        }
        Err(_) => Response::builder()
            .status(StatusCode::FORBIDDEN)
            .body(Body::from("Cannot read file"))
            .unwrap(),
    }
}

async fn search_entries(
    State(state): State<Arc<FilesState>>,
    Query(q): Query<SearchQuery>,
) -> impl IntoResponse {
    let root = resolve_target_path(&state.workspace_root, q.path.as_deref());
    let needle = q.q.trim().to_lowercase();
    let limit = q.limit.unwrap_or(80).clamp(1, 250);
    if needle.is_empty() {
        return (
            StatusCode::OK,
            Json(json!({ "ok": true, "engine": "rust", "entries": [] })),
        );
    }

    let mut results: Vec<FileEntry> = Vec::new();
    let mut stack = vec![(root, 0usize)];
    let mut visited = 0usize;
    while let Some((dir, depth)) = stack.pop() {
        if results.len() >= limit || visited > 3500 || depth > 5 {
            break;
        }
        let Ok(rd) = fs::read_dir(&dir) else {
            continue;
        };
        for item in rd.flatten() {
            visited += 1;
            let p = item.path();
            let name = p
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default();
            if name.starts_with('.') || name == "node_modules" || name == "target" {
                continue;
            }
            if name.to_lowercase().contains(&needle) {
                if let Some(entry) = build_entry(&p) {
                    results.push(entry);
                    if results.len() >= limit {
                        break;
                    }
                }
            }
            if p.is_dir() && depth < 5 {
                stack.push((p, depth + 1));
            }
        }
    }

    (
        StatusCode::OK,
        Json(json!({
            "ok": true,
            "engine": "rust",
            "count": results.len(),
            "entries": results,
        })),
    )
}

async fn create_dir(
    State(state): State<Arc<FilesState>>,
    Json(req): Json<MkdirReq>,
) -> impl IntoResponse {
    let name = match validate_single_name(&req.name) {
        Ok(n) => n,
        Err(msg) => {
            return (
                StatusCode::BAD_REQUEST,
                Json(json!({ "ok": false, "error": msg })),
            )
        }
    };
    let parent = resolve_target_path(&state.workspace_root, Some(&req.parent));
    let dest = parent.join(&name);
    if dest.exists() {
        return (
            StatusCode::CONFLICT,
            Json(json!({ "ok": false, "error": "Папка с таким именем уже существует" })),
        );
    }
    match fs::create_dir(&dest) {
        Ok(()) => (
            StatusCode::OK,
            Json(json!({ "ok": true, "engine": "rust", "entry": build_entry(&dest) })),
        ),
        Err(err) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "ok": false, "error": format!("Не удалось создать папку: {err}") })),
        ),
    }
}

async fn create_file(
    State(state): State<Arc<FilesState>>,
    Json(req): Json<TouchReq>,
) -> impl IntoResponse {
    let name = match validate_single_name(&req.name) {
        Ok(n) => n,
        Err(msg) => {
            return (
                StatusCode::BAD_REQUEST,
                Json(json!({ "ok": false, "error": msg })),
            )
        }
    };
    let parent = resolve_target_path(&state.workspace_root, Some(&req.parent));
    let dest = parent.join(&name);
    match fs::write(&dest, req.content.unwrap_or_default().as_bytes()) {
        Ok(()) => (
            StatusCode::OK,
            Json(json!({ "ok": true, "engine": "rust", "entry": build_entry(&dest) })),
        ),
        Err(err) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "ok": false, "error": format!("Не удалось создать файл: {err}") })),
        ),
    }
}

async fn rename_entry(
    State(state): State<Arc<FilesState>>,
    Json(req): Json<RenameReq>,
) -> impl IntoResponse {
    let new_name = match validate_single_name(&req.new_name) {
        Ok(n) => n,
        Err(msg) => {
            return (
                StatusCode::BAD_REQUEST,
                Json(json!({ "ok": false, "error": msg })),
            )
        }
    };
    let src = resolve_target_path(&state.workspace_root, Some(&req.path));
    let Some(parent) = src.parent() else {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "ok": false, "error": "Нельзя переименовать корневой каталог" })),
        );
    };
    let dest = parent.join(&new_name);
    if dest.exists() {
        return (
            StatusCode::CONFLICT,
            Json(json!({ "ok": false, "error": "Объект с таким именем уже существует" })),
        );
    }
    match fs::rename(&src, &dest) {
        Ok(()) => (
            StatusCode::OK,
            Json(json!({ "ok": true, "engine": "rust", "entry": build_entry(&dest) })),
        ),
        Err(err) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "ok": false, "error": format!("Не удалось переименовать: {err}") })),
        ),
    }
}

fn copy_recursive(src: &Path, dest: &Path) -> std::io::Result<()> {
    if src.is_dir() {
        fs::create_dir_all(dest)?;
        for item in fs::read_dir(src)? {
            let entry = item?;
            let target = dest.join(entry.file_name());
            copy_recursive(&entry.path(), &target)?;
        }
    } else {
        fs::copy(src, dest)?;
    }
    Ok(())
}

fn unique_dest(dir: &Path, name: &str) -> PathBuf {
    let initial = dir.join(name);
    if !initial.exists() {
        return initial;
    }
    let path = Path::new(name);
    let stem = path
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| name.to_string());
    let ext = path
        .extension()
        .map(|e| format!(".{}", e.to_string_lossy()))
        .unwrap_or_default();
    for i in 1..1000 {
        let candidate = dir.join(format!("{stem} ({i}){ext}"));
        if !candidate.exists() {
            return candidate;
        }
    }
    initial
}

async fn copy_entry(
    State(state): State<Arc<FilesState>>,
    Json(req): Json<TransferReq>,
) -> impl IntoResponse {
    let src = resolve_target_path(&state.workspace_root, Some(&req.from));
    let to_dir = resolve_target_path(&state.workspace_root, Some(&req.to_dir));
    let Some(name) = src.file_name().map(|n| n.to_string_lossy().to_string()) else {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "ok": false, "error": "Некорректный исходный путь" })),
        );
    };
    let dest = unique_dest(&to_dir, &name);
    match copy_recursive(&src, &dest) {
        Ok(()) => (
            StatusCode::OK,
            Json(json!({ "ok": true, "engine": "rust", "entry": build_entry(&dest) })),
        ),
        Err(err) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "ok": false, "error": format!("Не удалось скопировать: {err}") })),
        ),
    }
}

async fn move_entry(
    State(state): State<Arc<FilesState>>,
    Json(req): Json<TransferReq>,
) -> impl IntoResponse {
    let src = resolve_target_path(&state.workspace_root, Some(&req.from));
    let to_dir = resolve_target_path(&state.workspace_root, Some(&req.to_dir));
    let Some(name) = src.file_name().map(|n| n.to_string_lossy().to_string()) else {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "ok": false, "error": "Некорректный исходный путь" })),
        );
    };
    let dest = unique_dest(&to_dir, &name);
    let res = fs::rename(&src, &dest).or_else(|_| {
        copy_recursive(&src, &dest)?;
        if src.is_dir() {
            fs::remove_dir_all(&src)
        } else {
            fs::remove_file(&src)
        }
    });
    match res {
        Ok(()) => (
            StatusCode::OK,
            Json(json!({ "ok": true, "engine": "rust", "entry": build_entry(&dest) })),
        ),
        Err(err) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "ok": false, "error": format!("Не удалось переместить: {err}") })),
        ),
    }
}

async fn delete_entry(
    State(state): State<Arc<FilesState>>,
    Json(req): Json<DeleteReq>,
) -> impl IntoResponse {
    let target = resolve_target_path(&state.workspace_root, Some(&req.path));
    if is_dangerous_delete_target(&target, &state.workspace_root) {
        return (
            StatusCode::FORBIDDEN,
            Json(json!({ "ok": false, "error": "Защищённый каталог нельзя удалить" })),
        );
    }
    let res = if target.is_dir() {
        fs::remove_dir_all(&target)
    } else {
        fs::remove_file(&target)
    };
    match res {
        Ok(()) => (StatusCode::OK, Json(json!({ "ok": true, "engine": "rust" }))),
        Err(err) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "ok": false, "error": format!("Не удалось удалить: {err}") })),
        ),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::body::Body;
    use axum::http::Request;
    use tower::ServiceExt;

    fn test_router(root: PathBuf) -> Router {
        let bridge = BridgeState::new(root.clone(), 0, "7.3.0-test".to_string());
        let state = FilesState::new(root, bridge);
        files_router(state)
    }

    #[tokio::test]
    async fn files_rust_crud_and_search() {
        let tmp = std::env::temp_dir().join(format!(
            "karrenta_files_test_{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).unwrap();
        let app = test_router(tmp.clone());

        // 1. mkdir
        let res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/system/files/mkdir")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({ "parent": tmp.to_string_lossy(), "name": "docs" }).to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(res.status(), StatusCode::OK);
        assert!(tmp.join("docs").is_dir());

        // 2. touch
        let res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/system/files/touch")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({
                            "parent": tmp.join("docs").to_string_lossy(),
                            "name": "readme.md",
                            "content": "# KarrentaOS 7.3"
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(res.status(), StatusCode::OK);
        assert!(tmp.join("docs/readme.md").is_file());

        // 3. rename
        let res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/system/files/rename")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({
                            "path": tmp.join("docs/readme.md").to_string_lossy(),
                            "newName": "guide.md"
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(res.status(), StatusCode::OK);
        assert!(tmp.join("docs/guide.md").is_file());

        // 4. delete
        let res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/system/files/delete")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({ "path": tmp.join("docs/guide.md").to_string_lossy() }).to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(res.status(), StatusCode::OK);
        assert!(!tmp.join("docs/guide.md").exists());

        let _ = fs::remove_dir_all(&tmp);
    }
}
