//! Native Rust Code Studio IDE backend for KarrentaOS.

use axum::{
    body::Body,
    extract::{Query, State},
    http::{header, HeaderMap, StatusCode},
    response::Response,
    routing::{get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    fmt,
    path::{Component, Path, PathBuf},
    process::Stdio,
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc, OnceLock,
    },
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tokio::{io::AsyncReadExt, process::Command};

use crate::bridge::BridgeState;

pub const MAX_FILE_BYTES: usize = 1024 * 1024;
pub const MAX_SEARCH_FILE_BYTES: u64 = 512 * 1024;
pub const MAX_TREE_ENTRIES: usize = 1500;
pub const MAX_SEARCH_MATCHES: usize = 200;
pub const MAX_OUTPUT_BYTES: usize = 128 * 1024;
const PROBE_TIMEOUT: Duration = Duration::from_secs(2);
const CHECK_TIMEOUT: Duration = Duration::from_secs(5);
const RUST_CHECK_TIMEOUT: Duration = Duration::from_secs(10);
const RUN_TIMEOUT: Duration = Duration::from_secs(10);
const RUST_COMPILE_TIMEOUT: Duration = Duration::from_secs(15);

static TEMP_SEQ: AtomicU64 = AtomicU64::new(1);

#[derive(Debug, Clone)]
pub struct IdeError {
    pub status: StatusCode,
    pub message: String,
}

impl IdeError {
    pub fn bad_request(message: impl Into<String>) -> Self {
        Self {
            status: StatusCode::BAD_REQUEST,
            message: message.into(),
        }
    }

    pub fn forbidden(message: impl Into<String>) -> Self {
        Self {
            status: StatusCode::FORBIDDEN,
            message: message.into(),
        }
    }

    pub fn not_found(message: impl Into<String>) -> Self {
        Self {
            status: StatusCode::NOT_FOUND,
            message: message.into(),
        }
    }

    pub fn payload_too_large(message: impl Into<String>) -> Self {
        Self {
            status: StatusCode::PAYLOAD_TOO_LARGE,
            message: message.into(),
        }
    }

    pub fn internal(message: impl Into<String>) -> Self {
        Self {
            status: StatusCode::INTERNAL_SERVER_ERROR,
            message: message.into(),
        }
    }

    fn into_response(self) -> Response {
        json_response(self.status, json!({ "ok": false, "error": self.message }))
    }
}

impl fmt::Display for IdeError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.message)
    }
}

impl std::error::Error for IdeError {}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct Toolchains {
    pub node: Option<String>,
    pub python: Option<String>,
    pub rustc: Option<String>,
    pub cargo: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Diagnostic {
    pub line: usize,
    pub col: usize,
    pub severity: String,
    pub message: String,
    pub source: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct TreeEntry {
    pub name: String,
    pub path: String,
    pub kind: &'static str,
    pub size: u64,
    pub lang: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub children: Option<Vec<TreeEntry>>,
}

#[derive(Debug, Clone, Serialize)]
pub struct SearchMatch {
    pub path: String,
    pub line: usize,
    pub col: usize,
    pub preview: String,
}

pub struct IdeState {
    bridge: Arc<BridgeState>,
    root: PathBuf,
    toolchains: OnceLock<Toolchains>,
}

impl IdeState {
    pub fn new(bridge: Arc<BridgeState>, workspace_root: PathBuf) -> Arc<Self> {
        Arc::new(Self {
            bridge,
            root: workspace_root.join("Karrenta Studio"),
            toolchains: OnceLock::new(),
        })
    }

    pub fn with_root(bridge: Arc<BridgeState>, root: PathBuf) -> Arc<Self> {
        Arc::new(Self {
            bridge,
            root,
            toolchains: OnceLock::new(),
        })
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    pub async fn toolchains(&self) -> Toolchains {
        if let Some(cached) = self.toolchains.get() {
            return cached.clone();
        }
        let (node, python, rustc, cargo) = tokio::join!(
            probe_version("node", &["--version"]),
            probe_version("python", &["--version"]),
            probe_version("rustc", &["--version"]),
            probe_version("cargo", &["--version"]),
        );
        let probed = Toolchains {
            node,
            python,
            rustc,
            cargo,
        };
        self.toolchains.get_or_init(|| probed).clone()
    }

    pub async fn ensure_seeded(&self) {
        let root = self.root.clone();
        let _ = tokio::task::spawn_blocking(move || seed_if_empty(&root)).await;
    }
}

fn seed_if_empty(root: &Path) -> std::io::Result<()> {
    let needs_seed = match std::fs::read_dir(root) {
        Ok(mut rd) => rd.next().is_none(),
        Err(_) => true,
    };
    if !needs_seed {
        return Ok(());
    }

    let files: &[(&str, &str)] = &[
        ("hello-js/index.js", SEED_HELLO_JS),
        ("hello-py/main.py", SEED_HELLO_PY),
        ("hello-rust/main.rs", SEED_HELLO_RUST),
        ("web-app/index.html", SEED_WEB_APP),
    ];

    std::fs::create_dir_all(root)?;
    for (rel, content) in files {
        let target = root.join(rel);
        if let Some(parent) = target.parent() {
            std::fs::create_dir_all(parent)?;
        }
        if !target.exists() {
            std::fs::write(&target, content)?;
        }
    }
    Ok(())
}

const SEED_HELLO_JS: &str = r#"// Karrenta Studio — JavaScript Starter
function fibonacci(count) {
  const seq = [];
  let a = 0;
  let b = 1;
  for (let i = 0; i < count; i++) {
    seq.push(a);
    [a, b] = [b, a + b];
  }
  return seq;
}

const count = 12;
const numbers = fibonacci(count);

console.log("Привет из Karrenta Studio! / Hello from Karrenta Studio!");
console.log(`Первые ${count} чисел Фибоначчи:`);
console.log(numbers.join(", "));
console.log(`Сумма / Sum: ${numbers.reduce((acc, n) => acc + n, 0)}`);
"#;

const SEED_HELLO_PY: &str = r#"# Karrenta Studio — Python Starter
def is_prime(n: int) -> bool:
    if n < 2:
        return False
    if n == 2:
        return True
    if n % 2 == 0:
        return False
    d = 3
    while d * d <= n:
        if n % d == 0:
            return False
        d += 2
    return True


def main() -> None:
    primes = [n for n in range(2, 100) if is_prime(n)]
    print("Привет из Karrenta Studio (Python)!")
    print(f"Найдено простых чисел до 100: {len(primes)}")
    print("Первые 10:", primes[:10])
    print("Сумма:", sum(primes))


if __name__ == "__main__":
    main()
"#;

const SEED_HELLO_RUST: &str = r#"// Karrenta Studio — Rust Starter
fn is_prime(n: u32) -> bool {
    if n < 2 {
        return false;
    }
    let mut d = 2;
    while d * d <= n {
        if n % d == 0 {
            return false;
        }
        d += 1;
    }
    true
}

fn main() {
    let primes: Vec<u32> = (2..60).filter(|&n| is_prime(n)).collect();
    let sum: u32 = primes.iter().sum();

    println!("Привет из Karrenta Studio (Rust)!");
    println!("Простые числа (< 60): {:?}", primes);
    println!("Количество: {}, сумма: {}", primes.len(), sum);
}
"#;

const SEED_WEB_APP: &str = r#"<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Karrenta Studio — Web Preview</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      min-height: 100vh;
      display: grid;
      place-items: center;
      font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
      background: linear-gradient(135deg, #0f172a, #1e293b 55%, #0c4a6e);
      color: #f8fafc;
    }
    .card {
      width: min(92vw, 420px);
      padding: 2rem;
      border-radius: 20px;
      background: rgba(15, 23, 42, 0.72);
      border: 1px solid rgba(148, 163, 184, 0.25);
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
      text-align: center;
    }
    h1 { font-size: 1.35rem; margin-bottom: 0.4rem; }
    .subtitle { color: #94a3b8; font-size: 0.9rem; margin-bottom: 1.5rem; }
    .clock {
      font-variant-numeric: tabular-nums;
      font-size: 2rem;
      font-weight: 700;
      letter-spacing: 0.04em;
      color: #38bdf8;
      margin-bottom: 1.5rem;
    }
    .counter {
      font-size: 3rem;
      font-weight: 800;
      margin-bottom: 1rem;
      font-variant-numeric: tabular-nums;
    }
    .actions { display: flex; gap: 0.6rem; justify-content: center; }
    button {
      padding: 0.65rem 1.25rem;
      border: none;
      border-radius: 10px;
      font-size: 0.95rem;
      font-weight: 600;
      cursor: pointer;
      color: #0f172a;
      background: #38bdf8;
      transition: transform 0.12s ease, opacity 0.12s ease;
    }
    button:hover { opacity: 0.9; transform: translateY(-1px); }
    button.secondary { background: #334155; color: #e2e8f0; }
  </style>
</head>
<body>
  <main class="card">
    <h1>Karrenta Studio Live Preview</h1>
    <p class="subtitle">Интерактивный счётчик и часы</p>
    <div id="clock" class="clock">--:--:--</div>
    <div id="count" class="counter">0</div>
    <div class="actions">
      <button id="dec" class="secondary">−</button>
      <button id="reset" class="secondary">Сброс</button>
      <button id="inc">+1</button>
    </div>
  </main>
  <script>
    let count = 0;
    const countEl = document.getElementById("count");
    const clockEl = document.getElementById("clock");

    function render() { countEl.textContent = String(count); }
    function tick() {
      const now = new Date();
      clockEl.textContent = now.toLocaleTimeString("ru-RU");
    }

    document.getElementById("inc").addEventListener("click", () => { count++; render(); });
    document.getElementById("dec").addEventListener("click", () => { count--; render(); });
    document.getElementById("reset").addEventListener("click", () => { count = 0; render(); });

    tick();
    setInterval(tick, 1000);
  </script>
</body>
</html>
"#;

fn is_windows_reserved_name(segment: &str) -> bool {
    let trimmed = segment.trim_end_matches(['.', ' ']);
    if trimmed.is_empty() {
        return true;
    }
    let stem = trimmed.split('.').next().unwrap_or(trimmed).to_ascii_uppercase();
    matches!(
        stem.as_str(),
        "CON"
            | "PRN"
            | "AUX"
            | "NUL"
            | "COM1"
            | "COM2"
            | "COM3"
            | "COM4"
            | "COM5"
            | "COM6"
            | "COM7"
            | "COM8"
            | "COM9"
            | "LPT1"
            | "LPT2"
            | "LPT3"
            | "LPT4"
            | "LPT5"
            | "LPT6"
            | "LPT7"
            | "LPT8"
            | "LPT9"
    )
}

fn canonicalize_with_tail(path: &Path) -> Result<PathBuf, IdeError> {
    let mut existing = path.to_path_buf();
    let mut tail: Vec<std::ffi::OsString> = Vec::new();
    while !existing.exists() {
        // Check for broken symlink at `existing`
        if let Ok(meta) = std::fs::symlink_metadata(&existing) {
            if meta.file_type().is_symlink() {
                return Err(IdeError::forbidden("Символические ссылки запрещены"));
            }
        }
        let Some(name) = existing.file_name().map(|n| n.to_os_string()) else {
            return Err(IdeError::forbidden("Недопустимый путь"));
        };
        tail.push(name);
        if !existing.pop() {
            return Err(IdeError::forbidden("Недопустимый путь"));
        }
    }
    let mut canon = std::fs::canonicalize(&existing)
        .map_err(|_| IdeError::forbidden("Не удалось разрешить путь"))?;
    for part in tail.into_iter().rev() {
        canon.push(part);
    }
    Ok(canon)
}

fn canonical_root(root: &Path) -> Result<PathBuf, IdeError> {
    canonicalize_with_tail(root)
}

fn normalize_rel_display(rel: &str) -> String {
    rel.replace('\\', "/").trim_matches('/').to_string()
}

pub fn resolve_safe_path(root: &Path, rel: &str) -> Result<PathBuf, IdeError> {
    if rel.chars().any(|c| c == '\0' || c.is_control()) {
        return Err(IdeError::bad_request("Путь содержит недопустимые символы"));
    }

    let normalized = rel.replace('\\', "/");
    if normalized.is_empty() || normalized.trim().is_empty() {
        return Err(IdeError::bad_request("Путь не может быть пустым"));
    }
    if normalized.starts_with('/') {
        return Err(IdeError::forbidden("Абсолютные пути запрещены"));
    }

    let bytes = normalized.as_bytes();
    if bytes.len() >= 2 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':' {
        return Err(IdeError::forbidden("Указание диска запрещено"));
    }

    let trimmed_end = normalized.trim_end_matches('/');
    if trimmed_end.is_empty() {
        return Err(IdeError::forbidden("Недопустимый путь"));
    }

    let mut clean = PathBuf::from(root);
    let mut seg_count = 0usize;
    for seg in trimmed_end.split('/') {
        if seg.is_empty() || seg == "." {
            return Err(IdeError::bad_request("Недопустимый сегмент пути"));
        }
        if seg == ".." {
            return Err(IdeError::forbidden("Выход за пределы директории запрещён"));
        }
        if seg.contains(':') {
            return Err(IdeError::forbidden("Недопустимый символ ':' в пути"));
        }
        if seg.ends_with('.') || seg.ends_with(' ') {
            return Err(IdeError::bad_request("Сегмент пути не может оканчиваться точкой или пробелом"));
        }
        if is_windows_reserved_name(seg) {
            return Err(IdeError::bad_request("Зарезервированное имя устройства Windows"));
        }
        clean.push(seg);
        seg_count += 1;
    }

    if seg_count == 0 {
        return Err(IdeError::bad_request("Путь не может быть пустым"));
    }

    let canon_root = canonical_root(root)?;

    // Reject symlinks on any existing prefix inside root to prevent escape or broken-link tricks.
    let mut cursor = root.to_path_buf();
    for comp in clean.strip_prefix(root).unwrap_or(Path::new("")).components() {
        if let Component::Normal(part) = comp {
            cursor.push(part);
            if let Ok(meta) = std::fs::symlink_metadata(&cursor) {
                if meta.file_type().is_symlink() {
                    let target = std::fs::canonicalize(&cursor)
                        .map_err(|_| IdeError::forbidden("Небезопасная символическая ссылка"))?;
                    if !target.starts_with(&canon_root) {
                        return Err(IdeError::forbidden("Выход за пределы рабочей директории запрещён"));
                    }
                }
            }
        }
    }

    let canon_candidate = canonicalize_with_tail(&clean)?;
    if !canon_candidate.starts_with(&canon_root) {
        return Err(IdeError::forbidden("Выход за пределы рабочей директории запрещён"));
    }

    Ok(clean)
}

pub fn detect_lang(path: &str) -> &'static str {
    let ext = Path::new(path)
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    match ext.as_str() {
        "js" | "mjs" | "cjs" => "js",
        "ts" | "tsx" | "mts" | "cts" => "ts",
        "jsx" => "jsx",
        "py" | "pyw" => "python",
        "rs" => "rust",
        "html" | "htm" => "html",
        "css" | "scss" | "sass" => "css",
        "json" | "jsonc" => "json",
        "md" | "markdown" => "markdown",
        "toml" => "toml",
        "yaml" | "yml" => "yaml",
        "sh" | "bash" => "shell",
        "ps1" => "powershell",
        "sql" => "sql",
        "xml" | "svg" => "xml",
        _ => "text",
    }
}

fn should_skip_dir(name: &str) -> bool {
    matches!(name, ".git" | "node_modules" | "target")
}

fn count_lines(content: &str) -> usize {
    if content.is_empty() {
        0
    } else {
        content.lines().count()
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

fn check_local_origin(bridge: &BridgeState, headers: &HeaderMap) -> Result<(), Response> {
    if !bridge.is_local_origin(headers) {
        return Err(json_response(
            StatusCode::FORBIDDEN,
            json!({ "ok": false, "error": "Доступ только из локальной KarrentaOS" }),
        ));
    }
    Ok(())
}

async fn read_stream_capped<R: AsyncReadExt + Unpin>(
    mut reader: R,
    cap: usize,
) -> (Vec<u8>, bool) {
    let mut buf = Vec::new();
    let mut truncated = false;
    let mut chunk = [0u8; 4096];
    loop {
        match reader.read(&mut chunk).await {
            Ok(0) => break,
            Ok(n) => {
                if buf.len() < cap {
                    let take = (cap - buf.len()).min(n);
                    buf.extend_from_slice(&chunk[..take]);
                    if take < n {
                        truncated = true;
                    }
                } else {
                    truncated = true;
                }
            }
            Err(_) => break,
        }
    }
    (buf, truncated)
}

async fn probe_version(program: &str, args: &[&str]) -> Option<String> {
    let mut cmd = Command::new(program);
    cmd.args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    let output = tokio::time::timeout(PROBE_TIMEOUT, cmd.output())
        .await
        .ok()?
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let text = if !stdout.is_empty() {
        stdout
    } else {
        String::from_utf8_lossy(&output.stderr).trim().to_string()
    };
    if text.is_empty() {
        None
    } else {
        Some(text.lines().next().unwrap_or(&text).trim().to_string())
    }
}

struct RunOutput {
    exit_code: i32,
    stdout: String,
    stderr: String,
    timed_out: bool,
    duration_ms: u64,
}

async fn run_command_capped(
    mut cmd: Command,
    timeout: Duration,
    output_cap: usize,
) -> Result<RunOutput, IdeError> {
    cmd.stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);

    let started = Instant::now();
    let mut child = cmd
        .spawn()
        .map_err(|e| IdeError::bad_request(format!("Не удалось запустить процесс: {e}")))?;

    let stdout_pipe = child.stdout.take();
    let stderr_pipe = child.stderr.take();

    let out_task = tokio::spawn(async move {
        if let Some(s) = stdout_pipe {
            read_stream_capped(s, output_cap).await
        } else {
            (Vec::new(), false)
        }
    });
    let err_task = tokio::spawn(async move {
        if let Some(s) = stderr_pipe {
            read_stream_capped(s, output_cap).await
        } else {
            (Vec::new(), false)
        }
    });

    let (exit_code, timed_out) = match tokio::time::timeout(timeout, child.wait()).await {
        Ok(Ok(status)) => (status.code().unwrap_or(-1), false),
        Ok(Err(_)) => (-1, false),
        Err(_) => {
            let _ = child.kill().await;
            let _ = child.wait().await;
            (-1, true)
        }
    };

    let (out_bytes, out_trunc) = tokio::time::timeout(Duration::from_secs(2), out_task)
        .await
        .ok()
        .and_then(|r| r.ok())
        .unwrap_or((Vec::new(), false));
    let (err_bytes, err_trunc) = tokio::time::timeout(Duration::from_secs(2), err_task)
        .await
        .ok()
        .and_then(|r| r.ok())
        .unwrap_or((Vec::new(), false));

    let mut stdout = String::from_utf8_lossy(&out_bytes).into_owned();
    let mut stderr = String::from_utf8_lossy(&err_bytes).into_owned();
    if out_trunc {
        stdout.push_str("\n...[вывод обрезан: лимит 128 КБ]");
    }
    if err_trunc {
        stderr.push_str("\n...[вывод обрезан: лимит 128 КБ]");
    }

    Ok(RunOutput {
        exit_code,
        stdout,
        stderr,
        timed_out,
        duration_ms: started.elapsed().as_millis().min(u64::MAX as u128) as u64,
    })
}

fn make_temp_dir(prefix: &str) -> std::io::Result<PathBuf> {
    let seq = TEMP_SEQ.fetch_add(1, Ordering::Relaxed);
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let dir = std::env::temp_dir().join(format!("{prefix}-{}-{ts}-{seq}", std::process::id()));
    std::fs::create_dir_all(&dir)?;
    Ok(dir)
}

struct TempDirGuard(PathBuf);

impl Drop for TempDirGuard {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn looks_like_char_literal(chars: &[char], idx: usize) -> bool {
    // `chars[idx]` is '\''. Match `'a'`, `'\n'`, `'\x41'`, `'\u{1234}'`.
    let remaining = &chars[idx + 1..];
    if remaining.is_empty() {
        return false;
    }
    if remaining[0] == '\\' {
        let max_scan = remaining.len().min(12);
        for (offset, &ch) in remaining.iter().enumerate().take(max_scan).skip(1) {
            if ch == '\'' {
                return offset >= 2;
            }
            if ch == '\n' {
                return false;
            }
        }
        return false;
    }
    remaining.len() >= 2 && remaining[1] == '\'' && remaining[0] != '\n'
}

pub fn format_source(content: &str, lang: &str) -> Result<String, String> {
    let lang_lower = lang.to_ascii_lowercase();
    if lang_lower == "json" {
        let parsed: Value = serde_json::from_str(content)
            .map_err(|e| format!("Ошибка JSON (строка {}, столбец {}): {}", e.line(), e.column(), e))?;
        let mut pretty = serde_json::to_string_pretty(&parsed)
            .map_err(|e| format!("Не удалось отформатировать JSON: {e}"))?;
        pretty.push('\n');
        return Ok(pretty);
    }

    let normalized = content.replace("\r\n", "\n").replace('\r', "\n");
    let mut lines: Vec<String> = Vec::new();
    let mut blank_run = 0usize;

    for raw in normalized.split('\n') {
        let trimmed_end = raw.trim_end();
        if trimmed_end.is_empty() {
            blank_run += 1;
            lines.push(String::new());
        } else {
            if blank_run > 2 {
                // Collapse >2 consecutive blank lines down to 1 blank line.
                let new_len = lines.len().saturating_sub(blank_run - 1);
                lines.truncate(new_len);
            }
            blank_run = 0;
            lines.push(trimmed_end.to_string());
        }
    }

    // Handle trailing blank lines cleanly: drop trailing empties so we emit exactly one '\n'.
    while lines.last().is_some_and(|l| l.is_empty()) {
        lines.pop();
    }

    if lines.is_empty() {
        return Ok(String::new());
    }

    let formatted_lines = match lang_lower.as_str() {
        "js" | "ts" | "jsx" | "css" => indent_brace_lines(&lines, 2, true),
        "rust" => indent_brace_lines(&lines, 4, false),
        _ => lines,
    };

    let mut out = formatted_lines.join("\n");
    out.push('\n');
    Ok(out)
}

fn indent_brace_lines(lines: &[String], indent_width: usize, allow_backtick: bool) -> Vec<String> {
    let mut out = Vec::with_capacity(lines.len());
    let mut indent_level: usize = 0;
    let mut in_block_comment = false;
    let mut in_backtick = false;

    for line in lines {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            out.push(String::new());
            continue;
        }

        if in_block_comment {
            let pad = " ".repeat(indent_level * indent_width);
            if trimmed.starts_with('*') {
                out.push(format!("{pad} {trimmed}"));
            } else {
                out.push(format!("{pad}{trimmed}"));
            }
        } else if in_backtick {
            out.push(line.clone());
        } else {
            let leading_closes = trimmed.chars().take_while(|&c| c == '}').count();
            let effective = indent_level.saturating_sub(leading_closes);
            let pad = " ".repeat(effective * indent_width);
            out.push(format!("{pad}{trimmed}"));
        }

        // Scan line for brace delta and multi-line comment/template state.
        let chars: Vec<char> = trimmed.chars().collect();
        let mut i = 0usize;
        let mut in_string: Option<char> = None;
        let mut delta: isize = 0;

        if in_backtick {
            while i < chars.len() {
                if chars[i] == '\\' {
                    i += 2;
                    continue;
                }
                if chars[i] == '`' {
                    in_backtick = false;
                    i += 1;
                    break;
                }
                i += 1;
            }
        }

        while i < chars.len() {
            let ch = chars[i];
            if in_block_comment {
                if ch == '*' && i + 1 < chars.len() && chars[i + 1] == '/' {
                    in_block_comment = false;
                    i += 2;
                } else {
                    i += 1;
                }
                continue;
            }
            if let Some(quote) = in_string {
                if ch == '\\' {
                    i += 2;
                    continue;
                }
                if ch == quote {
                    in_string = None;
                }
                i += 1;
                continue;
            }
            if allow_backtick && in_backtick {
                if ch == '\\' {
                    i += 2;
                    continue;
                }
                if ch == '`' {
                    in_backtick = false;
                }
                i += 1;
                continue;
            }

            if ch == '/' && i + 1 < chars.len() && chars[i + 1] == '/' {
                break;
            }
            if ch == '/' && i + 1 < chars.len() && chars[i + 1] == '*' {
                in_block_comment = true;
                i += 2;
                continue;
            }
            if ch == '"' {
                in_string = Some('"');
                i += 1;
                continue;
            }
            if ch == '\'' {
                if allow_backtick || looks_like_char_literal(&chars, i) {
                    in_string = Some('\'');
                }
                i += 1;
                continue;
            }
            if allow_backtick && ch == '`' {
                in_backtick = true;
                i += 1;
                continue;
            }

            if ch == '{' {
                delta += 1;
            } else if ch == '}' {
                delta -= 1;
            }
            i += 1;
        }

        indent_level = (indent_level as isize + delta).max(0) as usize;
    }

    out
}

pub fn check_brackets(content: &str) -> Vec<Diagnostic> {
    let chars: Vec<char> = content.chars().collect();
    let mut stack: Vec<(char, usize, usize)> = Vec::new();
    let mut diagnostics: Vec<Diagnostic> = Vec::new();

    let mut i = 0usize;
    let mut line = 1usize;
    let mut col = 1usize;
    let mut in_line_comment = false;
    let mut in_block_comment = false;
    let mut in_string: Option<char> = None;
    let mut escape = false;

    while i < chars.len() {
        let ch = chars[i];
        let next = chars.get(i + 1).copied();

        if ch == '\n' {
            in_line_comment = false;
            escape = false;
            line += 1;
            col = 1;
            i += 1;
            continue;
        }

        if in_line_comment {
            col += 1;
            i += 1;
            continue;
        }

        if in_block_comment {
            if ch == '*' && next == Some('/') {
                in_block_comment = false;
                col += 2;
                i += 2;
                continue;
            }
            col += 1;
            i += 1;
            continue;
        }

        if let Some(quote) = in_string {
            if escape {
                escape = false;
            } else if ch == '\\' {
                escape = true;
            } else if ch == quote {
                in_string = None;
            }
            col += 1;
            i += 1;
            continue;
        }

        if ch == '/' && next == Some('/') {
            in_line_comment = true;
            col += 2;
            i += 2;
            continue;
        }
        if ch == '/' && next == Some('*') {
            in_block_comment = true;
            col += 2;
            i += 2;
            continue;
        }
        if ch == '"' || ch == '`' {
            in_string = Some(ch);
            col += 1;
            i += 1;
            continue;
        }
        if ch == '\'' && looks_like_char_literal(&chars, i) {
            in_string = Some('\'');
            col += 1;
            i += 1;
            continue;
        }

        match ch {
            '(' | '[' | '{' => stack.push((ch, line, col)),
            ')' | ']' | '}' => {
                let expected_open = match ch {
                    ')' => '(',
                    ']' => '[',
                    '}' => '{',
                    _ => unreachable!(),
                };
                match stack.pop() {
                    Some((open, _, _)) if open == expected_open => {}
                    Some((open, _, _)) => {
                        let expected_close = match open {
                            '(' => ')',
                            '[' => ']',
                            '{' => '}',
                            _ => unreachable!(),
                        };
                        diagnostics.push(Diagnostic {
                            line,
                            col,
                            severity: "error".to_string(),
                            message: format!(
                                "Несовпадающая скобка: ожидалась '{expected_close}', найдена '{ch}'"
                            ),
                            source: "brackets".to_string(),
                        });
                    }
                    None => {
                        diagnostics.push(Diagnostic {
                            line,
                            col,
                            severity: "error".to_string(),
                            message: format!("Лишняя закрывающая скобка '{ch}'"),
                            source: "brackets".to_string(),
                        });
                    }
                }
            }
            _ => {}
        }

        col += 1;
        i += 1;
    }

    for (open, oline, ocol) in stack {
        diagnostics.push(Diagnostic {
            line: oline,
            col: ocol,
            severity: "error".to_string(),
            message: format!("Незакрытая скобка '{open}'"),
            source: "brackets".to_string(),
        });
    }

    diagnostics
}

fn parse_node_check_stderr(stderr: &str) -> Vec<Diagnostic> {
    let mut out = Vec::new();
    let lines: Vec<&str> = stderr.lines().collect();
    let mut parsed_line = 1usize;
    let mut found_loc = false;
    let mut message = String::new();

    for l in &lines {
        let trimmed = l.trim();
        if !found_loc {
            // Pattern: `<path>:<line>`
            if let Some((_, tail)) = trimmed.rsplit_once(':') {
                if let Ok(n) = tail.trim().parse::<usize>() {
                    if n > 0 {
                        parsed_line = n;
                        found_loc = true;
                        continue;
                    }
                }
            }
        }
        if trimmed.starts_with("SyntaxError:")
            || trimmed.starts_with("ReferenceError:")
            || trimmed.starts_with("TypeError:")
            || trimmed.starts_with("Error:")
        {
            message = trimmed.to_string();
            break;
        }
    }

    if message.is_empty() {
        message = lines
            .iter()
            .map(|l| l.trim())
            .find(|l| !l.is_empty())
            .unwrap_or("Синтаксическая ошибка JavaScript")
            .to_string();
    }

    out.push(Diagnostic {
        line: parsed_line,
        col: 1,
        severity: "error".to_string(),
        message,
        source: "node".to_string(),
    });
    out
}

fn parse_python_compile_stderr(stderr: &str) -> Vec<Diagnostic> {
    let mut parsed_line = 1usize;
    let mut message = String::new();
    for l in stderr.lines() {
        let trimmed = l.trim();
        if let Some(pos) = trimmed.rfind("line ") {
            let digits: String = trimmed[pos + 5..]
                .chars()
                .take_while(|c| c.is_ascii_digit())
                .collect();
            if let Ok(n) = digits.parse::<usize>() {
                if n > 0 {
                    parsed_line = n;
                }
            }
        }
        if trimmed.contains("Error:") || trimmed.starts_with("SyntaxError") || trimmed.starts_with("IndentationError") {
            message = trimmed.to_string();
        }
    }
    if message.is_empty() {
        message = stderr
            .lines()
            .rev()
            .map(|l| l.trim())
            .find(|l| !l.is_empty())
            .unwrap_or("Синтаксическая ошибка Python")
            .to_string();
    }
    vec![Diagnostic {
        line: parsed_line,
        col: 1,
        severity: "error".to_string(),
        message,
        source: "python".to_string(),
    }]
}

fn parse_rustc_stderr(stderr: &str) -> Vec<Diagnostic> {
    let mut diags = Vec::new();
    let lines: Vec<&str> = stderr.lines().collect();
    let mut i = 0usize;

    while i < lines.len() {
        let trimmed = lines[i].trim();
        let (severity, msg) = if let Some(rest) = trimmed.strip_prefix("error") {
            if rest.starts_with(':') || rest.starts_with('[') {
                let m = rest
                    .split_once(':')
                    .map(|(_, s)| s.trim())
                    .unwrap_or(trimmed);
                if m.starts_with("aborting due to") {
                    i += 1;
                    continue;
                }
                ("error", m)
            } else {
                i += 1;
                continue;
            }
        } else if let Some(rest) = trimmed.strip_prefix("warning:") {
            let m = rest.trim();
            if m.contains("warning emitted") || m.contains("warnings emitted") {
                i += 1;
                continue;
            }
            ("warning", m)
        } else {
            i += 1;
            continue;
        };

        let mut line_no = 1usize;
        let mut col_no = 1usize;
        for next_line in lines.iter().skip(i + 1).take(3) {
            let nt = next_line.trim();
            if let Some(loc) = nt.strip_prefix("-->") {
                let parts: Vec<&str> = loc.trim().rsplitn(3, ':').collect();
                if parts.len() >= 2 {
                    if let Ok(c) = parts[0].trim().parse::<usize>() {
                        col_no = c.max(1);
                    }
                    if let Ok(l) = parts[1].trim().parse::<usize>() {
                        line_no = l.max(1);
                    }
                }
                break;
            }
        }

        if !msg.is_empty() {
            diags.push(Diagnostic {
                line: line_no,
                col: col_no,
                severity: severity.to_string(),
                message: msg.to_string(),
                source: "rustc".to_string(),
            });
        }
        i += 1;
    }

    diags
}

fn build_tree(
    root: &Path,
    dir: &Path,
    count: &mut usize,
    truncated: &mut bool,
) -> Vec<TreeEntry> {
    if *count >= MAX_TREE_ENTRIES {
        *truncated = true;
        return Vec::new();
    }

    let Ok(rd) = std::fs::read_dir(dir) else {
        return Vec::new();
    };

    let mut dirs: Vec<(String, PathBuf)> = Vec::new();
    let mut files: Vec<(String, PathBuf, u64)> = Vec::new();

    for entry in rd.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if should_skip_dir(&name) {
            continue;
        }
        let path = entry.path();
        let Ok(meta) = std::fs::symlink_metadata(&path) else {
            continue;
        };
        if meta.file_type().is_symlink() {
            continue;
        }
        if meta.is_dir() {
            dirs.push((name, path));
        } else if meta.is_file() {
            files.push((name, path, meta.len()));
        }
    }

    dirs.sort_by(|a, b| {
        a.0.to_lowercase()
            .cmp(&b.0.to_lowercase())
            .then_with(|| a.0.cmp(&b.0))
    });
    files.sort_by(|a, b| {
        a.0.to_lowercase()
            .cmp(&b.0.to_lowercase())
            .then_with(|| a.0.cmp(&b.0))
    });

    let mut entries = Vec::new();

    for (name, path) in dirs {
        if *count >= MAX_TREE_ENTRIES {
            *truncated = true;
            break;
        }
        *count += 1;
        let rel = path
            .strip_prefix(root)
            .unwrap_or(&path)
            .to_string_lossy()
            .replace('\\', "/");
        let children = build_tree(root, &path, count, truncated);
        entries.push(TreeEntry {
            name,
            path: rel,
            kind: "dir",
            size: 0,
            lang: "dir",
            children: Some(children),
        });
    }

    for (name, path, size) in files {
        if *count >= MAX_TREE_ENTRIES {
            *truncated = true;
            break;
        }
        *count += 1;
        let rel = path
            .strip_prefix(root)
            .unwrap_or(&path)
            .to_string_lossy()
            .replace('\\', "/");
        let lang = detect_lang(&name);
        entries.push(TreeEntry {
            name,
            path: rel,
            kind: "file",
            size,
            lang,
            children: None,
        });
    }

    entries
}

fn search_in_dir(
    root: &Path,
    query: &str,
    case_sensitive: bool,
) -> (Vec<SearchMatch>, bool) {
    let mut matches = Vec::new();
    let mut truncated = false;
    let needle = if case_sensitive {
        query.to_string()
    } else {
        query.to_lowercase()
    };

    let mut stack = vec![root.to_path_buf()];
    while let Some(dir) = stack.pop() {
        let Ok(rd) = std::fs::read_dir(&dir) else {
            continue;
        };
        let mut items: Vec<_> = rd.flatten().collect();
        items.sort_by_key(|e| e.file_name());

        for entry in items {
            let name = entry.file_name().to_string_lossy().to_string();
            if should_skip_dir(&name) {
                continue;
            }
            let path = entry.path();
            let Ok(meta) = std::fs::symlink_metadata(&path) else {
                continue;
            };
            if meta.file_type().is_symlink() {
                continue;
            }
            if meta.is_dir() {
                stack.push(path);
                continue;
            }
            if !meta.is_file() || meta.len() > MAX_SEARCH_FILE_BYTES {
                continue;
            }
            let Ok(bytes) = std::fs::read(&path) else {
                continue;
            };
            if bytes.contains(&0) {
                continue;
            }
            let Ok(text) = String::from_utf8(bytes) else {
                continue;
            };
            let rel = path
                .strip_prefix(root)
                .unwrap_or(&path)
                .to_string_lossy()
                .replace('\\', "/");

            for (idx, line) in text.lines().enumerate() {
                let found_col = if case_sensitive {
                    line.find(&needle)
                        .map(|byte_idx| line[..byte_idx].chars().count() + 1)
                } else {
                    let hay = line.to_lowercase();
                    hay.find(&needle)
                        .map(|byte_idx| hay[..byte_idx].chars().count() + 1)
                };

                if let Some(col) = found_col {
                    let preview: String = line.trim().chars().take(240).collect();
                    matches.push(SearchMatch {
                        path: rel.clone(),
                        line: idx + 1,
                        col,
                        preview,
                    });
                    if matches.len() >= MAX_SEARCH_MATCHES {
                        truncated = true;
                        return (matches, truncated);
                    }
                }
            }
        }
    }

    (matches, truncated)
}

#[derive(Debug, Deserialize)]
struct PathQuery {
    path: String,
}

#[derive(Debug, Deserialize)]
struct SearchQuery {
    #[serde(default)]
    q: String,
    #[serde(default)]
    case: Option<String>,
}

#[derive(Debug, Deserialize)]
struct WriteFileBody {
    path: String,
    content: String,
}

#[derive(Debug, Deserialize)]
struct MkdirBody {
    path: String,
}

#[derive(Debug, Deserialize)]
struct RenameBody {
    from: String,
    to: String,
}

#[derive(Debug, Deserialize)]
struct FormatBody {
    #[serde(default)]
    path: Option<String>,
    #[serde(default)]
    lang: Option<String>,
    content: String,
}

#[derive(Debug, Deserialize)]
struct DiagnosticsBody {
    path: String,
    #[serde(default)]
    content: Option<String>,
}

#[derive(Debug, Deserialize)]
struct RunBody {
    path: String,
    #[serde(default)]
    content: Option<String>,
}

pub fn ide_router(state: Arc<IdeState>) -> Router {
    Router::new()
        .route("/ide/status", get(handle_status))
        .route("/ide/tree", get(handle_tree))
        .route(
            "/ide/file",
            get(handle_read_file)
                .post(handle_write_file)
                .delete(handle_delete_file),
        )
        .route("/ide/mkdir", post(handle_mkdir))
        .route("/ide/rename", post(handle_rename))
        .route("/ide/search", get(handle_search))
        .route("/ide/format", post(handle_format))
        .route("/ide/diagnostics", post(handle_diagnostics))
        .route("/ide/run", post(handle_run))
        .with_state(state)
}

async fn handle_status(State(state): State<Arc<IdeState>>, headers: HeaderMap) -> Response {
    if let Err(resp) = check_local_origin(&state.bridge, &headers) {
        return resp;
    }
    state.ensure_seeded().await;
    let toolchains = state.toolchains().await;
    json_response(
        StatusCode::OK,
        json!({
            "ok": true,
            "engine": "rust",
            "root": state.root.to_string_lossy(),
            "version": env!("CARGO_PKG_VERSION"),
            "toolchains": toolchains,
        }),
    )
}

async fn handle_tree(State(state): State<Arc<IdeState>>, headers: HeaderMap) -> Response {
    if let Err(resp) = check_local_origin(&state.bridge, &headers) {
        return resp;
    }
    state.ensure_seeded().await;
    let root = state.root.clone();
    let root_display = root.to_string_lossy().to_string();
    let (entries, total, truncated) = tokio::task::spawn_blocking(move || {
        let mut count = 0usize;
        let mut truncated = false;
        let entries = build_tree(&root, &root, &mut count, &mut truncated);
        (entries, count, truncated)
    })
    .await
    .unwrap_or_default();

    json_response(
        StatusCode::OK,
        json!({
            "ok": true,
            "root": root_display,
            "entries": entries,
            "totalEntries": total,
            "truncated": truncated,
        }),
    )
}

async fn handle_read_file(
    State(state): State<Arc<IdeState>>,
    headers: HeaderMap,
    Query(query): Query<PathQuery>,
) -> Response {
    if let Err(resp) = check_local_origin(&state.bridge, &headers) {
        return resp;
    }
    state.ensure_seeded().await;

    let abs = match resolve_safe_path(&state.root, &query.path) {
        Ok(p) => p,
        Err(e) => return e.into_response(),
    };
    let meta = match tokio::fs::metadata(&abs).await {
        Ok(m) => m,
        Err(_) => return IdeError::not_found("Файл не найден").into_response(),
    };
    if !meta.is_file() {
        return IdeError::bad_request("Указанный путь не является файлом").into_response();
    }
    if meta.len() as usize > MAX_FILE_BYTES {
        return IdeError::payload_too_large("Файл превышает лимит 1 МБ").into_response();
    }
    let bytes = match tokio::fs::read(&abs).await {
        Ok(b) => b,
        Err(e) => return IdeError::internal(format!("Ошибка чтения файла: {e}")).into_response(),
    };
    let content = match String::from_utf8(bytes) {
        Ok(s) => s,
        Err(_) => return IdeError::bad_request("Бинарные и не-UTF-8 файлы не поддерживаются").into_response(),
    };
    let rel = normalize_rel_display(&query.path);
    let size = content.len();
    let lines = count_lines(&content);
    let lang = detect_lang(&rel);

    json_response(
        StatusCode::OK,
        json!({
            "ok": true,
            "path": rel,
            "content": content,
            "size": size,
            "lines": lines,
            "lang": lang,
        }),
    )
}

async fn handle_write_file(
    State(state): State<Arc<IdeState>>,
    headers: HeaderMap,
    Json(body): Json<WriteFileBody>,
) -> Response {
    if let Err(resp) = check_local_origin(&state.bridge, &headers) {
        return resp;
    }
    state.ensure_seeded().await;

    if body.content.len() > MAX_FILE_BYTES {
        return IdeError::payload_too_large("Содержимое превышает лимит 1 МБ").into_response();
    }
    let abs = match resolve_safe_path(&state.root, &body.path) {
        Ok(p) => p,
        Err(e) => return e.into_response(),
    };
    if let Some(parent) = abs.parent() {
        if let Err(e) = tokio::fs::create_dir_all(parent).await {
            return IdeError::internal(format!("Не удалось создать папку: {e}")).into_response();
        }
    }
    if let Err(e) = tokio::fs::write(&abs, body.content.as_bytes()).await {
        return IdeError::internal(format!("Ошибка записи файла: {e}")).into_response();
    }

    let rel = normalize_rel_display(&body.path);
    let size = body.content.len();
    let lines = count_lines(&body.content);
    let lang = detect_lang(&rel);

    json_response(
        StatusCode::OK,
        json!({
            "ok": true,
            "path": rel,
            "size": size,
            "lines": lines,
            "lang": lang,
        }),
    )
}

async fn handle_mkdir(
    State(state): State<Arc<IdeState>>,
    headers: HeaderMap,
    Json(body): Json<MkdirBody>,
) -> Response {
    if let Err(resp) = check_local_origin(&state.bridge, &headers) {
        return resp;
    }
    state.ensure_seeded().await;

    let abs = match resolve_safe_path(&state.root, &body.path) {
        Ok(p) => p,
        Err(e) => return e.into_response(),
    };
    if let Err(e) = tokio::fs::create_dir_all(&abs).await {
        return IdeError::internal(format!("Не удалось создать директорию: {e}")).into_response();
    }
    let rel = normalize_rel_display(&body.path);
    json_response(StatusCode::OK, json!({ "ok": true, "path": rel }))
}

async fn handle_rename(
    State(state): State<Arc<IdeState>>,
    headers: HeaderMap,
    Json(body): Json<RenameBody>,
) -> Response {
    if let Err(resp) = check_local_origin(&state.bridge, &headers) {
        return resp;
    }
    state.ensure_seeded().await;

    let from_abs = match resolve_safe_path(&state.root, &body.from) {
        Ok(p) => p,
        Err(e) => return e.into_response(),
    };
    let to_abs = match resolve_safe_path(&state.root, &body.to) {
        Ok(p) => p,
        Err(e) => return e.into_response(),
    };
    let meta = match tokio::fs::symlink_metadata(&from_abs).await {
        Ok(m) => m,
        Err(_) => return IdeError::not_found("Исходный файл или папка не найдены").into_response(),
    };
    if meta.is_dir() && to_abs != from_abs && to_abs.starts_with(&from_abs) {
        return IdeError::bad_request("Нельзя переместить папку внутрь самой себя").into_response();
    }
    if let Some(parent) = to_abs.parent() {
        if let Err(e) = tokio::fs::create_dir_all(parent).await {
            return IdeError::internal(format!("Не удалось создать папку назначения: {e}")).into_response();
        }
    }
    if let Err(e) = tokio::fs::rename(&from_abs, &to_abs).await {
        return IdeError::internal(format!("Не удалось переименовать: {e}")).into_response();
    }

    json_response(
        StatusCode::OK,
        json!({
            "ok": true,
            "from": normalize_rel_display(&body.from),
            "to": normalize_rel_display(&body.to),
        }),
    )
}

async fn handle_delete_file(
    State(state): State<Arc<IdeState>>,
    headers: HeaderMap,
    Query(query): Query<PathQuery>,
) -> Response {
    if let Err(resp) = check_local_origin(&state.bridge, &headers) {
        return resp;
    }
    state.ensure_seeded().await;

    let abs = match resolve_safe_path(&state.root, &query.path) {
        Ok(p) => p,
        Err(e) => return e.into_response(),
    };
    let canon_root = match canonical_root(&state.root) {
        Ok(p) => p,
        Err(e) => return e.into_response(),
    };
    if let Ok(canon_target) = std::fs::canonicalize(&abs) {
        if canon_target == canon_root {
            return IdeError::forbidden("Нельзя удалить корневую директорию").into_response();
        }
    }
    let meta = match tokio::fs::symlink_metadata(&abs).await {
        Ok(m) => m,
        Err(_) => return IdeError::not_found("Файл или папка не найдены").into_response(),
    };
    let res = if meta.is_dir() && !meta.file_type().is_symlink() {
        tokio::fs::remove_dir_all(&abs).await
    } else {
        tokio::fs::remove_file(&abs).await
    };
    if let Err(e) = res {
        return IdeError::internal(format!("Не удалось удалить: {e}")).into_response();
    }

    json_response(
        StatusCode::OK,
        json!({ "ok": true, "path": normalize_rel_display(&query.path) }),
    )
}

async fn handle_search(
    State(state): State<Arc<IdeState>>,
    headers: HeaderMap,
    Query(query): Query<SearchQuery>,
) -> Response {
    if let Err(resp) = check_local_origin(&state.bridge, &headers) {
        return resp;
    }
    state.ensure_seeded().await;

    if query.q.is_empty() {
        return json_response(
            StatusCode::OK,
            json!({ "ok": true, "query": "", "matches": [], "truncated": false }),
        );
    }
    let case_sensitive = matches!(query.case.as_deref(), Some("1") | Some("true"));
    let root = state.root.clone();
    let q = query.q.clone();
    let (matches, truncated) = tokio::task::spawn_blocking(move || {
        search_in_dir(&root, &q, case_sensitive)
    })
    .await
    .unwrap_or_default();

    json_response(
        StatusCode::OK,
        json!({
            "ok": true,
            "query": query.q,
            "matches": matches,
            "truncated": truncated,
        }),
    )
}

async fn handle_format(
    State(state): State<Arc<IdeState>>,
    headers: HeaderMap,
    Json(body): Json<FormatBody>,
) -> Response {
    if let Err(resp) = check_local_origin(&state.bridge, &headers) {
        return resp;
    }
    let lang = body
        .lang
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .map(|s| s.to_ascii_lowercase())
        .or_else(|| body.path.as_deref().map(|p| detect_lang(p).to_string()))
        .unwrap_or_else(|| "text".to_string());

    match format_source(&body.content, &lang) {
        Ok(formatted) => json_response(
            StatusCode::OK,
            json!({
                "ok": true,
                "lang": lang,
                "formatted": formatted,
            }),
        ),
        Err(err) => IdeError::bad_request(err).into_response(),
    }
}

async fn handle_diagnostics(
    State(state): State<Arc<IdeState>>,
    headers: HeaderMap,
    Json(body): Json<DiagnosticsBody>,
) -> Response {
    if let Err(resp) = check_local_origin(&state.bridge, &headers) {
        return resp;
    }
    state.ensure_seeded().await;

    let abs = match resolve_safe_path(&state.root, &body.path) {
        Ok(p) => p,
        Err(e) => return e.into_response(),
    };
    let rel = normalize_rel_display(&body.path);
    let lang = detect_lang(&rel);

    let (source, has_override) = match body.content {
        Some(c) => {
            if c.len() > MAX_FILE_BYTES {
                return IdeError::payload_too_large("Содержимое превышает лимит 1 МБ").into_response();
            }
            (c, true)
        }
        None => {
            let meta = match tokio::fs::metadata(&abs).await {
                Ok(m) => m,
                Err(_) => return IdeError::not_found("Файл не найден").into_response(),
            };
            if meta.len() as usize > MAX_FILE_BYTES {
                return IdeError::payload_too_large("Файл превышает лимит 1 МБ").into_response();
            }
            match tokio::fs::read_to_string(&abs).await {
                Ok(c) => (c, false),
                Err(_) => return IdeError::bad_request("Не удалось прочитать UTF-8 файл").into_response(),
            }
        }
    };

    let mut diagnostics = check_brackets(&source);

    match lang {
        "json" => {
            if let Err(e) = serde_json::from_str::<Value>(&source) {
                diagnostics.push(Diagnostic {
                    line: e.line(),
                    col: e.column(),
                    severity: "error".to_string(),
                    message: e.to_string(),
                    source: "json".to_string(),
                });
            }
        }
        "js" => {
            let ext = Path::new(&rel)
                .extension()
                .and_then(|e| e.to_str())
                .unwrap_or("js");
            let _tmp_guard = if has_override || !abs.exists() {
                match make_temp_dir("karrenta-ide-js-chk") {
                    Ok(dir) => {
                        let f = dir.join(format!("check.{ext}"));
                        if tokio::fs::write(&f, source.as_bytes()).await.is_ok() {
                            Some((TempDirGuard(dir), f))
                        } else {
                            None
                        }
                    }
                    Err(_) => None,
                }
            } else {
                None
            };
            let target = _tmp_guard
                .as_ref()
                .map(|(_, f)| f.clone())
                .unwrap_or_else(|| abs.clone());
            let mut cmd = Command::new("node");
            cmd.arg("--check").arg(&target);
            if let Ok(out) = run_command_capped(cmd, CHECK_TIMEOUT, MAX_OUTPUT_BYTES).await {
                if !out.timed_out && out.exit_code != 0 {
                    diagnostics.extend(parse_node_check_stderr(&out.stderr));
                }
            }
        }
        "python" => {
            let _tmp_guard = if has_override || !abs.exists() {
                match make_temp_dir("karrenta-ide-py-chk") {
                    Ok(dir) => {
                        let f = dir.join("check.py");
                        if tokio::fs::write(&f, source.as_bytes()).await.is_ok() {
                            Some((TempDirGuard(dir), f))
                        } else {
                            None
                        }
                    }
                    Err(_) => None,
                }
            } else {
                None
            };
            let target = _tmp_guard
                .as_ref()
                .map(|(_, f)| f.clone())
                .unwrap_or_else(|| abs.clone());
            let mut cmd = Command::new("python");
            cmd.arg("-m").arg("py_compile").arg(&target);
            if let Ok(out) = run_command_capped(cmd, CHECK_TIMEOUT, MAX_OUTPUT_BYTES).await {
                if !out.timed_out && out.exit_code != 0 {
                    diagnostics.extend(parse_python_compile_stderr(&out.stderr));
                }
            }
        }
        "rust" => {
            if let Ok(out_dir) = make_temp_dir("karrenta-ide-rs-chk") {
                let _guard = TempDirGuard(out_dir.clone());
                let target = if has_override || !abs.exists() {
                    let f = out_dir.join("main.rs");
                    if tokio::fs::write(&f, source.as_bytes()).await.is_ok() {
                        f
                    } else {
                        abs.clone()
                    }
                } else {
                    abs.clone()
                };
                let mut cmd = Command::new("rustc");
                cmd.arg("--crate-type")
                    .arg("bin")
                    .arg("--emit=metadata")
                    .arg("--out-dir")
                    .arg(&out_dir)
                    .arg(&target);
                if let Ok(out) =
                    run_command_capped(cmd, RUST_CHECK_TIMEOUT, MAX_OUTPUT_BYTES).await
                {
                    if !out.timed_out && (!out.stderr.is_empty() || out.exit_code != 0) {
                        diagnostics.extend(parse_rustc_stderr(&out.stderr));
                    }
                }
            }
        }
        _ => {}
    }

    json_response(
        StatusCode::OK,
        json!({
            "ok": true,
            "path": rel,
            "lang": lang,
            "diagnostics": diagnostics,
        }),
    )
}

async fn handle_run(
    State(state): State<Arc<IdeState>>,
    headers: HeaderMap,
    Json(body): Json<RunBody>,
) -> Response {
    if let Err(resp) = check_local_origin(&state.bridge, &headers) {
        return resp;
    }
    state.ensure_seeded().await;

    let abs = match resolve_safe_path(&state.root, &body.path) {
        Ok(p) => p,
        Err(e) => return e.into_response(),
    };
    let rel = normalize_rel_display(&body.path);
    let lang = detect_lang(&rel);

    if let Some(content) = &body.content {
        if content.len() > MAX_FILE_BYTES {
            return IdeError::payload_too_large("Содержимое превышает лимит 1 МБ").into_response();
        }
        if let Some(parent) = abs.parent() {
            if let Err(e) = tokio::fs::create_dir_all(parent).await {
                return IdeError::internal(format!("Не удалось создать папку: {e}")).into_response();
            }
        }
        if let Err(e) = tokio::fs::write(&abs, content.as_bytes()).await {
            return IdeError::internal(format!("Ошибка сохранения файла: {e}")).into_response();
        }
    }

    match lang {
        "html" => {
            let content = match body.content {
                Some(c) => c,
                None => match tokio::fs::read_to_string(&abs).await {
                    Ok(c) => c,
                    Err(_) => return IdeError::not_found("HTML файл не найден").into_response(),
                },
            };
            json_response(
                StatusCode::OK,
                json!({
                    "ok": true,
                    "path": rel,
                    "runner": "preview",
                    "exitCode": 0,
                    "stdout": "Предпросмотр HTML готов",
                    "stderr": "",
                    "durationMs": 0,
                    "timedOut": false,
                    "previewHtml": content,
                }),
            )
        }
        "json" => {
            let started = Instant::now();
            let content = match body.content {
                Some(c) => c,
                None => match tokio::fs::read_to_string(&abs).await {
                    Ok(c) => c,
                    Err(_) => return IdeError::not_found("JSON файл не найден").into_response(),
                },
            };
            match format_source(&content, "json") {
                Ok(pretty) => json_response(
                    StatusCode::OK,
                    json!({
                        "ok": true,
                        "path": rel,
                        "runner": "json",
                        "exitCode": 0,
                        "stdout": pretty,
                        "stderr": "",
                        "durationMs": started.elapsed().as_millis() as u64,
                        "timedOut": false,
                    }),
                ),
                Err(err) => json_response(
                    StatusCode::OK,
                    json!({
                        "ok": true,
                        "path": rel,
                        "runner": "json",
                        "exitCode": 1,
                        "stdout": "",
                        "stderr": err,
                        "durationMs": started.elapsed().as_millis() as u64,
                        "timedOut": false,
                    }),
                ),
            }
        }
        "js" => {
            if !abs.exists() {
                return IdeError::not_found("Файл не найден").into_response();
            }
            let mut cmd = Command::new("node");
            cmd.arg(&abs);
            if let Some(parent) = abs.parent() {
                cmd.current_dir(parent);
            }
            match run_command_capped(cmd, RUN_TIMEOUT, MAX_OUTPUT_BYTES).await {
                Ok(out) => json_response(
                    StatusCode::OK,
                    json!({
                        "ok": true,
                        "path": rel,
                        "runner": "node",
                        "exitCode": out.exit_code,
                        "stdout": out.stdout,
                        "stderr": out.stderr,
                        "durationMs": out.duration_ms,
                        "timedOut": out.timed_out,
                    }),
                ),
                Err(e) => e.into_response(),
            }
        }
        "python" => {
            if !abs.exists() {
                return IdeError::not_found("Файл не найден").into_response();
            }
            let mut cmd = Command::new("python");
            cmd.arg("-u").arg(&abs);
            if let Some(parent) = abs.parent() {
                cmd.current_dir(parent);
            }
            match run_command_capped(cmd, RUN_TIMEOUT, MAX_OUTPUT_BYTES).await {
                Ok(out) => json_response(
                    StatusCode::OK,
                    json!({
                        "ok": true,
                        "path": rel,
                        "runner": "python",
                        "exitCode": out.exit_code,
                        "stdout": out.stdout,
                        "stderr": out.stderr,
                        "durationMs": out.duration_ms,
                        "timedOut": out.timed_out,
                    }),
                ),
                Err(e) => e.into_response(),
            }
        }
        "rust" => {
            if !abs.exists() {
                return IdeError::not_found("Файл не найден").into_response();
            }
            let tmp_dir = match make_temp_dir("karrenta-ide-rs-run") {
                Ok(d) => d,
                Err(e) => {
                    return IdeError::internal(format!("Не удалось создать временную папку: {e}"))
                        .into_response()
                }
            };
            let _guard = TempDirGuard(tmp_dir.clone());
            let exe_name = if cfg!(windows) { "app.exe" } else { "app" };
            let exe_path = tmp_dir.join(exe_name);

            let mut compile = Command::new("rustc");
            compile.arg(&abs).arg("-o").arg(&exe_path);
            let comp_out = match run_command_capped(
                compile,
                RUST_COMPILE_TIMEOUT,
                MAX_OUTPUT_BYTES,
            )
            .await
            {
                Ok(o) => o,
                Err(e) => return e.into_response(),
            };

            if comp_out.timed_out || comp_out.exit_code != 0 {
                return json_response(
                    StatusCode::OK,
                    json!({
                        "ok": true,
                        "path": rel,
                        "runner": "rustc",
                        "exitCode": comp_out.exit_code,
                        "stdout": comp_out.stdout,
                        "stderr": comp_out.stderr,
                        "durationMs": comp_out.duration_ms,
                        "timedOut": comp_out.timed_out,
                    }),
                );
            }

            let mut run = Command::new(&exe_path);
            if let Some(parent) = abs.parent() {
                run.current_dir(parent);
            }
            match run_command_capped(run, RUN_TIMEOUT, MAX_OUTPUT_BYTES).await {
                Ok(run_out) => json_response(
                    StatusCode::OK,
                    json!({
                        "ok": true,
                        "path": rel,
                        "runner": "rustc",
                        "exitCode": run_out.exit_code,
                        "stdout": run_out.stdout,
                        "stderr": run_out.stderr,
                        "durationMs": comp_out.duration_ms.saturating_add(run_out.duration_ms),
                        "timedOut": run_out.timed_out,
                    }),
                ),
                Err(e) => e.into_response(),
            }
        }
        _ => IdeError::bad_request(format!(
            "Запуск не поддерживается для типа файла '{lang}'"
        ))
        .into_response(),
    }
}
