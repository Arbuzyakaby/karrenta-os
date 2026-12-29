//! Native Rust CLI subcommands for KarrentaOS (`build-release`, `package-windows`,
//! `check-package`, `release`, `calc`, `doctor`).

use chrono::Utc;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    path::{Path, PathBuf},
    process::Command,
};

use crate::{calc, crypto::Sha256Hasher, workspace::versioning};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HistoryEntry {
    pub version: String,
    pub date: String,
    pub changes: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReleaseConfig {
    pub channel: Option<String>,
    pub codename: String,
    #[serde(rename = "dataSchema")]
    pub data_schema: u64,
    pub history: Vec<HistoryEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReleaseManifest {
    pub version: String,
    pub label: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub channel: Option<String>,
    pub codename: String,
    #[serde(rename = "releasedAt")]
    pub released_at: String,
    #[serde(rename = "dataSchema")]
    pub data_schema: u64,
    pub build: String,
    pub history: Vec<HistoryEntry>,
}

fn read_text_lf(path: &Path) -> Result<String, String> {
    let raw = std::fs::read_to_string(path)
        .map_err(|e| format!("Failed to read {}: {e}", path.display()))?;
    Ok(raw.replace("\r\n", "\n"))
}

fn collect_files(
    root: &Path,
    subdir: &str,
    out: &mut Vec<String>,
    predicate: &dyn Fn(&str) -> bool,
) {
    let base = root.join(subdir);
    if !base.is_dir() {
        return;
    }
    let mut stack = vec![base];
    while let Some(dir) = stack.pop() {
        let Ok(entries) = std::fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            let Ok(meta) = std::fs::symlink_metadata(&path) else {
                continue;
            };
            if meta.file_type().is_symlink() {
                continue;
            }
            if meta.is_dir() {
                stack.push(path);
            } else if meta.is_file() {
                if let Ok(rel) = path.strip_prefix(root) {
                    let norm = rel.to_string_lossy().replace('\\', "/");
                    if predicate(&norm) {
                        out.push(norm);
                    }
                }
            }
        }
    }
}

fn is_web_asset(rel: &str) -> bool {
    if rel == "web/core/release.js" {
        return false;
    }
    matches!(
        Path::new(rel).extension().and_then(|e| e.to_str()),
        Some("js" | "css" | "html" | "svg" | "png" | "webp" | "woff" | "woff2")
    )
}

fn is_binary_asset(rel: &str) -> bool {
    matches!(
        Path::new(rel).extension().and_then(|e| e.to_str()),
        Some("png" | "webp" | "woff" | "woff2")
    )
}

fn is_mjs(rel: &str) -> bool {
    rel.ends_with(".mjs")
}

pub fn compute_release(root: &Path) -> Result<(ReleaseManifest, ReleaseConfig), String> {
    let pkg_raw = read_text_lf(&root.join("package.json"))?;
    let pkg: Value =
        serde_json::from_str(&pkg_raw).map_err(|e| format!("Invalid package.json: {e}"))?;
    let version = pkg
        .get("version")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "package.json missing version".to_string())?
        .to_string();

    let cfg_raw = read_text_lf(&root.join("release.config.json"))?;
    let config: ReleaseConfig = serde_json::from_str(&cfg_raw)
        .map_err(|e| format!("Invalid release.config.json: {e}"))?;

    versioning::parse_semver(&version).map_err(|_| "Version and release history must match")?;
    let head = config
        .history
        .first()
        .ok_or_else(|| "Version and release history must match".to_string())?;
    if head.version != version {
        return Err("Version and release history must match".to_string());
    }

    let mut files = Vec::new();
    collect_files(root, "web", &mut files, &is_web_asset);
    collect_files(root, "server", &mut files, &is_mjs);
    collect_files(root, "api", &mut files, &is_mjs);
    files.push("Start-Karrenta.cmd".to_string());
    if let Ok(entries) = std::fs::read_dir(root) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if name.ends_with(".mjs") {
                files.push(name);
            }
        }
    }
    files.push("release.config.json".to_string());
    files.sort();

    let mut hasher = Sha256Hasher::new();
    for file in &files {
        hasher.update(file.as_bytes());
        let bytes = std::fs::read(root.join(file))
            .map_err(|e| format!("Failed to read {file}: {e}"))?;
        if is_binary_asset(file) {
            hasher.update(&bytes);
        } else {
            let text = String::from_utf8(bytes)
                .map_err(|e| format!("Invalid UTF-8 in {file}: {e}"))?;
            let normalized = text.replace("\r\n", "\n");
            hasher.update(normalized.as_bytes());
        }
    }
    hasher.update(version.as_bytes());
    let digest_hex = hex::encode(hasher.finalize());

    let label = if config.channel.as_deref() == Some("WIP") {
        format!("{version} WIP")
    } else {
        version.clone()
    };
    let build = format!("{}.{}", head.date.replace('-', ""), &digest_hex[..10]);

    let manifest = ReleaseManifest {
        version,
        label,
        channel: config.channel.clone(),
        codename: config.codename.clone(),
        released_at: head.date.clone(),
        data_schema: config.data_schema,
        build,
        history: config.history.clone(),
    };

    Ok((manifest, config))
}

pub fn render_release_outputs(
    manifest: &ReleaseManifest,
    config: &ReleaseConfig,
) -> Result<[(&'static str, String); 3], String> {
    let pretty = serde_json::to_string_pretty(manifest)
        .map_err(|e| format!("Failed to serialize release manifest: {e}"))?;
    let release_json = format!("{pretty}\n");
    let release_js = format!(
        "// Generated by scripts/build-release.mjs. Version source: package.json.\nexport const release = Object.freeze({pretty});\n"
    );

    let mut changelog = String::from("# История KarrentaOS\n\n");
    for (idx, entry) in config.history.iter().enumerate() {
        if idx > 0 {
            changelog.push_str("\n\n");
        }
        let heading = if idx == 0 {
            manifest.label.as_str()
        } else {
            entry.version.as_str()
        };
        changelog.push_str(&format!("## {} — {}\n\n", heading, entry.date));
        for (cidx, change) in entry.changes.iter().enumerate() {
            if cidx > 0 {
                changelog.push('\n');
            }
            changelog.push_str("- ");
            changelog.push_str(change);
        }
    }
    changelog.push('\n');

    Ok([
        ("web/release.json", release_json),
        ("web/core/release.js", release_js),
        ("CHANGELOG.md", changelog),
    ])
}

pub fn build_release(root: &Path, check_only: bool) -> Result<ReleaseManifest, String> {
    let (manifest, config) = compute_release(root)?;
    let outputs = render_release_outputs(&manifest, &config)?;
    for (rel, content) in outputs {
        let full = root.join(rel);
        if check_only {
            let existing = read_text_lf(&full)?;
            if existing != content {
                return Err(format!("Stale release file: {rel}"));
            }
        } else {
            if let Some(parent) = full.parent() {
                std::fs::create_dir_all(parent)
                    .map_err(|e| format!("Failed to create {}: {e}", parent.display()))?;
            }
            std::fs::write(&full, content.as_bytes())
                .map_err(|e| format!("Failed to write {rel}: {e}"))?;
        }
    }
    Ok(manifest)
}

struct TempDirGuard(PathBuf);
impl Drop for TempDirGuard {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn copy_recursive(src: &Path, dst: &Path, skip: &Path) -> Result<(), String> {
    let src_canon = std::fs::canonicalize(src).unwrap_or_else(|_| src.to_path_buf());
    let skip_canon = std::fs::canonicalize(skip).unwrap_or_else(|_| skip.to_path_buf());
    if src_canon == skip_canon {
        return Ok(());
    }
    let meta = std::fs::symlink_metadata(src)
        .map_err(|e| format!("Failed to stat {}: {e}", src.display()))?;
    if meta.is_dir() {
        std::fs::create_dir_all(dst)
            .map_err(|e| format!("Failed to mkdir {}: {e}", dst.display()))?;
        for entry in std::fs::read_dir(src)
            .map_err(|e| format!("Failed to readdir {}: {e}", src.display()))?
        {
            let entry = entry.map_err(|e| e.to_string())?;
            copy_recursive(&entry.path(), &dst.join(entry.file_name()), skip)?;
        }
    } else if meta.is_file() {
        if let Some(parent) = dst.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to mkdir {}: {e}", parent.display()))?;
        }
        std::fs::copy(src, dst)
            .map_err(|e| format!("Failed to copy {} -> {}: {e}", src.display(), dst.display()))?;
    }
    Ok(())
}

pub fn package_windows(root: &Path) -> Result<PathBuf, String> {
    let nonce = format!(
        "karrenta-zip-{}-{}",
        std::process::id(),
        Utc::now().timestamp_millis()
    );
    let staging = std::env::temp_dir().join(nonce);
    let _guard = TempDirGuard(staging.clone());
    let folder = staging.join("KarrentaOS");
    std::fs::create_dir_all(&folder)
        .map_err(|e| format!("Failed to create staging dir: {e}"))?;

    let target = root.join("web/downloads/karrenta-windows.zip");
    for name in [
        "web",
        "server",
        "api",
        "server.mjs",
        "karrenta-server.exe",
        ".env.example",
        "Start-Karrenta.cmd",
        "package.json",
        "release.config.json",
        "CHANGELOG.md",
        "README.md",
        "tests",
        "scripts",
    ] {
        let src = root.join(name);
        if src.exists() {
            copy_recursive(&src, &folder.join(name), &target)?;
        }
    }
    std::fs::create_dir_all(folder.join("web/downloads"))
        .map_err(|e| format!("Failed to create downloads dir: {e}"))?;

    let zip_path = staging.join("package.zip");
    let status = if cfg!(windows) {
        Command::new("tar.exe")
            .args(["-a", "-cf"])
            .arg(&zip_path)
            .arg("KarrentaOS")
            .current_dir(&staging)
            .status()
    } else {
        Command::new("zip")
            .args(["-qr"])
            .arg(&zip_path)
            .arg("KarrentaOS")
            .current_dir(&staging)
            .status()
    }
    .map_err(|e| format!("Failed to launch archive tool: {e}"))?;
    if !status.success() {
        return Err(format!("Archive tool failed with status {status}"));
    }

    if let Some(parent) = target.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create {}: {e}", parent.display()))?;
    }
    let incoming = target.with_extension(format!("zip.{}", std::process::id()));
    std::fs::copy(&zip_path, &incoming)
        .map_err(|e| format!("Failed to stage ZIP: {e}"))?;
    if let Err(e) = std::fs::rename(&incoming, &target) {
        let _ = std::fs::remove_file(&incoming);
        return Err(format!("Failed to publish ZIP: {e}"));
    }
    Ok(target)
}

fn read_zip_entry(archive: &Path, entry: &str) -> Result<Vec<u8>, String> {
    let path = format!("KarrentaOS/{entry}");
    let output = if cfg!(windows) {
        Command::new("tar.exe")
            .args(["-xOf"])
            .arg(archive)
            .arg(&path)
            .output()
    } else {
        Command::new("unzip")
            .args(["-p"])
            .arg(archive)
            .arg(&path)
            .output()
    }
    .map_err(|e| format!("Failed to read archive entry {entry}: {e}"))?;
    if !output.status.success() {
        return Err(format!("Missing or unreadable ZIP entry: {entry}"));
    }
    Ok(output.stdout)
}

pub fn check_package(root: &Path) -> Result<String, String> {
    let archive = root.join("web/downloads/karrenta-windows.zip");
    if !archive.is_file() {
        return Err(format!("Archive not found: {}", archive.display()));
    }
    let manifest_raw = read_text_lf(&root.join("web/release.json"))?;
    let manifest: ReleaseManifest =
        serde_json::from_str(&manifest_raw).map_err(|e| format!("Invalid web/release.json: {e}"))?;

    let packed_bytes = read_zip_entry(&archive, "web/release.json")?;
    let packed: ReleaseManifest = serde_json::from_slice(&packed_bytes)
        .map_err(|e| format!("Invalid packed web/release.json: {e}"))?;

    let packed_pkg_bytes = read_zip_entry(&archive, "package.json")?;
    let packed_pkg: Value = serde_json::from_slice(&packed_pkg_bytes)
        .map_err(|e| format!("Invalid packed package.json: {e}"))?;
    let packed_pkg_ver = packed_pkg.get("version").and_then(|v| v.as_str()).unwrap_or("");

    let packed_release_js = String::from_utf8(read_zip_entry(&archive, "web/core/release.js")?)
        .map_err(|e| format!("Invalid UTF-8 in packed release.js: {e}"))?
        .replace("\r\n", "\n");
    let local_release_js = read_text_lf(&root.join("web/core/release.js"))?;

    if packed.version != manifest.version
        || packed.build != manifest.build
        || packed_pkg_ver != manifest.version
        || packed_release_js != local_release_js
    {
        return Err("Windows ZIP version or build ID differs from the web release".to_string());
    }

    for name in [
        "web/apps/paint/studio.js",
        "web/apps/files/catalog.js",
        "web/apps/files/mosaic.js",
        "web/apps/games/engine.js",
        "web/apps/games/index.js",
        "web/apps/games/modern.js",
        "web/apps/ide/engine.js",
        "web/apps/ide/index.js",
        "web/apps/ide/modern.js",
        "web/core/i18n.js",
        "web/core/i18n/en.js",
        "web/core/i18n/be.js",
        "web/core/i18n/be-latn.js",
        "web/core/i18n/uk.js",
        "web/core/i18n/es.js",
        "web/core/i18n/tt.js",
        "web/core/i18n/pl.js",
        "web/core/i18n/la.js",
        "web/core/i18n/ru-old.js",
        "web/core/i18n/fi.js",
        "web/ui/brand.js",
        "web/styles/base/fonts.css",
        "web/styles/mosaic-7.css",
        "web/styles/themes/mosaic/tokens.css",
        "web/styles/themes/mosaic/editorial-7.css",
        "web/styles/themes/mosaic/dock.css",
        "web/styles/themes/mosaic/games.css",
        "web/styles/themes/mosaic/ide.css",
        "web/styles/themes/mosaic/board.css",
        "web/styles/themes/mosaic/studio.css",
        "web/vendor/thesvg.svg",
        "web/assets/fonts/karrenta-sans-latin.woff2",
        "web/assets/fonts/karrenta-sans-latin-ext.woff2",
        "web/assets/fonts/karrenta-sans-cyrillic.woff2",
        "web/assets/fonts/karrenta-sans-cyrillic-ext.woff2",
        "web/assets/fonts/karrenta-radius-latin.woff2",
        "web/assets/fonts/karrenta-radius-latin-ext.woff2",
        "web/assets/fonts/karrenta-radius-cyrillic.woff2",
        "web/assets/fonts/karrenta-radius-cyrillic-ext.woff2",
        "web/assets/fonts/karrenta-display-latin.woff2",
        "web/assets/fonts/karrenta-display-cyrillic.woff2",
        "web/assets/fonts/karrenta-mono-latin.woff2",
        "web/assets/fonts/karrenta-mono-cyrillic.woff2",
        "web/system/desktop.js",
        "web/system/panels.js",
        "web/apps/settings.js",
        "web/apps/settings-modern.js",
    ] {
        let pbytes = read_zip_entry(&archive, name)?;
        let lbytes = std::fs::read(root.join(name))
            .map_err(|e| format!("Failed to read local {name}: {e}"))?;
        let equal = if name.ends_with(".woff2") || name.ends_with(".woff") {
            pbytes == lbytes
        } else {
            let ps = String::from_utf8_lossy(&pbytes).replace("\r\n", "\n");
            let ls = String::from_utf8_lossy(&lbytes).replace("\r\n", "\n");
            ps == ls
        };
        if !equal {
            return Err(format!("Stale ZIP entry: {name}"));
        }
    }

    Ok(format!(
        "ZIP matches KarrentaOS {} · {}",
        packed.version, packed.build
    ))
}

fn replace_version_in_package_json(raw: &str, old_ver: &str, new_ver: &str) -> Result<String, String> {
    let needle = format!("\"version\": \"{old_ver}\"");
    if raw.contains(&needle) {
        return Ok(raw.replacen(&needle, &format!("\"version\": \"{new_ver}\""), 1));
    }
    let mut val: Value = serde_json::from_str(raw).map_err(|e| e.to_string())?;
    val["version"] = Value::String(new_ver.to_string());
    serde_json::to_string_pretty(&val)
        .map(|s| format!("{s}\n"))
        .map_err(|e| e.to_string())
}

pub fn bump_release(root: &Path, kind: &str, note: &str) -> Result<ReleaseManifest, String> {
    if !matches!(kind, "major" | "minor" | "patch") || note.trim().is_empty() {
        return Err("Usage: karrenta-server release <major|minor|patch> --note \"Release description\"".to_string());
    }
    let pkg_path = root.join("package.json");
    let pkg_raw = read_text_lf(&pkg_path)?;
    let pkg: Value = serde_json::from_str(&pkg_raw).map_err(|e| e.to_string())?;
    let old_ver = pkg
        .get("version")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "package.json missing version".to_string())?
        .to_string();
    let (mut maj, mut min, mut pat) = versioning::parse_semver(&old_ver)?;
    match kind {
        "major" => {
            maj += 1;
            min = 0;
            pat = 0;
        }
        "minor" => {
            min += 1;
            pat = 0;
        }
        "patch" => {
            pat += 1;
        }
        _ => unreachable!(),
    }
    let new_ver = format!("{maj}.{min}.{pat}");

    let cfg_path = root.join("release.config.json");
    let cfg_raw = read_text_lf(&cfg_path)?;
    let mut config: ReleaseConfig = serde_json::from_str(&cfg_raw).map_err(|e| e.to_string())?;
    config.history.insert(
        0,
        HistoryEntry {
            version: new_ver.clone(),
            date: Utc::now().format("%Y-%m-%d").to_string(),
            changes: vec![note.to_string()],
        },
    );

    let updated_pkg = replace_version_in_package_json(&pkg_raw, &old_ver, &new_ver)?;
    let updated_cfg = format!(
        "{}\n",
        serde_json::to_string_pretty(&config).map_err(|e| e.to_string())?
    );
    std::fs::write(&pkg_path, updated_pkg).map_err(|e| e.to_string())?;
    std::fs::write(&cfg_path, updated_cfg).map_err(|e| e.to_string())?;
    build_release(root, false)
}

pub fn doctor_report(root: &Path) -> Result<String, String> {
    let mut lines = Vec::new();
    let mut ok = true;

    lines.push(format!("Root: {}", root.display()));
    let index_ok = root.join("web/index.html").is_file();
    lines.push(format!(
        "[{}] web/index.html",
        if index_ok { "OK" } else { "FAIL" }
    ));
    ok &= index_ok;

    match build_release(root, true) {
        Ok(m) => lines.push(format!("[OK] Release manifest synced: {} · {}", m.label, m.build)),
        Err(e) => {
            lines.push(format!("[FAIL] Release manifest: {e}"));
            ok = false;
        }
    }

    let shared = root.join("Karrenta Shared");
    if shared.is_dir() {
        lines.push(format!("[OK] Shared folder: {}", shared.display()));
    } else {
        lines.push(format!(
            "[WARN] Shared folder missing (will be created on demand): {}",
            shared.display()
        ));
    }

    let zip_path = root.join("web/downloads/karrenta-windows.zip");
    if zip_path.is_file() {
        match check_package(root) {
            Ok(msg) => lines.push(format!("[OK] {msg}")),
            Err(e) => lines.push(format!("[WARN] Windows ZIP: {e}")),
        }
    } else {
        lines.push("[WARN] Windows ZIP not built yet".to_string());
    }

    let report = lines.join("\n");
    if ok {
        Ok(report)
    } else {
        Err(report)
    }
}

pub fn run_cli(root: &Path, args: &[String]) -> Result<(), String> {
    let cmd = args.first().map(|s| s.as_str()).unwrap_or("serve");
    match cmd {
        "--version" | "-V" => {
            println!("karrenta-server {}", env!("CARGO_PKG_VERSION"));
            Ok(())
        }
        "build-release" => {
            let check = args.iter().any(|a| a == "--check");
            let manifest = build_release(root, check)?;
            println!("KarrentaOS {} · {}", manifest.label, manifest.build);
            Ok(())
        }
        "package-windows" => {
            let target = package_windows(root)?;
            println!("{}", target.display());
            Ok(())
        }
        "check-package" => {
            let msg = check_package(root)?;
            println!("{msg}");
            Ok(())
        }
        "release" => {
            let kind = args.get(1).map(|s| s.as_str()).unwrap_or("");
            let note_pos = args.iter().position(|a| a == "--note");
            let note = note_pos
                .and_then(|i| args.get(i + 1))
                .map(|s| s.as_str())
                .unwrap_or("");
            let manifest = bump_release(root, kind, note)?;
            println!("KarrentaOS {} · {}", manifest.label, manifest.build);
            Ok(())
        }
        "calc" => {
            let expr = args[1..].join(" ");
            if expr.trim().is_empty() {
                return Err("Usage: karrenta-server calc <expression>".to_string());
            }
            let result = calc::calculate(&expr, "deg", 0.0)?;
            println!("{result}");
            Ok(())
        }
        "doctor" => {
            let report = doctor_report(root)?;
            println!("{report}");
            Ok(())
        }
        "apply-update" => {
            let src = args.get(1).ok_or("Missing payload dir")?;
            let dst = args.get(2).ok_or("Missing install dir")?;
            let stage = args.get(3);
            apply_desktop_update(Path::new(src), Path::new(dst), stage.map(Path::new))
        }
        other => Err(format!(
            "Unknown command: {other}\nCommands: serve, --version, build-release [--check], package-windows, check-package, release <patch|minor|major> --note \"...\", calc <expr>, doctor, apply-update <src> <dst> [stage]"
        )),
    }
}

fn apply_desktop_update(src: &Path, dst: &Path, stage: Option<&Path>) -> Result<(), String> {
    // Wait briefly for KarrentaOS.exe to release file handles.
    std::thread::sleep(std::time::Duration::from_millis(1200));

    fn copy_tree_retry(from: &Path, to: &Path) -> Result<(), String> {
        if from.is_dir() {
            std::fs::create_dir_all(to)
                .map_err(|e| format!("Failed to create {}: {e}", to.display()))?;
            for entry in std::fs::read_dir(from)
                .map_err(|e| format!("Failed to read {}: {e}", from.display()))?
            {
                let entry = entry.map_err(|e| e.to_string())?;
                let name = entry.file_name();
                // Skip overwriting our own running helper binary if locked.
                if name.eq_ignore_ascii_case("karrenta-server.exe") {
                    let _ = std::fs::copy(entry.path(), to.join(&name));
                    continue;
                }
                copy_tree_retry(&entry.path(), &to.join(&name))?;
            }
            return Ok(());
        }
        for attempt in 0..10 {
            match std::fs::copy(from, to) {
                Ok(_) => return Ok(()),
                Err(_) if attempt < 9 => {
                    std::thread::sleep(std::time::Duration::from_millis(400));
                }
                Err(e) => return Err(format!("Failed to update {}: {e}", to.display())),
            }
        }
        Ok(())
    }

    copy_tree_retry(src, dst)?;
    let exe = dst.join("KarrentaOS.exe");
    if exe.is_file() {
        let _ = Command::new(&exe).current_dir(dst).spawn();
    }
    if let Some(st) = stage {
        let _ = std::fs::remove_dir_all(st);
    }
    Ok(())
}
