use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

/// В KNFS (браузер) попадают файлы до 2 МБ; через общую папку и на флешки — до 512 МБ потоком.
pub const MAX_KNFS: u64 = 2 * 1024 * 1024;
pub const UPLOAD_MAX: u64 = 512 * 1024 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct DriveInfo {
    pub drive: String,
    pub label: String,
    pub kind: String,
    pub free: u64,
    pub total: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub system: Option<bool>,
}

pub fn ext_lower(name: &str) -> String {
    match name.rfind('.') {
        Some(idx) if idx > 0 => name[idx..].to_ascii_lowercase(),
        _ => String::new(),
    }
}

pub fn type_of(name: &str) -> Option<&'static str> {
    match ext_lower(name).as_str() {
        ".txt" | ".log" | ".ts" | ".ini" => Some("text/plain"),
        ".md" => Some("text/markdown"),
        ".json" => Some("application/json"),
        ".csv" => Some("text/csv"),
        ".js" | ".mjs" => Some("text/javascript"),
        ".py" => Some("text/x-python"),
        ".css" => Some("text/css"),
        ".html" => Some("text/html"),
        ".xml" => Some("text/xml"),
        ".yaml" | ".yml" => Some("text/yaml"),
        ".rtf" => Some("application/rtf"),
        ".png" => Some("image/png"),
        ".jpg" | ".jpeg" => Some("image/jpeg"),
        ".webp" => Some("image/webp"),
        ".gif" => Some("image/gif"),
        ".bmp" => Some("image/bmp"),
        ".avif" => Some("image/avif"),
        ".heic" => Some("image/heic"),
        ".pdf" => Some("application/pdf"),
        ".doc" => Some("application/msword"),
        ".docx" => Some("application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
        ".xls" => Some("application/vnd.ms-excel"),
        ".xlsx" => Some("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
        ".ppt" => Some("application/vnd.ms-powerpoint"),
        ".pptx" => Some("application/vnd.openxmlformats-officedocument.presentationml.presentation"),
        ".odt" => Some("application/vnd.oasis.opendocument.text"),
        ".ods" => Some("application/vnd.oasis.opendocument.spreadsheet"),
        ".epub" => Some("application/epub+zip"),
        ".zip" => Some("application/zip"),
        ".7z" => Some("application/x-7z-compressed"),
        ".rar" => Some("application/vnd.rar"),
        ".tar" => Some("application/x-tar"),
        ".gz" => Some("application/gzip"),
        ".mp3" => Some("audio/mpeg"),
        ".wav" => Some("audio/wav"),
        ".ogg" => Some("audio/ogg"),
        ".flac" => Some("audio/flac"),
        ".m4a" => Some("audio/mp4"),
        ".mp4" => Some("video/mp4"),
        ".webm" => Some("video/webm"),
        ".mov" => Some("video/quicktime"),
        ".mkv" => Some("video/x-matroska"),
        ".avi" => Some("video/x-msvideo"),
        _ => None,
    }
}

pub fn is_blocked_ext(ext: &str) -> bool {
    matches!(
        ext,
        ".exe"
            | ".bat"
            | ".cmd"
            | ".com"
            | ".ps1"
            | ".psm1"
            | ".vbs"
            | ".vbe"
            | ".jse"
            | ".wsf"
            | ".wsh"
            | ".lnk"
            | ".url"
            | ".msi"
            | ".msp"
            | ".scr"
            | ".hta"
            | ".cpl"
            | ".reg"
            | ".pif"
            | ".jar"
            | ".appx"
            | ".msix"
            | ".dll"
            | ".sys"
            | ".inf"
            | ".scf"
            | ".application"
            | ".gadget"
    )
}

pub fn is_text_ext(name: &str) -> bool {
    matches!(
        ext_lower(name).as_str(),
        ".txt"
            | ".md"
            | ".json"
            | ".csv"
            | ".js"
            | ".mjs"
            | ".py"
            | ".css"
            | ".html"
            | ".log"
            | ".xml"
            | ".yaml"
            | ".yml"
            | ".ts"
            | ".ini"
    )
}

pub fn is_image_ext(name: &str) -> bool {
    matches!(
        ext_lower(name).as_str(),
        ".png" | ".jpg" | ".jpeg" | ".webp" | ".gif" | ".bmp"
    )
}

pub fn knfs_readable(name: &str) -> bool {
    is_text_ext(name) || is_image_ext(name)
}

fn is_windows_reserved(name: &str) -> bool {
    let stem = name.split('.').next().unwrap_or("");
    let lower = stem.to_ascii_lowercase();
    matches!(lower.as_str(), "con" | "prn" | "aux" | "nul")
        || (lower.len() == 4
            && (lower.starts_with("com") || lower.starts_with("lpt"))
            && matches!(lower.as_bytes()[3], b'1'..=b'9'))
}

fn has_forbidden_chars(piece: &str, allow_slash: bool) -> bool {
    piece.chars().any(|c| {
        let code = c as u32;
        if code <= 0x1f {
            return true;
        }
        match c {
            '<' | '>' | ':' | '"' | '|' | '?' | '*' => true,
            '/' | '\\' => !allow_slash,
            _ => false,
        }
    })
}

pub fn valid_shared_name(name: &str) -> bool {
    let char_len = name.chars().count();
    if char_len == 0 || char_len > 140 {
        return false;
    }
    if has_forbidden_chars(name, false) {
        return false;
    }
    if name.ends_with('.') || name.ends_with(' ') {
        return false;
    }
    if is_windows_reserved(name) {
        return false;
    }
    let ext = ext_lower(name);
    if is_blocked_ext(&ext) {
        return false;
    }
    type_of(name).is_some()
}

/// Свободное имя рядом с занятым: «Отчёт.pdf» → «Отчёт (2).pdf».
pub fn numbered_name(name: &str, n: u32) -> String {
    if n < 2 {
        return name.to_string();
    }
    match name.rfind('.') {
        Some(idx) if idx > 0 => format!("{} ({}){}", &name[..idx], n, &name[idx..]),
        _ => format!("{name} ({n})"),
    }
}

pub fn parts(name: &str, folder: bool) -> Result<Vec<String>, &'static str> {
    if name.chars().count() > 1200
        || (name.is_empty() && !folder)
        || name.starts_with('/')
        || name.contains('\\')
    {
        return Err("Недопустимый путь");
    }
    let pieces: Vec<String> = if name.is_empty() {
        Vec::new()
    } else {
        name.split('/').map(|s| s.to_string()).collect()
    };
    for piece in &pieces {
        if piece.is_empty()
            || piece == "."
            || piece == ".."
            || has_forbidden_chars(piece, false)
            || piece.ends_with('.')
            || piece.ends_with(' ')
            || is_windows_reserved(piece)
        {
            return Err("Недопустимый путь");
        }
    }
    if !folder {
        let last = pieces.last().map(|s| s.as_str()).unwrap_or("");
        if !valid_shared_name(last) {
            return Err("Такой тип файла нельзя передать");
        }
    }
    Ok(pieces)
}

pub async fn safe_directory(name: &str, base: &Path) -> Result<PathBuf, String> {
    let pieces = parts(name, true).map_err(|e| e.to_string())?;
    let base_meta = tokio::fs::symlink_metadata(base)
        .await
        .map_err(|_| "Папка недоступна".to_string())?;
    if base_meta.file_type().is_symlink() {
        return Err("Общая папка не должна быть ссылкой".to_string());
    }
    let mut path = base.to_path_buf();
    for piece in &pieces {
        path.push(piece);
        let meta = tokio::fs::symlink_metadata(&path)
            .await
            .map_err(|_| "Папка недоступна".to_string())?;
        if !meta.is_dir() || meta.file_type().is_symlink() {
            return Err("Папка недоступна".to_string());
        }
    }
    let actual = tokio::fs::canonicalize(&path)
        .await
        .map_err(|_| "Папка недоступна".to_string())?;
    let root = tokio::fs::canonicalize(base)
        .await
        .map_err(|_| "Папка недоступна".to_string())?;
    if actual != root && !actual.starts_with(&root) {
        return Err("Папка недоступна".to_string());
    }
    Ok(path)
}

pub async fn safe_file(name: &str, base: &Path, limit: u64) -> Result<(PathBuf, u64), String> {
    let pieces = parts(name, false).map_err(|e| e.to_string())?;
    let parent_rel = if pieces.len() > 1 {
        pieces[..pieces.len() - 1].join("/")
    } else {
        String::new()
    };
    let parent = safe_directory(&parent_rel, base).await?;
    let path = parent.join(pieces.last().unwrap());
    let meta = tokio::fs::symlink_metadata(&path)
        .await
        .map_err(|e| {
            if e.kind() == std::io::ErrorKind::NotFound {
                "Файл не найден".to_string()
            } else {
                "Файл недоступен".to_string()
            }
        })?;
    if !meta.is_file() || meta.file_type().is_symlink() || meta.len() > limit {
        return Err("Файл недоступен".to_string());
    }
    Ok((path, meta.len()))
}

#[derive(Deserialize)]
struct RawWinDisk {
    #[serde(rename = "DeviceID")]
    device_id: Option<String>,
    #[serde(rename = "DriveType")]
    drive_type: Option<u32>,
    #[serde(rename = "VolumeName")]
    volume_name: Option<String>,
    #[serde(rename = "FreeSpace")]
    free_space: Option<u64>,
    #[serde(rename = "Size")]
    size: Option<u64>,
}

/// Совместимый парсер JSON вывода Win32_LogicalDisk (для тестов и обратной совместимости).
pub fn parse_drives_json(output: &str) -> Vec<DriveInfo> {
    let value: serde_json::Value = match serde_json::from_str(output) {
        Ok(v) => v,
        Err(_) => return Vec::new(),
    };
    let items: Vec<serde_json::Value> = match value {
        serde_json::Value::Array(arr) => arr,
        obj @ serde_json::Value::Object(_) => vec![obj],
        _ => return Vec::new(),
    };
    items
        .into_iter()
        .filter_map(|item| serde_json::from_value::<RawWinDisk>(item).ok())
        .filter_map(|d| {
            let id = d.device_id?;
            let bytes = id.as_bytes();
            if bytes.len() != 2 || !bytes[0].is_ascii_alphabetic() || bytes[1] != b':' {
                return None;
            }
            let kind = match d.drive_type? {
                2 => "removable",
                3 => "fixed",
                4 => "network",
                5 => "optical",
                _ => return None,
            };
            let total = d.size.unwrap_or(0);
            if kind == "optical" && total == 0 {
                return None;
            }
            let label: String = d.volume_name.unwrap_or_default().chars().take(60).collect();
            Some(DriveInfo {
                drive: (bytes[0] as char).to_ascii_uppercase().to_string(),
                label,
                kind: kind.to_string(),
                free: d.free_space.unwrap_or(0),
                total,
                system: None,
            })
        })
        .collect()
}
