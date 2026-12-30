//! KarrentaOS 7.5 — Нативное сохранение прогресса и первоначальная настройка (OOBE) для Десктопа.
//!
//! Хранит состояние ОС на диске в `%LOCALAPPDATA%\KarrentaOS\profile\` (или `.karrenta-profile`)
//! с атомарной записью (`.tmp` -> rename), проверкой целостности HMAC-SHA256 и скользящими
//! резервными копиями (до 12 снимков), чтобы прогресс никогда не терялся при смене порта
//! или очистке кэша WebView2.

use chrono::Utc;
use rand::RngCore;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    fs,
    path::{Path, PathBuf},
};
use subtle::ConstantTimeEq;

use crate::crypto::hmac_sha256_hex;

const MAX_SNAPSHOTS: usize = 12;
const MAX_PROGRESS_BYTES: usize = 24 * 1024 * 1024; // 24 MB cap

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OobeState {
    pub completed: bool,
    pub completed_at: Option<i64>,
    pub version: String,
    pub profile_name: String,
    pub auto_save_progress: bool,
}

impl Default for OobeState {
    fn default() -> Self {
        Self {
            completed: false,
            completed_at: None,
            version: env!("CARGO_PKG_VERSION").to_string(),
            profile_name: "Гость".to_string(),
            auto_save_progress: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProgressEnvelope {
    pub schema: u32,
    pub saved_at: i64,
    pub label: String,
    pub revision: u64,
    pub hmac: String,
    pub payload: Value,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotSummary {
    pub id: String,
    pub saved_at: i64,
    pub label: String,
    pub revision: u64,
    pub size_bytes: u64,
    pub verified: bool,
}

pub fn profile_dir(install_root: Option<&Path>) -> PathBuf {
    if let Ok(local_app) = std::env::var("LOCALAPPDATA") {
        let dir = PathBuf::from(local_app).join("KarrentaOS").join("profile");
        if fs::create_dir_all(&dir).is_ok() {
            return dir;
        }
    }
    let fallback = install_root
        .map(|p| p.join(".karrenta-profile"))
        .unwrap_or_else(|| PathBuf::from(".karrenta-profile"));
    let _ = fs::create_dir_all(&fallback);
    fallback
}

fn load_or_create_hmac_key(dir: &Path) -> Result<Vec<u8>, String> {
    let key_path = dir.join(".hmac-key");
    if let Ok(existing) = fs::read(&key_path) {
        if existing.len() >= 32 {
            return Ok(existing);
        }
    }
    let mut key = vec![0u8; 32];
    rand::rng().fill_bytes(&mut key);
    atomic_write(&key_path, &key)?;
    Ok(key)
}

fn atomic_write(path: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Не удалось создать папку: {e}"))?;
    }
    let tmp = path.with_extension(format!("tmp.{}", Utc::now().timestamp_nanos_opt().unwrap_or(0)));
    fs::write(&tmp, bytes).map_err(|e| format!("Ошибка записи: {e}"))?;

    #[cfg(windows)]
    {
        use std::os::windows::ffi::OsStrExt;
        use windows_sys::Win32::Storage::FileSystem::{
            MoveFileExW, MOVEFILE_REPLACE_EXISTING, MOVEFILE_WRITE_THROUGH,
        };

        let src: Vec<u16> = tmp
            .as_os_str()
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();
        let dst: Vec<u16> = path
            .as_os_str()
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();
        let ok = unsafe {
            MoveFileExW(
                src.as_ptr(),
                dst.as_ptr(),
                MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH,
            )
        };
        if ok == 0 {
            let err = std::io::Error::last_os_error();
            let _ = fs::remove_file(&tmp);
            return Err(format!("Ошибка атомарного сохранения: {err}"));
        }
        Ok(())
    }

    #[cfg(not(windows))]
    {
        fs::rename(&tmp, path).map_err(|e| {
            let _ = fs::remove_file(&tmp);
            format!("Ошибка атомарного сохранения: {e}")
        })
    }
}

fn compute_payload_hmac(key: &[u8], saved_at: i64, revision: u64, payload: &Value) -> String {
    let canonical = serde_json::to_vec(payload).unwrap_or_default();
    let mut data = Vec::with_capacity(canonical.len() + 32);
    data.extend_from_slice(&saved_at.to_be_bytes());
    data.extend_from_slice(&revision.to_be_bytes());
    data.extend_from_slice(&canonical);
    hmac_sha256_hex(key, &data)
}

fn verify_envelope(key: &[u8], env: &ProgressEnvelope) -> bool {
    let expected = compute_payload_hmac(key, env.saved_at, env.revision, &env.payload);
    let a = expected.as_bytes();
    let b = env.hmac.as_bytes();
    a.len() == b.len() && bool::from(a.ct_eq(b))
}

pub fn load_oobe(dir: &Path) -> OobeState {
    let path = dir.join("oobe.json");
    if let Ok(raw) = fs::read_to_string(&path) {
        if let Ok(state) = serde_json::from_str::<OobeState>(&raw) {
            return state;
        }
    }
    OobeState::default()
}

pub fn save_oobe(dir: &Path, state: &OobeState) -> Result<(), String> {
    let path = dir.join("oobe.json");
    let bytes = serde_json::to_vec_pretty(state).map_err(|e| format!("JSON error: {e}"))?;
    atomic_write(&path, &bytes)
}

pub fn load_progress(dir: &Path) -> Result<Option<(ProgressEnvelope, bool, u64)>, String> {
    let path = dir.join("progress.json");
    if !path.exists() {
        return Ok(None);
    }
    let bytes = fs::read(&path).map_err(|e| format!("Не удалось прочитать прогресс: {e}"))?;
    let size = bytes.len() as u64;
    let env: ProgressEnvelope =
        serde_json::from_slice(&bytes).map_err(|e| format!("Повреждённый файл прогресса: {e}"))?;
    let key = load_or_create_hmac_key(dir)?;
    let verified = verify_envelope(&key, &env);
    Ok(Some((env, verified, size)))
}

pub fn save_progress(
    dir: &Path,
    payload: Value,
    label: Option<String>,
    create_snapshot: bool,
) -> Result<(ProgressEnvelope, u64, usize), String> {
    let key = load_or_create_hmac_key(dir)?;
    let saved_at = Utc::now().timestamp_millis();
    let revision = payload
        .get("revision")
        .and_then(|v| v.as_u64())
        .unwrap_or(1);
    let clean_label = label
        .map(|s| s.trim().chars().take(80).collect::<String>())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Автосохранение".to_string());
    let hmac = compute_payload_hmac(&key, saved_at, revision, &payload);
    let env = ProgressEnvelope {
        schema: 75,
        saved_at,
        label: clean_label,
        revision,
        hmac,
        payload,
    };
    let bytes = serde_json::to_vec(&env).map_err(|e| format!("Ошибка сериализации: {e}"))?;
    if bytes.len() > MAX_PROGRESS_BYTES {
        return Err("Размер снимка прогресса превышает лимит 24 МБ".to_string());
    }
    let size = bytes.len() as u64;
    atomic_write(&dir.join("progress.json"), &bytes)?;

    let snaps_dir = dir.join("snapshots");
    if create_snapshot {
        let _ = fs::create_dir_all(&snaps_dir);
        let snap_name = format!("snap-{saved_at}-{revision}.json");
        let _ = atomic_write(&snaps_dir.join(snap_name), &bytes);
        prune_snapshots(&snaps_dir);
    }
    let count = count_snapshots(&snaps_dir);
    Ok((env, size, count))
}

fn count_snapshots(snaps_dir: &Path) -> usize {
    fs::read_dir(snaps_dir)
        .map(|rd| {
            rd.flatten()
                .filter(|e| e.path().extension().and_then(|x| x.to_str()) == Some("json"))
                .count()
        })
        .unwrap_or(0)
}

fn prune_snapshots(snaps_dir: &Path) {
    let Ok(rd) = fs::read_dir(snaps_dir) else {
        return;
    };
    let mut files: Vec<PathBuf> = rd
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.extension().and_then(|x| x.to_str()) == Some("json"))
        .collect();
    files.sort();
    while files.len() > MAX_SNAPSHOTS {
        let oldest = files.remove(0);
        let _ = fs::remove_file(oldest);
    }
}

pub fn list_snapshots(dir: &Path) -> Vec<SnapshotSummary> {
    let snaps_dir = dir.join("snapshots");
    let Ok(key) = load_or_create_hmac_key(dir) else {
        return Vec::new();
    };
    let Ok(rd) = fs::read_dir(&snaps_dir) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for entry in rd.flatten() {
        let path = entry.path();
        if path.extension().and_then(|x| x.to_str()) != Some("json") {
            continue;
        }
        let id = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_string();
        if let Ok(bytes) = fs::read(&path) {
            let size_bytes = bytes.len() as u64;
            if let Ok(env) = serde_json::from_slice::<ProgressEnvelope>(&bytes) {
                let verified = verify_envelope(&key, &env);
                out.push(SnapshotSummary {
                    id,
                    saved_at: env.saved_at,
                    label: env.label,
                    revision: env.revision,
                    size_bytes,
                    verified,
                });
            }
        }
    }
    out.sort_by(|a, b| b.saved_at.cmp(&a.saved_at));
    out
}

pub fn restore_snapshot(dir: &Path, id: &str) -> Result<(ProgressEnvelope, bool), String> {
    let clean_id = id.trim();
    if clean_id.is_empty()
        || !clean_id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err("Некорректный идентификатор снимка".to_string());
    }
    let path = dir.join("snapshots").join(format!("{clean_id}.json"));
    if !path.exists() {
        return Err("Снимок прогресса не найден".to_string());
    }
    let bytes = fs::read(&path).map_err(|e| format!("Ошибка чтения снимка: {e}"))?;
    let env: ProgressEnvelope =
        serde_json::from_slice(&bytes).map_err(|e| format!("Снимок повреждён: {e}"))?;
    let key = load_or_create_hmac_key(dir)?;
    let verified = verify_envelope(&key, &env);
    if !verified {
        return Err("Проверка подписи HMAC-SHA256 не пройдена — файл мог быть изменён".to_string());
    }
    atomic_write(&dir.join("progress.json"), &bytes)?;
    Ok((env, verified))
}
