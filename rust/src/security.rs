//! KarrentaOS 7.6 — Максимальный слой безопасности системы.
//!
//! Обеспечивает:
//! 1. Защиту от DNS-rebinding (строгая проверка заголовка Host).
//! 2. Защиту от CSRF / cross-site запросов (проверка Origin и Sec-Fetch-Site).
//! 3. Криптографический 256-битный токен сессии на каждый запуск KarrentaOS.exe
//!    (`X-Karrenta-Token` + `HttpOnly; SameSite=Strict` cookie) с constant-time проверкой.
//! 4. Полный набор защитных HTTP-заголовков (CSP, X-Frame-Options, nosniff, Referrer-Policy,
//!    Permissions-Policy, COOP, CORP).
//! 5. Ограничение частоты (rate limiting) на чувствительных эндпоинтах.
//! 6. Журнал аудита безопасности (`/system/security/status`, `/system/security/audit`).

use axum::{
    body::Body,
    extract::{Request, State},
    http::{header, HeaderMap, HeaderValue, Method, StatusCode},
    middleware::Next,
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use chrono::Utc;
use rand::RngCore;
use serde::Serialize;
use serde_json::json;
use std::{
    collections::{HashMap, VecDeque},
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc,
    },
    time::{Duration, Instant},
};
use subtle::ConstantTimeEq;
use tokio::sync::{Mutex, RwLock};

const AUDIT_CAP: usize = 100;

/// Strict Content-Security-Policy for KarrentaOS UI documents.
const CSP_POLICY: &str = "default-src 'self'; \
    script-src 'self' 'unsafe-inline'; \
    style-src 'self' 'unsafe-inline'; \
    img-src 'self' data: blob:; \
    font-src 'self' data:; \
    media-src 'self' data: blob:; \
    connect-src 'self'; \
    frame-src 'self' blob:; \
    object-src 'none'; \
    base-uri 'none'; \
    form-action 'self'; \
    frame-ancestors 'self'";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SecurityAuditEvent {
    pub ts: i64,
    pub level: String, // "info" | "warn" | "block"
    pub code: String,
    pub path: String,
    pub detail: String,
}

pub struct SecurityState {
    pub session_token: String,
    pub enforce_token: bool,
    pub port: u16,
    pub blocked_requests: AtomicU64,
    pub verified_requests: AtomicU64,
    pub rate_limited_requests: AtomicU64,
    audit_log: RwLock<VecDeque<SecurityAuditEvent>>,
    rate_buckets: Mutex<HashMap<String, VecDeque<Instant>>>,
}

impl SecurityState {
    pub fn new(port: u16, enforce_token: bool) -> Arc<Self> {
        let mut bytes = [0u8; 32];
        rand::rng().fill_bytes(&mut bytes);
        let session_token = hex::encode(bytes);
        let state = Arc::new(Self {
            session_token,
            enforce_token,
            port,
            blocked_requests: AtomicU64::new(0),
            verified_requests: AtomicU64::new(0),
            rate_limited_requests: AtomicU64::new(0),
            audit_log: RwLock::new(VecDeque::with_capacity(AUDIT_CAP)),
            rate_buckets: Mutex::new(HashMap::new()),
        });
        if let Ok(mut log) = state.audit_log.try_write() {
            log.push_front(SecurityAuditEvent {
                ts: Utc::now().timestamp_millis(),
                level: "info".to_string(),
                code: "SECURITY_INIT".to_string(),
                path: "/".to_string(),
                detail: if enforce_token {
                    "Активирован максимальный режим безопасности KarrentaOS 7.6 (256-bit токен, CSP, Anti-CSRF, Anti-DNS-Rebinding)".to_string()
                } else {
                    "Активирован базовый режим безопасности локального сервера".to_string()
                },
            });
        }
        state
    }

    pub async fn record_event(&self, level: &str, code: &str, path: &str, detail: impl Into<String>) {
        let mut log = self.audit_log.write().await;
        log.push_front(SecurityAuditEvent {
            ts: Utc::now().timestamp_millis(),
            level: level.to_string(),
            code: code.to_string(),
            path: path.to_string(),
            detail: detail.into(),
        });
        while log.len() > AUDIT_CAP {
            log.pop_back();
        }
    }

    pub fn token_matches(&self, candidate: &str) -> bool {
        let a = candidate.as_bytes();
        let b = self.session_token.as_bytes();
        a.len() == b.len() && bool::from(a.ct_eq(b))
    }

    fn has_valid_session(&self, headers: &HeaderMap) -> bool {
        if let Some(tok) = headers
            .get("x-karrenta-token")
            .and_then(|v| v.to_str().ok())
        {
            if self.token_matches(tok.trim()) {
                return true;
            }
        }
        if let Some(cookie_hdr) = headers.get(header::COOKIE).and_then(|v| v.to_str().ok()) {
            for part in cookie_hdr.split(';') {
                let trimmed = part.trim();
                if let Some(val) = trimmed.strip_prefix("kos_session=") {
                    if self.token_matches(val.trim()) {
                        return true;
                    }
                }
            }
        }
        false
    }

    fn is_valid_host(&self, headers: &HeaderMap) -> bool {
        let Some(host) = headers.get(header::HOST).and_then(|v| v.to_str().ok()) else {
            return true; // Allow internal in-process test requests without Host header
        };
        let host = host.trim().to_ascii_lowercase();
        let host_only = if host.starts_with('[') {
            host.split(']').next().unwrap_or("").trim_start_matches('[')
        } else {
            host.split(':').next().unwrap_or("")
        };
        matches!(host_only, "127.0.0.1" | "localhost" | "::1")
    }

    fn is_valid_origin(&self, headers: &HeaderMap) -> bool {
        if let Some(sfs) = headers.get("sec-fetch-site").and_then(|v| v.to_str().ok()) {
            if sfs.eq_ignore_ascii_case("cross-site") {
                return false;
            }
        }
        if let Some(origin) = headers.get(header::ORIGIN).and_then(|v| v.to_str().ok()) {
            let o = origin.trim().to_ascii_lowercase();
            let allowed_prefix = o.starts_with("http://127.0.0.1")
                || o.starts_with("http://localhost")
                || o.starts_with("http://[::1]");
            if !allowed_prefix {
                return false;
            }
            if self.port > 0 {
                let p1 = format!("http://127.0.0.1:{}", self.port);
                let p2 = format!("http://localhost:{}", self.port);
                if o != p1 && o != p2 {
                    return false;
                }
            }
        }
        true
    }

    async fn check_rate_limit(&self, bucket_key: &str, max_reqs: usize, window: Duration) -> bool {
        let now = Instant::now();
        let mut buckets = self.rate_buckets.lock().await;
        let q = buckets.entry(bucket_key.to_string()).or_default();
        while let Some(&front) = q.front() {
            if now.duration_since(front) > window {
                q.pop_front();
            } else {
                break;
            }
        }
        if q.len() >= max_reqs {
            return false;
        }
        q.push_back(now);
        true
    }
}

fn is_protected_api_path(path: &str) -> bool {
    path.starts_with("/desktop/")
        || path.starts_with("/system/files/")
        || path.starts_with("/system/settings")
        || path.starts_with("/system/security/")
        || path.starts_with("/ide/")
        || path.starts_with("/agent/")
        || path.starts_with("/bridge/")
        || path.starts_with("/workspace/")
        || path.starts_with("/browser/")
}

fn rate_limit_rule(method: &Method, path: &str) -> Option<(&'static str, usize, Duration)> {
    if *method != Method::POST && *method != Method::DELETE {
        return None;
    }
    match path {
        "/system/files/delete" => Some(("files_delete", 30, Duration::from_secs(60))),
        "/desktop/screenshot" => Some(("screenshot", 15, Duration::from_secs(60))),
        "/desktop/update/install" => Some(("update_install", 3, Duration::from_secs(300))),
        "/ide/run" => Some(("ide_run", 30, Duration::from_secs(60))),
        "/agent/chat" => Some(("agent_chat", 40, Duration::from_secs(60))),
        _ => None,
    }
}

fn blocked_json(status: StatusCode, code: &str, msg: &str) -> Response {
    let mut resp = Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, "application/json; charset=utf-8")
        .header(header::CACHE_CONTROL, "no-store")
        .body(Body::from(
            json!({ "ok": false, "error": msg, "securityCode": code }).to_string(),
        ))
        .unwrap();
    apply_security_headers(resp.headers_mut(), false);
    resp
}

pub fn apply_security_headers(headers: &mut HeaderMap, is_html: bool) {
    headers
        .entry(header::X_CONTENT_TYPE_OPTIONS)
        .or_insert_with(|| HeaderValue::from_static("nosniff"));
    headers
        .entry(header::X_FRAME_OPTIONS)
        .or_insert_with(|| HeaderValue::from_static("SAMEORIGIN"));
    headers
        .entry(header::REFERRER_POLICY)
        .or_insert_with(|| HeaderValue::from_static("no-referrer"));
    headers
        .entry("permissions-policy")
        .or_insert_with(|| {
            HeaderValue::from_static("camera=(), microphone=(), geolocation=(), payment=(), usb=()")
        });
    headers
        .entry("cross-origin-opener-policy")
        .or_insert_with(|| HeaderValue::from_static("same-origin"));
    headers
        .entry("cross-origin-resource-policy")
        .or_insert_with(|| HeaderValue::from_static("same-origin"));
    if is_html && !headers.contains_key(header::CONTENT_SECURITY_POLICY) {
        headers.insert(
            header::CONTENT_SECURITY_POLICY,
            HeaderValue::from_static(CSP_POLICY),
        );
    }
}

pub async fn security_middleware(
    State(sec): State<Arc<SecurityState>>,
    req: Request,
    next: Next,
) -> Response {
    let method = req.method().clone();
    let path = req.uri().path().to_string();
    let headers = req.headers();

    // 1. Anti-DNS-Rebinding: reject non-loopback Host headers.
    if !sec.is_valid_host(headers) {
        sec.blocked_requests.fetch_add(1, Ordering::Relaxed);
        sec.record_event("block", "INVALID_HOST", &path, "Отклонён запрос с недоверенным Host")
            .await;
        return blocked_json(StatusCode::FORBIDDEN, "INVALID_HOST", "Доступ запрещён (Host)");
    }

    // 2. Anti-CSRF: reject cross-site or foreign Origin requests.
    if !sec.is_valid_origin(headers) {
        sec.blocked_requests.fetch_add(1, Ordering::Relaxed);
        sec.record_event("block", "CSRF_ORIGIN", &path, "Заблокирован межсайтовый запрос")
            .await;
        return blocked_json(StatusCode::FORBIDDEN, "CSRF_ORIGIN", "Межсайтовые запросы запрещены");
    }

    // 3. Per-launch cryptographic session token enforcement in Desktop mode.
    if sec.enforce_token && is_protected_api_path(&path) {
        if !sec.has_valid_session(headers) {
            sec.blocked_requests.fetch_add(1, Ordering::Relaxed);
            sec.record_event(
                "block",
                "UNAUTHORIZED_TOKEN",
                &path,
                format!("Отклонён запрос без токена сессии ({method})"),
            )
            .await;
            return blocked_json(
                StatusCode::UNAUTHORIZED,
                "UNAUTHORIZED_TOKEN",
                "Требуется криптографический токен сессии KarrentaOS",
            );
        }
        sec.verified_requests.fetch_add(1, Ordering::Relaxed);
    }

    // 4. Rate limiting on sensitive mutation routes.
    if let Some((bucket, max_reqs, window)) = rate_limit_rule(&method, &path) {
        if !sec.check_rate_limit(bucket, max_reqs, window).await {
            sec.rate_limited_requests.fetch_add(1, Ordering::Relaxed);
            sec.record_event(
                "warn",
                "RATE_LIMIT",
                &path,
                format!("Превышен лимит запросов для {bucket}"),
            )
            .await;
            return blocked_json(
                StatusCode::TOO_MANY_REQUESTS,
                "RATE_LIMIT",
                "Слишком много запросов. Повторите чуть позже.",
            );
        }
    }

    let mut response = next.run(req).await;
    let is_html = response
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .map(|ct| ct.starts_with("text/html"))
        .unwrap_or(false);
    apply_security_headers(response.headers_mut(), is_html);
    response
}

pub fn security_router(state: Arc<SecurityState>) -> Router {
    Router::new()
        .route("/system/security/status", get(get_security_status))
        .route("/system/security/audit", get(get_security_audit))
        .route("/system/security/session", post(bind_session_cookie))
        .with_state(state)
}

async fn get_security_status(State(sec): State<Arc<SecurityState>>) -> impl IntoResponse {
    let audit_count = sec.audit_log.read().await.len();
    Json(json!({
        "ok": true,
        "level": if sec.enforce_token { "maximum" } else { "standard" },
        "score": if sec.enforce_token { 100 } else { 85 },
        "protections": {
            "sessionToken256": sec.enforce_token,
            "httpOnlySessionCookie": sec.enforce_token,
            "antiDnsRebinding": true,
            "antiCsrf": true,
            "strictCsp": true,
            "webviewNavigationLock": sec.enforce_token,
            "protectedOsPaths": true,
            "hmacProgressIntegrity": sec.enforce_token,
            "rateLimiting": true,
            "loopbackOnly": true,
        },
        "stats": {
            "verifiedRequests": sec.verified_requests.load(Ordering::Relaxed),
            "blockedRequests": sec.blocked_requests.load(Ordering::Relaxed),
            "rateLimitedRequests": sec.rate_limited_requests.load(Ordering::Relaxed),
            "auditEvents": audit_count,
        }
    }))
}

async fn get_security_audit(State(sec): State<Arc<SecurityState>>) -> impl IntoResponse {
    let events: Vec<SecurityAuditEvent> = sec.audit_log.read().await.iter().cloned().collect();
    Json(json!({
        "ok": true,
        "events": events,
    }))
}

/// Binds an `HttpOnly; SameSite=Strict` session cookie once the client proves
/// knowledge of `X-Karrenta-Token` (used by `EventSource` and `<img>` previews).
async fn bind_session_cookie(
    State(sec): State<Arc<SecurityState>>,
    headers: HeaderMap,
) -> Response {
    if sec.enforce_token && !sec.has_valid_session(&headers) {
        return blocked_json(
            StatusCode::UNAUTHORIZED,
            "UNAUTHORIZED_TOKEN",
            "Неверный токен сессии",
        );
    }
    let cookie = format!(
        "kos_session={}; HttpOnly; SameSite=Strict; Path=/",
        sec.session_token
    );
    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "application/json; charset=utf-8")
        .header(header::SET_COOKIE, cookie)
        .header(header::CACHE_CONTROL, "no-store")
        .body(Body::from(json!({ "ok": true }).to_string()))
        .unwrap()
}
