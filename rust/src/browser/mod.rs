//! Native in-OS Browser Engine: SSRF-safe reverse proxy, HTML/CSS rewriter,
//! search aggregator, and reader-mode article extractor.

use axum::{
    body::Body,
    extract::{Query, State},
    http::{header, HeaderMap, HeaderName, HeaderValue, StatusCode},
    response::Response,
    routing::get,
    Router,
};
use bytes::{Bytes, BytesMut};
use futures_util::StreamExt;
use percent_encoding::{utf8_percent_encode, NON_ALPHANUMERIC};
use rand::RngCore;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    fmt,
    net::{IpAddr, SocketAddr},
    sync::Arc,
    time::Duration,
};
use subtle::ConstantTimeEq;
use url::Url;

use crate::bridge::BridgeState;

pub const MAX_TEXT_BYTES: usize = 4 * 1024 * 1024;
pub const MAX_ASSET_BYTES: usize = 8 * 1024 * 1024;
const MAX_REDIRECTS: usize = 5;
const MAX_URL_LEN: usize = 4096;
const MAX_SEARCH_QUERY_CHARS: usize = 300;
const MAX_SEARCH_RESULTS: usize = 10;
const MAX_READER_BLOCKS: usize = 200;

const DESKTOP_USER_AGENT: &str =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const STRIPPED_HEADERS: &[&str] = &[
    "x-frame-options",
    "content-security-policy",
    "content-security-policy-report-only",
    "cross-origin-opener-policy",
    "cross-origin-embedder-policy",
    "cross-origin-resource-policy",
    "content-length",
    "content-encoding",
    "transfer-encoding",
    "connection",
];

#[derive(Debug, Clone)]
pub struct BrowserError {
    pub status: StatusCode,
    pub message: String,
}

impl BrowserError {
    pub fn bad_request(message: impl Into<String>) -> Self {
        Self {
            status: StatusCode::BAD_REQUEST,
            message: message.into(),
        }
    }

    pub fn bad_gateway(message: impl Into<String>) -> Self {
        Self {
            status: StatusCode::BAD_GATEWAY,
            message: message.into(),
        }
    }

    pub fn forbidden(message: impl Into<String>) -> Self {
        Self {
            status: StatusCode::FORBIDDEN,
            message: message.into(),
        }
    }
}

impl fmt::Display for BrowserError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.message)
    }
}

impl std::error::Error for BrowserError {}

pub struct BrowserState {
    bridge: Arc<BridgeState>,
    client: reqwest::Client,
    token: String,
    allow_loopback: bool,
}

impl BrowserState {
    pub fn new(bridge: Arc<BridgeState>) -> Arc<Self> {
        Self::build(bridge, false)
    }

    pub fn new_for_tests(bridge: Arc<BridgeState>) -> Arc<Self> {
        Self::build(bridge, true)
    }

    fn build(bridge: Arc<BridgeState>, allow_loopback: bool) -> Arc<Self> {
        let mut token_bytes = [0u8; 16];
        rand::rng().fill_bytes(&mut token_bytes);
        let token = hex::encode(token_bytes);
        let client = reqwest::Client::builder()
            .redirect(reqwest::redirect::Policy::none())
            .timeout(Duration::from_secs(12))
            .user_agent(DESKTOP_USER_AGENT)
            .build()
            .expect("browser HTTP client");
        Arc::new(Self {
            bridge,
            client,
            token,
            allow_loopback,
        })
    }

    pub fn token(&self) -> &str {
        &self.token
    }

    fn valid_token(&self, supplied: Option<&str>) -> bool {
        let Some(val) = supplied else {
            return false;
        };
        let a = val.as_bytes();
        let b = self.token.as_bytes();
        a.len() == b.len() && bool::from(a.ct_eq(b))
    }

    fn is_proxy_authorized(&self, headers: &HeaderMap, query_token: Option<&str>) -> bool {
        self.valid_token(query_token) || self.bridge.is_local_origin(headers)
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SearchResult {
    pub title: String,
    pub url: String,
    pub snippet: String,
    pub domain: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ReaderBlock {
    pub tag: String,
    pub text: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ReaderArticle {
    pub title: String,
    pub description: String,
    pub site: String,
    pub blocks: Vec<ReaderBlock>,
}

pub struct FetchedResource {
    pub final_url: Url,
    pub status: StatusCode,
    pub content_type: String,
    pub headers: HeaderMap,
    pub body: Bytes,
}

/// Returns true if the given IP address belongs to a disallowed (non-public) range.
pub fn is_blocked_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => {
            let oct = v4.octets();
            let is_cgnat = oct[0] == 100 && (64..=127).contains(&oct[1]);
            let is_this_network = oct[0] == 0;
            v4.is_loopback()
                || v4.is_private()
                || v4.is_link_local()
                || v4.is_unspecified()
                || v4.is_multicast()
                || v4.is_broadcast()
                || is_cgnat
                || is_this_network
        }
        IpAddr::V6(v6) => {
            if let Some(mapped) = v6.to_ipv4_mapped() {
                return is_blocked_ip(IpAddr::V4(mapped));
            }
            let seg0 = v6.segments()[0];
            let is_ula = (seg0 & 0xfe00) == 0xfc00;
            let is_link_local = (seg0 & 0xffc0) == 0xfe80;
            v6.is_loopback()
                || v6.is_unspecified()
                || v6.is_multicast()
                || is_ula
                || is_link_local
        }
    }
}

fn is_loopback_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => v4.is_loopback(),
        IpAddr::V6(v6) => {
            if let Some(mapped) = v6.to_ipv4_mapped() {
                return mapped.is_loopback();
            }
            v6.is_loopback()
        }
    }
}

fn is_ip_allowed(ip: IpAddr, allow_loopback: bool) -> bool {
    if allow_loopback && is_loopback_ip(ip) {
        return true;
    }
    !is_blocked_ip(ip)
}

fn strip_brackets(host: &str) -> &str {
    host.strip_prefix('[')
        .and_then(|s| s.strip_suffix(']'))
        .unwrap_or(host)
}

/// Pure URL syntax and literal-IP SSRF validation.
pub fn validate_url_syntax(raw: &str, allow_loopback: bool) -> Result<Url, BrowserError> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(BrowserError::bad_request("URL не указан"));
    }
    if trimmed.len() > MAX_URL_LEN {
        return Err(BrowserError::bad_request("URL слишком длинный"));
    }
    let url = Url::parse(trimmed)
        .map_err(|_| BrowserError::bad_request(format!("Некорректный URL: {trimmed}")))?;

    match url.scheme() {
        "http" | "https" => {}
        other => {
            return Err(BrowserError::bad_request(format!(
                "Недопустимый протокол: {other}"
            )));
        }
    }

    if !url.username().is_empty() || url.password().is_some() {
        return Err(BrowserError::bad_request(
            "Учётные данные в URL запрещены",
        ));
    }

    let raw_host = url
        .host_str()
        .ok_or_else(|| BrowserError::bad_request("В URL отсутствует хост"))?;
    let host = strip_brackets(raw_host).trim_end_matches('.').to_ascii_lowercase();
    if host.is_empty() {
        return Err(BrowserError::bad_request("Пустой хост в URL"));
    }

    if !allow_loopback {
        if host == "localhost"
            || host.ends_with(".localhost")
            || host.ends_with(".local")
            || host.ends_with(".internal")
        {
            return Err(BrowserError::bad_request(format!(
                "Доступ к внутреннему хосту запрещён: {host}"
            )));
        }
    } else if host.ends_with(".local") || host.ends_with(".internal") {
        return Err(BrowserError::bad_request(format!(
            "Доступ к внутреннему хосту запрещён: {host}"
        )));
    }

    if let Ok(ip) = host.parse::<IpAddr>() {
        if !is_ip_allowed(ip, allow_loopback) {
            return Err(BrowserError::bad_request(format!(
                "Доступ к IP-адресу запрещён: {ip}"
            )));
        }
    }

    Ok(url)
}

/// Validates URL syntax, resolves DNS, and verifies every resolved address.
pub async fn validate_and_resolve_url(
    raw: &str,
    allow_loopback: bool,
) -> Result<(Url, Vec<SocketAddr>), BrowserError> {
    let url = validate_url_syntax(raw, allow_loopback)?;
    let raw_host = url
        .host_str()
        .ok_or_else(|| BrowserError::bad_request("В URL отсутствует хост"))?;
    let host = strip_brackets(raw_host).trim_end_matches('.');
    let port = url.port_or_known_default().unwrap_or(80);

    if let Ok(ip) = host.parse::<IpAddr>() {
        if !is_ip_allowed(ip, allow_loopback) {
            return Err(BrowserError::bad_request(format!(
                "Доступ к IP-адресу запрещён: {ip}"
            )));
        }
        return Ok((url, vec![SocketAddr::new(ip, port)]));
    }

    let addrs: Vec<SocketAddr> = tokio::net::lookup_host((host, port))
        .await
        .map_err(|e| BrowserError::bad_gateway(format!("Не удалось разрешить хост {host}: {e}")))?
        .collect();

    if addrs.is_empty() {
        return Err(BrowserError::bad_gateway(format!(
            "Хост {host} не вернул IP-адресов"
        )));
    }

    for addr in &addrs {
        if !is_ip_allowed(addr.ip(), allow_loopback) {
            return Err(BrowserError::bad_request(format!(
                "Доступ к внутреннему IP запрещён: {}",
                addr.ip()
            )));
        }
    }

    Ok((url, addrs))
}

fn is_text_proxy_type(content_type: &str) -> bool {
    let lower = content_type.to_ascii_lowercase();
    lower.contains("text/html")
        || lower.contains("application/xhtml+xml")
        || lower.contains("text/css")
}

/// Fetches an external resource safely, validating every redirect hop against SSRF rules.
pub async fn fetch_external(
    state: &BrowserState,
    raw_url: &str,
    max_bytes: usize,
) -> Result<FetchedResource, BrowserError> {
    let mut current = raw_url.to_string();

    for hop in 0..=MAX_REDIRECTS {
        let (url, _addrs) = validate_and_resolve_url(&current, state.allow_loopback).await?;

        let resp = state
            .client
            .get(url.as_str())
            .header(header::ACCEPT_ENCODING, "identity")
            .header(
                header::ACCEPT,
                "text/html,application/xhtml+xml,application/xml;q=0.9,text/css,*/*;q=0.8",
            )
            .header(header::ACCEPT_LANGUAGE, "ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7")
            .send()
            .await
            .map_err(|e| BrowserError::bad_gateway(format!("Ошибка подключения к сайту: {e}")))?;

        let status = resp.status();
        if matches!(status.as_u16(), 301 | 302 | 303 | 307 | 308) {
            if hop >= MAX_REDIRECTS {
                return Err(BrowserError::bad_gateway(
                    "Слишком много перенаправлений (лимит 5)",
                ));
            }
            let location = resp
                .headers()
                .get(header::LOCATION)
                .and_then(|v| v.to_str().ok())
                .ok_or_else(|| {
                    BrowserError::bad_gateway("Перенаправление без заголовка Location")
                })?;
            let next_url = url
                .join(location.trim())
                .map_err(|_| BrowserError::bad_gateway("Некорректный адрес перенаправления"))?;
            current = next_url.to_string();
            continue;
        }

        let headers = resp.headers().clone();
        let content_type = headers
            .get(header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("application/octet-stream")
            .to_string();

        let effective_limit = if is_text_proxy_type(&content_type) {
            max_bytes.min(MAX_TEXT_BYTES)
        } else {
            max_bytes
        };

        if let Some(len) = resp.content_length() {
            if len as usize > effective_limit {
                return Err(BrowserError::bad_gateway(format!(
                    "Ответ слишком большой ({} байт, лимит {} байт)",
                    len, effective_limit
                )));
            }
        }

        let mut buf = BytesMut::new();
        let mut stream = resp.bytes_stream();
        while let Some(chunk_res) = stream.next().await {
            let chunk = chunk_res
                .map_err(|e| BrowserError::bad_gateway(format!("Ошибка чтения ответа: {e}")))?;
            if buf.len().saturating_add(chunk.len()) > effective_limit {
                return Err(BrowserError::bad_gateway(format!(
                    "Ответ превысил лимит размера ({} байт)",
                    effective_limit
                )));
            }
            buf.extend_from_slice(&chunk);
        }

        return Ok(FetchedResource {
            final_url: url,
            status,
            content_type,
            headers,
            body: buf.freeze(),
        });
    }

    Err(BrowserError::bad_gateway("Превышен лимит перенаправлений"))
}

pub fn browser_router(state: Arc<BrowserState>) -> Router {
    Router::new()
        .route("/browser/status", get(handle_status))
        .route("/browser/proxy", get(handle_proxy))
        .route("/browser/search", get(handle_search))
        .route("/browser/reader", get(handle_reader))
        .with_state(state)
}

#[derive(Deserialize)]
struct ProxyQuery {
    url: Option<String>,
    t: Option<String>,
}

#[derive(Deserialize)]
struct SearchQuery {
    q: Option<String>,
    engine: Option<String>,
    lang: Option<String>,
}

#[derive(Deserialize)]
struct ReaderQuery {
    url: Option<String>,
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

fn escape_html(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            _ => out.push(ch),
        }
    }
    out
}

fn error_html_response(status: StatusCode, title: &str, detail: &str, url: Option<&str>) -> Response {
    let escaped_title = escape_html(title);
    let escaped_detail = escape_html(detail);
    let url_block = match url {
        Some(u) if !u.is_empty() => format!(
            "<div class=\"url\">{}</div>",
            escape_html(u)
        ),
        _ => String::new(),
    };
    let html = format!(
        r#"<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<title>{escaped_title}</title>
<style>
  :root {{ color-scheme: dark; }}
  body {{
    margin: 0;
    min-height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    font-family: "Karrenta Sans", "Karrenta Radius", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    background: linear-gradient(160deg, #10141d 0%, #171e2d 100%);
    color: #eef2ff;
    padding: 24px;
    box-sizing: border-box;
  }}
  .card {{
    max-width: 520px;
    width: 100%;
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 16px;
    padding: 28px;
    box-shadow: 0 20px 50px rgba(0, 0, 0, 0.35);
  }}
  .badge {{
    display: inline-block;
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: #fda4af;
    background: rgba(244, 63, 94, 0.16);
    border: 1px solid rgba(244, 63, 94, 0.3);
    padding: 4px 10px;
    border-radius: 999px;
    margin-bottom: 14px;
  }}
  h1 {{
    margin: 0 0 10px;
    font-size: 20px;
    line-height: 1.3;
  }}
  p {{
    margin: 0;
    font-size: 14px;
    line-height: 1.55;
    color: #b8c2dc;
  }}
  .url {{
    margin-top: 14px;
    padding: 10px 12px;
    border-radius: 10px;
    background: rgba(0, 0, 0, 0.28);
    font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
    font-size: 12px;
    color: #93c5fd;
    word-break: break-all;
  }}
</style>
</head>
<body>
  <div class="card">
    <div class="badge">HTTP {}</div>
    <h1>{escaped_title}</h1>
    <p>{escaped_detail}</p>
    {url_block}
  </div>
</body>
</html>"#,
        status.as_u16()
    );

    Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, "text/html; charset=utf-8")
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .header(header::X_CONTENT_TYPE_OPTIONS, "nosniff")
        .header(header::CACHE_CONTROL, "no-store")
        .body(Body::from(html))
        .unwrap()
}

async fn handle_status(State(state): State<Arc<BrowserState>>, headers: HeaderMap) -> Response {
    if !state.bridge.is_local_origin(&headers) {
        return json_response(
            StatusCode::FORBIDDEN,
            json!({ "error": "Доступ только из локальной KarrentaOS" }),
        );
    }
    json_response(
        StatusCode::OK,
        json!({
            "ok": true,
            "engine": "rust",
            "version": env!("CARGO_PKG_VERSION"),
            "token": state.token
        }),
    )
}

async fn handle_proxy(
    State(state): State<Arc<BrowserState>>,
    headers: HeaderMap,
    Query(query): Query<ProxyQuery>,
) -> Response {
    if !state.is_proxy_authorized(&headers, query.t.as_deref()) {
        return error_html_response(
            StatusCode::FORBIDDEN,
            "Доступ запрещён",
            "Отсутствует корректный токен сессии браузера KarrentaOS.",
            None,
        );
    }

    let raw_url = query.url.as_deref().unwrap_or("").trim();
    if raw_url.is_empty() {
        return error_html_response(
            StatusCode::BAD_REQUEST,
            "Адрес не указан",
            "Передайте параметр url для загрузки страницы.",
            None,
        );
    }

    let fetched = match fetch_external(&state, raw_url, MAX_ASSET_BYTES).await {
        Ok(res) => res,
        Err(err) => {
            let title = if err.status == StatusCode::BAD_REQUEST {
                "Адрес заблокирован"
            } else {
                "Не удалось загрузить страницу"
            };
            return error_html_response(err.status, title, &err.message, Some(raw_url));
        }
    };

    let ct_lower = fetched.content_type.to_ascii_lowercase();
    let mut builder = Response::builder().status(fetched.status);

    for (name, val) in fetched.headers.iter() {
        let lower = name.as_str().to_ascii_lowercase();
        if STRIPPED_HEADERS.contains(&lower.as_str()) {
            continue;
        }
        if lower == "content-type"
            || lower == "access-control-allow-origin"
            || lower == "x-content-type-options"
            || lower == "referrer-policy"
        {
            continue;
        }
        if lower == "set-cookie" {
            continue;
        }
        if let (Ok(hn), Ok(hv)) = (
            HeaderName::from_bytes(name.as_str().as_bytes()),
            HeaderValue::from_bytes(val.as_bytes()),
        ) {
            builder = builder.header(hn, hv);
        }
    }

    builder = builder
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .header(header::X_CONTENT_TYPE_OPTIONS, "nosniff")
        .header(header::REFERRER_POLICY, "no-referrer");

    if ct_lower.contains("text/html") || ct_lower.contains("application/xhtml+xml") {
        let html = String::from_utf8_lossy(&fetched.body);
        let rewritten = rewrite_html(&html, &fetched.final_url, &state.token);
        builder
            .header(header::CONTENT_TYPE, "text/html; charset=utf-8")
            .body(Body::from(rewritten))
            .unwrap()
    } else if ct_lower.contains("text/css") {
        let css = String::from_utf8_lossy(&fetched.body);
        let rewritten = rewrite_css(&css, &fetched.final_url, &state.token);
        builder
            .header(header::CONTENT_TYPE, "text/css; charset=utf-8")
            .body(Body::from(rewritten))
            .unwrap()
    } else {
        builder
            .header(header::CONTENT_TYPE, fetched.content_type)
            .body(Body::from(fetched.body))
            .unwrap()
    }
}

fn normalize_search_lang(raw: Option<&str>) -> &'static str {
    match raw.unwrap_or("ru").trim().to_ascii_lowercase().as_str() {
        "en" | "en-us" | "en-gb" => "en",
        "be" | "be-by" | "be-latn" | "be-latn-by" => "be",
        "uk" | "uk-ua" => "uk",
        "es" | "es-es" => "es",
        "tt" | "tt-ru" => "tt",
        "pl" | "pl-pl" => "pl",
        "la" | "la-va" => "la",
        "ru-old" => "ru",
        _ => "ru",
    }
}

fn accept_language_for(lang: &str) -> &'static str {
    match lang {
        "en" => "en-US,en;q=0.9",
        "be" => "be-BY,be;q=0.9,ru;q=0.8,en;q=0.7",
        "uk" => "uk-UA,uk;q=0.9,en;q=0.8",
        "es" => "es-ES,es;q=0.9,en;q=0.8",
        "tt" => "tt-RU,tt;q=0.9,ru;q=0.8,en;q=0.7",
        "pl" => "pl-PL,pl;q=0.9,en;q=0.8",
        "la" => "la,en;q=0.8",
        _ => "ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7",
    }
}

async fn handle_search(
    State(state): State<Arc<BrowserState>>,
    headers: HeaderMap,
    Query(query): Query<SearchQuery>,
) -> Response {
    if !state.bridge.is_local_origin(&headers) {
        return json_response(
            StatusCode::FORBIDDEN,
            json!({ "error": "Доступ только из локальной KarrentaOS" }),
        );
    }

    let q = query.q.as_deref().unwrap_or("").trim();
    let q_len = q.chars().count();
    if q_len == 0 || q_len > MAX_SEARCH_QUERY_CHARS {
        return json_response(
            StatusCode::BAD_REQUEST,
            json!({ "error": "Запрос должен быть длиной от 1 до 300 символов" }),
        );
    }

    let engine = match query
        .engine
        .as_deref()
        .unwrap_or("duckduckgo")
        .trim()
        .to_ascii_lowercase()
        .as_str()
    {
        "wikipedia" => "wikipedia",
        "google" => "google",
        _ => "duckduckgo",
    };

    let lang = normalize_search_lang(query.lang.as_deref());

    let (source, results) = if engine == "wikipedia" {
        match fetch_wikipedia_search(&state, q, lang).await {
            Ok(list) => ("wikipedia", list),
            Err(err) => {
                return json_response(
                    StatusCode::BAD_GATEWAY,
                    json!({ "ok": false, "error": err.message }),
                );
            }
        }
    } else {
        match fetch_ddg_search(&state, q, lang).await {
            Ok(list) if !list.is_empty() => ("duckduckgo", list),
            _ => match fetch_wikipedia_search(&state, q, lang).await {
                Ok(list) => ("wikipedia", list),
                Err(_) => ("duckduckgo", Vec::new()),
            },
        }
    };

    json_response(
        StatusCode::OK,
        json!({
            "ok": true,
            "query": q,
            "engine": engine,
            "lang": lang,
            "source": source,
            "results": results
        }),
    )
}

async fn read_response_bytes_limited(
    resp: reqwest::Response,
    max_bytes: usize,
    label: &str,
) -> Result<Bytes, BrowserError> {
    if let Some(len) = resp.content_length() {
        if len as usize > max_bytes {
            return Err(BrowserError::bad_gateway(format!(
                "Ответ {label} слишком большой ({len} байт, лимит {max_bytes} байт)"
            )));
        }
    }
    let mut buf = BytesMut::new();
    let mut stream = resp.bytes_stream();
    while let Some(chunk_res) = stream.next().await {
        let chunk = chunk_res.map_err(|e| {
            BrowserError::bad_gateway(format!("Ошибка чтения ответа {label}: {e}"))
        })?;
        if buf.len().saturating_add(chunk.len()) > max_bytes {
            return Err(BrowserError::bad_gateway(format!(
                "Ответ {label} превысил лимит размера ({max_bytes} байт)"
            )));
        }
        buf.extend_from_slice(&chunk);
    }
    Ok(buf.freeze())
}

async fn fetch_wikipedia_search(
    state: &BrowserState,
    query: &str,
    lang: &str,
) -> Result<Vec<SearchResult>, BrowserError> {
    let wiki_lang = normalize_search_lang(Some(lang));
    let encoded = utf8_percent_encode(query, NON_ALPHANUMERIC).to_string();
    let url = format!(
        "https://{wiki_lang}.wikipedia.org/w/api.php?action=query&list=search&utf8=1&format=json&srlimit={MAX_SEARCH_RESULTS}&srsearch={encoded}"
    );
    let resp = state
        .client
        .get(&url)
        .header(
            header::USER_AGENT,
            "KarrentaOS/6.2 (https://karrenta.local; browser)",
        )
        .header(header::ACCEPT_ENCODING, "identity")
        .header(header::ACCEPT, "application/json")
        .header(header::ACCEPT_LANGUAGE, accept_language_for(wiki_lang))
        .send()
        .await
        .map_err(|e| BrowserError::bad_gateway(format!("Ошибка запроса к Wikipedia: {e}")))?;

    if !resp.status().is_success() {
        return Err(BrowserError::bad_gateway(format!(
            "Wikipedia вернула статус {}",
            resp.status().as_u16()
        )));
    }

    let bytes = read_response_bytes_limited(resp, MAX_TEXT_BYTES, "Wikipedia").await?;
    let val: Value = serde_json::from_slice(&bytes)
        .map_err(|_| BrowserError::bad_gateway("Некорректный JSON от Wikipedia"))?;

    let Some(items) = val
        .get("query")
        .and_then(|q| q.get("search"))
        .and_then(Value::as_array)
    else {
        return Ok(Vec::new());
    };

    let mut out = Vec::new();
    for item in items.iter().take(MAX_SEARCH_RESULTS) {
        let title = item
            .get("title")
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .to_string();
        if title.is_empty() {
            continue;
        }
        let raw_snippet = item
            .get("snippet")
            .and_then(Value::as_str)
            .unwrap_or("");
        let snippet = decode_html_entities(&strip_tags_and_collapse(raw_snippet));
        let slug = utf8_percent_encode(&title.replace(' ', "_"), NON_ALPHANUMERIC).to_string();
        let link = format!("https://{wiki_lang}.wikipedia.org/wiki/{slug}");
        let domain = domain_from_url(&link);
        out.push(SearchResult {
            title,
            url: link,
            snippet,
            domain,
        });
    }
    Ok(out)
}

async fn fetch_ddg_search(
    state: &BrowserState,
    query: &str,
    lang: &str,
) -> Result<Vec<SearchResult>, BrowserError> {
    let encoded = utf8_percent_encode(query, NON_ALPHANUMERIC).to_string();
    let url = format!("https://html.duckduckgo.com/html/?q={encoded}");
    let resp = state
        .client
        .get(&url)
        .header(header::ACCEPT_ENCODING, "identity")
        .header(header::ACCEPT, "text/html,application/xhtml+xml")
        .header(header::ACCEPT_LANGUAGE, accept_language_for(lang))
        .send()
        .await
        .map_err(|e| BrowserError::bad_gateway(format!("Ошибка запроса к DuckDuckGo: {e}")))?;

    if !resp.status().is_success() {
        return Err(BrowserError::bad_gateway(format!(
            "DuckDuckGo вернул статус {}",
            resp.status()
        )));
    }

    let bytes = read_response_bytes_limited(resp, MAX_TEXT_BYTES, "DuckDuckGo").await?;
    let html = String::from_utf8_lossy(&bytes);
    Ok(parse_ddg_html(&html))
}

async fn handle_reader(
    State(state): State<Arc<BrowserState>>,
    headers: HeaderMap,
    Query(query): Query<ReaderQuery>,
) -> Response {
    if !state.bridge.is_local_origin(&headers) {
        return json_response(
            StatusCode::FORBIDDEN,
            json!({ "error": "Доступ только из локальной KarrentaOS" }),
        );
    }

    let raw_url = query.url.as_deref().unwrap_or("").trim();
    if raw_url.is_empty() {
        return json_response(
            StatusCode::BAD_REQUEST,
            json!({ "ok": false, "error": "URL не указан" }),
        );
    }

    let fetched = match fetch_external(&state, raw_url, MAX_TEXT_BYTES).await {
        Ok(res) => res,
        Err(err) => {
            return json_response(
                err.status,
                json!({ "ok": false, "error": err.message }),
            );
        }
    };

    let html = String::from_utf8_lossy(&fetched.body);
    let article = extract_reader(&html, &fetched.final_url);

    json_response(
        StatusCode::OK,
        json!({
            "ok": true,
            "url": fetched.final_url.as_str(),
            "site": article.site,
            "title": article.title,
            "description": article.description,
            "blocks": article.blocks
        }),
    )
}

fn domain_from_url(raw: &str) -> String {
    Url::parse(raw)
        .ok()
        .and_then(|u| u.host_str().map(clean_site_host))
        .unwrap_or_default()
}

fn clean_site_host(host: &str) -> String {
    let lower = host.trim().to_ascii_lowercase();
    lower
        .strip_prefix("www.")
        .unwrap_or(&lower)
        .to_string()
}

fn decode_html_entities(input: &str) -> String {
    if !input.contains('&') {
        return input.to_string();
    }
    let mut out = String::with_capacity(input.len());
    let mut rest = input;
    while let Some(amp_idx) = rest.find('&') {
        out.push_str(&rest[..amp_idx]);
        let after_amp = &rest[amp_idx + 1..];
        if let Some(semi_rel) = after_amp.find(';').filter(|&i| i > 0 && i <= 12) {
            let entity = &after_amp[..semi_rel];
            if let Some(decoded) = decode_single_entity(entity) {
                out.push_str(&decoded);
                rest = &after_amp[semi_rel + 1..];
                continue;
            }
        }
        out.push('&');
        rest = after_amp;
    }
    out.push_str(rest);
    out
}

fn decode_single_entity(entity: &str) -> Option<String> {
    if let Some(hex) = entity.strip_prefix("#x").or_else(|| entity.strip_prefix("#X")) {
        let code = u32::from_str_radix(hex, 16).ok()?;
        let ch = char::from_u32(code)?;
        return Some(ch.to_string());
    }
    if let Some(dec) = entity.strip_prefix('#') {
        let code = dec.parse::<u32>().ok()?;
        let ch = char::from_u32(code)?;
        return Some(ch.to_string());
    }
    let s = match entity {
        "amp" => "&",
        "lt" => "<",
        "gt" => ">",
        "quot" => "\"",
        "apos" => "'",
        "nbsp" => " ",
        "mdash" => "—",
        "ndash" => "–",
        "laquo" => "«",
        "raquo" => "»",
        "hellip" => "…",
        "copy" => "©",
        "reg" => "®",
        "trade" => "™",
        "middot" => "·",
        "bull" => "•",
        "times" => "×",
        _ => return None,
    };
    Some(s.to_string())
}

fn escape_attr_value(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '"' => out.push_str("&quot;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            _ => out.push(ch),
        }
    }
    out
}

fn should_skip_url(raw: &str) -> bool {
    let t = raw.trim();
    if t.is_empty() || t.starts_with('#') {
        return true;
    }
    let lower = t.to_ascii_lowercase();
    lower.starts_with("data:")
        || lower.starts_with("blob:")
        || lower.starts_with("mailto:")
        || lower.starts_with("tel:")
        || lower.starts_with("javascript:")
        || lower.starts_with("about:")
        || lower.starts_with("/browser/proxy")
}

fn proxy_url_for(raw: &str, base_url: &Url, token: &str) -> Option<String> {
    let trimmed = raw.trim();
    if should_skip_url(trimmed) {
        return None;
    }
    let resolved = base_url.join(trimmed).ok()?;
    if !matches!(resolved.scheme(), "http" | "https") {
        return None;
    }
    if resolved.path() == "/browser/proxy"
        && resolved.query_pairs().any(|(k, _)| k == "url")
        && resolved.host_str() == base_url.host_str()
    {
        return None;
    }
    let encoded = utf8_percent_encode(resolved.as_str(), NON_ALPHANUMERIC).to_string();
    Some(format!("/browser/proxy?t={token}&url={encoded}"))
}

fn find_tag_end(bytes: &[u8], start: usize) -> Option<usize> {
    let mut i = start;
    let mut quote: Option<u8> = None;
    while i < bytes.len() {
        let b = bytes[i];
        match quote {
            Some(q) => {
                if b == q {
                    quote = None;
                }
            }
            None => {
                if b == b'"' || b == b'\'' {
                    quote = Some(b);
                } else if b == b'>' {
                    return Some(i);
                }
            }
        }
        i += 1;
    }
    None
}

fn find_bytes_ci(haystack: &[u8], needle: &[u8], start: usize) -> Option<usize> {
    if needle.is_empty() || haystack.len() < needle.len() || start >= haystack.len() {
        return None;
    }
    let end = haystack.len() - needle.len();
    for i in start..=end {
        if haystack[i..i + needle.len()].eq_ignore_ascii_case(needle) {
            return Some(i);
        }
    }
    None
}

fn build_bridge_script(final_url: &Url) -> String {
    let url_json = serde_json::to_string(final_url.as_str())
        .unwrap_or_else(|_| "\"\"".to_string())
        .replace("</", "<\\/");
    format!(
        r#"<script data-karrenta-bridge>(function(){{var FINAL_URL={url_json};function unwrap(raw){{if(!raw)return'';var s=String(raw).trim();if(!s)return'';try{{if(s.indexOf('/browser/proxy')===0){{var pu=new URL(s,window.location.href);var inner=pu.searchParams.get('url');if(inner)return inner;}}var u=new URL(s,FINAL_URL);if(u.pathname==='/browser/proxy'&&u.searchParams.get('url'))return u.searchParams.get('url');return u.href;}}catch(_){{return s;}}}}function postMeta(){{try{{window.parent.postMessage({{type:'karrenta-browser-meta',title:document.title||'',url:FINAL_URL}},'*');}}catch(_){{}}}}if(document.readyState==='loading'){{document.addEventListener('DOMContentLoaded',postMeta);}}else{{postMeta();}}window.addEventListener('load',postMeta);document.addEventListener('click',function(e){{var el=e.target;while(el&&el.tagName!=='A'){{el=el.parentElement;}}if(!el)return;var raw=el.getAttribute('href');if(!raw)return;var t=raw.trim();var tl=t.toLowerCase();if(!t||t.charAt(0)==='#'||tl.indexOf('javascript:')===0||tl.indexOf('mailto:')===0||tl.indexOf('tel:')===0||tl.indexOf('data:')===0||tl.indexOf('blob:')===0)return;var dest=unwrap(t);if(!dest)return;e.preventDefault();e.stopPropagation();try{{window.parent.postMessage({{type:'karrenta-browser-nav',url:dest,newTab:!!(e.ctrlKey||e.metaKey||el.getAttribute('target')==='_blank')}},'*');}}catch(_){{}}}},true);document.addEventListener('submit',function(e){{var form=e.target;if(!form||form.tagName!=='FORM')return;var method=(form.getAttribute('method')||'get').trim().toLowerCase();if(method!=='get')return;var action=unwrap(form.getAttribute('action')||FINAL_URL);if(!action)return;try{{var u=new URL(action,FINAL_URL);var params=new URLSearchParams(new FormData(form));u.search=params.toString();e.preventDefault();e.stopPropagation();window.parent.postMessage({{type:'karrenta-browser-nav',url:u.href,newTab:form.getAttribute('target')==='_blank'}},'*');}}catch(_){{}}}},true);window.open=function(u){{try{{var dest=unwrap(u);if(dest){{window.parent.postMessage({{type:'karrenta-browser-nav',url:dest,newTab:true}},'*');}}}}catch(_){{}}return null;}};}})();</script>"#
    )
}

#[derive(Debug, Clone)]
struct ParsedAttr {
    name_lower: String,
    raw_name: String,
    value: String,
    quote: Option<char>,
}

fn parse_tag_attrs(attr_str: &str) -> (Vec<ParsedAttr>, bool) {
    let mut attrs = Vec::new();
    let bytes = attr_str.as_bytes();
    let mut i = 0;
    let mut self_closing = false;

    while i < bytes.len() {
        while i < bytes.len() && bytes[i].is_ascii_whitespace() {
            i += 1;
        }
        if i >= bytes.len() {
            break;
        }
        if bytes[i] == b'/' {
            self_closing = true;
            i += 1;
            continue;
        }

        let name_start = i;
        while i < bytes.len()
            && !bytes[i].is_ascii_whitespace()
            && bytes[i] != b'='
            && bytes[i] != b'/'
            && bytes[i] != b'>'
        {
            i += 1;
        }
        if i == name_start {
            i += 1;
            continue;
        }
        let raw_name = attr_str[name_start..i].to_string();
        let name_lower = raw_name.to_ascii_lowercase();

        while i < bytes.len() && bytes[i].is_ascii_whitespace() {
            i += 1;
        }

        let (value, quote) = if i < bytes.len() && bytes[i] == b'=' {
            i += 1;
            while i < bytes.len() && bytes[i].is_ascii_whitespace() {
                i += 1;
            }
            if i < bytes.len() && (bytes[i] == b'"' || bytes[i] == b'\'') {
                let q = bytes[i];
                i += 1;
                let v_start = i;
                while i < bytes.len() && bytes[i] != q {
                    i += 1;
                }
                let val = attr_str[v_start..i].to_string();
                if i < bytes.len() {
                    i += 1;
                }
                (val, Some(q as char))
            } else {
                let v_start = i;
                while i < bytes.len() && !bytes[i].is_ascii_whitespace() && bytes[i] != b'>' {
                    i += 1;
                }
                let mut end = i;
                if end > v_start && bytes[end - 1] == b'/' {
                    end -= 1;
                    self_closing = true;
                }
                (attr_str[v_start..end].to_string(), None)
            }
        } else {
            (String::new(), None)
        };

        attrs.push(ParsedAttr {
            name_lower,
            raw_name,
            value,
            quote,
        });
    }

    (attrs, self_closing)
}

fn rewrite_srcset(raw: &str, base_url: &Url, token: &str) -> String {
    let mut entries = Vec::new();
    let mut rest = raw;

    while !rest.is_empty() {
        let trimmed = rest.trim_start();
        if trimmed.is_empty() {
            break;
        }
        let lower = trimmed.to_ascii_lowercase();
        let entry_end = if lower.starts_with("data:") {
            // Skip past the comma inside data URLs
            if let Some(ws_idx) = trimmed.find(|c: char| c.is_ascii_whitespace()) {
                let after_ws = &trimmed[ws_idx..];
                after_ws
                    .find(',')
                    .map(|c| ws_idx + c)
                    .unwrap_or(trimmed.len())
            } else {
                trimmed.len()
            }
        } else {
            trimmed.find(',').unwrap_or(trimmed.len())
        };

        let entry = trimmed[..entry_end].trim();
        if !entry.is_empty() {
            if let Some(ws_idx) = entry.find(|c: char| c.is_ascii_whitespace()) {
                let url_part = &entry[..ws_idx];
                let descriptor = entry[ws_idx..].trim();
                let rewritten =
                    proxy_url_for(url_part, base_url, token).unwrap_or_else(|| url_part.to_string());
                if descriptor.is_empty() {
                    entries.push(rewritten);
                } else {
                    entries.push(format!("{rewritten} {descriptor}"));
                }
            } else {
                let rewritten =
                    proxy_url_for(entry, base_url, token).unwrap_or_else(|| entry.to_string());
                entries.push(rewritten);
            }
        }

        if entry_end < trimmed.len() {
            rest = &trimmed[entry_end + 1..];
        } else {
            break;
        }
    }

    entries.join(", ")
}

fn format_tag_with_attrs(
    tag_name: &str,
    attrs: &[ParsedAttr],
    self_closing: bool,
    base_url: &Url,
    token: &str,
) -> String {
    let mut out = String::with_capacity(tag_name.len() + 32);
    out.push('<');
    out.push_str(tag_name);

    for attr in attrs {
        out.push(' ');
        out.push_str(&attr.raw_name);
        if attr.quote.is_none() && attr.value.is_empty() {
            continue;
        }
        let rewritten = match attr.name_lower.as_str() {
            "href" | "src" | "action" | "poster" => {
                let decoded = decode_html_entities(&attr.value);
                proxy_url_for(&decoded, base_url, token)
                    .map(|u| escape_attr_value(&u))
                    .unwrap_or_else(|| attr.value.clone())
            }
            "srcset" => {
                let decoded = decode_html_entities(&attr.value);
                escape_attr_value(&rewrite_srcset(&decoded, base_url, token))
            }
            "style" => {
                let decoded = decode_html_entities(&attr.value);
                escape_attr_value(&rewrite_css(&decoded, base_url, token))
            }
            _ => attr.value.clone(),
        };
        out.push('=');
        let q = attr.quote.unwrap_or('"');
        out.push(q);
        out.push_str(&rewritten);
        out.push(q);
    }

    if self_closing {
        out.push_str(" /");
    }
    out.push('>');
    out
}

fn is_stripped_meta(attrs: &[ParsedAttr]) -> bool {
    attrs.iter().any(|a| {
        if a.name_lower == "http-equiv" {
            let v = decode_html_entities(&a.value)
                .trim()
                .to_ascii_lowercase();
            matches!(
                v.as_str(),
                "content-security-policy"
                    | "content-security-policy-report-only"
                    | "x-frame-options"
            )
        } else {
            false
        }
    })
}

/// Rewrites HTML for sandboxed iframe rendering inside KarrentaOS.
pub fn rewrite_html(html: &str, base_url: &Url, token: &str) -> String {
    let bytes = html.as_bytes();
    let mut out = String::with_capacity(html.len() + 1024);
    let mut i = 0;
    let mut injected = false;
    let bridge_script = build_bridge_script(base_url);

    while i < bytes.len() {
        let Some(lt_rel) = bytes[i..].iter().position(|&b| b == b'<') else {
            out.push_str(&html[i..]);
            break;
        };
        let lt = i + lt_rel;
        out.push_str(&html[i..lt]);

        if bytes[lt..].starts_with(b"<!--") {
            if let Some(end_rel) = find_bytes_ci(bytes, b"-->", lt + 4) {
                out.push_str(&html[lt..end_rel + 3]);
                i = end_rel + 3;
            } else {
                out.push_str(&html[lt..]);
                break;
            }
            continue;
        }

        if bytes[lt..].starts_with(b"<!") {
            if let Some(gt) = find_tag_end(bytes, lt + 2) {
                out.push_str(&html[lt..=gt]);
                i = gt + 1;
            } else {
                out.push_str(&html[lt..]);
                break;
            }
            continue;
        }

        if bytes[lt..].starts_with(b"<?") {
            if let Some(gt) = find_tag_end(bytes, lt + 2) {
                out.push_str(&html[lt..=gt]);
                i = gt + 1;
            } else {
                out.push_str(&html[lt..]);
                break;
            }
            continue;
        }

        // Closing tag
        if bytes.get(lt + 1) == Some(&b'/') {
            if let Some(gt) = find_tag_end(bytes, lt + 2) {
                out.push_str(&html[lt..=gt]);
                i = gt + 1;
            } else {
                out.push_str(&html[lt..]);
                break;
            }
            continue;
        }

        // Must start with ASCII letter for an opening tag
        let Some(&next_b) = bytes.get(lt + 1) else {
            out.push('<');
            i = lt + 1;
            continue;
        };
        if !next_b.is_ascii_alphabetic() {
            out.push('<');
            i = lt + 1;
            continue;
        }

        let Some(gt) = find_tag_end(bytes, lt + 1) else {
            out.push_str(&html[lt..]);
            break;
        };

        let inner = &html[lt + 1..gt];
        let name_end = inner
            .find(|c: char| c.is_ascii_whitespace() || c == '/')
            .unwrap_or(inner.len());
        let raw_tag = &inner[..name_end];
        let tag_lower = raw_tag.to_ascii_lowercase();
        let attr_part = &inner[name_end..];
        let (attrs, self_closing) = parse_tag_attrs(attr_part);

        if tag_lower == "meta" && is_stripped_meta(&attrs) {
            i = gt + 1;
            continue;
        }
        if tag_lower == "base" {
            i = gt + 1;
            continue;
        }

        out.push_str(&format_tag_with_attrs(
            raw_tag,
            &attrs,
            self_closing,
            base_url,
            token,
        ));
        i = gt + 1;

        if tag_lower == "head" && !injected && !self_closing {
            out.push_str(&bridge_script);
            injected = true;
            continue;
        }

        if tag_lower == "style" && !self_closing {
            if let Some(close_idx) = find_bytes_ci(bytes, b"</style", i) {
                let css = &html[i..close_idx];
                out.push_str(&rewrite_css(css, base_url, token));
                i = close_idx;
            }
            continue;
        }

        if tag_lower == "script" && !self_closing {
            if let Some(close_idx) = find_bytes_ci(bytes, b"</script", i) {
                out.push_str(&html[i..close_idx]);
                i = close_idx;
            }
        }
    }

    if !injected {
        // Insert after <!doctype ...> if present at top, otherwise prepend.
        let trimmed_start = out.len() - out.trim_start().len();
        if out[trimmed_start..].len() >= 9
            && out[trimmed_start..trimmed_start + 9].eq_ignore_ascii_case("<!doctype")
        {
            if let Some(gt) = find_tag_end(out.as_bytes(), trimmed_start + 9) {
                let mut result = String::with_capacity(out.len() + bridge_script.len());
                result.push_str(&out[..=gt]);
                result.push_str(&bridge_script);
                result.push_str(&out[gt + 1..]);
                return result;
            }
        }
        let mut result = String::with_capacity(out.len() + bridge_script.len());
        result.push_str(&bridge_script);
        result.push_str(&out);
        return result;
    }

    out
}

/// Rewrites CSS `url(...)` and `@import "..."` references to route through `/browser/proxy`.
pub fn rewrite_css(css: &str, base_url: &Url, token: &str) -> String {
    let bytes = css.as_bytes();
    let mut out = String::with_capacity(css.len() + 64);
    let mut i = 0;

    while i < bytes.len() {
        // Comments
        if bytes[i..].starts_with(b"/*") {
            if let Some(end) = find_bytes_ci(bytes, b"*/", i + 2) {
                out.push_str(&css[i..end + 2]);
                i = end + 2;
            } else {
                out.push_str(&css[i..]);
                break;
            }
            continue;
        }

        // @import "..." or @import '...'
        if bytes[i] == b'@'
            && bytes.len() - i >= 7
            && bytes[i..i + 7].eq_ignore_ascii_case(b"@import")
            && bytes.get(i + 7).map(|b| b.is_ascii_whitespace()).unwrap_or(false)
        {
            let mut j = i + 7;
            while j < bytes.len() && bytes[j].is_ascii_whitespace() {
                j += 1;
            }
            if j < bytes.len() && (bytes[j] == b'"' || bytes[j] == b'\'') {
                let q = bytes[j];
                let mut k = j + 1;
                while k < bytes.len() && bytes[k] != q {
                    if bytes[k] == b'\\' && k + 1 < bytes.len() {
                        k += 2;
                    } else {
                        k += 1;
                    }
                }
                if k < bytes.len() {
                    let raw_url = &css[j + 1..k];
                    out.push_str(&css[i..j + 1]);
                    if let Some(proxied) = proxy_url_for(raw_url, base_url, token) {
                        out.push_str(&proxied);
                    } else {
                        out.push_str(raw_url);
                    }
                    out.push(q as char);
                    i = k + 1;
                    continue;
                }
            }
        }

        // url(...)
        let prev_is_ident = if i > 0 {
            let p = bytes[i - 1];
            p.is_ascii_alphanumeric() || p == b'-' || p == b'_'
        } else {
            false
        };
        if !prev_is_ident
            && bytes.len() - i >= 4
            && bytes[i..i + 4].eq_ignore_ascii_case(b"url(")
        {
            let mut j = i + 4;
            while j < bytes.len() && bytes[j].is_ascii_whitespace() {
                j += 1;
            }
            if j < bytes.len() && (bytes[j] == b'"' || bytes[j] == b'\'') {
                let q = bytes[j];
                let mut k = j + 1;
                while k < bytes.len() && bytes[k] != q {
                    if bytes[k] == b'\\' && k + 1 < bytes.len() {
                        k += 2;
                    } else {
                        k += 1;
                    }
                }
                if k < bytes.len() {
                    let raw_url = &css[j + 1..k];
                    let mut end = k + 1;
                    while end < bytes.len() && bytes[end].is_ascii_whitespace() {
                        end += 1;
                    }
                    if bytes.get(end) == Some(&b')') {
                        out.push_str(&css[i..j + 1]);
                        if let Some(proxied) = proxy_url_for(raw_url, base_url, token) {
                            out.push_str(&proxied);
                        } else {
                            out.push_str(raw_url);
                        }
                        out.push(q as char);
                        out.push(')');
                        i = end + 1;
                        continue;
                    }
                }
            } else if let Some(close_rel) = bytes[j..].iter().position(|&b| b == b')') {
                let close = j + close_rel;
                let raw_url = css[j..close].trim();
                out.push_str("url(");
                if let Some(proxied) = proxy_url_for(raw_url, base_url, token) {
                    out.push('"');
                    out.push_str(&proxied);
                    out.push('"');
                } else {
                    out.push_str(&css[j..close]);
                }
                out.push(')');
                i = close + 1;
                continue;
            }
        }

        // Advance safely by one UTF-8 character
        let ch = css[i..].chars().next().unwrap();
        out.push(ch);
        i += ch.len_utf8();
    }

    out
}

fn strip_tags_and_collapse(html_fragment: &str) -> String {
    let bytes = html_fragment.as_bytes();
    let mut text = String::with_capacity(html_fragment.len());
    let mut i = 0;

    while i < bytes.len() {
        if bytes[i] == b'<' {
            if bytes[i..].starts_with(b"<!--") {
                if let Some(end) = find_bytes_ci(bytes, b"-->", i + 4) {
                    i = end + 3;
                    continue;
                }
                break;
            }
            if let Some(gt) = find_tag_end(bytes, i + 1) {
                if !text.ends_with(' ') && !text.is_empty() {
                    text.push(' ');
                }
                i = gt + 1;
                continue;
            }
        }
        let ch = html_fragment[i..].chars().next().unwrap();
        text.push(ch);
        i += ch.len_utf8();
    }

    collapse_whitespace(&decode_html_entities(&text))
}

fn collapse_whitespace(input: &str) -> String {
    input.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn unwrap_ddg_redirect(raw_href: &str) -> String {
    let decoded = decode_html_entities(raw_href);
    let trimmed = decoded.trim();
    let candidate = if trimmed.starts_with("//") {
        format!("https:{trimmed}")
    } else if trimmed.starts_with('/') {
        format!("https://duckduckgo.com{trimmed}")
    } else {
        trimmed.to_string()
    };

    if let Ok(parsed) = Url::parse(&candidate) {
        if let Some((_, uddg)) = parsed.query_pairs().find(|(k, _)| k == "uddg") {
            let target = uddg.into_owned();
            if target.starts_with("http://") || target.starts_with("https://") {
                return target;
            }
        }
    }
    candidate
}

fn attr_has_class(attrs: &[ParsedAttr], class_name: &str) -> bool {
    attrs.iter().any(|a| {
        a.name_lower == "class"
            && a.value
                .split_whitespace()
                .any(|c| c.eq_ignore_ascii_case(class_name))
    })
}

/// Parses DuckDuckGo HTML search result pages.
pub fn parse_ddg_html(html: &str) -> Vec<SearchResult> {
    let bytes = html.as_bytes();
    let mut results = Vec::new();
    let mut i = 0;

    while i < bytes.len() && results.len() < MAX_SEARCH_RESULTS {
        let Some(lt_rel) = bytes[i..].iter().position(|&b| b == b'<') else {
            break;
        };
        let lt = i + lt_rel;
        let Some(gt) = find_tag_end(bytes, lt + 1) else {
            break;
        };
        let inner = &html[lt + 1..gt];
        if inner.starts_with('/') || inner.starts_with('!') || inner.starts_with('?') {
            i = gt + 1;
            continue;
        }
        let name_end = inner
            .find(|c: char| c.is_ascii_whitespace() || c == '/')
            .unwrap_or(inner.len());
        let tag_lower = inner[..name_end].to_ascii_lowercase();
        let (attrs, self_closing) = parse_tag_attrs(&inner[name_end..]);
        i = gt + 1;

        if tag_lower == "a" && !self_closing && attr_has_class(&attrs, "result__a") {
            let Some(href_attr) = attrs.iter().find(|a| a.name_lower == "href") else {
                continue;
            };
            let Some(close_a) = find_bytes_ci(bytes, b"</a>", i) else {
                continue;
            };
            let title = strip_tags_and_collapse(&html[i..close_a]);
            let url = unwrap_ddg_redirect(&href_attr.value);
            i = close_a + 4;

            if title.is_empty() || (!url.starts_with("http://") && !url.starts_with("https://")) {
                continue;
            }

            // Look ahead for the next result__snippet before the next result__a
            let snippet = extract_next_ddg_snippet(html, i);
            let domain = domain_from_url(&url);

            results.push(SearchResult {
                title,
                url,
                snippet,
                domain,
            });
        }
    }

    results
}

fn extract_next_ddg_snippet(html: &str, start: usize) -> String {
    let bytes = html.as_bytes();
    let mut i = start;
    while i < bytes.len() {
        let Some(lt_rel) = bytes[i..].iter().position(|&b| b == b'<') else {
            break;
        };
        let lt = i + lt_rel;
        let Some(gt) = find_tag_end(bytes, lt + 1) else {
            break;
        };
        let inner = &html[lt + 1..gt];
        if inner.starts_with('/') || inner.starts_with('!') || inner.starts_with('?') {
            i = gt + 1;
            continue;
        }
        let name_end = inner
            .find(|c: char| c.is_ascii_whitespace() || c == '/')
            .unwrap_or(inner.len());
        let tag_lower = inner[..name_end].to_ascii_lowercase();
        let (attrs, self_closing) = parse_tag_attrs(&inner[name_end..]);
        i = gt + 1;

        if tag_lower == "a" && attr_has_class(&attrs, "result__a") {
            return String::new();
        }
        if !self_closing && attr_has_class(&attrs, "result__snippet") {
            let close_pat = format!("</{tag_lower}>");
            if let Some(close_idx) = find_bytes_ci(bytes, close_pat.as_bytes(), i) {
                return strip_tags_and_collapse(&html[i..close_idx]);
            }
            return String::new();
        }
    }
    String::new()
}

fn is_noise_container(tag: &str) -> bool {
    matches!(
        tag,
        "script" | "style" | "noscript" | "svg" | "nav" | "footer" | "header"
    )
}

fn is_raw_noise_tag(tag: &str) -> bool {
    matches!(tag, "script" | "style" | "noscript" | "svg")
}

fn is_reader_block_tag(tag: &str) -> bool {
    matches!(tag, "h1" | "h2" | "h3" | "p" | "li" | "blockquote")
}

fn is_void_tag(tag: &str) -> bool {
    matches!(
        tag,
        "area"
            | "base"
            | "br"
            | "col"
            | "embed"
            | "hr"
            | "img"
            | "input"
            | "link"
            | "meta"
            | "param"
            | "source"
            | "track"
            | "wbr"
    )
}

/// Extracts readable title, description, site name, and structured blocks from HTML.
pub fn extract_reader(html: &str, final_url: &Url) -> ReaderArticle {
    let bytes = html.as_bytes();
    let mut i = 0;
    let mut title = String::new();
    let mut description = String::new();
    let mut og_description = String::new();
    let mut noise_stack: Vec<String> = Vec::new();
    let mut active_block: Option<(String, String)> = None;
    let mut blocks: Vec<ReaderBlock> = Vec::new();

    while i < bytes.len() {
        let Some(lt_rel) = bytes[i..].iter().position(|&b| b == b'<') else {
            if noise_stack.is_empty() {
                if let Some((_, ref mut text)) = active_block {
                    text.push_str(&html[i..]);
                }
            }
            break;
        };
        let lt = i + lt_rel;
        if noise_stack.is_empty() && lt > i {
            if let Some((_, ref mut text)) = active_block {
                text.push_str(&html[i..lt]);
            }
        }

        if bytes[lt..].starts_with(b"<!--") {
            if let Some(end) = find_bytes_ci(bytes, b"-->", lt + 4) {
                i = end + 3;
            } else {
                break;
            }
            continue;
        }

        if bytes[lt..].starts_with(b"<!") || bytes[lt..].starts_with(b"<?") {
            if let Some(gt) = find_tag_end(bytes, lt + 2) {
                i = gt + 1;
            } else {
                break;
            }
            continue;
        }

        // Closing tag
        if bytes.get(lt + 1) == Some(&b'/') {
            let Some(gt) = find_tag_end(bytes, lt + 2) else {
                break;
            };
            let raw_name = html[lt + 2..gt].trim();
            let name_lower = raw_name
                .split_whitespace()
                .next()
                .unwrap_or("")
                .to_ascii_lowercase();
            i = gt + 1;

            if is_noise_container(&name_lower) {
                if let Some(pos) = noise_stack.iter().rposition(|t| t == &name_lower) {
                    noise_stack.truncate(pos);
                }
                continue;
            }

            if noise_stack.is_empty() {
                if let Some((ref tag, ref text)) = active_block {
                    if tag == &name_lower {
                        let cleaned = collapse_whitespace(&decode_html_entities(text));
                        if !cleaned.is_empty() && blocks.len() < MAX_READER_BLOCKS {
                            blocks.push(ReaderBlock {
                                tag: tag.clone(),
                                text: cleaned,
                            });
                        }
                        active_block = None;
                    }
                }
            }
            continue;
        }

        let Some(&next_b) = bytes.get(lt + 1) else {
            break;
        };
        if !next_b.is_ascii_alphabetic() {
            if noise_stack.is_empty() {
                if let Some((_, ref mut text)) = active_block {
                    text.push('<');
                }
            }
            i = lt + 1;
            continue;
        }

        let Some(gt) = find_tag_end(bytes, lt + 1) else {
            break;
        };
        let inner = &html[lt + 1..gt];
        let name_end = inner
            .find(|c: char| c.is_ascii_whitespace() || c == '/')
            .unwrap_or(inner.len());
        let tag_lower = inner[..name_end].to_ascii_lowercase();
        let (attrs, self_closing) = parse_tag_attrs(&inner[name_end..]);
        i = gt + 1;

        if tag_lower == "title" && title.is_empty() && !self_closing {
            if let Some(close_idx) = find_bytes_ci(bytes, b"</title", i) {
                title = strip_tags_and_collapse(&html[i..close_idx]);
                i = close_idx;
            }
            continue;
        }

        if tag_lower == "meta" {
            let name_val = attrs
                .iter()
                .find(|a| a.name_lower == "name")
                .map(|a| decode_html_entities(&a.value).trim().to_ascii_lowercase());
            let prop_val = attrs
                .iter()
                .find(|a| a.name_lower == "property")
                .map(|a| decode_html_entities(&a.value).trim().to_ascii_lowercase());
            let content_val = attrs
                .iter()
                .find(|a| a.name_lower == "content")
                .map(|a| collapse_whitespace(&decode_html_entities(&a.value)));
            if let Some(content) = content_val.filter(|c| !c.is_empty()) {
                if name_val.as_deref() == Some("description") && description.is_empty() {
                    description = content;
                } else if prop_val.as_deref() == Some("og:description") && og_description.is_empty()
                {
                    og_description = content;
                }
            }
            continue;
        }

        if is_raw_noise_tag(&tag_lower) {
            if !self_closing {
                let close_pat = format!("</{tag_lower}");
                if let Some(close_idx) = find_bytes_ci(bytes, close_pat.as_bytes(), i) {
                    if let Some(close_gt) = find_tag_end(bytes, close_idx + close_pat.len()) {
                        i = close_gt + 1;
                    } else {
                        break;
                    }
                } else {
                    break;
                }
            }
            continue;
        }

        if is_noise_container(&tag_lower) {
            if !self_closing && !is_void_tag(&tag_lower) {
                // If a noise container opens inside an active block, drop nothing yet; push to stack.
                noise_stack.push(tag_lower);
            }
            continue;
        }

        if !noise_stack.is_empty() {
            continue;
        }

        if is_reader_block_tag(&tag_lower) && !self_closing {
            // Flush any previously unclosed block
            if let Some((prev_tag, prev_text)) = active_block.take() {
                let cleaned = collapse_whitespace(&decode_html_entities(&prev_text));
                if !cleaned.is_empty() && blocks.len() < MAX_READER_BLOCKS {
                    blocks.push(ReaderBlock {
                        tag: prev_tag,
                        text: cleaned,
                    });
                }
            }
            active_block = Some((tag_lower, String::new()));
        } else if tag_lower == "br" {
            if let Some((_, ref mut text)) = active_block {
                text.push(' ');
            }
        }
    }

    if let Some((tag, text)) = active_block {
        let cleaned = collapse_whitespace(&decode_html_entities(&text));
        if !cleaned.is_empty() && blocks.len() < MAX_READER_BLOCKS {
            blocks.push(ReaderBlock { tag, text: cleaned });
        }
    }

    if description.is_empty() {
        description = og_description;
    }

    if title.is_empty() {
        if let Some(h1) = blocks.iter().find(|b| b.tag == "h1") {
            title = h1.text.clone();
        }
    }

    let site = final_url
        .host_str()
        .map(clean_site_host)
        .unwrap_or_default();

    ReaderArticle {
        title,
        description,
        site,
        blocks,
    }
}
