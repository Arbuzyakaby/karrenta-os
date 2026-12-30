//! Automatic updater for KarrentaOS Desktop via GitHub Releases.
//!
//! Checks `https://api.github.com/repos/<owner>/<repo>/releases/latest`, compares semantic
//! versions, streams `karrenta-windows.zip` with live progress, extracts to a staging folder,
//! and launches a detached Windows updater script that replaces binaries/assets once
//! `KarrentaOS.exe` exits and then relaunches the updated app (preserving `.env`,
//! `.karrenta-settings.json`, `Karrenta Shared`, and WebView2 user data).

use chrono::Utc;
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    path::Path,
    sync::Arc,
};
use tokio::io::AsyncWriteExt;

use super::{DesktopCommand, DesktopState};

pub const DEFAULT_UPDATE_REPO: &str = "Arbuzyakaby/karrenta-os";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub current_version: String,
    pub latest_version: String,
    pub available: bool,
    pub tag: String,
    pub name: String,
    pub notes: String,
    pub published_at: String,
    pub html_url: String,
    pub asset_name: Option<String>,
    pub asset_url: Option<String>,
    pub asset_size: Option<u64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProgress {
    pub state: String, // idle | checking | available | up-to-date | downloading | extracting | applying | error
    pub repo: String,
    pub progress_pct: u8,
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
    pub info: Option<UpdateInfo>,
    pub error: Option<String>,
    pub checked_at: Option<i64>,
}

impl Default for UpdateProgress {
    fn default() -> Self {
        Self {
            state: "idle".to_string(),
            repo: update_repo(),
            progress_pct: 0,
            downloaded_bytes: 0,
            total_bytes: 0,
            info: None,
            error: None,
            checked_at: None,
        }
    }
}

pub fn update_repo() -> String {
    std::env::var("KARRENTA_UPDATE_REPO")
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty() && s.contains('/'))
        .unwrap_or_else(|| DEFAULT_UPDATE_REPO.to_string())
}

/// Parses a semver-like string (`v7.2.0`, `7.2.1`) into `(major, minor, patch)`.
pub fn parse_semver(raw: &str) -> Option<(u64, u64, u64)> {
    let clean = raw.trim().trim_start_matches(['v', 'V']);
    let core = clean.split(['-', '+']).next()?;
    let mut parts = core.split('.');
    let major = parts.next()?.parse().ok()?;
    let minor = parts.next().unwrap_or("0").parse().ok()?;
    let patch = parts.next().unwrap_or("0").parse().ok()?;
    Some((major, minor, patch))
}

pub fn is_newer_version(current: &str, latest: &str) -> bool {
    match (parse_semver(current), parse_semver(latest)) {
        (Some(c), Some(l)) => l > c,
        _ => false,
    }
}

/// Normalizes a digest string like `"sha256:ABCD..."` or raw hex into lowercase 64-char hex.
pub fn normalize_sha256_digest(raw: &str) -> Option<String> {
    let hex_part = raw
        .trim()
        .strip_prefix("sha256:")
        .or_else(|| raw.trim().strip_prefix("SHA256:"))
        .unwrap_or(raw.trim());
    if hex_part.len() == 64 && hex_part.bytes().all(|b| b.is_ascii_hexdigit()) {
        Some(hex_part.to_ascii_lowercase())
    } else {
        None
    }
}

/// Determines whether an update is available:
/// - `latest > current` → `true`
/// - `latest == current` and both SHA-256 digests are known and differ → `true` (rebuilt release on same tag)
/// - otherwise → `false`
pub fn is_update_available(
    current: &str,
    latest: &str,
    local_exe_sha256: Option<&str>,
    remote_asset_digest: Option<&str>,
) -> bool {
    if is_newer_version(current, latest) {
        return true;
    }
    if parse_semver(current).is_some() && parse_semver(current) == parse_semver(latest) {
        if let (Some(local), Some(remote)) = (
            local_exe_sha256.and_then(normalize_sha256_digest),
            remote_asset_digest.and_then(normalize_sha256_digest),
        ) {
            return local != remote;
        }
    }
    false
}

fn current_exe_sha256() -> Option<String> {
    let exe = std::env::current_exe().ok()?;
    let bytes = std::fs::read(exe).ok()?;
    Some(crate::crypto::sha256_hex(&bytes))
}

#[derive(Debug, Deserialize)]
struct GhAsset {
    name: String,
    browser_download_url: String,
    size: u64,
    #[serde(default)]
    digest: Option<String>,
}

#[derive(Debug, Deserialize)]
struct GhRelease {
    tag_name: String,
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    body: Option<String>,
    #[serde(default)]
    published_at: Option<String>,
    #[serde(default)]
    html_url: Option<String>,
    #[serde(default)]
    assets: Vec<GhAsset>,
}

fn build_http_client(version: &str) -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent(format!("KarrentaOS-Desktop/{version}"))
        .timeout(std::time::Duration::from_secs(60))
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))
}

pub async fn check_for_updates(state: &Arc<DesktopState>) -> Result<UpdateProgress, String> {
    let repo = update_repo();
    {
        let mut up = state.updater.write().await;
        up.state = "checking".to_string();
        up.repo = repo.clone();
        up.error = None;
    }

    let url = format!("https://api.github.com/repos/{repo}/releases/latest");
    let client = build_http_client(&state.version)?;
    let resp = client
        .get(&url)
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
        .map_err(|e| format!("Не удалось связаться с GitHub Releases: {e}"))?;

    if !resp.status().is_success() {
        let code = resp.status();
        let msg = format!("GitHub Releases вернул статус {code}");
        let mut up = state.updater.write().await;
        up.state = "error".to_string();
        up.error = Some(msg.clone());
        up.checked_at = Some(Utc::now().timestamp_millis());
        return Err(msg);
    }

    let rel: GhRelease = resp
        .json()
        .await
        .map_err(|e| format!("Некорректный JSON от GitHub Releases: {e}"))?;

    let latest_version = rel.tag_name.trim().trim_start_matches(['v', 'V']).to_string();

    let release_asset = rel
        .assets
        .iter()
        .find(|a| a.name.eq_ignore_ascii_case("KarrentaOS.exe"))
        .or_else(|| {
            rel.assets
                .iter()
                .find(|a| a.name.eq_ignore_ascii_case("karrenta-windows.zip"))
        })
        .or_else(|| rel.assets.iter().find(|a| a.name.ends_with(".zip")));

    let local_hash = if release_asset
        .map(|a| a.name.eq_ignore_ascii_case("KarrentaOS.exe"))
        .unwrap_or(false)
    {
        current_exe_sha256()
    } else {
        None
    };
    let available = is_update_available(
        &state.version,
        &latest_version,
        local_hash.as_deref(),
        release_asset.and_then(|a| a.digest.as_deref()),
    );

    let info = UpdateInfo {
        current_version: state.version.clone(),
        latest_version,
        available,
        tag: rel.tag_name,
        name: rel.name.unwrap_or_default(),
        notes: rel.body.unwrap_or_default().chars().take(2000).collect(),
        published_at: rel.published_at.unwrap_or_default(),
        html_url: rel
            .html_url
            .unwrap_or_else(|| format!("https://github.com/{repo}/releases")),
        asset_name: release_asset.map(|a| a.name.clone()),
        asset_url: release_asset.map(|a| a.browser_download_url.clone()),
        asset_size: release_asset.map(|a| a.size),
    };

    let mut up = state.updater.write().await;
    up.state = if available {
        "available".to_string()
    } else {
        "up-to-date".to_string()
    };
    up.info = Some(info);
    up.error = None;
    up.checked_at = Some(Utc::now().timestamp_millis());
    let snapshot = up.clone();
    drop(up);

    state.emit_event("update", serde_json::to_value(&snapshot).unwrap_or(Value::Null));
    Ok(snapshot)
}

pub async fn download_and_apply_update(state: Arc<DesktopState>) -> Result<(), String> {
    if !state.is_native {
        return Err("Автообновление доступно только в десктоп-приложении KarrentaOS.exe".to_string());
    }
    let install_root = state
        .install_root
        .clone()
        .ok_or_else(|| "Не определена папка установки KarrentaOS".to_string())?;

    // Refresh release info if not yet checked
    let info = {
        let up = state.updater.read().await;
        up.info.clone()
    };
    let info = match info {
        Some(i) if i.asset_url.is_some() => i,
        _ => {
            let checked = check_for_updates(&state).await?;
            checked
                .info
                .ok_or_else(|| "Не удалось получить информацию о релизе".to_string())?
        }
    };

    let asset_url = info
        .asset_url
        .clone()
        .ok_or_else(|| "В релизе на GitHub не найден файл KarrentaOS.exe или karrenta-windows.zip".to_string())?;
    let asset_name = info
        .asset_name
        .clone()
        .unwrap_or_else(|| "KarrentaOS.exe".to_string());
    let is_exe_asset = asset_name.to_ascii_lowercase().ends_with(".exe");
    let expected_total = info.asset_size.unwrap_or(0);

    {
        let mut up = state.updater.write().await;
        up.state = "downloading".to_string();
        up.progress_pct = 0;
        up.downloaded_bytes = 0;
        up.total_bytes = expected_total;
        up.error = None;
    }
    emit_progress(&state).await;

    let staging_dir = std::env::temp_dir().join(format!(
        "karrenta-update-{}-{}",
        info.latest_version,
        std::process::id()
    ));
    let _ = tokio::fs::remove_dir_all(&staging_dir).await;
    tokio::fs::create_dir_all(&staging_dir)
        .await
        .map_err(|e| format!("Не удалось создать временную папку: {e}"))?;

    let download_path = if is_exe_asset {
        staging_dir.join("KarrentaOS.exe")
    } else {
        staging_dir.join("karrenta-windows.zip")
    };

    let client = reqwest::Client::builder()
        .user_agent(format!("KarrentaOS-Desktop/{}", state.version))
        .timeout(std::time::Duration::from_secs(300))
        .build()
        .map_err(|e| format!("HTTP error: {e}"))?;

    let resp = client
        .get(&asset_url)
        .send()
        .await
        .map_err(|e| format!("Ошибка загрузки обновления: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("Ошибка загрузки обновления: HTTP {}", resp.status()));
    }
    let total = resp.content_length().unwrap_or(expected_total);
    {
        let mut up = state.updater.write().await;
        up.total_bytes = total;
    }

    let mut file = tokio::fs::File::create(&download_path)
        .await
        .map_err(|e| format!("Не удалось создать файл обновления: {e}"))?;
    let mut downloaded: u64 = 0;
    let mut last_pct: u8 = 0;
    let mut stream = resp.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let bytes = chunk.map_err(|e| format!("Обрыв загрузки: {e}"))?;
        file.write_all(&bytes)
            .await
            .map_err(|e| format!("Ошибка записи обновления: {e}"))?;
        downloaded += bytes.len() as u64;
        let pct = if total > 0 {
            ((downloaded * 100) / total).min(100) as u8
        } else {
            0
        };
        if pct >= last_pct + 4 || pct == 100 {
            last_pct = pct;
            let mut up = state.updater.write().await;
            up.downloaded_bytes = downloaded;
            up.progress_pct = pct;
            drop(up);
            emit_progress(&state).await;
        }
    }
    file.flush()
        .await
        .map_err(|e| format!("Flush error: {e}"))?;
    drop(file);

    let payload_dir = if is_exe_asset {
        staging_dir.clone()
    } else {
        {
            let mut up = state.updater.write().await;
            up.state = "extracting".to_string();
            up.progress_pct = 100;
        }
        emit_progress(&state).await;

        let extract_dir = staging_dir.join("extracted");
        tokio::fs::create_dir_all(&extract_dir)
            .await
            .map_err(|e| format!("Не удалось создать папку распаковки: {e}"))?;

        let status = tokio::process::Command::new("tar.exe")
            .args([
                "-xf",
                download_path.to_string_lossy().as_ref(),
                "-C",
                extract_dir.to_string_lossy().as_ref(),
            ])
            .status()
            .await
            .map_err(|e| format!("Не удалось запустить tar.exe: {e}"))?;

        if !status.success() {
            return Err("Не удалось распаковать архив обновления".to_string());
        }

        let nested = extract_dir.join("KarrentaOS");
        if nested.join("KarrentaOS.exe").is_file() {
            nested
        } else if extract_dir.join("KarrentaOS.exe").is_file() {
            extract_dir
        } else {
            return Err("В архиве обновления отсутствует KarrentaOS.exe".to_string());
        }
    };

    {
        let mut up = state.updater.write().await;
        up.state = "applying".to_string();
    }
    emit_progress(&state).await;

    spawn_windows_apply_script(&payload_dir, &install_root, &staging_dir, is_exe_asset)?;

    // Give the UI 400ms to render "Перезапуск..." then quit cleanly so the script swaps files.
    tokio::time::sleep(std::time::Duration::from_millis(400)).await;
    state.send_cmd(DesktopCommand::Quit);
    Ok(())
}

async fn emit_progress(state: &Arc<DesktopState>) {
    let snap = state.updater.read().await.clone();
    state.emit_event("update", serde_json::to_value(&snap).unwrap_or(Value::Null));
}

#[cfg(windows)]
fn spawn_windows_apply_script(
    payload_dir: &Path,
    install_root: &Path,
    staging_dir: &Path,
    exe_only: bool,
) -> Result<(), String> {
    use std::os::windows::process::CommandExt;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    const DETACHED_PROCESS: u32 = 0x0000_0008;

    let pid = std::process::id();
    let current_exe = std::env::current_exe()
        .unwrap_or_else(|_| install_root.join("KarrentaOS.exe"));
    let new_exe = payload_dir.join("KarrentaOS.exe");
    if !new_exe.is_file() {
        return Err("В загрузке обновления отсутствует KarrentaOS.exe".to_string());
    }

    let script_path = staging_dir.join("apply-update.ps1");
    let ps_escape = |p: &Path| p.to_string_lossy().replace('\'', "''");
    let script = format!(
        r#"$ErrorActionPreference = 'Stop'
$parentPid = {pid}
$newExe = '{new_exe}'
$targetExe = '{target_exe}'
$backupExe = "$targetExe.bak"
$payloadDir = '{payload_dir}'
$installRoot = '{install_root}'
$stagingDir = '{staging_dir}'
$exeOnly = {exe_only}

for ($i = 0; $i -lt 120; $i++) {{
    if (-not (Get-Process -Id $parentPid -ErrorAction SilentlyContinue)) {{ break }}
    Start-Sleep -Milliseconds 250
}}
Start-Sleep -Milliseconds 250

try {{
    if (Test-Path -LiteralPath $backupExe) {{
        Remove-Item -LiteralPath $backupExe -Force -ErrorAction SilentlyContinue
    }}
    if (Test-Path -LiteralPath $targetExe) {{
        Move-Item -LiteralPath $targetExe -Destination $backupExe -Force
    }}
    Copy-Item -LiteralPath $newExe -Destination $targetExe -Force

    if (-not $exeOnly) {{
        $preserve = @('.env', '.karrenta-settings.json', 'Karrenta Shared', '.karrenta-webview', '.karrenta-profile', 'KarrentaOS.exe')
        Get-ChildItem -LiteralPath $payloadDir -Force | ForEach-Object {{
            if ($preserve -notcontains $_.Name) {{
                $dest = Join-Path $installRoot $_.Name
                Copy-Item -LiteralPath $_.FullName -Destination $dest -Recurse -Force
            }}
        }}
    }}
}} catch {{
    if ((Test-Path -LiteralPath $backupExe) -and -not (Test-Path -LiteralPath $targetExe)) {{
        Move-Item -LiteralPath $backupExe -Destination $targetExe -Force -ErrorAction SilentlyContinue
    }}
    exit 1
}}

Start-Process -FilePath $targetExe
Start-Sleep -Seconds 2
Remove-Item -LiteralPath $stagingDir -Recurse -Force -ErrorAction SilentlyContinue
"#,
        pid = pid,
        new_exe = ps_escape(&new_exe),
        target_exe = ps_escape(&current_exe),
        payload_dir = ps_escape(payload_dir),
        install_root = ps_escape(install_root),
        staging_dir = ps_escape(staging_dir),
        exe_only = if exe_only { "$true" } else { "$false" },
    );

    std::fs::write(&script_path, script)
        .map_err(|e| format!("Не удалось создать скрипт обновления: {e}"))?;

    std::process::Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-WindowStyle",
            "Hidden",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
            script_path.to_string_lossy().as_ref(),
        ])
        .creation_flags(CREATE_NO_WINDOW | DETACHED_PROCESS)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn()
        .map_err(|e| format!("Не удалось запустить установщик обновления: {e}"))?;

    Ok(())
}

#[cfg(not(windows))]
fn spawn_windows_apply_script(
    _payload_dir: &Path,
    _install_root: &Path,
    _staging_dir: &Path,
    _exe_only: bool,
) -> Result<(), String> {
    Err("Автоустановка поддерживается только на Windows".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compares_semver_versions_correctly() {
        assert!(is_newer_version("7.2.0", "7.2.1"));
        assert!(is_newer_version("7.2.0", "v7.3.0"));
        assert!(is_newer_version("7.2.0", "8.0.0"));
        assert!(!is_newer_version("7.2.0", "7.2.0"));
        assert!(!is_newer_version("7.2.0", "7.1.9"));
    }

    #[test]
    fn distinguishes_rebuilt_same_version_by_sha256_digest() {
        let h1 = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
        let h2 = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
        assert!(is_update_available("7.7.0", "7.7.0", Some(h1), Some(&format!("sha256:{h2}"))));
        assert!(!is_update_available("7.7.0", "7.7.0", Some(h1), Some(&format!("sha256:{h1}"))));
        assert!(!is_update_available("7.7.0", "7.7.0", Some(h1), None));
        assert!(!is_update_available("7.7.0", "7.6.0", Some(h1), Some(&format!("sha256:{h2}"))));
    }
}
